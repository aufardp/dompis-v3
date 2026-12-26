import type { SQL } from 'bun';
import { effectiveNossaRequestLimit, nossaRateLimitFallbackMs } from '@dompis/contracts';
import { createNossaBackgroundDeferredResponse, createNossaCircuitOpenResponse, createNossaRequestGateFailureResponse, type NossaPageFetchOptions } from './nossa-client';

type FetchFunction = NonNullable<NossaPageFetchOptions['fetchImpl']>;
type WaitFunction = (milliseconds: number) => Promise<void>;

export interface NossaRequestGateOptions {
	readonly requestsPerMinute: number;
	readonly managedControl?: boolean;
	readonly fetchImpl?: FetchFunction;
	readonly wait?: WaitFunction;
	readonly leaseMs?: number;
	readonly circuitCooldownMs?: number;
	readonly onGateError?: (phase: 'admission' | 'completion') => void;
	readonly onGateEvent?: (event: NossaRequestGateEvent) => void;
}

export type NossaRequestGateEvent =
	| { readonly type: 'request_gate_admitted'; readonly wait_ms: number; readonly gate_database_ms: number }
	| { readonly type: 'request_http_finished'; readonly http_response_ms: number; readonly status: number | null }
	| { readonly type: 'request_gate_lease_expired' }
	| { readonly type: 'request_gate_auth_paused' }
	| { readonly type: 'request_gate_circuit_open'; readonly retry_after_seconds: number }
	| { readonly type: 'request_gate_retry_after'; readonly retry_after_seconds: number };

interface GateClaim {
	readonly token: string | null;
	readonly waitMs: number;
	readonly authPaused: boolean;
	readonly circuitOpen: boolean;
	readonly leaseExpired: boolean;
	readonly pollingPaused: boolean;
	readonly cooldown?: boolean;
}

interface GateRow {
	readonly spacingWaitMs: number | string;
	readonly leaseWaitMs: number | string;
	readonly authPaused: boolean;
	readonly circuitActive: boolean;
	readonly leaseExpired: boolean;
}

function nossaGateRetryDelayMs(status: number, value: string | null, responseDate: string | null): number {
	const delay = retryAfterMs(value, responseDate);
	return status === 429 && delay === 0 ? nossaRateLimitFallbackMs : delay;
}

