import { SQL } from 'bun';
import { expect, test } from 'bun:test';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { fetchNossaWindowPage } from './nossa-client';
import { createNossaRequestGate } from './nossa-request-gate';

const databaseUrl = getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME);

async function readStreamText(stream: ReadableStream<Uint8Array>): Promise<string> {
	const reader = stream.getReader();
	const chunks: Uint8Array[] = [];
	let totalLength = 0;
	try {
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			chunks.push(value);
			totalLength += value.byteLength;
		}
	} finally {
		reader.releaseLock();
	}
	const combined = new Uint8Array(totalLength);
	let offset = 0;
	for (const chunk of chunks) {
		combined.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return new TextDecoder().decode(combined);
}

async function connectAsWorker() {
	const database = new SQL(databaseUrl, { max: 1 });
	await database`SET ROLE dompis_worker`;
	return database;
}

async function resetGate() {
	const database = new SQL(databaseUrl, { max: 1 });
	try {
		await database`UPDATE public.sync_request_gate SET next_allowed_at='-infinity'::timestamptz,
			lease_token=NULL, lease_until=NULL, auth_paused=false, consecutive_failures=0,
			circuit_until=NULL, updated_at=clock_timestamp() WHERE gate_key='nossa'`;
	} finally {
		await database.close();
	}
}

test('serializes physical requests across two worker database sessions', async () => {
	await resetGate();
	const firstDb = await connectAsWorker();
	const secondDb = await connectAsWorker();
	let active = 0;
	let maximumActive = 0;
	let requests = 0;
	const rawFetch = async () => {
		requests += 1;
		active += 1;
		maximumActive = Math.max(maximumActive, active);
		await new Promise((resolve) => setTimeout(resolve, 80));
		active -= 1;
		return new Response(null, { status: 200 });
	};
	const options = { requestsPerMinute: 60_000, leaseMs: 16_000, fetchImpl: rawFetch };
	try {
		const first = createNossaRequestGate(firstDb, options);
		const second = createNossaRequestGate(secondDb, options);
		const results = await Promise.all([first('https://fixture.invalid'), second('https://fixture.invalid')]);
		expect(results.map((response) => response.status)).toEqual([200, 200]);
		expect(requests).toBe(2);
		expect(maximumActive).toBe(1);
	} finally {
		await firstDb`RESET ROLE`;
		await secondDb`RESET ROLE`;
		await firstDb.close();
		await secondDb.close();
		await resetGate();
	}
});

test('admits every request in a concurrent multi-session burst without starvation', async () => {
	await resetGate();
	const databases = await Promise.all(Array.from({ length: 4 }, () => connectAsWorker()));
	const requestsBySession = Array.from({ length: databases.length }, () => 0);
	let active = 0;
	let maximumActive = 0;
	try {
		const gates = databases.map((database, index) => createNossaRequestGate(database, {
			requestsPerMinute: 60_000,
			fetchImpl: async () => {
				requestsBySession[index] = (requestsBySession[index] ?? 0) + 1;
				active += 1;
				maximumActive = Math.max(maximumActive, active);
				await new Promise((resolve) => setTimeout(resolve, 10));
				active -= 1;
				return new Response(null, { status: 200 });
			}
		}));
		const results = await Promise.all(gates.flatMap((gate) => Array.from({ length: 3 }, () => gate('https://fixture.invalid'))));
		expect(results.map((response) => response.status)).toEqual(Array.from({ length: 12 }, () => 200));
		expect(requestsBySession).toEqual([3, 3, 3, 3]);
		expect(maximumActive).toBe(1);
	} finally {
		for (const database of databases) await database`RESET ROLE`;
		await Promise.all(databases.map((database) => database.close()));
		await resetGate();
	}
}, 30_000);

test('enforces the configured 20-per-minute spacing across worker sessions', async () => {
	await resetGate();
	const firstDb = await connectAsWorker();
	const secondDb = await connectAsWorker();
	const requestTimes: number[] = [];
	const first = createNossaRequestGate(firstDb, {
		requestsPerMinute: 20,
		fetchImpl: async () => {
			requestTimes.push(Date.now());
			return new Response(null, { status: 200 });
		}
	});
	const second = createNossaRequestGate(secondDb, {
		requestsPerMinute: 20,
		fetchImpl: async () => {
			requestTimes.push(Date.now());
			return new Response(null, { status: 200 });
		}
	});
	try {
		await first('https://fixture.invalid');
		await second('https://fixture.invalid');
		expect(requestTimes).toHaveLength(2);
		expect(requestTimes[1]! - requestTimes[0]!).toBeGreaterThanOrEqual(2_900);
	} finally {
		await firstDb`RESET ROLE`;
		await secondDb`RESET ROLE`;
		await firstDb.close();
		await secondDb.close();
		await resetGate();
	}
});

