import { expect, test } from 'bun:test';
import { evaluateNossaWorkerReadiness } from './nossa-worker-startup';

test('classifies a readiness query failure as database unavailable', async () => {
	const result = await evaluateNossaWorkerReadiness(async () => {
		throw Object.assign(new Error('connection failed'), { code: 'ECONNREFUSED' });
	});
	expect(result).toEqual({ ok: false, reason: 'worker_database_unavailable', errorCode: 'ECONNREFUSED' });
});

test('omits malformed database error codes from startup diagnostics', async () => {
	const result = await evaluateNossaWorkerReadiness(async () => {
		throw Object.assign(new Error('connection failed'), { code: 'password=secret' });
	});
	expect(result).toEqual({ ok: false, reason: 'worker_database_unavailable' });
});

test('preserves an unsafe role result from the readiness query', async () => {
	const result = await evaluateNossaWorkerReadiness(async () => ({ ok: false, reason: 'worker_database_role_unsafe' }));
	expect(result).toEqual({ ok: false, reason: 'worker_database_role_unsafe' });
});
