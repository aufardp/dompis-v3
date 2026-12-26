import { describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { projectNossaTicketSourceFields } from '@dompis/contracts';
import { createNossaCircuitOpenResponse, createNossaRequestGateFailureResponse, fetchNossaWindowPage } from './nossa-client';

const fixturePath = new URL('../../../docs/Phase-0C-NOSSA-Incident-Fixture-Sanitized.json', import.meta.url);
const fixture = JSON.parse(await readFile(fixturePath, 'utf8')) as { readonly open: unknown };

describe('fetchNossaWindowPage', () => {
	test('rejects a list page belonging to the other resource', async () => {
		const result = await fetchNossaWindowPage({
			baseUrl: 'https://bridge.example', resource: 'nossa_closed', dateFrom: '2026-11-29', dateTo: '2026-11-30',
			limit: 100, offset: 0
		}, { fetchImpl: async () => Response.json(fixture.open) });
		expect(result).toEqual({ ok: false, reason: 'invalid_resource' });
	});

	test('returns a validated page from injected transport', async () => {
		let requestedUrl = '';
		const result = await fetchNossaWindowPage({
			baseUrl: 'https://bridge.example', resource: 'nossa', dateFrom: '2026-11-29', dateTo: '2026-11-30',
			limit: 100, offset: 0
		}, {
			fetchImpl: async (input) => {
				requestedUrl = String(input);
				return Response.json(fixture.open);
			},
			wait: async () => {}
		});

		expect(result.ok).toBe(true);
		expect(requestedUrl).toContain('/api/metabase-bridge/nossa?');
	});

	test('returns a bounded response-validation category without exposing payload data', async () => {
		const result = await fetchNossaWindowPage({
			baseUrl: 'https://bridge.example', resource: 'nossa', dateFrom: '2026-11-29', dateTo: '2026-11-30',
			limit: 100, offset: 0
		}, {
			fetchImpl: async () => Response.json({ ok: true, resource: 'nossa', filters: [], generated_at: 'now',
				meta: { count: 0, limit: 100, offset: 1 }, data: [] }),
			wait: async () => {}
		});

		expect(result).toEqual({ ok: false, reason: 'invalid_metadata' });
	});

	test('distinguishes malformed JSON from an invalid response shape', async () => {
		const result = await fetchNossaWindowPage({
			baseUrl: 'https://bridge.example', resource: 'nossa', dateFrom: '2026-11-29', dateTo: '2026-11-30',
			limit: 100, offset: 0
		}, {
			fetchImpl: async () => new Response('{', { status: 200, headers: { 'content-type': 'application/json' } }),
			wait: async () => {}
		});

		expect(result).toEqual({ ok: false, reason: 'invalid_json' });
	});

	test('stops immediately on unauthorized response', async () => {
		let attempts = 0;
		const result = await fetchNossaWindowPage({
			baseUrl: 'https://bridge.example', resource: 'nossa', dateFrom: '2026-11-29', dateTo: '2026-11-30',
			limit: 100, offset: 0
		}, {
			fetchImpl: async () => { attempts += 1; return new Response(null, { status: 401 }); },
			wait: async () => {}
		});

		expect(result).toEqual({ ok: false, reason: 'unauthorized' });
		expect(attempts).toBe(1);
	});

	test('returns circuit-open immediately so a run cannot retry the recovery probe', async () => {
		let attempts = 0;
		const delays: number[] = [];
		const result = await fetchNossaWindowPage({
			baseUrl: 'https://bridge.example', resource: 'nossa', dateFrom: '2026-11-29', dateTo: '2026-11-30',
			limit: 100, offset: 0
		}, {
			fetchImpl: async () => { attempts += 1; return createNossaCircuitOpenResponse(30); },
			wait: async (milliseconds) => { delays.push(milliseconds); },
			maxAttempts: 3
		});

		expect(result).toEqual({ ok: false, reason: 'circuit_open' });
		expect(attempts).toBe(1);
		expect(delays).toEqual([]);
	});

	test('does not retry when durable admission or completion state is unavailable', async () => {
		let attempts = 0;
		const result = await fetchNossaWindowPage({
			baseUrl: 'https://bridge.example', resource: 'nossa', dateFrom: '2026-11-29', dateTo: '2026-11-30',
			limit: 100, offset: 0
		}, {
			fetchImpl: async () => { attempts += 1; return createNossaRequestGateFailureResponse(); },
			wait: async () => { throw new Error('unexpected_wait'); },
			maxAttempts: 3
		});

		expect(result).toEqual({ ok: false, reason: 'request_gate_unavailable' });
		expect(attempts).toBe(1);
	});

	test('retries transient gateway failures with bounded full jitter within the attempt bound', async () => {
		let attempts = 0;
		const delays: number[] = [];
		const result = await fetchNossaWindowPage({
			baseUrl: 'https://bridge.example', resource: 'nossa', dateFrom: '2026-11-29', dateTo: '2026-11-30',
			limit: 100, offset: 0
		}, {
			fetchImpl: async () => {
				attempts += 1;
				return attempts < 3 ? new Response(null, { status: 502 }) : Response.json(fixture.open);
			},
			wait: async (milliseconds) => { delays.push(milliseconds); },
			maxAttempts: 3,
			retryBaseDelayMs: 100,
			random: () => 0.5
		});

		expect(result.ok).toBe(true);
		expect(attempts).toBe(3);
		expect(delays).toEqual([50, 100]);
	});

	test('caps the exponential jitter ceiling at 30 seconds', async () => {
		let attempts = 0;
		const delays: number[] = [];
		const result = await fetchNossaWindowPage({
			baseUrl: 'https://bridge.example', resource: 'nossa', dateFrom: '2026-11-29', dateTo: '2026-11-30',
			limit: 100, offset: 0
		}, {
			fetchImpl: async () => {
				attempts += 1;
				return attempts < 5 ? new Response(null, { status: 502 }) : Response.json(fixture.open);
			},
			wait: async (milliseconds) => { delays.push(milliseconds); },
			maxAttempts: 5,
			retryBaseDelayMs: 10_000,
			random: () => 0.5
		});

		expect(result.ok).toBe(true);
		expect(attempts).toBe(5);
		expect(delays).toEqual([5_000, 10_000, 15_000, 15_000]);
	});

	test('classifies exhausted timeout failures without exposing transport messages', async () => {
		let attempts = 0;
		const result = await fetchNossaWindowPage({
			baseUrl: 'https://bridge.example', resource: 'nossa', dateFrom: '2026-11-29', dateTo: '2026-11-30',
			limit: 100, offset: 0
		}, {
			fetchImpl: async () => { attempts += 1; throw new DOMException('private timeout detail', 'TimeoutError'); },
			wait: async () => {}, maxAttempts: 2
		});

		expect(result).toEqual({ ok: false, reason: 'transport_timeout' });
		expect(attempts).toBe(2);
	});

	test('classifies exhausted DNS failures without exposing transport messages', async () => {
		let attempts = 0;
		const cause = Object.assign(new Error('private hostname detail'), { code: 'ENOTFOUND' });
		const result = await fetchNossaWindowPage({
			baseUrl: 'https://bridge.example', resource: 'nossa', dateFrom: '2026-11-29', dateTo: '2026-11-30',
			limit: 100, offset: 0
		}, {
			fetchImpl: async () => { attempts += 1; throw new TypeError('private fetch detail', { cause }); },
			wait: async () => {}, maxAttempts: 2
		});

		expect(result).toEqual({ ok: false, reason: 'transport_dns' });
		expect(attempts).toBe(2);
	});

	test('returns 429 to the scheduler without retrying inside the request slot', async () => {
		let requests = 0;
		const result = await fetchNossaWindowPage({
			baseUrl: 'https://bridge.example', resource: 'nossa', dateFrom: '2026-11-29', dateTo: '2026-11-30',
			limit: 100, offset: 0
		}, {
			retryRateLimited: false,
			fetchImpl: async () => {
				requests++;
				return new Response(null, { status: 429, headers: { 'retry-after': '15' } });
			},
			wait: async () => { throw new Error('the scheduler owns this delay'); }
		});
		expect(result).toEqual({ ok: false, reason: 'rate_limited', retryAfterMs: 15000 });
		expect(requests).toBe(1);
	});

	test('honors a valid Retry-After delay', async () => {
		let attempts = 0;
		const delays: number[] = [];
		const result = await fetchNossaWindowPage({
			baseUrl: 'https://bridge.example', resource: 'nossa', dateFrom: '2026-11-29', dateTo: '2026-11-30',
			limit: 100, offset: 0
		}, {
			fetchImpl: async () => {
				attempts += 1;
				return attempts === 1
					? new Response(null, { status: 429, headers: { 'Retry-After': '7' } })
					: Response.json(fixture.open);
			},
			wait: async (milliseconds) => { delays.push(milliseconds); },
			maxAttempts: 2
		});

		expect(result.ok).toBe(true);
		expect(attempts).toBe(2);
		expect(delays).toEqual([7000]);
	});

	test('returns long Retry-After delays so the scheduler can hold the shared request budget', async () => {
		let attempts = 0;
		const result = await fetchNossaWindowPage({
			baseUrl: 'https://bridge.example', resource: 'nossa', dateFrom: '2026-11-29', dateTo: '2026-11-30',
			limit: 100, offset: 0
		}, {
			fetchImpl: async () => {
				attempts += 1;
				return new Response(null, { status: 429, headers: { 'Retry-After': '600' } });
			},
			wait: async () => {},
			maxAttempts: 3
		});

		expect(result).toEqual({ ok: false, reason: 'rate_limited', retryAfterMs: 600_000 });
		expect(attempts).toBe(1);
	});

	test('uses bounded backoff when Retry-After is malformed', async () => {
		let attempts = 0;
		const delays: number[] = [];
		const result = await fetchNossaWindowPage({
			baseUrl: 'https://bridge.example', resource: 'nossa', dateFrom: '2026-11-29', dateTo: '2026-11-30',
			limit: 100, offset: 0
		}, {
			fetchImpl: async () => {
				attempts += 1;
				return attempts === 1
					? new Response(null, { status: 429, headers: { 'Retry-After': '-1' } })
					: new Response(null, { status: 401 });
			},
			wait: async (milliseconds) => { delays.push(milliseconds); },
			maxAttempts: 2,
			retryBaseDelayMs: 50,
			random: () => 0.5
		});

		expect(result).toEqual({ ok: false, reason: 'unauthorized' });
		expect(delays).toEqual([25]);
	});

	test('does not retry early when Retry-After exceeds safe integer seconds', async () => {
		let attempts = 0;
		const result = await fetchNossaWindowPage({
			baseUrl: 'https://bridge.example', resource: 'nossa', dateFrom: '2026-11-29', dateTo: '2026-11-30',
			limit: 100, offset: 0
		}, {
			fetchImpl: async () => {
				attempts += 1;
				return new Response(null, { status: 429, headers: { 'Retry-After': '999999999999999999999999' } });
			},
			wait: async () => {},
			maxAttempts: 3
		});

		expect(result).toEqual({ ok: false, reason: 'rate_limited', retryAfterMs: Number.MAX_SAFE_INTEGER });
		expect(attempts).toBe(1);
	});

	test('does not retry a non-retryable client error', async () => {
		let attempts = 0;
		const result = await fetchNossaWindowPage({
			baseUrl: 'https://bridge.example', resource: 'nossa', dateFrom: '2026-11-29', dateTo: '2026-11-30',
			limit: 100, offset: 0
		}, {
			fetchImpl: async () => { attempts += 1; return new Response(null, { status: 400 }); },
			wait: async () => {}
		});

		expect(result).toEqual({ ok: false, reason: 'upstream_rejected' });
		expect(attempts).toBe(1);
	});

	test('rejects unsafe base URLs before transport', async () => {
		let attempts = 0;
		const result = await fetchNossaWindowPage({
			baseUrl: 'https://user:secret@bridge.example', resource: 'nossa', dateFrom: '2026-11-29', dateTo: '2026-11-30',
			limit: 100, offset: 0
		}, {
			fetchImpl: async () => { attempts += 1; return Response.json(fixture.open); },
			wait: async () => {}
		});

		expect(result).toEqual({ ok: false, reason: 'invalid_config' });
		expect(attempts).toBe(0);
	});
});

test('requests an exact incident without date limits and rejects an unrelated result', async () => {
	const request = { resource: 'nossa_closed' as const, incident: 'INC-TEST', baseUrl: 'https://bridge.example',
		dateFrom: '2026-12-02', dateTo: '2026-12-02', limit: 1000, offset: 0 };
	const result = await fetchNossaWindowPage(request, { fetchImpl: async input => {
		const url = new URL(String(input));
		expect(url.pathname).toBe('/api/metabase-bridge/nossa-closed');
		expect(Object.fromEntries(url.searchParams)).toEqual({ incident: 'INC-TEST', limit: '1000', offset: '0' });
		return Response.json({ ok: true, resource: 'nossa_closed', filters: { incident: 'INC-TEST' },
			generated_at: '2026-12-02', meta: { count: 1, limit: 1000, offset: 0 },
			data: [{ Incident: 'INC-OTHER', Status: 'CLOSED' }] });
	} });
	expect(result).toEqual({ ok: false, reason: 'exact_incident_row_mismatch' });
});

test('keeps a validated parent fallback as child incidents with their parent relation', async () => {
	const parent = 'INC-PARENT';
	const children = ['INC-CHILD-1', 'INC-CHILD-2'];
	const requestedPaths: string[] = [];
	const fallbackResponse = {
		ok: true,
		resource: 'nossa',
		matched_by: 'induk_gamas',
		is_induk: true,
		induk_gamas: parent,
		filters: { incident: parent },
		meta: { count: 2, limit: 100, offset: 0, is_induk: true },
		data: children.map((Incident) => ({
			Incident, Induk_gamas: parent, Status: 'BACKEND',
			Status_Date: '2026-12-07T16:00:00+07:00', Last_Update_Ticket: '2026-12-07T16:00:00+07:00'
		})),
		generated_at: '2026-12-07T16:01:00+07:00'
	};

	for (const resource of ['nossa', 'nossa_closed'] as const) {
		const result = await fetchNossaWindowPage({
			resource, incident: parent, baseUrl: 'https://bridge.example',
			dateFrom: '2026-12-07', dateTo: '2026-12-07', limit: 100, offset: 0
		}, { fetchImpl: async (input) => {
			requestedPaths.push(new URL(String(input)).pathname);
			return Response.json(fallbackResponse);
		} });

		if (!result.ok) throw new Error(`validated_parent_fallback_expected:${result.reason}`);
		expect(result.page.incidentLookupMode).toBe('induk_gamas');
		expect(result.page.requestedResource).toBe(resource);
		expect(result.page.observedResource).toBe('nossa');
		expect(result.page.observations.map((observation) => observation.incident)).toEqual(children);
		const projections = result.page.observations.map((observation) => projectNossaTicketSourceFields(observation.sourceRow));
		expect(projections.map((projection) => projection.ok
			? { incident: projection.incident, gamasIncident: projection.fields.gamasIncident }
			: projection)).toEqual(children.map((incident) => ({ incident, gamasIncident: parent })));
	}
	expect(requestedPaths).toEqual(['/api/metabase-bridge/nossa', '/api/metabase-bridge/nossa-closed']);
});

test('recovery enforces its own decoded body cap and matching echoed time bounds', async () => {
	const request = { baseUrl: 'https://bridge.example', resource: 'nossa' as const, limit: 250, offset: 0,
		dateFrom: '2026-02-01 00:00:00', dateTo: '2026-02-02 00:00:00' };
	const response = { ok: true, resource: 'nossa', generated_at: 'synthetic',
		meta: { count: 0, limit: 250, offset: 0 }, data: [] };
	const fetchPage = (dateTo: string, recoveryBodyLimit: number) => fetchNossaWindowPage(request, {
		recoveryBodyLimit, fetchImpl: async () => Response.json({ ...response,
			filters: { date_from: request.dateFrom, date_to: dateTo } })
	});
	expect((await fetchPage(request.dateTo, 1024)).ok).toBe(true);
	expect(await fetchPage(request.dateTo, 64)).toEqual({ ok: false, reason: 'response_too_large' });
	expect(await fetchPage('2026-02-03 00:00:00', 1024)).toEqual({ ok: false, reason: 'invalid_filters' });
});
