import { expect, test } from 'bun:test';
import { SQL } from 'bun';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/bun-sql';
import { hasRequiredApiSchema } from './index';
import { getVerifiedTestDatabaseUrl } from './test-database-guard';

test('detects pending schema migration and missing API grant', async () => {
	const client = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME));
	const db = drizzle({ client });
	const rollback = new Error('rollback_schema_fixture');
	try {
		await db.transaction(async tx => {
			await tx.execute(sql`SET LOCAL lock_timeout = '1s'`);
			await tx.execute(sql`GRANT USAGE ON SCHEMA public TO dompis_api`);
			await tx.execute(sql`GRANT SELECT ON public.nossa_cnop_ticket_facts, public.nossa_recovery_retries TO dompis_api`);
			await tx.execute(sql`SET LOCAL ROLE dompis_api`);
			expect(await hasRequiredApiSchema(tx)).toBe(true);
			await tx.execute(sql`RESET ROLE`);

			await tx.execute(sql`REVOKE SELECT ON public.nossa_recovery_retries FROM dompis_api`);
			await tx.execute(sql`SET LOCAL ROLE dompis_api`);
			expect(await hasRequiredApiSchema(tx)).toBe(false);
			await tx.execute(sql`RESET ROLE`);
			await tx.execute(sql`GRANT SELECT ON public.nossa_recovery_retries TO dompis_api`);

			await tx.execute(sql`ALTER VIEW public.nossa_cnop_ticket_facts RENAME TO cnop_view_readiness_fixture`);
			await tx.execute(sql`SET LOCAL ROLE dompis_api`);
			expect(await hasRequiredApiSchema(tx)).toBe(false);
			throw rollback;
		});
	} catch (error) {
		if (error !== rollback) throw error;
	} finally {
		await client.close();
	}
});