test('shares 20 requests per minute across four sessions without starving a session', async () => {
	await resetGate();
	const databases = await Promise.all(Array.from({ length: 4 }, () => connectAsWorker()));
	const requestsBySession = Array.from({ length: databases.length }, () => 0);
	const requestTimes: number[] = [];
	let active = 0;
	let maximumActive = 0;
	try {
		const gates = databases.map((database, index) => createNossaRequestGate(database, {
			requestsPerMinute: 20,
			fetchImpl: async () => {
				requestsBySession[index] = (requestsBySession[index] ?? 0) + 1;
				requestTimes.push(Date.now());
				active += 1;
				maximumActive = Math.max(maximumActive, active);
				await new Promise((resolve) => setTimeout(resolve, 10));
				active -= 1;
				return new Response(null, { status: 200 });
			}
		}));
		const results = await Promise.all(gates.flatMap((gate) => Array.from({ length: 5 }, () => gate('https://fixture.invalid'))));
		const requestGaps = requestTimes.slice(1).map((time, index) => time - requestTimes[index]!);
		expect(results.map((response) => response.status)).toEqual(Array.from({ length: 20 }, () => 200));
		expect(requestsBySession).toEqual([5, 5, 5, 5]);
		expect(Math.min(...requestGaps)).toBeGreaterThanOrEqual(2_900);
		expect(maximumActive).toBe(1);
	} finally {
		for (const database of databases) await database`RESET ROLE`;
		await Promise.all(databases.map((database) => database.close()));
		await resetGate();
	}
}, 90_000);

test('does not reserve or send an API request after the caller has aborted', async () => {
	await resetGate();
	const database = await connectAsWorker();
	let requests = 0;
	const controller = new AbortController();
	controller.abort(new Error('fixture_abort'));
	try {
		const gate = createNossaRequestGate(database, {
			requestsPerMinute: 60_000,
			fetchImpl: async () => {
				requests += 1;
				return new Response(null, { status: 200 });
			}
		});
		await expect(gate('https://fixture.invalid', { signal: controller.signal })).rejects.toThrow('fixture_abort');
		expect(requests).toBe(0);
		const [state] = await database`SELECT lease_token IS NULL AS lease_clear,
			next_allowed_at='-infinity'::timestamptz AS reservation_not_consumed
			FROM public.sync_request_gate WHERE gate_key='nossa'`;
		expect(state).toEqual({ lease_clear: true, reservation_not_consumed: true });
	} finally {
		await database`RESET ROLE`;
		await database.close();
		await resetGate();
	}
});

test('emits sanitized admission timing and Retry-After telemetry', async () => {
	await resetGate();
	const database = await connectAsWorker();
	const events: unknown[] = [];
	try {
		const gate = createNossaRequestGate(database, {
			requestsPerMinute: 60_000,
			fetchImpl: async () => new Response(null, { status: 429, headers: { 'retry-after': '1' } }),
			onGateEvent: (event) => events.push(event)
		});
		const response = await gate('https://fixture.invalid');
		expect(response.status).toBe(429);
		expect(events).toEqual([
			expect.objectContaining({ type: 'request_gate_admitted', wait_ms: expect.any(Number), gate_database_ms: expect.any(Number) }),
			expect.objectContaining({ type: 'request_http_finished', http_response_ms: expect.any(Number), status: 429 }),
			{ type: 'request_gate_retry_after', retry_after_seconds: 1 }
		]);
		expect(JSON.stringify(events)).not.toMatch(/fixture\.invalid|incident|authorization|payload/i);
	} finally {
		await database`RESET ROLE`;
		await database.close();
		await resetGate();
	}
});

