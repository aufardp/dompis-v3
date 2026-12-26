import {
	buildNossaWindowPageRequestTarget, parseSourceTimestamp,
	validateNossaWindowPageResponse,
	validateNossaExactIncidentResponse
} from '@dompis/contracts';
import type {
	NossaExactIncidentResponseError,
	NossaWindowPageRequest,
	NossaWindowPageResponseError,
	NossaWindowPageResponseResult,
	NossaWindowPageRequestTargetInput
} from '@dompis/contracts';

export type NossaPageFetchFailureReason = 'invalid_config' | 'unauthorized' | 'upstream_rejected' |
	'invalid_json' | 'response_too_large' | 'circuit_open' | 'request_gate_unavailable' | 'transport_exhausted' | 'transport_timeout' | 'transport_dns' |
	'transport_connection' | 'transport_tls' | 'review_page_budget' | 'waiting_for_poll_slot' |
	NossaWindowPageResponseError | `exact_${NossaExactIncidentResponseError}`;

export type NossaPageFetchResult =
	| { readonly ok: true; readonly page: Extract<NossaWindowPageResponseResult, { readonly ok: true }> }
	| { readonly ok: false; readonly reason: NossaPageFetchFailureReason }
	| { readonly ok: false; readonly reason: 'rate_limited'; readonly retryAfterMs: number | null };

export interface NossaPageFetchInput extends NossaWindowPageRequestTargetInput {
	readonly baseUrl: string;
	readonly incident?: string;
}

type NossaFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
const circuitOpenMarker = Symbol('nossa_circuit_open');
const backgroundDeferred = new WeakSet<Response>();
const requestGateFailureMarker = Symbol('nossa_request_gate_failure');
type MarkedCircuitResponse = Response & { readonly [circuitOpenMarker]?: true };
type MarkedRequestGateResponse = Response & { readonly [requestGateFailureMarker]?: true };

/** Create an internal 503 that the bounded HTTP client must not retry inside the same sync run. */
export function createNossaCircuitOpenResponse(retryAfterSeconds: number): Response {
	if (!Number.isSafeInteger(retryAfterSeconds) || retryAfterSeconds < 1) {
		throw new Error('invalid_nossa_circuit_retry');
	}
	const response = new Response(null, {
		status: 503,
		headers: { 'retry-after': String(retryAfterSeconds) }
	}) as MarkedCircuitResponse;
	Object.defineProperty(response, circuitOpenMarker, { value: true });
	return response;
}

/** Terminal internal response used when durable admission/completion state is unavailable. */
export function createNossaRequestGateFailureResponse(): Response {
	const response = new Response(null, { status: 503 }) as MarkedRequestGateResponse;
	Object.defineProperty(response, requestGateFailureMarker, { value: true });
	return response;
}

export function createNossaBackgroundDeferredResponse(): Response {
	const response = new Response(null, { status: 503 });
	backgroundDeferred.add(response);
	return response;
}

export interface NossaPageFetchOptions {
	readonly retryRateLimited?: boolean;
	readonly fetchImpl?: NossaFetch;
	readonly headers?: HeadersInit;
	readonly discoveryHead?: boolean;
	readonly recoveryBodyLimit?: number;
	readonly wait?: (milliseconds: number) => Promise<void>;
	readonly maxAttempts?: number;
	readonly timeoutMs?: number;
	readonly retryBaseDelayMs?: number;
	readonly random?: () => number;
	readonly now?: () => number;
}

const defaultWait = (milliseconds: number): Promise<void> =>
	new Promise((resolve) => setTimeout(resolve, milliseconds));
const maximumRetryDelayMs = 30_000;

function isValidBaseUrl(value: string): boolean {
	try {
		const url = new URL(value);
		return (url.protocol === 'https:' || url.protocol === 'http:') &&
			url.username.length === 0 && url.password.length === 0 && url.search.length === 0 && url.hash.length === 0;
	} catch {
		return false;
	}
}

function retryAfterMilliseconds(value: string | null, now: number): number | null {
	if (value === null) return null;
	const trimmed = value.trim();
	if (/^[0-9]+$/.test(trimmed)) {
		const milliseconds = BigInt(trimmed) * 1000n;
		return milliseconds > BigInt(Number.MAX_SAFE_INTEGER)
			? Number.MAX_SAFE_INTEGER
			: Number(milliseconds);
	}
	if (!/^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), [0-9]{2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) [0-9]{4} [0-9]{2}:[0-9]{2}:[0-9]{2} GMT$/.test(trimmed)) return null;
	const at = Date.parse(trimmed);
	return Number.isFinite(at) ? Math.max(0, at - now) : null;
}

