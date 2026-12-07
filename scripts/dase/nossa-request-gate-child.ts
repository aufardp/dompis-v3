import { SQL } from 'bun';
import { getVerifiedTestDatabaseUrl } from '../../packages/db/src/test-database-guard';
import { createNossaRequestGate } from '../../apps/worker/src/nossa-request-gate';

const database = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME), { max: 1 });
const mode = Bun.env.DOMPIS_REQUEST_GATE_CHILD_MODE;

try {
	await database`SET ROLE dompis_worker`;
	const gate = createNossaRequestGate(database, {
		requestsPerMinute: 20,
		fetchImpl: async () => {
			console.log('SYNTHETIC_FETCH_STARTED');
			if (mode === 'hold') return new Promise<Response>(() => {});
			return new Response(null, { status: 200 });
		}
	});
	const response = await gate('https://synthetic.invalid');
	if (response.status !== 200) throw new Error('child_gate_not_admitted');
	console.log('SYNTHETIC_FETCH_COMPLETED');
} finally {
	await database`RESET ROLE`;
	await database.close();
}