test('allows expired-lease takeover and ignores stale completion from the prior token', async () => {
	await resetGate();
	const firstDb = await connectAsWorker();
	const secondDb = await connectAsWorker();
	const adminDb = new SQL(databaseUrl, { max: 1 });
	let releaseFirst: ((response: Response) => void) | undefined;
	let markFirstStarted: (() => void) | undefined;
	const firstStarted = new Promise<void>((resolve) => { markFirstStarted = resolve; });
	try {
		const first = createNossaRequestGate(firstDb, {
			requestsPerMinute: 60_000,
			fetchImpl: async () => new Promise<Response>((resolve) => {
				releaseFirst = resolve;
				markFirstStarted?.();
			})
		});
		const firstResult = first('https://fixture.invalid');
		await firstStarted;
		await adminDb`UPDATE public.sync_request_gate SET lease_until=clock_timestamp() - interval '1 millisecond' WHERE gate_key='nossa'`;
		const second = createNossaRequestGate(secondDb, {
			requestsPerMinute: 60_000,
			fetchImpl: async () => new Response(null, { status: 200 })
		});
		expect((await second('https://fixture.invalid')).status).toBe(200);
		releaseFirst?.(new Response(null, { status: 502 }));
		expect((await firstResult).status).toBe(502);
		const [state] = await adminDb`SELECT consecutive_failures AS failures, lease_token IS NULL AS lease_clear
			FROM public.sync_request_gate WHERE gate_key='nossa'`;
		expect(state).toEqual({ failures: 0, lease_clear: true });
	} finally {
		releaseFirst?.(new Response(null, { status: 200 }));
		await firstDb`RESET ROLE`;
		await secondDb`RESET ROLE`;
		await firstDb.close();
		await secondDb.close();
		await adminDb.close();
		await resetGate();
	}
});

test('waits while a lease is live and admits after the lease expires', async () => {
	await resetGate();
	const workerDatabase = await connectAsWorker();
	const adminDatabase = new SQL(databaseUrl, { max: 1 });
	let physicalRequests = 0;
	const events: unknown[] = [];
	try {
		await adminDatabase`UPDATE public.sync_request_gate SET lease_token=gen_random_uuid(),
			lease_until=clock_timestamp() + interval '300 milliseconds', next_allowed_at='-infinity'::timestamptz
			WHERE gate_key='nossa'`;
		const gate = createNossaRequestGate(workerDatabase, {
			requestsPerMinute: 60_000,
			onGateEvent: (event) => events.push(event),
			fetchImpl: async () => {
				physicalRequests += 1;
				return new Response(null, { status: 200 });
			}
		});
		const startedAt = Date.now();
		const request = gate('https://fixture.invalid');
		await new Promise((resolve) => setTimeout(resolve, 150));
		expect(physicalRequests).toBe(0);
		expect((await request).status).toBe(200);
		expect(Date.now() - startedAt).toBeGreaterThanOrEqual(250);
		expect(physicalRequests).toBe(1);
		expect(events).toContainEqual({ type: 'request_gate_lease_expired' });
	} finally {
		await workerDatabase`RESET ROLE`;
		await workerDatabase.close();
		await adminDatabase.close();
		await resetGate();
	}
});

