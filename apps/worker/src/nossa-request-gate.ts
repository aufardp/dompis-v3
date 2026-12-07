import type { SQL } from 'bun';
import { createNossaCircuitOpenResponse, createNossaRequestGateFailureResponse, type NossaPageFetchOptions } from './nossa-client';

type FetchFunction = NonNullable<NossaPageFetchOptions['fetchImpl']>;
type WaitFunction = (milliseconds: number) => Promise<void>;

export interface NossaRequestGateOptions {
	readonly requestsPerMinute: number;
	readonly fetchImpl?: FetchFunction;
	readonly wait?: WaitFunction;
	readonly leaseMs?: number;
	readonly circuitCooldownMs?: number;
	readonly onGateError?: (phase: 'admission' | 'completion') => void;
}

interface GateClaim {
	readonly token: string | null;
	readonly waitMs: number;
	readonly authPaused: boolean;
	readonly circuitOpen: boolean;
}

interface GateRow {
	readonly spacingWaitMs: number | string;
	readonly leaseWaitMs: number | string;
	readonly authPaused: boolean;
	readonly circuitActive: boolean;
}

function retryAfterMs(value: string | null, responseDate: string | null): number {
	if (value === null) return 0;
	const trimmed = value.trim();
	if (/^[0-9]+$/.test(trimmed)) {
		const milliseconds = BigInt(trimmed) * 1000n;
		return Number(milliseconds > BigInt(Number.MAX_SAFE_INTEGER) ? BigInt(Number.MAX_SAFE_INTEGER) : milliseconds);
	}
	const until = Date.parse(trimmed);
	const base = responseDate === null ? Date.now() : Date.parse(responseDate);
	return Number.isFinite(until) && Number.isFinite(base) ? Math.max(0, until - base) : 0;
}

