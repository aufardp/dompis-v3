import { SQL } from 'bun';
import { expect, test } from 'bun:test';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { checkNossaWorkerDatabaseReadiness } from './nossa-worker-database-readiness';

test('accepts the provisioned non-superuser role with shared request-gate access', async () => {
	const database = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME), { max: 1 });
	try {
		await database`SET ROLE dompis_worker`;
		expect(await checkNossaWorkerDatabaseReadiness(database)).toEqual({ ok: true });
		const [gate] = await database`SELECT count(*)::integer AS row_count,
			bool_and(gate_key='nossa' AND next_allowed_at='-infinity'::timestamptz AND NOT auth_paused
				AND consecutive_failures=0 AND lease_token IS NULL AND lease_until IS NULL) AS seeded_cleanly
			FROM public.sync_request_gate`;
		expect(gate).toEqual({ row_count: 1, seeded_cleanly: true });
		const [privileges] = await database`SELECT
			has_table_privilege(current_user,'public.sync_request_gate','SELECT') AS can_select,
			has_table_privilege(current_user,'public.sync_request_gate','INSERT') AS can_insert,
			has_table_privilege(current_user,'public.sync_request_gate','DELETE') AS can_delete,
			has_column_privilege(current_user,'public.sync_request_gate','lease_token','UPDATE') AS can_update_lease`;
		expect(privileges).toEqual({ can_select: true, can_insert: false, can_delete: false, can_update_lease: true });
	} finally {
		await database`RESET ROLE`;
		await database.close();
	}
});