test('a new process takes over after the crashed holder lease expires', async () => {
	await resetGate();
	const adminDatabase = new SQL(databaseUrl, { max: 1 });
	const childScript = new URL('../../../scripts/dase/nossa-request-gate-child.ts', import.meta.url).pathname;
	const childEnvironment = {
		PATH: Bun.env.PATH ?? '',
		DATABASE_URL: databaseUrl,
		DOMPIS_TEST_DATABASE_NAME: Bun.env.DOMPIS_TEST_DATABASE_NAME ?? '',
		DOMPIS_REQUEST_GATE_CHILD_MODE: 'hold'
	};
	let holder: Bun.Subprocess | undefined;
	let successor: Bun.Subprocess | undefined;
	try {
		holder = Bun.spawn({ cmd: [process.execPath, childScript], env: childEnvironment, stdout: 'pipe', stderr: 'pipe' });
		const leaseDeadline = Date.now() + 10_000;
		let leaseCreated = false;
		while (Date.now() < leaseDeadline) {
			const [state] = await adminDatabase`SELECT lease_token IS NOT NULL AS active,
				lease_until > clock_timestamp() AS not_expired FROM public.sync_request_gate WHERE gate_key='nossa'`;
			if (state.active && state.not_expired) {
				leaseCreated = true;
				break;
			}
			await new Promise((resolve) => setTimeout(resolve, 50));
		}
		expect(leaseCreated).toBe(true);
		const killedAt = Date.now();
		holder.kill('SIGKILL');
		await holder.exited;
		const holderStdoutStream = holder.stdout;
		const holderStderrStream = holder.stderr;
		if (!(holderStdoutStream instanceof ReadableStream) || !(holderStderrStream instanceof ReadableStream)) {
			throw new Error('request_gate_child_output_unavailable');
		}
		const [holderStdout] = await Promise.all([readStreamText(holderStdoutStream), readStreamText(holderStderrStream)]);
		expect(holderStdout).toContain('SYNTHETIC_FETCH_STARTED');

		successor = Bun.spawn({ cmd: [process.execPath, childScript],
			env: { ...childEnvironment, DOMPIS_REQUEST_GATE_CHILD_MODE: 'complete' }, stdout: 'pipe', stderr: 'pipe' });
		const successorStdoutStream = successor.stdout;
		const successorStderrStream = successor.stderr;
		if (!(successorStdoutStream instanceof ReadableStream) || !(successorStderrStream instanceof ReadableStream)) {
			throw new Error('request_gate_child_output_unavailable');
		}
		const [successorStdout, successorStderr, exitCode] = await Promise.all([
			readStreamText(successorStdoutStream), readStreamText(successorStderrStream), successor.exited
		]);
		expect(exitCode).toBe(0);
		expect(successorStderr).toBe('');
		expect(successorStdout).toContain('SYNTHETIC_FETCH_COMPLETED');
		expect(Date.now() - killedAt).toBeGreaterThanOrEqual(29_000);
		const [state] = await adminDatabase`SELECT lease_token IS NULL AS lease_clear,
			consecutive_failures AS failures FROM public.sync_request_gate WHERE gate_key='nossa'`;
		expect(state).toEqual({ lease_clear: true, failures: 0 });
	} finally {
		if (holder && holder.exitCode === null) holder.kill('SIGKILL');
		if (successor && successor.exitCode === null) successor.kill('SIGKILL');
		await adminDatabase.close();
		await resetGate();
	}
}, 45_000);

test('fails closed without transport when the PostgreSQL server is unreachable before admission', async () => {
	const unavailableUrl = new URL(databaseUrl);
	unavailableUrl.hostname = '127.0.0.1';
	unavailableUrl.port = '1';
	unavailableUrl.searchParams.delete('host');
	const database = new SQL(unavailableUrl.toString(), { max: 1, connectionTimeout: 1 });
	const phases: string[] = [];
	let physicalRequests = 0;
	try {
		const gate = createNossaRequestGate(database, {
			requestsPerMinute: 20,
			fetchImpl: async () => { physicalRequests += 1; return new Response(null, { status: 200 }); },
			onGateError: (phase) => phases.push(phase)
		});
		const result = await fetchNossaWindowPage({
			baseUrl: 'https://bridge.example', resource: 'nossa', dateFrom: '2026-12-01', dateTo: '2026-12-02', limit: 100, offset: 0
		}, { fetchImpl: gate, maxAttempts: 3, wait: async () => { throw new Error('unexpected_retry'); } });
		expect(result).toEqual({ ok: false, reason: 'request_gate_unavailable' });
		expect(physicalRequests).toBe(0);
		expect(phases).toEqual(['admission']);
	} finally {
		await database.close();
	}
});

test('does not retry a physical GET if completion storage becomes unavailable', async () => {
	await resetGate();
	const database = await connectAsWorker();
	const adminDatabase = new SQL(databaseUrl, { max: 1 });
	const phases: string[] = [];
	let physicalRequests = 0;
	try {
		const gate = createNossaRequestGate(database, {
			requestsPerMinute: 20,
			fetchImpl: async () => {
				physicalRequests += 1;
				await database.close();
				return Response.json({ ok: true, resource: 'nossa', filters: [], generated_at: 'synthetic',
					meta: { count: 0, limit: 100, offset: 0 }, data: [] });
			},
			onGateError: (phase) => phases.push(phase)
		});
		const result = await fetchNossaWindowPage({
			baseUrl: 'https://bridge.example', resource: 'nossa', dateFrom: '2026-12-01', dateTo: '2026-12-02', limit: 100, offset: 0
		}, { fetchImpl: gate, maxAttempts: 3, wait: async () => { throw new Error('unexpected_retry'); } });
		expect(result).toEqual({ ok: false, reason: 'request_gate_unavailable' });
		expect(physicalRequests).toBe(1);
		expect(phases).toEqual(['completion']);
	} finally {
		await database.close();
		await adminDatabase`UPDATE public.sync_request_gate SET next_allowed_at='-infinity'::timestamptz,
			lease_token=NULL, lease_until=NULL, auth_paused=false, consecutive_failures=0,
			circuit_until=NULL, updated_at=clock_timestamp() WHERE gate_key='nossa'`;
		await adminDatabase.close();
	}
});