function isRetryableStatus(status: number): boolean {
	return status === 429 || status >= 500;
}

function classifyTransportFailure(error: unknown): Extract<NossaPageFetchFailureReason,
	'transport_exhausted' | 'transport_timeout' | 'transport_dns' | 'transport_connection' | 'transport_tls'> {
	const visited = new Set<object>();
	let current: unknown = error;
	let attempts = 0;
	while (typeof current === 'object' && current !== null && !visited.has(current) && attempts < 5) {
		visited.add(current);
		attempts += 1;
		const record = current as { readonly name?: unknown; readonly code?: unknown; readonly cause?: unknown };
		const name = typeof record.name === 'string' ? record.name : '';
		const code = typeof record.code === 'string' ? record.code.toUpperCase() : '';
		if (name === 'TimeoutError' || name === 'AbortError' || code.includes('TIMEOUT') || code === 'ETIMEDOUT') {
			return 'transport_timeout';
		}
		if (code === 'ENOTFOUND' || code === 'EAI_AGAIN' || code === 'EAI_FAIL') return 'transport_dns';
		if (code.startsWith('ERR_TLS_') || code.startsWith('CERT_') || code.startsWith('UNABLE_TO_')) {
			return 'transport_tls';
		}
		if (['ECONNREFUSED', 'ECONNRESET', 'EPIPE', 'EHOSTUNREACH', 'ENETUNREACH', 'UND_ERR_CONNECT'].some((prefix) =>
			code === prefix || code.startsWith(`${prefix}_`))) return 'transport_connection';
		current = record.cause;
	}
	return 'transport_exhausted';
}

async function readRecoveryBody(response: Response, maximumBytes: number): Promise<unknown> {
	const reader = response.body?.getReader();
	if (!reader) throw new Error('invalid_json');
	const decoder = new TextDecoder('utf-8', { fatal: true });
	let bytes = 0;
	const fragments: string[] = [];
	try {
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			bytes += value.byteLength;
			if (bytes > maximumBytes) throw new Error('response_too_large');
			fragments.push(decoder.decode(value, { stream: true }));
		}
		fragments.push(decoder.decode());
		return JSON.parse(fragments.join('')) as unknown;
	} finally {
		void reader.cancel().catch(() => undefined);
		reader.releaseLock();
	}
}

function recoveryFiltersMatch(payload: unknown, request: NossaPageFetchInput): boolean {
	if (!payload || typeof payload !== 'object' || !('filters' in payload)) return false;
	const filters = payload.filters;
	if (!filters || typeof filters !== 'object' || Array.isArray(filters)) return false;
	const echo = filters as Record<string, unknown>;
	return (['date_from', 'date_to'] as const).every((key) => {
		if (!Object.hasOwn(echo, key)) return false;
		const actual = parseSourceTimestamp(echo[key]);
		const expected = parseSourceTimestamp(key === 'date_from' ? request.dateFrom : request.dateTo);
		return actual.ok && expected.ok && actual.utcTimestamp === expected.utcTimestamp;
	});
}