/** Durable single-flight and request-spacing gate shared by every worker using this PostgreSQL database. */
export function createNossaRequestGate(database: SQL, options: NossaRequestGateOptions) {
	if (!Number.isSafeInteger(options.requestsPerMinute) || options.requestsPerMinute < 1) {
		throw new Error('invalid_nossa_request_gate_rate');
	}
	const spacingMs = Math.ceil(60_000 / options.requestsPerMinute);
	const leaseMs = options.leaseMs ?? 30_000;
	const circuitCooldownMs = options.circuitCooldownMs ?? 30_000;
	if (leaseMs <= 15_000 || !Number.isSafeInteger(leaseMs) || !Number.isSafeInteger(circuitCooldownMs) || circuitCooldownMs < 1) {
		throw new Error('invalid_nossa_request_gate_timing');
	}
	const rawFetch = options.fetchImpl ?? fetch;
	const wait = options.wait ?? ((milliseconds) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)));
	const onGateError = options.onGateError ?? ((phase: 'admission' | 'completion') => {
		console.error({ event: 'nossa_request_gate_failed', phase });
	});
	let locallyPaused = false;
	let locallyCircuitOpen = false;

	async function claim(): Promise<GateClaim> {
		return database.begin(async (transaction) => {
			const [row] = await transaction<GateRow[]>`SELECT auth_paused AS "authPaused",
				CASE WHEN next_allowed_at > clock_timestamp() THEN
					CEIL(EXTRACT(EPOCH FROM (next_allowed_at - clock_timestamp())) * 1000)::bigint ELSE 0 END AS "spacingWaitMs",
				CASE WHEN lease_until > clock_timestamp() THEN
					CEIL(EXTRACT(EPOCH FROM (lease_until - clock_timestamp())) * 1000)::bigint ELSE 0 END AS "leaseWaitMs",
				COALESCE(circuit_until > clock_timestamp(), false) AS "circuitActive"
				FROM public.sync_request_gate WHERE gate_key='nossa' FOR UPDATE`;
			if (!row) throw new Error('nossa_request_gate_row_missing');
			if (row.authPaused) return { token: null, waitMs: 0, authPaused: true, circuitOpen: false };
			if (row.circuitActive) {
				return { token: null, waitMs: 0, authPaused: false, circuitOpen: true };
			}
			const delay = Math.max(Number(row.leaseWaitMs), Number(row.spacingWaitMs));
			if (delay > 0) return { token: null, waitMs: Math.ceil(delay), authPaused: false, circuitOpen: false };
			const [reserved] = await transaction`UPDATE public.sync_request_gate SET
				lease_token=gen_random_uuid(), lease_until=clock_timestamp() + (${leaseMs}::integer * interval '1 millisecond'),
				next_allowed_at=clock_timestamp() + (${spacingMs}::integer * interval '1 millisecond'), updated_at=clock_timestamp()
				WHERE gate_key='nossa' RETURNING lease_token AS token`;
			if (!reserved?.token) throw new Error('nossa_request_gate_reservation_failed');
			return { token: String(reserved.token), waitMs: 0, authPaused: false, circuitOpen: false };
		});
	}

	async function complete(token: string, response: Response | null, retryAfter: string | null = null, retryDate: string | null = null): Promise<void> {
		await database.begin(async (transaction) => {
			const [row] = await transaction`SELECT consecutive_failures AS failures FROM public.sync_request_gate
				WHERE gate_key='nossa' AND lease_token=${token}::uuid FOR UPDATE`;
			if (!row) return; // A newer lease owns state; stale completion must not clear or overwrite it.
			const status = response?.status ?? 599;
			const failures = status === 599 || status >= 500 ? Number(row.failures) + 1 : 0;
			const opensCircuit = failures >= 3;
			const retryDelay = retryAfterMs(retryAfter, retryDate);
			const authPaused = status === 401;
			await transaction`UPDATE public.sync_request_gate SET
				lease_token=NULL, lease_until=NULL,
				auth_paused=${authPaused}, consecutive_failures=${opensCircuit ? 3 : failures},
				circuit_until=CASE WHEN ${opensCircuit} THEN clock_timestamp() + (${circuitCooldownMs}::integer * interval '1 millisecond') ELSE NULL END,
				next_allowed_at=GREATEST(next_allowed_at, clock_timestamp() + (${retryDelay}::bigint * interval '1 millisecond'),
					CASE WHEN ${opensCircuit} THEN clock_timestamp() + (${circuitCooldownMs}::integer * interval '1 millisecond') ELSE '-infinity'::timestamptz END),
				updated_at=clock_timestamp() WHERE gate_key='nossa' AND lease_token=${token}::uuid`;
		});
	}

	const fetchImpl: FetchFunction = async (input, init) => {
		for (;;) {
			if (init?.signal?.aborted) {
				throw init.signal.reason ?? new DOMException('The operation was aborted', 'AbortError');
			}
			let admission: GateClaim;
			try {
				admission = await claim();
			} catch {
				onGateError('admission');
				return createNossaRequestGateFailureResponse();
			}
			if (admission.authPaused) {
				locallyPaused = true;
				return new Response(null, { status: 401 });
			}
			if (admission.circuitOpen) {
				locallyCircuitOpen = true;
				return createNossaCircuitOpenResponse(Math.ceil(circuitCooldownMs / 1000));
			}
			if (admission.token === null) {
				// Poll briefly so a completed request releases a waiting process immediately;
				// sleeping until the crash lease expires would add avoidable sync lag.
				await wait(Math.max(1, Math.min(500, admission.waitMs)));
				continue;
			}
			if (init?.signal?.aborted) {
				await complete(admission.token, new Response(null, { status: 499 }));
				throw init.signal.reason ?? new DOMException('The operation was aborted', 'AbortError');
			}
			let response: Response;
			try {
				response = await rawFetch(input, init);
			} catch (error) {
				try {
					await complete(admission.token, init?.signal?.aborted ? new Response(null, { status: 499 }) : null);
				} catch {
					onGateError('completion');
					return createNossaRequestGateFailureResponse();
				}
				throw error;
			}
			// Completion errors are fail-closed and must not be reclassified as transport errors.
			try {
				await complete(admission.token, response, response.headers.get('retry-after'), response.headers.get('date'));
			} catch {
				onGateError('completion');
				return createNossaRequestGateFailureResponse();
			}
			if (response.status === 401) locallyPaused = true;
			if (response.status >= 500) locallyCircuitOpen = true;
			else locallyCircuitOpen = false;
			return response;
		}
	};

	return Object.assign(fetchImpl, {
		isAuthPaused: () => locallyPaused,
		isCircuitOpen: () => locallyCircuitOpen
	});
}