test('persists a 401 pause for all worker sessions until operator reset', async () => {
	await resetGate();
	const firstDb = await connectAsWorker();
	const secondDb = await connectAsWorker();
	const operatorDb = new SQL(databaseUrl, { max: 1 });
	let requests = 0;
	const events: unknown[] = [];
	try {
		const first = createNossaRequestGate(firstDb, { requestsPerMinute: 60_000, fetchImpl: async () => {
			requests += 1;
			return new Response(null, { status: 401 });
		}, onGateEvent: (event) => events.push(event) });
		const second = createNossaRequestGate(secondDb, { requestsPerMinute: 60_000, fetchImpl: async () => {
			requests += 1;
			return new Response(null, { status: 200 });
		} });
		expect((await first('https://fixture.invalid')).status).toBe(401);
		expect((await second('https://fixture.invalid')).status).toBe(401);
		expect(second.isAuthPaused()).toBe(true);
		expect(requests).toBe(1);
		expect(events).toContainEqual({ type: 'request_gate_auth_paused' });
		const resetRows = await operatorDb.begin((transaction) => transaction`UPDATE public.sync_request_gate
			SET auth_paused=false, consecutive_failures=0, circuit_until=NULL,
				lease_token=NULL, lease_until=NULL, next_allowed_at=clock_timestamp(), updated_at=clock_timestamp()
			WHERE gate_key='nossa' RETURNING gate_key`);
		expect(resetRows).toEqual([{ gate_key: 'nossa' }]);
		const restartedWorker = createNossaRequestGate(secondDb, {
			requestsPerMinute: 60_000,
			fetchImpl: async () => {
				requests += 1;
				return new Response(null, { status: 200 });
			}
		});
		expect((await restartedWorker('https://fixture.invalid')).status).toBe(200);
		expect(restartedWorker.isAuthPaused()).toBe(false);
		expect(requests).toBe(2);
	} finally {
		await firstDb`RESET ROLE`;
		await secondDb`RESET ROLE`;
		await firstDb.close();
		await secondDb.close();
		await operatorDb.close();
		await resetGate();
	}
});

test('shares the three-failure circuit and respects durable Retry-After', async () => {
	await resetGate();
	const database = await connectAsWorker();
	let requests = 0;
	const events: unknown[] = [];
	try {
		const gate = createNossaRequestGate(database, {
			requestsPerMinute: 60_000,
			onGateEvent: (event) => events.push(event),
			fetchImpl: async () => {
				requests += 1;
				return new Response(null, { status: 502 });
			}
		});
		await gate('https://fixture.invalid');
		await gate('https://fixture.invalid');
		await gate('https://fixture.invalid');
		const blocked = await gate('https://fixture.invalid');
		expect(blocked.status).toBe(503);
		expect(requests).toBe(3);
		expect(events).toContainEqual({ type: 'request_gate_circuit_open', retry_after_seconds: 30 });
		const [circuit] = await database`SELECT consecutive_failures AS failures,
			circuit_until > clock_timestamp() AS is_open FROM public.sync_request_gate WHERE gate_key='nossa'`;
		expect(circuit).toEqual({ failures: 3, is_open: true });

		await resetGate();
		const retryGate = createNossaRequestGate(database, {
			requestsPerMinute: 60_000,
			fetchImpl: async () => new Response(null, { status: 429, headers: { 'retry-after': '5' } })
		});
		await retryGate('https://fixture.invalid');
		const [retry] = await database`SELECT
			EXTRACT(EPOCH FROM (next_allowed_at - clock_timestamp())) > 4 AS cooldown_persisted,
			lease_token IS NULL AS lease_released FROM public.sync_request_gate WHERE gate_key='nossa'`;
		expect(retry).toEqual({ cooldown_persisted: true, lease_released: true });
	} finally {
		await database`RESET ROLE`;
		await database.close();
		await resetGate();
	}
});

