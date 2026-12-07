/** Offline policy prototype. Persist state atomically before sending a request in any runtime integration. */
export interface GateState {
	readonly version: 1;
	readonly nextAt: number;
	readonly ordinal: number;
	readonly authPaused: boolean;
	readonly failures: number;
	readonly pendingUntil: number;
}

type Lane = 'live' | 'review';
type Decision = { kind: 'idle' | 'auth_paused' } | { kind: 'waiting'; until: number } |
	{ kind: 'admitted'; lane: Lane; attempt: number; timeoutMs: number; state: GateState };

const spacingMs = 3000;
const timeoutMs = 15000;
const circuitDelayMs = 30000;
const reviewTurns = new Set([2, 5, 9]);
const nonnegativeInteger = (value: unknown): value is number =>
	typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

export const freshState = (): GateState =>
	({ version: 1, nextAt: 0, ordinal: 0, authPaused: false, failures: 0, pendingUntil: 0 });

export function readState(input: unknown): GateState {
	if (!input || typeof input !== 'object') throw new Error('invalid_request_gate_state');
	const { version, nextAt, ordinal, authPaused, failures, pendingUntil } = input as Partial<GateState>;
	if (version !== 1 || !nonnegativeInteger(nextAt) || !nonnegativeInteger(ordinal) ||
		typeof authPaused !== 'boolean' || !nonnegativeInteger(failures) || failures > 3 ||
		!nonnegativeInteger(pendingUntil) || (pendingUntil > 0 && (ordinal === 0 || pendingUntil < nextAt || authPaused))) {
		throw new Error('invalid_request_gate_state');
	}
	return { version, nextAt, ordinal, authPaused, failures, pendingUntil };
}

export function admit(state: GateState, now: number, ready: Readonly<Record<Lane, boolean>>): Decision {
	if (!nonnegativeInteger(now) || now > Number.MAX_SAFE_INTEGER - circuitDelayMs || state.ordinal === Number.MAX_SAFE_INTEGER) {
		throw new Error('invalid_request_clock');
	}
	if (state.authPaused) return { kind: 'auth_paused' };
	if (!ready.live && !ready.review) return { kind: 'idle' };
	const until = Math.max(state.nextAt, state.pendingUntil);
	if (until > now) return { kind: 'waiting', until };
	const lane = ready.review && (!ready.live || reviewTurns.has(state.ordinal % 10)) ? 'review' : 'live';
	const attempt = state.ordinal + 1;
	return { kind: 'admitted', lane, attempt, timeoutMs,
		state: { ...state, ordinal: attempt, nextAt: now + spacingMs, pendingUntil: now + timeoutMs } };
}

function retryAt(retryAfter: string | undefined, now: number): number {
	if (!retryAfter) return now + spacingMs;
	const value = retryAfter.trim();
	if (/^\d+$/.test(value)) {
		const max = BigInt(Number.MAX_SAFE_INTEGER);
		const end = value.length > 16 ? max : BigInt(now) + BigInt(value) * 1000n;
		return Number(end < max ? end : max);
	}
	const date = Date.parse(value);
	return Number.isFinite(date) ? Math.max(now, date) : now + spacingMs;
}

export function complete(
	state: GateState,
	attempt: number,
	now: number,
	result: { readonly status: number | 'transport'; readonly retryAfter?: string }
): GateState {
	if (!state.pendingUntil || attempt !== state.ordinal || (now >= state.pendingUntil && result.status !== 'transport')) throw new Error('stale_request_attempt');
	if (!nonnegativeInteger(now) || now < state.pendingUntil - timeoutMs || now > Number.MAX_SAFE_INTEGER - circuitDelayMs) throw new Error('invalid_request_clock');
	const failed = result.status === 'transport' || result.status >= 500;
	const failures = failed ? Math.min(3, state.failures + 1) : 0;
	return { ...state, pendingUntil: 0, failures, authPaused: result.status === 401,
		nextAt: Math.max(state.nextAt,
			result.status === 429 || (failed && result.retryAfter) ? retryAt(result.retryAfter, now) : now,
			failures === 3 ? now + circuitDelayMs : now) };
}
