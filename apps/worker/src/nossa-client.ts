import {
	buildNossaWindowPageRequestTarget,
	validateNossaWindowPageResponse,
	validateNossaExactIncidentResponse
} from '@dompis/contracts';
import type {
	NossaWindowPageRequest,
	NossaWindowPageResponseResult,
	NossaWindowPageRequestTargetInput
} from '@dompis/contracts';

export type NossaPageFetchResult =
	| { readonly ok: true; readonly page: Extract<NossaWindowPageResponseResult, { readonly ok: true }> }
	| { readonly ok: false; readonly reason: 'invalid_config' | 'unauthorized' | 'upstream_rejected' | 'invalid_response' | 'transport_exhausted' | 'review_page_budget' }
	| { readonly ok: false; readonly reason: 'rate_limited'; readonly retryAfterMs: number | null };

export interface NossaPageFetchInput extends NossaWindowPageRequestTargetInput {
	readonly baseUrl: string;
	readonly incident?: string;
}

type NossaFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export interface NossaPageFetchOptions {
	readonly fetchImpl?: NossaFetch;
	readonly headers?: HeadersInit;
	readonly wait?: (milliseconds: number) => Promise<void>;
	readonly maxAttempts?: number;
	readonly timeoutMs?: number;
	readonly retryBaseDelayMs?: number;
	readonly now?: () => number;
}

const defaultWait = (milliseconds: number): Promise<void> =>
	new Promise((resolve) => setTimeout(resolve, milliseconds));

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

/** Bounded HTTP adapter; source payloads and headers are never logged or returned in errors. */
export async function fetchNossaWindowPage(
	request: NossaPageFetchInput,
	options: NossaPageFetchOptions = {}
): Promise<NossaPageFetchResult> {
	const target = buildNossaWindowPageRequestTarget(request);
	const maxAttempts = options.maxAttempts ?? 3;
	const timeoutMs = options.timeoutMs ?? 15_000;
	const retryBaseDelayMs = options.retryBaseDelayMs ?? 500;
	if (!target.ok || !isValidBaseUrl(request.baseUrl) ||
		!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 5 ||
		!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30_000 ||
		!Number.isInteger(retryBaseDelayMs) || retryBaseDelayMs < 0 || retryBaseDelayMs > 10_000) {
		return { ok: false, reason: 'invalid_config' };
	}

	const url = new URL(target.target, request.baseUrl);
	if (request.incident !== undefined) {
		if (!/^[A-Z0-9_-]{1,32}$/.test(request.incident)) return { ok: false, reason: 'invalid_config' };
		url.searchParams.delete('date_from');
		url.searchParams.delete('date_to');
		url.searchParams.set('incident', request.incident);
	}
	const fetchImpl = options.fetchImpl ?? fetch;
	const wait = options.wait ?? defaultWait;
	const now = options.now ?? Date.now;
	const headers = new Headers(options.headers);
	headers.set('accept', 'application/json');
	const responseRequest: NossaWindowPageRequest = {
		resource: request.resource,
		limit: request.limit,
		offset: request.offset
	};

	for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
		let response: Response;
		try {
			response = await fetchImpl(url.toString(), { redirect: 'error', method: 'GET', headers, signal: AbortSignal.timeout(timeoutMs) });
		} catch {
			if (attempt === maxAttempts) return { ok: false, reason: 'transport_exhausted' };
			await wait(retryBaseDelayMs * (2 ** (attempt - 1)));
			continue;
		}

		if (response.status === 401) return { ok: false, reason: 'unauthorized' };
		if (response.status === 429) {
			const retryAfter = retryAfterMilliseconds(response.headers.get('retry-after'), now());
			if (attempt === maxAttempts) return { ok: false, reason: 'rate_limited', retryAfterMs: retryAfter };
			if (retryAfter !== null) {
				if (retryAfter > 300_000) return { ok: false, reason: 'rate_limited', retryAfterMs: retryAfter };
				await wait(retryAfter);
			} else {
				await wait(retryBaseDelayMs * (2 ** (attempt - 1)));
			}
			continue;
		}
		if (!response.ok) {
			if (!isRetryableStatus(response.status)) return { ok: false, reason: 'upstream_rejected' };
			if (attempt === maxAttempts) return { ok: false, reason: 'transport_exhausted' };
			await wait(retryBaseDelayMs * (2 ** (attempt - 1)));
			continue;
		}

		let payload: unknown;
		try {
			payload = await response.json();
		} catch {
			return { ok: false, reason: 'invalid_response' };
		}
		if (request.incident !== undefined &&
			!validateNossaExactIncidentResponse({ ...responseRequest, incident: request.incident }, payload).ok) {
			return { ok: false, reason: 'invalid_response' };
		}
		const page = validateNossaWindowPageResponse(responseRequest, payload);
		return page.ok ? { ok: true, page } : { ok: false, reason: 'invalid_response' };
	}
	return { ok: false, reason: 'transport_exhausted' };
}