test('admits only one shared recovery probe and reopens after that probe fails', async () => {
	await resetGate();
	const firstDb = await connectAsWorker();
	const secondDb = await connectAsWorker();
	let initialFailures = 0;
	let recoveryRequests = 0;
	let releaseProbe: ((response: Response) => void) | undefined;
	let signalProbeStarted: (() => void) | undefined;
	let signalSecondWaiting: (() => void) | undefined;
	const probeStarted = new Promise<void>((resolve) => { signalProbeStarted = resolve; });
	const secondWaiting = new Promise<void>((resolve) => { signalSecondWaiting = resolve; });
	try {
		const failingGate = createNossaRequestGate(firstDb, {
			requestsPerMinute: 60_000,
			circuitCooldownMs: 2_000,
			fetchImpl: async () => {
				initialFailures += 1;
				return new Response(null, { status: 502 });
			}
		});
		await failingGate('https://fixture.invalid');
		await failingGate('https://fixture.invalid');
		await failingGate('https://fixture.invalid');
		await new Promise((resolve) => setTimeout(resolve, 2_050));

		const probeGate = createNossaRequestGate(firstDb, {
			requestsPerMinute: 60_000,
			circuitCooldownMs: 2_000,
			fetchImpl: async () => new Promise<Response>((resolve) => {
				recoveryRequests += 1;
				releaseProbe = resolve;
				signalProbeStarted?.();
			})
		});
		const recoveryResult = probeGate('https://fixture.invalid');
		await probeStarted;
		const contenderGate = createNossaRequestGate(secondDb, {
			requestsPerMinute: 60_000,
			circuitCooldownMs: 2_000,
			fetchImpl: async () => {
				recoveryRequests += 1;
				return new Response(null, { status: 200 });
			},
			wait: async (milliseconds) => {
				signalSecondWaiting?.();
				await new Promise((resolve) => setTimeout(resolve, milliseconds));
			}
		});
		const contenderResult = contenderGate('https://fixture.invalid');
		await secondWaiting;
		releaseProbe?.(new Response(null, { status: 502 }));
		expect((await recoveryResult).status).toBe(502);
		expect((await contenderResult).status).toBe(503);
		expect(initialFailures).toBe(3);
		expect(recoveryRequests).toBe(1);
		const [state] = await firstDb`SELECT consecutive_failures AS failures,
			circuit_until > clock_timestamp() AS circuit_open, lease_token IS NULL AS lease_clear
			FROM public.sync_request_gate WHERE gate_key='nossa'`;
		expect(state).toEqual({ failures: 3, circuit_open: true, lease_clear: true });
	} finally {
		releaseProbe?.(new Response(null, { status: 200 }));
		await firstDb`RESET ROLE`;
		await secondDb`RESET ROLE`;
		await firstDb.close();
		await secondDb.close();
		await resetGate();
	}
});

test('caps managed spacing at 40, defers background, and shares a 429 cooldown without a header', async () => {
	await resetGate();
	const admin = new SQL(databaseUrl, { max: 1 });
	const worker = await connectAsWorker();
	let requests = 0;
	try {
		await admin`UPDATE sync_control SET polling_enabled=true, requests_per_minute=50 WHERE singleton`;
		const gate = createNossaRequestGate(worker, {
			requestsPerMinute: 50, managedControl: true,
			fetchImpl: async () => new Response(null, { status: ++requests === 1 ? 200 : 429 })
		});
		const url = 'https://fixture.invalid';
		expect((await gate(url)).status).toBe(200);
		const [reservation] = await admin`SELECT extract(epoch FROM next_allowed_at - updated_at)::float8 AS seconds
			FROM sync_request_gate WHERE gate_key='nossa'`;
		// Completion updates updated_at, so the remaining spacing can only decrease.
		expect(reservation.seconds).toBeGreaterThan(1.2);
		expect((await gate.tryBackground(url, undefined, () => true)).status).toBe(503);
		expect(requests).toBe(1);
		expect((await gate(url)).status).toBe(429);
		const [cooldown] = await admin`SELECT next_allowed_at >= clock_timestamp() + interval '55 seconds' AS active
			FROM sync_request_gate WHERE gate_key='nossa'`;
		expect(cooldown.active).toBe(true);
		expect((await gate(url)).status).toBe(429);
		expect((await gate.tryBackground(url, undefined, () => true)).status).toBe(503);
		expect(requests).toBe(2);
	} finally {
		await admin`UPDATE sync_control SET polling_enabled=false, requests_per_minute=20 WHERE singleton`;
		await admin.close();
		await worker.close();
		await resetGate();
	}
}, 10_000);