function retryAfterMs(value: string | null, responseDate: string | null): number {
	if (value === null) return 0;
	const trimmed = value.trim();
	if (/^[0-9]+$/.test(trimmed)) {
		const milliseconds = BigInt(trimmed) * 1000n;
		const ceiling = 315_360_000_000n; // Ten years is safely representable by the database and logging paths.
		return Number(milliseconds > ceiling ? ceiling : milliseconds);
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
	const onGateEvent = options.onGateEvent ?? ((event: NossaRequestGateEvent) => {
		const { type, ...fields } = event;
		console.info({ event: type, ...fields });
	});
	const emitGateEvent = (event: NossaRequestGateEvent): void => {
		try {
			onGateEvent(event);
		} catch {
			console.error({ event: 'nossa_request_gate_telemetry_failed', source: event.type });
		}
	};
	let locallyPaused = false;
	let locallyCircuitOpen = false;

	async function claim(): Promise<GateClaim> {
		return database.begin(async (transaction) => {
			let spacingMs = Math.ceil(60_000 / options.requestsPerMinute);
			const [row] = await transaction<GateRow[]>`SELECT auth_paused AS "authPaused",
				CASE WHEN next_allowed_at > clock_timestamp() THEN
					CEIL(EXTRACT(EPOCH FROM (next_allowed_at - clock_timestamp())) * 1000)::bigint ELSE 0 END AS "spacingWaitMs",
				CASE WHEN lease_until > clock_timestamp() THEN
					CEIL(EXTRACT(EPOCH FROM (lease_until - clock_timestamp())) * 1000)::bigint ELSE 0 END AS "leaseWaitMs",
				COALESCE(circuit_until > clock_timestamp(), false) AS "circuitActive",
				lease_token IS NOT NULL AND lease_until <= clock_timestamp() AS "leaseExpired"
				FROM public.sync_request_gate WHERE gate_key='nossa' FOR UPDATE`;
			if (!row) throw new Error('nossa_request_gate_row_missing');
			// Read control after serializing admission on the gate. The runtime role only
			// needs SELECT on sync_control. A pause applies to the next admission.
			if (options.managedControl) {
				const [control] = await transaction<{ pollingEnabled: boolean; requestsPerMinute: number }[]>`
					SELECT polling_enabled AS "pollingEnabled", requests_per_minute AS "requestsPerMinute"
					FROM public.sync_control WHERE singleton=true`;
				if (!control || !Number.isSafeInteger(control.requestsPerMinute) || control.requestsPerMinute < 1 || control.requestsPerMinute > 50) {
					throw new Error('sync_control_unavailable');
				}
				if (!control.pollingEnabled) {
					return { token: null, waitMs: 0, authPaused: false, circuitOpen: false, leaseExpired: false, pollingPaused: true };
				}
				spacingMs = Math.ceil(60_000 / effectiveNossaRequestLimit(control.requestsPerMinute));
			}
			if (row.authPaused) return { token: null, waitMs: 0, authPaused: true, circuitOpen: false, leaseExpired: false, pollingPaused: false };
			if (row.circuitActive) {
				return { token: null, waitMs: 0, authPaused: false, circuitOpen: true, leaseExpired: false, pollingPaused: false };
			}
			const delay = Math.max(Number(row.leaseWaitMs), Number(row.spacingWaitMs));
			if (delay > 0) return { token: null, waitMs: Math.ceil(delay), cooldown: Number(row.spacingWaitMs) > spacingMs, authPaused: false, circuitOpen: false, leaseExpired: false, pollingPaused: false };
			const [reserved] = await transaction`UPDATE public.sync_request_gate SET
				lease_token=gen_random_uuid(), lease_until=clock_timestamp() + (${leaseMs}::integer * interval '1 millisecond'),
				next_allowed_at=clock_timestamp() + (${spacingMs}::integer * interval '1 millisecond'), updated_at=clock_timestamp()
				WHERE gate_key='nossa' RETURNING lease_token AS token`;
			if (!reserved?.token) throw new Error('nossa_request_gate_reservation_failed');
			return { token: String(reserved.token), waitMs: 0, authPaused: false, circuitOpen: false, leaseExpired: row.leaseExpired, pollingPaused: false };
		});
	}

	async function complete(token: string, response: Response | null, retryAfter: string | null = null, retryDate: string | null = null): Promise<boolean> {
		return database.begin(async (transaction) => {
			const [row] = await transaction`SELECT consecutive_failures AS failures FROM public.sync_request_gate
				WHERE gate_key='nossa' AND lease_token=${token}::uuid FOR UPDATE`;
			if (!row) return false; // A newer lease owns state; stale completion must not clear or overwrite it.
			const status = response?.status ?? 599;
			const failures = status === 499 ? Number(row.failures)
				: status >= 500 ? Number(row.failures) + 1 : 0;
			const opensCircuit = status !== 499 && failures >= 3;
			const retryDelay = nossaGateRetryDelayMs(status, retryAfter, retryDate);
			const authPaused = status === 401;
			await transaction`UPDATE public.sync_request_gate SET
				lease_token=NULL, lease_until=NULL,
				auth_paused=${authPaused}, consecutive_failures=${opensCircuit ? 3 : failures},
				circuit_until=CASE WHEN ${opensCircuit} THEN clock_timestamp() + (${circuitCooldownMs}::integer * interval '1 millisecond') ELSE NULL END,
				next_allowed_at=GREATEST(next_allowed_at, clock_timestamp() + (${retryDelay}::bigint * interval '1 millisecond'),
					CASE WHEN ${opensCircuit} THEN clock_timestamp() + (${circuitCooldownMs}::integer * interval '1 millisecond') ELSE '-infinity'::timestamptz END),
				updated_at=clock_timestamp() WHERE gate_key='nossa' AND lease_token=${token}::uuid`;
			return opensCircuit;
		});
	}

	const execute = async (input: RequestInfo | URL, init?: RequestInit, canStart?: () => boolean, onStart?: () => void): Promise<Response> => {
		const waitingStartedAt = Date.now();
		let gateDatabaseMs = 0;
		for (;;) {
			if (init?.signal?.aborted) {
				throw init.signal.reason ?? new DOMException('The operation was aborted', 'AbortError');
			}
			if (canStart && !canStart()) return createNossaBackgroundDeferredResponse();
			let admission: GateClaim;
			const claimStartedAt = performance.now();
			try {
				admission = await claim();
			} catch {
				gateDatabaseMs += performance.now() - claimStartedAt;
				onGateError('admission');
				return createNossaRequestGateFailureResponse();
			}
			gateDatabaseMs += performance.now() - claimStartedAt;
			if (admission.pollingPaused) {
				return new Response(null, { status: 409, headers: { 'x-dompis-sync-control': 'paused' } });
			}
			if (admission.authPaused) {
				if (!locallyPaused) emitGateEvent({ type: 'request_gate_auth_paused' });
				locallyPaused = true;
				return new Response(null, { status: 401 });
			}
			if (admission.circuitOpen) {
				if (!locallyCircuitOpen) {
					emitGateEvent({ type: 'request_gate_circuit_open', retry_after_seconds: Math.ceil(circuitCooldownMs / 1000) });
				}
				locallyCircuitOpen = true;
				return createNossaCircuitOpenResponse(Math.ceil(circuitCooldownMs / 1000));
			}
			if (admission.token === null) {
				if (canStart) return createNossaBackgroundDeferredResponse();
				// A long shared cooldown belongs to the scheduler, not this HTTP attempt.
				if (options.managedControl && admission.cooldown) {
					return new Response(null, { status: 429, headers: { 'retry-after': String(Math.ceil(admission.waitMs / 1000)) } });
				}
				// Poll briefly so a completed request releases a waiting process immediately;
				// sleeping until the crash lease expires would add avoidable sync lag.
				await wait(Math.max(1, Math.min(500, admission.waitMs)));
				continue;
			}
			if (init?.signal?.aborted || (canStart && !canStart())) {
				try {
					await complete(admission.token, new Response(null, { status: 499 }));
				} catch {
					onGateError('completion');
					return createNossaRequestGateFailureResponse();
				}
				if (canStart) return createNossaBackgroundDeferredResponse();
				throw init?.signal?.reason ?? new DOMException('The operation was aborted', 'AbortError');
			}
			emitGateEvent({ type: 'request_gate_admitted', wait_ms: Math.max(0, Date.now() - waitingStartedAt),
				gate_database_ms: Math.max(0, Math.round(gateDatabaseMs)) });
			if (admission.leaseExpired) emitGateEvent({ type: 'request_gate_lease_expired' });
			let response: Response;
			const requestStartedAt = performance.now();
			try {
				onStart?.();
				response = await rawFetch(input, init);
			} catch (error) {
				emitGateEvent({ type: 'request_http_finished', http_response_ms: Math.max(0, Math.round(performance.now() - requestStartedAt)), status: null });
				try {
				const timedOut = init?.signal?.reason?.name === 'TimeoutError';
					const cancelled = init?.signal?.aborted && !timedOut;
					await complete(admission.token, cancelled || canStart ? new Response(null, { status: 499 }) : null);
				} catch {
					onGateError('completion');
					return createNossaRequestGateFailureResponse();
				}
				throw error;
			}
			emitGateEvent({ type: 'request_http_finished', http_response_ms: Math.max(0, Math.round(performance.now() - requestStartedAt)), status: response.status });
			// Completion errors are fail-closed and must not be reclassified as transport errors.
			try {
				const retryDelay = nossaGateRetryDelayMs(response.status, response.headers.get('retry-after'), response.headers.get('date'));
				const circuitOpened = await complete(admission.token, response, response.headers.get('retry-after'), response.headers.get('date'));
				if (retryDelay > 0) {
					emitGateEvent({ type: 'request_gate_retry_after', retry_after_seconds: Math.ceil(retryDelay / 1000) });
				}
				if (circuitOpened) {
					emitGateEvent({ type: 'request_gate_circuit_open', retry_after_seconds: Math.ceil(circuitCooldownMs / 1000) });
					locallyCircuitOpen = true;
				}
			} catch {
				onGateError('completion');
				return createNossaRequestGateFailureResponse();
			}
			if (response.status === 401) {
				if (!locallyPaused) emitGateEvent({ type: 'request_gate_auth_paused' });
				locallyPaused = true;
			}
			if (response.status !== 401) locallyPaused = false;
			if (response.status >= 500) locallyCircuitOpen = true;
			else locallyCircuitOpen = false;
			return response;
		}
	};

	const fetchImpl: FetchFunction = (input, init) => execute(input, init);
	return Object.assign(fetchImpl, {
		tryBackground: (input: RequestInfo | URL, init: RequestInit | undefined, canStart: () => boolean, onStart?: () => void) =>
			execute(input, init, canStart, onStart),
		clearAuthPause: () => { locallyPaused = false; },
		isAuthPaused: () => locallyPaused,
		isCircuitOpen: () => locallyCircuitOpen
	});
}
