import { expect, test } from 'bun:test';
import type { SQL } from 'bun';
import { createNossaRequestGate, type NossaRequestGateEvent } from './nossa-request-gate';

test('reports gate database time separately from admission wait and upstream response', async () => {
	const leaseToken = '00000000-0000-4000-8000-000000000001';
	const transaction = (async (parts: TemplateStringsArray) => {
		const query = parts.join(' ');
		if (query.includes('FROM public.sync_request_gate WHERE gate_key')) return [{
			authPaused: false, spacingWaitMs: 0, leaseWaitMs: 0, circuitActive: false, leaseExpired: false
		}];
		if (query.includes('RETURNING lease_token AS token')) return [{ token: leaseToken }];
		if (query.includes('SELECT consecutive_failures AS failures')) return [{ failures: 0 }];
		if (query.includes('UPDATE public.sync_request_gate SET')) return [];
		throw new Error('unexpected_fake_gate_query');
	}) as unknown as SQL;
	const database = {
		begin: async <T>(operation: (transaction: SQL) => Promise<T>) => operation(transaction)
	} as unknown as SQL;
	const events: NossaRequestGateEvent[] = [];
	const gate = createNossaRequestGate(database, {
		requestsPerMinute: 60,
		fetchImpl: async () => new Response(null, { status: 200 }),
		wait: async () => undefined,
		onGateEvent: (event) => events.push(event)
	});

	const response = await gate('https://fixture.invalid');

	expect(response.status).toBe(200);
	expect(events).toContainEqual(expect.objectContaining({
		type: 'request_gate_admitted', wait_ms: expect.any(Number), gate_database_ms: expect.any(Number)
	}));
	expect(events).toContainEqual(expect.objectContaining({
		type: 'request_http_finished', http_response_ms: expect.any(Number), status: 200
	}));
	expect(JSON.stringify(events)).not.toMatch(/fixture\.invalid|incident|authorization|payload|token/i);
});