/** Bounded HTTP adapter; source payloads and headers are never logged or returned in errors. */
export async function fetchNossaWindowPage(
	request: NossaPageFetchInput,
	options: NossaPageFetchOptions = {}
): Promise<NossaPageFetchResult> {
	const target = buildNossaWindowPageRequestTarget(request);
	const maxAttempts = options.discoveryHead ? 1 : options.maxAttempts ?? 3;
	const timeoutMs = options.timeoutMs ?? 15_000;
	const retryBaseDelayMs = options.retryBaseDelayMs ?? 500;
	if (!target.ok || !isValidBaseUrl(request.baseUrl) ||
		!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 5 ||
		!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30_000 ||
		!Number.isInteger(retryBaseDelayMs) || retryBaseDelayMs < 0 || retryBaseDelayMs > 10_000) {
		return { ok: false, reason: 'invalid_config' };
	}

	const url = new URL(target.target, request.baseUrl);
	if (options.discoveryHead) {
		if (request.incident !== undefined || request.resource !== 'nossa' || request.limit !== 100 || request.offset !== 0) {
			return { ok: false, reason: 'invalid_config' };
		}
		url.searchParams.delete('date_from');
		url.searchParams.delete('date_to');
	}
	if (request.incident !== undefined) {
		if (!/^[A-Z0-9_-]{1,32}$/.test(request.incident)) return { ok: false, reason: 'invalid_config' };
		url.searchParams.delete('date_from');
		url.searchParams.delete('date_to');
		url.searchParams.set('incident', request.incident);
	}
	const fetchImpl = options.fetchImpl ?? fetch;
	const wait = options.wait ?? defaultWait;
	const now = options.now ?? Date.now;
	const random = options.random ?? Math.random;
	const retryDelayMs = (attempt: number): number => {
		const ceiling = Math.min(maximumRetryDelayMs, retryBaseDelayMs * (2 ** (attempt - 1)));
		const sample = random();
		const boundedSample = Number.isFinite(sample) ? Math.min(1, Math.max(0, sample)) : 0;
		return Math.floor(ceiling * boundedSample);
	};
	const headers = new Headers(options.headers);
	headers.set('accept', 'application/json');
	const responseRequest: NossaWindowPageRequest = {
		resource: request.resource,
		limit: request.limit,
		offset: request.offset
	};
	let incidentLookupMode: 'incident' | 'induk_gamas' | undefined;
	let confirmsIncidentAbsence: true | undefined;

	for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
		let response: Response;
		try {
			response = await fetchImpl(url.toString(), { redirect: 'error', method: 'GET', headers, signal: AbortSignal.timeout(timeoutMs) });
		} catch (error: unknown) {
			if (attempt === maxAttempts) return { ok: false, reason: classifyTransportFailure(error) };
			await wait(retryDelayMs(attempt));
			continue;
		}

		if (backgroundDeferred.has(response)) return { ok: false, reason: 'waiting_for_poll_slot' };
		if ((response as MarkedCircuitResponse)[circuitOpenMarker] === true) {
			return { ok: false, reason: 'circuit_open' };
		}
		if ((response as MarkedRequestGateResponse)[requestGateFailureMarker] === true) {
			return { ok: false, reason: 'request_gate_unavailable' };
		}
		if (response.status === 401) return { ok: false, reason: 'unauthorized' };
		if (response.status === 429) {
			const retryAfter = retryAfterMilliseconds(response.headers.get('retry-after'), now());
			if (attempt === maxAttempts || options.retryRateLimited === false) return { ok: false, reason: 'rate_limited', retryAfterMs: retryAfter };
			if (retryAfter !== null) {
				if (retryAfter > 300_000) return { ok: false, reason: 'rate_limited', retryAfterMs: retryAfter };
				await wait(retryAfter);
			} else {
				await wait(retryDelayMs(attempt));
			}
			continue;
		}
		if (!response.ok) {
			if (!isRetryableStatus(response.status)) return { ok: false, reason: 'upstream_rejected' };
			if (attempt === maxAttempts) return { ok: false, reason: 'transport_exhausted' };
			await wait(retryDelayMs(attempt));
			continue;
		}

		let payload: unknown;
		try {
			payload = options.recoveryBodyLimit === undefined ? await response.json() : await readRecoveryBody(response, options.recoveryBodyLimit);
		} catch (error) {
			const reason = options.recoveryBodyLimit === undefined ? 'invalid_json' : error instanceof Error && error.message === 'response_too_large' ? 'response_too_large'
				: error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError') ? 'transport_timeout' : 'invalid_json';
			return { ok: false, reason };
		}
		if (options.recoveryBodyLimit !== undefined && !recoveryFiltersMatch(payload, request)) return { ok: false, reason: 'invalid_filters' };
		if (request.incident !== undefined) {
			const exact = validateNossaExactIncidentResponse({ ...responseRequest, incident: request.incident }, payload);
			if (!exact.ok) return { ok: false, reason: `exact_${exact.reason}` };
			incidentLookupMode = exact.isInduk ? 'induk_gamas' : 'incident';
			confirmsIncidentAbsence = exact.confirmsAbsence;
		}
		const page = validateNossaWindowPageResponse(responseRequest, payload);
		if (!page.ok) return { ok: false, reason: page.reason };
		if (request.incident === undefined && page.observedResource !== request.resource) return { ok: false, reason: 'invalid_resource' };
		return {
			ok: true,
			page: incidentLookupMode === undefined ? page : {
				...page, incidentLookupMode, ...(confirmsIncidentAbsence ? { confirmsIncidentAbsence } : {})
			}
		};
	}
	return { ok: false, reason: 'transport_exhausted' };
}
