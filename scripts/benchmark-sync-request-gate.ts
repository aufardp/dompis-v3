import { SQL } from 'bun';
import { getVerifiedTestDatabaseUrl } from '../packages/db/src/test-database-guard';
import { createRateLimitedFetch } from '../apps/worker/src/nossa-poll-scheduler';
import { createNossaRequestGate } from '../apps/worker/src/nossa-request-gate';

const databaseUrl = getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME);
const sampleCount = 50;
const syntheticFetch = async () => new Response(null, { status: 204 });
const wait = async () => {};

function percentile(samples: number[], fraction: number): number {
	const sorted = [...samples].sort((left, right) => left - right);
	return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] ?? 0;
}

async function measure(label: string, fetchImpl: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>) {
	const samples: number[] = [];
	for (let index = 0; index < sampleCount + 5; index += 1) {
		const startedAt = performance.now();
		await fetchImpl('https://synthetic.invalid');
		const elapsed = performance.now() - startedAt;
		if (index >= 5) samples.push(elapsed);
	}
	return { label, samples: samples.length, p50Ms: percentile(samples, 0.5), p95Ms: percentile(samples, 0.95), p99Ms: percentile(samples, 0.99) };
}

const database = new SQL(databaseUrl, { max: 1 });
try {
	await database`UPDATE public.sync_request_gate SET next_allowed_at='-infinity'::timestamptz,
		lease_token=NULL, lease_until=NULL, auth_paused=false, consecutive_failures=0,
		circuit_until=NULL, updated_at=clock_timestamp() WHERE gate_key='nossa'`;
	await database`SET ROLE dompis_worker`;
	const durableGate = createNossaRequestGate(database, {
		requestsPerMinute: 60_000,
		fetchImpl: syntheticFetch,
		wait
	});
	const localGate = createRateLimitedFetch(60_000, syntheticFetch, wait, Date.now);
	const results = [
		await measure('postgresql_admission_plus_completion', durableGate),
		await measure('process_local_limiter_baseline', localGate)
	];
	console.log(JSON.stringify({ environment: 'named_disposable_postgresql', concurrency: 1, requestsPerMinuteConfigured: 60_000,
		physicalProviderRequests: 0, results }, null, 2));
} finally {
	await database`RESET ROLE`;
	await database`UPDATE public.sync_request_gate SET next_allowed_at='-infinity'::timestamptz,
		lease_token=NULL, lease_until=NULL, auth_paused=false, consecutive_failures=0,
		circuit_until=NULL, updated_at=clock_timestamp() WHERE gate_key='nossa'`;
	await database.close();
}
