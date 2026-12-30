import { expect, test } from 'bun:test';
import { SQL } from 'bun';
import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { ticketComplianceLabelSql } from '../../../packages/db/src/ticket-compliance';
import { database, schema } from '@dompis/db';
import { projectNossaTicketSourceFields } from '@dompis/contracts';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { hashSessionToken } from './auth';
import { createPengawalanRoutes } from './pengawalan';
import { createTicketRoutes } from './tickets';

const testName = Bun.env.DOMPIS_TEST_DATABASE_NAME;
getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, testName);
const fixtureUrl = getVerifiedTestDatabaseUrl(Bun.env.MIGRATION_DATABASE_URL, testName);
if (new URL(fixtureUrl).host !== new URL(Bun.env.DATABASE_URL!).host) throw new Error('test_database_hosts_differ');

test('admin can publish and archive a CNOP topic through the runtime API role', async () => {
	const fixture = new SQL(fixtureUrl);
	const suffix = crypto.randomUUID();
	const origin = 'https://dompis.example';
	const csrf = randomBytes(32).toString('base64url');
	const token = randomBytes(32).toString('base64url');
	const viewerToken = randomBytes(32).toString('base64url');
	const topicId = crypto.randomUUID();
	const app = createPengawalanRoutes(database, origin, []);
	const ticketApp = createTicketRoutes(database);
	const password = 'fixture-current-password';
	let createdRuleActor: string | undefined;
	try {
		const [area] = await fixture`INSERT INTO areas(code,name) VALUES (${suffix},'Area sintetis') RETURNING id`;
		const [region] = await fixture`INSERT INTO regions(area_id,code,name) VALUES (${area.id},'R','Region sintetis') RETURNING id`;
		const [branch] = await fixture`INSERT INTO branches(region_id,code,name) VALUES (${region.id},'B','Branch sintetis') RETURNING id`;
		const [service] = await fixture`INSERT INTO service_areas(branch_id,code,name) VALUES (${branch.id},'S','Service sintetis') RETURNING id`;
		const [workzone] = await fixture`INSERT INTO workzones(service_area_id,code,name) VALUES (${service.id},'W','Workzone sintetis') RETURNING id`;
		const [secondRegion] = await fixture`INSERT INTO regions(area_id,code,name) VALUES (${area.id},'R2','Region kedua') RETURNING id`;
		const [secondBranch] = await fixture`INSERT INTO branches(region_id,code,name) VALUES (${secondRegion.id},'B2','Branch kedua') RETURNING id`;
		const [secondService] = await fixture`INSERT INTO service_areas(branch_id,code,name) VALUES (${secondBranch.id},'S2','Service kedua') RETURNING id`;
		const [secondWorkzone] = await fixture`INSERT INTO workzones(service_area_id,code,name) VALUES (${secondService.id},'W2','Workzone kedua') RETURNING id`;
		const [admin] = await fixture`INSERT INTO users(username,display_name,password_hash,global_scope,role_id)
			SELECT ${suffix},'Admin sintetis',${await Bun.password.hash(password)},true,id FROM roles WHERE code='superadmin' RETURNING id`;
		createdRuleActor = admin.id;
		const [viewerRole] = await fixture`INSERT INTO roles(code,name) VALUES (${'viewer-' + suffix},'Viewer sintetis') RETURNING id`;
		await fixture`INSERT INTO role_permissions(role_id,permission_id)
			SELECT ${viewerRole.id},id FROM permissions WHERE code IN ('pengawalan.read','tickets.read')`;
		const [viewer] = await fixture`INSERT INTO users(username,display_name,password_hash,role_id)
			VALUES (${'viewer-' + suffix},'Viewer sintetis','synthetic',${viewerRole.id}) RETURNING id`;
		for (const [userId, rawToken] of [[admin.id, token], [viewer.id, viewerToken]]) {
			await fixture`INSERT INTO sessions(user_id,token_hash,expires_at) VALUES (${userId},${Buffer.from(hashSessionToken(rawToken))},now()+interval '30 minutes')`;
		}
		const request = (path: string, method = 'GET', body?: object, session = token, validCsrf = true) => app.handle(new Request(origin + path, {
			method, headers: { cookie: `__Host-dompis_session=${session}; __Host-dompis_csrf=${csrf}`, origin,
				'x-csrf-token': validCsrf ? csrf : '', 'content-type': 'application/json' },
			body: body ? JSON.stringify(body) : null
		}));
		const adminPath = '/api/admin/pengawalan/topics';
		const publicPath = '/api/pengawalan/topics';
		const input = { requestId: topicId, title: 'Uji CNOP', summary: '', areaId: area.id, startDate: '2026-12-22',
			endDate: '2027-01-03', destination: 'cnop', externalUrl: '', internalPath: '/pengawalan/pemenangan-balnus' };
		expect((await request(adminPath, 'POST', input, token, false)).status).toBe(403);
		expect((await request(adminPath, 'POST', input, viewerToken)).status).toBe(403);
		const created = await Promise.all([request(adminPath, 'POST', input), request(adminPath, 'POST', input)]);
		expect(created.map((response) => response.status)).toEqual([200, 200]);
		expect((await request(adminPath, 'POST', { ...input, title: 'Beda' })).status).toBe(409);
		const listing = await (await request(adminPath)).json() as { items: { id: string; slug: string }[] };
		const slug = listing.items.find((topic) => topic.id === topicId)?.slug;
		expect(slug).toBeTruthy();
		const cnopPath = `${publicPath}/${slug}/cnop?month=2026-12`;
		expect((await request(cnopPath)).status).toBe(404);
		const { requestId: _, ...editable } = input;
		expect((await request(`${adminPath}/${topicId}`, 'PATCH', { ...editable, title: 'Judul diperbarui', expectedVersion: 1 })).status).toBe(200);
		expect((await request(`${adminPath}/${topicId}/publish`, 'POST', { expectedVersion: 2 })).status).toBe(200);
		expect((await request(`${adminPath}/${topicId}/archive`, 'POST', { expectedVersion: 2 })).status).toBe(409);
		expect((await request(cnopPath, 'GET', undefined, viewerToken)).status).toBe(404);
		await fixture`INSERT INTO user_scopes(user_id,workzone_id) VALUES (${viewer.id},${workzone.id})`;
		const dashboard = await request(cnopPath, 'GET', undefined, viewerToken);
		expect(dashboard.status).toBe(200);
		expect(await dashboard.json()).toMatchObject({ month: '2026-12', topic: { title: 'Judul diperbarui' },
			hierarchy: [{ branch: 'Branch sintetis' }], indicators: expect.arrayContaining([{ id: 'low', name: 'TTR Low', target: 90, status: 'unavailable' }]) });
		const incident = `SYN-${suffix.slice(0, 8).toUpperCase()}`;
		for (const [bucket, reported] of [['kpi_customer', '2026-12-01 08:00:00+07'], ['kpi_proactive', '2026-12-01 08:00:00+07'], ['kpi_customer', '2026-11-30 23:59:59+07']] as const) {
			await fixture`INSERT INTO tickets(incident, workzone_id, status, lifecycle, data_origin, migrated_at, operational_bucket, kpi_seg, rule_version,
				customer_segment, customer_type, flagging_manja, reported_at, booking_at, resolved_at, closed_at)
				VALUES (${incident + '-' + bucket.toUpperCase() + '-' + reported.slice(5, 10)},${workzone.id},'CLOSED','closed','legacy',now(),${bucket},'b2c','synthetic',
				'PL-TSEL','HVC Platinum','P1',${reported}::timestamptz,'2026-12-01 09:00+07','2026-12-01 12:30+07','2026-12-02 07:00+07')`;
		}
		if (!database) throw new Error('test database required');
		const [label] = await database.select({ compliance: ticketComplianceLabelSql() }).from(schema.tickets)
			.where(eq(schema.tickets.incident, incident + '-KPI_CUSTOMER-12-01'));
		expect(label?.compliance).toBe('comply_ttr');
		const pemenangan = '/api/pengawalan/pemenangan-balnus';
		const mttr = `${pemenangan}/mttr-cnop`;
		const mttrQuery = 'month=2026-01&level=branch';
		const mttrFixtures = [
			['MINOR-OK', 'TSEL MINOR', workzone.id, '2026-01-01 00:00+07', '2026-01-01 12:00+07'],
			['MINOR-LATE', 'TSEL MINOR', workzone.id, '2026-01-01 00:00+07', '2026-01-01 12:00:01+07'],
			['PREMIUM-OK', 'TSEL PREMIUM SITE', workzone.id, '2026-01-01 00:00+07', '2026-01-01 02:00+07'],
			['PREMIUM-ALIAS', 'TSEL PREMIUM', workzone.id, '2026-01-01 00:00+07', '2026-01-01 02:00+07'],
			['PREMIUM-LATE', 'TSEL PREMIUM SITE', workzone.id, '2026-01-01 00:00+07', '2026-01-01 02:00:01+07'],
			['CNQ-OK', 'TSEL CNQ', workzone.id, '2026-01-01 00:00+07', '2026-01-01 06:00+07'],
			['CNQ-LATE', 'TSEL CNQ', workzone.id, '2026-01-01 00:00+07', '2026-01-01 06:00:01+07'],
			['CNQ-PENDING', 'TSEL CNQ', workzone.id, '2026-01-01 00:00+07', null],
			['NO-DURATION', 'TSEL LOW', workzone.id, '2026-01-29 00:00+07', null],
			['EXCLUDE-RESOLVED', 'TSEL MINOR', workzone.id, '2026-01-01 00:00+07', '2026-01-01 12:00+07'],
			['EXCLUDE-PENDING', 'TSEL LOW', workzone.id, '2026-01-01 00:00+07', null],
			['EXCLUDE-ONLY', 'TSEL LOW', secondWorkzone.id, '2026-02-01 00:00+07', '2026-02-02 01:00+07'],
			['NOT-TSEL', 'TSEL LOW', workzone.id, '2026-01-01 00:00+07', null],
			['NO-CLASS', 'TSEL', workzone.id, '2026-01-29 00:00+07', null],
			['UNSUPPORTED', 'TSEL OTHER', workzone.id, '2026-01-01 00:00+07', '2026-01-01 02:00+07'],
			['WRONG-WORKZONE', 'TSEL LOW', secondWorkzone.id, '2026-01-29 00:00+07', null],
			['WRONG-MONTH', 'TSEL LOW', workzone.id, '2026-02-01 00:00+07', null]
		] as const;
		for (const [key, kind, zone, reported, resolved] of mttrFixtures) {
			await fixture`INSERT INTO tickets(incident,workzone_id,status,lifecycle,data_origin,migrated_at,
				operational_bucket,kpi_seg,rule_version,jenis_tiket_1,jenis_tiket_2,service_type,reported_at,resolved_at)
				VALUES (${incident + '-' + key},${zone},${resolved ? 'CLOSED' : 'BACKEND'},${resolved ? 'closed' : 'open'},
					'legacy',now(),'unknown','b2b','synthetic','TSEL',${kind},'SITE',${reported}::timestamptz,${resolved}::timestamptz)`;
		}
		await fixture`UPDATE public.tickets SET customer_segment = 'PL-TSEL', customer_type = 'HVC_GOLD'
			WHERE incident IN (${incident + '-CNQ-OK'}, ${incident + '-CNQ-LATE'})`;
		const domainFor = async (key: string, domain: string) => {
			const incidentId = incident + '-' + key;
			const projected = projectNossaTicketSourceFields({ Incident: incidentId, Status: 'BACKEND', INCIDENT_DOMAIN: domain });
			if (!projected.ok) throw new Error('fixture projection invalid');
			await fixture`UPDATE public.tickets SET display_details = ${JSON.stringify(projected.displayDetails)}::text::jsonb WHERE incident = ${incidentId}`;
		};
		await fixture`UPDATE public.tickets SET source_payload = '{"INCIDENT_DOMAIN":"BackupPoWeRLink / TELKOMSELNET / double.ticket"}'::jsonb,
			display_details = NULL WHERE incident = ${incident + '-EXCLUDE-RESOLVED'}`;
		await domainFor('EXCLUDE-PENDING', 'CRA\tACTIVITY / CANCELTIKET');
		await domainFor('MINOR-OK', 'FIBERLINK');
		await domainFor('EXCLUDE-ONLY', 'POWERLINK');
		for (const key of ['CNQ-PENDING', 'NOT-TSEL']) await domainFor(key, 'POWER');
		await fixture`UPDATE public.tickets SET actual_solution = 'POWER' WHERE incident = ${incident + '-NO-DURATION'}`;
		await fixture`UPDATE public.tickets SET source_payload = '{"INCIDENT_DOMAIN":"TELKOMSEL"}'::jsonb
			WHERE incident = ${incident + '-MINOR-OK'}`;
		await fixture`UPDATE public.tickets SET jenis_tiket_1 = 'DATIN' WHERE incident = ${incident + '-NOT-TSEL'}`;
		const compliance = await database.select({ incident: schema.tickets.incident, result: ticketComplianceLabelSql() })
			.from(schema.tickets).where(eq(schema.tickets.incident, incident + '-CNQ-OK'));
		expect(compliance).toMatchObject([{ result: 'comply_ttr' }]);
		const lateCompliance = await database.select({ result: ticketComplianceLabelSql() })
			.from(schema.tickets).where(eq(schema.tickets.incident, incident + '-CNQ-LATE'));
		expect(lateCompliance).toEqual([{ result: 'not_comply' }]);
		expect((await request(mttr + '?' + mttrQuery, 'GET', undefined, '')).status).toBe(401);
		const mttrResponse = await request(mttr + '?' + mttrQuery, 'GET', undefined, viewerToken);
		expect(mttrResponse.status).toBe(200);
		const mttrReport = await mttrResponse.json();
		const revisionsPath = mttr + '/revisions';
		expect((await request(revisionsPath, 'GET', undefined, '')).status).toBe(401);
		expect(await (await request(revisionsPath, 'GET', undefined, viewerToken)).json())
			.toEqual({ ruleRevision: 1, ticketRevision: mttrReport.ticketRevision });
		expect(mttrReport).not.toHaveProperty('exclusions');
		expect(mttrReport).toMatchObject({ showCalculationGuide: false, policyVersion: 'mttr-cnop-v7', ruleRevision: 1,
			rows: [{ unitId: branch.id, unclassified: 0, metrics: {
			minor: { comply: 1, not_comply: 1, unassessable: 0 },
			premium: { comply: 2, not_comply: 1, unassessable: 0 },
			low: { comply: 0, not_comply: 0, unassessable: 1 },
			cnq: { comply: 0, not_comply: 0, unassessable: 0 }
		} }] });
		const adminReport = await request(`${mttr}?${mttrQuery}&branchIds=${branch.id}`);
		expect(adminReport.status).toBe(200);
		expect(await adminReport.json()).toMatchObject({ showCalculationGuide: true, exclusions: [{ unitId: branch.id, total: 2 }] });
		const snapshot = encodeURIComponent(mttrReport.generatedAt) + '&ruleRevision=' + mttrReport.ruleRevision;
		const mttrDetail = (unit: string) => request(`${mttr}/tickets?${mttrQuery}&unitId=${unit}&metric=minor&result=comply&asOf=${snapshot}`,
			'GET', undefined, viewerToken);
		expect(await (await mttrDetail(branch.id)).json()).toMatchObject({ items: [
			{ incident: incident + '-MINOR-OK', duration: 12, target: 12, result: 'comply' }
		], nextCursor: null });
		expect(await (await mttrDetail(secondBranch.id)).json()).toMatchObject({ items: [] });
		const cnq = await request(`${mttr}/tickets?${mttrQuery}&unitId=${branch.id}&metric=cnq&result=comply&asOf=${snapshot}`,
			'GET', undefined, viewerToken);
		expect(cnq.status).toBe(200);
		expect(await cnq.json()).toEqual({ items: [], nextCursor: null });
		const exceptionDetail = (metric: string, unit = branch.id, result = 'unassessable', extra = '', session = viewerToken) => request(
			`${mttr}/tickets?${mttrQuery}&unitId=${unit}&metric=${metric}&result=${result}&asOf=${snapshot}${extra}`,
			'GET', undefined, session
		);
		expect((await exceptionDetail('all_classified', branch.id, 'excluded')).status).toBe(403);
		expect((await exceptionDetail('minor', branch.id, 'excluded')).status).toBe(403);
		const excluded = await exceptionDetail('all_classified', branch.id, 'excluded', '', token);
		expect(excluded.status).toBe(200);
		expect(await excluded.json()).toMatchObject({ items: [
			{ incident: incident + '-EXCLUDE-RESOLVED', exclusionReasons: ['TELKOMSEL', 'DOUBLE TICKET', 'POWER'] },
			{ incident: incident + '-EXCLUDE-PENDING', exclusionReasons: ['CANCEL TIKET', 'CRA ACTIVITY'] }
		], nextCursor: null });
		expect(await (await exceptionDetail('all_classified', branch.id, 'excluded', `&regionIds=${secondRegion.id}`, token)).json())
			.toEqual({ items: [], nextCursor: null });
		const onlyExcluded = await request(`${mttr}?month=2026-02&level=branch&branchIds=${secondBranch.id}`);
		const februaryReport = await onlyExcluded.json();
		expect(februaryReport).toMatchObject({ rows: [], exclusions: [{ unitId: secondBranch.id, total: 1 }] });
		const februaryDetails = `${mttr}/tickets?month=2026-02&level=branch&unitId=${secondBranch.id}&metric=low&asOf=${encodeURIComponent(februaryReport.generatedAt)}&ruleRevision=${februaryReport.ruleRevision}`;
		expect(await (await request(februaryDetails + '&result=not_comply')).json()).toEqual({ items: [], nextCursor: null });
		expect(await (await request(februaryDetails + '&result=excluded')).json()).toMatchObject({
			items: [{ incident: incident + '-EXCLUDE-ONLY', exclusionReasons: ['POWER'] }]
		});
		for (const [key, cnopEligibility] of [
			['EXCLUDE-RESOLVED', { flag: 'exclude', reasons: ['TELKOMSEL', 'DOUBLE TICKET', 'POWER'] }],
			['MINOR-OK', { flag: 'include', reasons: [] }], ['NOT-TSEL', null]
		] as const) {
			const detail = await ticketApp.handle(new Request(origin + '/tickets/' + incident + '-' + key, {
				headers: { cookie: `__Host-dompis_session=${viewerToken}` }
			}));
			expect(detail.status).toBe(200);
			const result = await detail.json();
			expect(result).toMatchObject({ cnopEligibility });
			if (key === 'EXCLUDE-RESOLVED') expect(result).toMatchObject({
				incidentDomain: 'BackupPoWeRLink / TELKOMSELNET / double.ticket', displayDetails: null
			});
		}
		const unclassified = await exceptionDetail('unclassified');
		expect(unclassified.status).toBe(200);
		expect(await unclassified.json()).toEqual({ items: [], nextCursor: null });
		const premium = await (await exceptionDetail('premium', branch.id, 'comply')).json() as { items: { incident: string; target: number }[] };
		expect(premium.items.map(({ incident, target }) => [incident, target]).sort()).toEqual([
			[incident + '-PREMIUM-ALIAS', 2], [incident + '-PREMIUM-OK', 2]
		]);
		const invalidResolution = await exceptionDetail('all_classified');
		expect(invalidResolution.status).toBe(200);
		const invalidResolutionBody = await invalidResolution.json() as { items: { incident: string }[]; nextCursor: string | null };
		expect(invalidResolutionBody.items.map((ticket) => ticket.incident).sort()).toEqual([
			incident + '-NO-DURATION'
		]);
		expect(invalidResolutionBody.nextCursor).toBeNull();
		expect(await (await exceptionDetail('all_classified', secondBranch.id)).json()).toMatchObject({ items: [] });
		expect(await (await exceptionDetail('all_classified', branch.id, 'unassessable', `&regionIds=${secondRegion.id}`)).json())
			.toMatchObject({ items: [] });
		expect((await exceptionDetail('all_classified', branch.id, 'comply')).status).toBe(400);
		expect(await (await request(`${mttr}?${mttrQuery}&regionIds=${secondRegion.id}`, 'GET', undefined, viewerToken)).json())
			.toMatchObject({ rows: [] });
		await domainFor('EXCLUDE-RESOLVED', 'FIBER ACCESS');
		const refreshed = await request(`${mttr}?${mttrQuery}&branchIds=${branch.id}`);
		expect(await refreshed.json()).toMatchObject({
			rows: [{ unitId: branch.id, metrics: { minor: { comply: 2 } } }],
			exclusions: [{ unitId: branch.id, total: 1 }]
		});
		const rulesPath = '/api/admin/pengawalan/cnop-exclusion-rules';
		await fixture`INSERT INTO role_permissions(role_id,permission_id)
			SELECT ${viewerRole.id},id FROM permissions WHERE code = 'pengawalan.manage'`;
		expect((await request(rulesPath, 'GET', undefined, viewerToken)).status).toBe(403);
		await fixture`UPDATE users SET global_scope = false WHERE id = ${admin.id}`;
		expect((await request(rulesPath)).status).toBe(403);
		await fixture`UPDATE users SET global_scope = true WHERE id = ${admin.id}`;
		const { active: initial } = await (await request(rulesPath)).json();
		expect(initial).toMatchObject({ revision: 1 });
		const rules = [{ term: 'FiberLink', enabled: true }, { term: 'CRA ACTIVITY', enabled: false }];
		const proposal = { expectedRevision: 1, rules, confirmEmpty: false, currentPassword: password };
		expect((await request(rulesPath, 'POST', proposal, token, false)).status).toBe(403);
		expect((await request(rulesPath, 'POST', { ...proposal, currentPassword: 'incorrect' })).status).toBe(403);
		expect((await request(rulesPath, 'POST', { ...proposal, rules: [] })).status).toBe(400);
		const previewPath = rulesPath + '/preview';
		expect(await (await request(previewPath, 'POST', { kind: 'sample', domain: 'BACKUPFIBERLINK CRA-ACTIVITY', expectedRevision: 1, rules })).json())
			.toMatchObject({ reasons: ['FIBERLINK'] });
		expect(await (await request(previewPath, 'POST', { kind: 'impact', month: '2026-01', branchIds: branch.id, expectedRevision: 1, rules })).json())
			.toMatchObject({ impact: { candidates: 8, blankDomain: 5, excludedBefore: 1, excludedAfter: 1, becameExcluded: 1, becameIncluded: 1 } });
		const publishes = await Promise.all([request(rulesPath, 'POST', proposal), request(rulesPath, 'POST', proposal)]);
		expect(publishes.map((response) => response.status).sort()).toEqual([200, 409]);
		const [publishedAudit] = await fixture`SELECT count(*)::int AS count FROM audit_events WHERE actor_id=${admin.id} AND action='cnop.exclusion_rules_published'`;
		expect(publishedAudit.count).toBe(1);
		expect((await exceptionDetail('all_classified', branch.id, 'excluded', '', token)).status).toBe(409);
		expect(await (await request(`${mttr}?${mttrQuery}&branchIds=${branch.id}`)).json())
			.toMatchObject({ ruleRevision: 2, rows: [{ metrics: { minor: { comply: 1 }, low: { unassessable: 2 } } }], exclusions: [{ total: 1 }] });
		expect(await (await request(revisionsPath, 'GET', undefined, viewerToken)).json())
			.toEqual({ ruleRevision: 2, ticketRevision: mttrReport.ticketRevision });
		await fixture.begin(async (tx) => {
			await tx`INSERT INTO tickets(incident,workzone_id,status,lifecycle,data_origin,migrated_at,operational_bucket,
				kpi_seg,rule_version,jenis_tiket_1,jenis_tiket_2,reported_at,resolved_at)
				VALUES (${incident + '-NEW'},${workzone.id},'CLOSED','closed','legacy',now(),'unknown','b2b','synthetic',
					'TSEL','TSEL LOW','2026-01-01 00:00+07','2026-01-01 04:00+07')`;
			await tx`INSERT INTO sync_revision(singleton,revision) VALUES (true,1)
				ON CONFLICT(singleton) DO UPDATE SET revision = sync_revision.revision + 1`;
		});
		expect(await (await request(revisionsPath, 'GET', undefined, viewerToken)).json())
			.toEqual({ ruleRevision: 2, ticketRevision: mttrReport.ticketRevision + 1 });
		expect(await (await request(`${mttr}?${mttrQuery}&branchIds=${branch.id}`)).json())
			.toMatchObject({ ticketRevision: mttrReport.ticketRevision + 1, rows: [{ metrics: { low: { comply: 1 } } }] });
		expect(await (await request(rulesPath)).json()).toMatchObject({ history: [{ revision: 2 }, { revision: 1 }] });
		expect(await (await request(`${rulesPath}?before=2`)).json()).toMatchObject({ history: [{ revision: 1 }] });
		expect(await (await request(rulesPath, 'POST', { ...proposal, expectedRevision: 2, rules: initial.rules })).json())
			.toMatchObject({ active: { revision: 3, rules: initial.rules } });
		expect(await (await request(`${mttr}?${mttrQuery}&branchIds=${branch.id}`)).json())
			.toMatchObject({ ruleRevision: 3, rows: [{ metrics: { minor: { comply: 2 }, low: { unassessable: 1 } } }], exclusions: [{ total: 1 }] });
		await fixture`ALTER TABLE audit_events ADD CONSTRAINT test_cnop_reject_publish_audit
			CHECK (action <> 'cnop.exclusion_rules_published') NOT VALID`;
		try {
			expect((await request(rulesPath, 'POST', { ...proposal, expectedRevision: 3 })).status).toBe(500);
			expect(await (await request(rulesPath)).json()).toMatchObject({ active: { revision: 3 } });
		} finally {
			await fixture`ALTER TABLE audit_events DROP CONSTRAINT test_cnop_reject_publish_audit`;
		}
		const summary = await request(`${pemenangan}?level=branch`, 'GET', undefined, viewerToken);
		expect(summary.status).toBe(200);
		expect(await summary.json()).toMatchObject({ rows: [{ hours: 6, classResult: 'comply', manjaResult: 'comply', day: '2026-12-01', total: 1 }] });
		const detail = await request(`${pemenangan}/tickets?level=branch&unitId=${branch.id}&metric=manja&result=comply&day=2026-12-01`, 'GET', undefined, viewerToken);
		expect(detail.status).toBe(200);
		expect(await detail.json()).toMatchObject({ items: [{ officialResult: 'comply' }], nextCursor: null });
		await fixture`INSERT INTO tickets(incident,workzone_id,status,lifecycle,data_origin,migrated_at,operational_bucket,kpi_seg,rule_version,
			customer_segment,customer_type,flagging_manja,reported_at,booking_at,display_details)
			VALUES (${incident + '-OPEN-ONTIME'},${workzone.id},'BACKEND','open','legacy',now(),'kpi_customer','b2c','synthetic',
			'PL-TSEL','Reguler','P1',now()-interval '1 hour',now()-interval '30 minutes','{"workingHour":"YES"}'::jsonb)`;
		await fixture`INSERT INTO tickets(incident,workzone_id,status,lifecycle,data_origin,migrated_at,operational_bucket,kpi_seg,rule_version,
			customer_segment,customer_type,reported_at,display_details)
			VALUES (${incident + '-OSLA-OPEN'},${workzone.id},'BACKEND','open','legacy',now(),'kpi_customer','b2c','synthetic',
			'PL-TSEL','Reguler','2026-11-30 08:00+07','{"workingHour":"YES"}'::jsonb)`;
		const openReview = await request(`${pemenangan}?level=branch`, 'GET', undefined, viewerToken);
		const openRows = (await openReview.json() as { rows: { day: string | null; classResult: string; classReason: string | null; total: number }[] }).rows;
		expect(openRows.find((row) => row.day === null && row.classResult === 'comply')).toMatchObject({ total: 1 });
		expect(openRows.find((row) => row.classReason === 'osla')).toMatchObject({ classResult: 'not_comply', total: 1 });
		const oslaDetail = await request(`${pemenangan}/tickets?level=branch&unitId=${branch.id}&metric=all&result=not_comply&reason=osla`, 'GET', undefined, viewerToken);
		expect(await oslaDetail.json()).toMatchObject({ items: [{ incident: incident + '-OSLA-OPEN', officialResult: 'not_comply' }] });
		await fixture`INSERT INTO tickets(incident,workzone_id,status,lifecycle,data_origin,migrated_at,operational_bucket,kpi_seg,rule_version,
			customer_segment,customer_type,reported_at,resolved_at,closed_at)
			VALUES (${incident + '-SECOND'},${secondWorkzone.id},'CLOSED','closed','legacy',now(),'kpi_customer','b2c','synthetic',
			'PL-TSEL','HVC Platinum','2026-12-01 08:00+07','2026-12-01 13:00+07','2026-12-02 07:00+07')`;
		const options = await request(`${pemenangan}/organization`, 'GET', undefined, viewerToken);
		expect(options.status).toBe(200);
		expect(await options.json()).toMatchObject({ rows: [{ regionId: region.id, branchId: branch.id, serviceAreaId: service.id }] });
		const multi = await request(`${pemenangan}?level=branch&regionIds=${region.id},${secondRegion.id}&branchIds=${branch.id},${secondBranch.id}`);
		expect(multi.status).toBe(200);
		const multiRows = (await multi.json() as { rows: { unitId: string }[] }).rows;
		expect([...new Set(multiRows.map((row) => row.unitId))]).toEqual([secondBranch.id, branch.id]);
		const oneService = await request(`${pemenangan}?level=region&branchIds=${branch.id},${secondBranch.id}&serviceAreaIds=${secondService.id}`);
		expect(await oneService.json()).toMatchObject({ rows: [{ unitId: secondRegion.id, total: 1 }] });
		const deniedFilter = await request(`${pemenangan}?level=region&regionIds=${secondRegion.id}`, 'GET', undefined, viewerToken);
		expect(await deniedFilter.json()).toMatchObject({ rows: [] });
		const excludedDetail = await request(`${pemenangan}/tickets?level=branch&unitId=${branch.id}&metric=manja&result=not_comply&serviceAreaIds=${secondService.id}`);
		expect(await excludedDetail.json()).toMatchObject({ items: [] });
		expect((await request(`${pemenangan}?level=branch&branchIds=invalid`)).status).toBe(400);
		expect((await request(`${adminPath}/${topicId}/archive`, 'POST', { expectedVersion: 3 })).status).toBe(200);
		expect((await request(cnopPath)).status).toBe(404);
		expect((await request(mttr + '?' + mttrQuery, 'GET', undefined, viewerToken)).status).toBe(404);
		expect((await request(`${pemenangan}?level=branch`, 'GET', undefined, viewerToken)).status).toBe(404);
		const [audit] = await fixture`SELECT count(*)::int AS count FROM audit_events WHERE target_id=${topicId}`;
		expect(audit.count).toBe(4);
	} finally {
		if (createdRuleActor) await fixture`DELETE FROM cnop_exclusion_rule_revisions WHERE created_by = ${createdRuleActor}`;
		await fixture.close();
	}
});
