import { SQL } from 'bun';
import { expect, test } from 'bun:test';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { reviewOldIncident, reviewWeek, type ReviewRequest } from './nossa-review';
import type { NossaSyncCycleResult } from './nossa-sync-cycle';

test('resumes a dense weekly slice and checks an old incident in both streams after a miss', async () => {
	const db = new SQL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, Bun.env.DOMPIS_TEST_DATABASE_NAME), { max: 1 });
	const calls: ReviewRequest[] = [];
	const empty: NossaSyncCycleResult = { scanState: 'observed_end', pagesFetched: 1, projected: 0, rejected: 0,
		observations: [], checkpointEligible: false, coverageProven: false };
	const run = async (request: ReviewRequest) => { calls.push(request); return empty; };
	try {
		await db`CREATE TEMP TABLE nossa_review_fixture(stream text primary key, state jsonb default '{}')`;
		await db`INSERT INTO nossa_review_fixture(stream) VALUES ('nossa_week_review'),('nossa_incident_review')`;
		await db`CREATE VIEW public.nossa_review_positions AS SELECT * FROM public.sync_checkpoints WHERE stream IN ('nossa_week_review','nossa_incident_review') WITH LOCAL CHECK OPTION`;
		await db`INSERT INTO public.sync_checkpoints(stream) SELECT stream FROM nossa_review_fixture`;
		await db`INSERT INTO tickets(incident,status,lifecycle,data_origin,migrated_at,operational_bucket,kpi_seg,rule_version) VALUES ('TEST-REVIEW','BACKEND','open','legacy',now(),'unknown','unknown','test')`;
		const now = Date.UTC(2026, 11, 2);
		await reviewWeek(db, now, async (request) => { calls.push(request); return { ...empty, scanState: 'failed', failureReason: 'review_page_budget' }; });
		await reviewWeek(db, now + 60000, run);
		await reviewWeek(db, now + 120000, run);
		expect(calls[0]?.dateFrom).toBe(calls[1]?.dateFrom);
		expect(calls[0]?.dateTo).not.toBe(calls[1]?.dateTo);
		expect(calls[2]).toMatchObject({ resource: 'nossa_closed', dateTo: calls[1]?.dateTo });
		await reviewOldIncident(db, now, run);
		expect(calls.slice(3).map(r => [r.resource, r.incident])).toEqual([['nossa','TEST-REVIEW'],['nossa_closed','TEST-REVIEW']]);
		await reviewOldIncident(db, now, run);
		expect(calls.length).toBe(5);
		expect((await db`SELECT lifecycle FROM tickets WHERE incident='TEST-REVIEW'`)[0].lifecycle).toBe('open');
	} finally {
		await db`DELETE FROM tickets WHERE incident='TEST-REVIEW'`;
		await db`DELETE FROM sync_checkpoints WHERE stream IN ('nossa_week_review','nossa_incident_review')`;
		await db`DROP VIEW IF EXISTS public.nossa_review_positions`;
		await db.close();
	}
});
