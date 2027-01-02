import { expect, test } from 'bun:test';
import { SQL } from 'bun';
import { randomBytes } from 'node:crypto';
import { defaultIofnTargets, jakartaDate, type IofnReport } from '@dompis/contracts';
import { closeDatabase, createIofnSnapshotWriter, database } from '@dompis/db';
import { getVerifiedTestDatabaseUrl } from '../../../packages/db/src/test-database-guard';
import { createAuthRoutes, hashSessionToken } from './auth';
import { createIofnRoutes } from './iofn';
import { createPengawalanRoutes } from './pengawalan';

const testName = Bun.env.DOMPIS_TEST_DATABASE_NAME;
const runtime = new URL(getVerifiedTestDatabaseUrl(Bun.env.DATABASE_URL, testName));
const owner = new URL(getVerifiedTestDatabaseUrl(Bun.env.MIGRATION_DATABASE_URL, testName));
if (runtime.host !== owner.host || runtime.searchParams.get('host') !== owner.searchParams.get('host')) {
	throw new Error('test_database_hosts_differ');
}

test('IOFN memakai scope, aturan CNOP, rincian terikat revisi, serta target efektif dengan audit', async () => {
	const client = new SQL(owner.href, { max: 2 });
	const origin = 'https://dompis.example';
	const csrf = randomBytes(32).toString('base64url');
	const adminToken = randomBytes(32).toString('base64url');
	const operatorToken = randomBytes(32).toString('base64url');
	const password = 'Synthetic IOFN buffer';
	const hash = await Bun.password.hash(password, { algorithm: 'bcrypt', cost: 4 });
	const key = crypto.randomUUID().slice(0, 8);
	const prefix = `IOFN-${key.toUpperCase()}`;
	const api = createIofnRoutes(database, origin, true);
	const disabled = createIofnRoutes(database, origin, false);
	const event = createPengawalanRoutes(database, origin, []);
	const auth = createAuthRoutes(database, origin);
	const month = jakartaDate().slice(0, 7);
	const previousMonth = new Date(`${month}-01T12:00:00Z`);
	previousMonth.setUTCMonth(previousMonth.getUTCMonth() - 2);
	const reportMonth = previousMonth.toISOString().slice(0, 7);
	const resolutionMonthDate = new Date(`${reportMonth}-01T12:00:00Z`);
	resolutionMonthDate.setUTCMonth(resolutionMonthDate.getUTCMonth() + 1);
	const resolutionMonth = resolutionMonthDate.toISOString().slice(0, 7);
	const reported = `${reportMonth}-01T00:00:00+07:00`;
	const nextMonth = new Date(`${month}-01T12:00:00Z`);
	nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
	const scheduledMonth = nextMonth.toISOString().slice(0, 7);

	async function fetchRoute(url: string, token = adminToken, body?: object, withCsrf = true) {
		return api.handle(request(url, token, body, withCsrf));
	}
	function request(url: string, token: string, body?: object, withCsrf = true) {
		return new Request(origin + url, { method: body ? 'POST' : 'GET', headers: {
			cookie: `__Host-dompis_session=${token}; __Host-dompis_csrf=${csrf}`, origin,
			'content-type': 'application/json', 'x-csrf-token': withCsrf ? csrf : ''
		}, ...(body ? { body: JSON.stringify(body) } : {}) });
	}

	let fixtureIds: { area: string; region: string; branch: string; service: string; visible: string; hidden: string;
		empty: string; outside: string; root: string; operator: string; role: string } | undefined;
	try {
		fixtureIds = await client.begin(async (tx) => {
			const [role] = await tx`INSERT INTO roles (code, name) VALUES (${'iofn-view-' + key}, 'Viewer sintetis') RETURNING id`;
			await tx`INSERT INTO role_permissions(role_id,permission_id)
				SELECT ${role!.id}, id FROM permissions WHERE code IN ('pengawalan.read','tickets.read')`;
			const [root] = await tx`INSERT INTO users(username,display_name,password_hash,role_id,global_scope)
				SELECT ${'iofn-root-' + key}, 'Root sintetis', ${hash}, id, true FROM roles WHERE code='superadmin' RETURNING id`;
			const [operator] = await tx`INSERT INTO users(username,display_name,password_hash,role_id,global_scope)
				VALUES (${'iofn-view-' + key}, 'Viewer sintetis', ${hash}, ${role!.id}, false) RETURNING id`;
			await tx`INSERT INTO sessions(user_id,token_hash,expires_at) VALUES
				(${root!.id},${Buffer.from(hashSessionToken(adminToken))},now()+interval '10 minutes'),
				(${operator!.id},${Buffer.from(hashSessionToken(operatorToken))},now()+interval '10 minutes')`;
			const [area] = await tx`INSERT INTO areas(code,name) VALUES(${prefix},'Area sintetis') RETURNING id`;
			const [region] = await tx`INSERT INTO regions(area_id,code,name) VALUES(${area!.id},'REG','Region sintetis') RETURNING id`;
			const [branch] = await tx`INSERT INTO branches(region_id,code,name) VALUES(${region!.id},'BR','Branch sintetis') RETURNING id`;
			const [service] = await tx`INSERT INTO service_areas(branch_id,code,name) VALUES(${branch!.id},'SA','Service Area sintetis') RETURNING id`;
			const [otherService] = await tx`INSERT INTO service_areas(branch_id,code,name)
				VALUES(${branch!.id},'SA-OTHER','Service Area lain') RETURNING id`;
			const [visible, hidden, empty] = await tx`INSERT INTO workzones(service_area_id,code,name)
				VALUES(${service!.id},'V','Terlihat'),(${service!.id},'H','Tersembunyi'),(${service!.id},'E','Kosong') RETURNING id`;
			const [outside] = await tx`INSERT INTO workzones(service_area_id,code,name)
				VALUES(${otherService!.id},'OTHER','Workzone di Service Area lain') RETURNING id`;
			await tx`INSERT INTO workzones(service_area_id,code,name)
				SELECT ${service!.id}, 'PAGE-' || n, 'Workzone ' || lpad(n::text, 2, '0') FROM generate_series(1,50) n`;
			await tx`INSERT INTO user_scopes(user_id,workzone_id)
				VALUES (${operator!.id},${visible!.id}),(${operator!.id},${empty!.id}),(${operator!.id},${outside!.id})`;
			await tx`INSERT INTO tickets(incident,workzone_id,status,lifecycle,data_origin,migrated_at,reported_at,resolved_at,
				jenis_tiket_1,jenis_tiket_2,operational_bucket,kpi_seg,rule_version,source_payload)
				SELECT ${prefix} || '-' || n, CASE WHEN n=56 THEN ${hidden!.id}::uuid ELSE ${visible!.id}::uuid END,
					CASE WHEN n=54 THEN 'ANALYSIS' ELSE 'CLOSED' END, CASE WHEN n=54 THEN 'open' ELSE 'closed' END,
					'legacy',now(), ${reported}::timestamptz - CASE WHEN n=58 THEN interval '1 second' ELSE interval '0 seconds' END,
					CASE WHEN n=54 THEN null WHEN n IN(53,56) THEN ${reported}::timestamptz + interval '4 hours 1 second'
						ELSE ${reported}::timestamptz + interval '4 hours' END,
					'TSEL', CASE WHEN n=57 THEN 'TSEL PREMIUM' ELSE 'TSEL CRITICAL' END,'kpi_proactive','b2b','fixture',
					CASE WHEN n=55 THEN '{"INCIDENT_DOMAIN":"POWER"}'::jsonb ELSE null END
				FROM generate_series(1,58) n`;
			await tx`INSERT INTO tickets(incident,workzone_id,status,lifecycle,data_origin,migrated_at,source_endpoint,source_hash,first_source_seen_at,
				reported_at,resolved_at,closed_at,status_at,
				jenis_tiket_1,jenis_tiket_2,operational_bucket,kpi_seg,rule_version,classification_flag,customer_type,service_no,gamas_incident,symptom)
				SELECT ${prefix} || '-' || label, CASE WHEN label = 'HIDDEN' THEN ${hidden!.id}::uuid ELSE ${visible!.id}::uuid END,
					CASE WHEN hours IS NULL THEN 'ANALYSIS' ELSE 'CLOSED' END, CASE WHEN hours IS NULL THEN 'open' ELSE 'closed' END,
					CASE WHEN label IN ('OLD','CHILD','PLATINUM') THEN 'nossa_closed' ELSE 'legacy' END,
					CASE WHEN label NOT IN ('OLD','CHILD','PLATINUM') THEN now() END,
					CASE WHEN label IN ('OLD','CHILD','PLATINUM') THEN 'nossa_closed' END,
					CASE WHEN label IN ('OLD','CHILD','PLATINUM') THEN decode(repeat('00',32),'hex') END,
					CASE WHEN label IN ('OLD','CHILD','PLATINUM') THEN now() END,
					dates.reported, dates.reported + hours * interval '1 hour',
					CASE WHEN hours IS NOT NULL AND label NOT IN ('OLD','CHILD','PLATINUM')
						THEN dates.reported + greatest(hours,0) * interval '1 hour' + interval '1 second' END,
					CASE WHEN label IN ('OLD','CHILD') THEN dates.reported + hours * interval '1 hour' END,
					CASE WHEN bucket = 'gamas' THEN 'GAMAS' ELSE 'Reguler' END, kind, bucket, 'b2c', 'fixture',
					CASE WHEN label = 'REG' THEN ' ' WHEN label = 'NONTECH' THEN 'NONTECHNICAL' ELSE 'TECHNICAL' END,
					customer_type, ${prefix} || '-SERVICE-' || service_no, CASE WHEN child THEN ${prefix} || '-PARENT' END,
					CASE WHEN label IN ('REG','NONTECH') THEN 'Gangguan | Technical | Sintetis' END
				FROM (VALUES
					('OLD',     -7,  1::numeric, 'REG', 'kpi_customer', 'REGULER', 'A', false),
					('REG',      0, 24, 'REG', 'kpi_customer', 'REGULER', 'A', false),
					('NONTECH',  0, 25, 'REG', 'kpi_customer', 'REGULER', 'NT', false),
					('OPEN',     1, NULL, 'REG', 'kpi_customer', 'REGULER', 'A', false),
					('GOLD',     2, 12.01, 'REG', 'kpi_customer', 'HVC_GOLD', 'B', false),
					('DIAMOND',  3, 3, 'HVC', 'kpi_customer', 'HVC_DIAMOND', 'C', false),
					('VVIP',     4, NULL, 'HVC', 'kpi_customer', 'VVIP', 'D', false),
					('PLATINUM', 5, -1, 'HVC', 'kpi_customer', 'HVC_PLATINUM', 'E', false),
					('PARENT',   6, 1, 'GAMAS', 'gamas', NULL, 'F', false),
					('CHILD',    7, 1, 'REG', 'gamas', 'REGULER', 'F', true),
					('CHILD2',   8, NULL, 'REG', 'gamas', 'REGULER', 'F', true),
					('HIDDEN',  -3, 1, 'HVC', 'kpi_customer', 'HVC_GOLD', 'G', false),
					('VISIBLE',  9, NULL, 'HVC', 'kpi_customer', 'HVC_GOLD', 'G', false),
					('CHAIN-A',-31, 1, 'REG', 'kpi_customer', NULL, 'I', false),
					('CHAIN-B', -2, NULL, 'REG', 'kpi_customer', NULL, 'I', false),
					('CHAIN-C',  0, 1, 'REG', 'kpi_customer', NULL, 'I', false),
					('CHAIN-D',  1, NULL, 'REG', 'kpi_customer', NULL, 'I', false),
					('LAPUL-A', -1, NULL, 'REG', 'kpi_customer', NULL, 'J', false),
					('LAPUL-B',  2, NULL, 'REG', 'kpi_customer', NULL, 'J', false),
					('LATE',    27, 30, 'REG', 'kpi_customer', 'REGULAR', 'K', false)
				) v(label, day_offset, hours, kind, bucket, customer_type, service_no, child)
				CROSS JOIN LATERAL (SELECT CASE WHEN label = 'LATE'
					THEN ${resolutionMonth + '-01T00:00:00+07:00'}::timestamptz - interval '1 hour'
					ELSE ${reported}::timestamptz + day_offset * interval '24 hours' END AS reported) dates`;
			await tx`INSERT INTO tickets(incident,workzone_id,status,lifecycle,data_origin,migrated_at,reported_at,
				operational_bucket,kpi_seg,rule_version,classification_flag)
				VALUES (${prefix + '-OPENONLY'},${outside!.id},'OPEN','open','legacy',now(),${reported},'kpi_customer','b2c','fixture','TECHNICAL')`;
			await tx`INSERT INTO tickets(incident,workzone_id,status,lifecycle,data_origin,migrated_at,reported_at,resolved_at,
				closed_at,operational_bucket,kpi_seg,rule_version,jenis_tiket_1,jenis_tiket_2,c_description_serviceid,service_no,gamas_incident)
				SELECT ${prefix} || '-' || label,
					CASE WHEN label = 'ENT-K2-ONLY' THEN ${outside!.id}::uuid ELSE ${visible!.id}::uuid END,
					'CLOSED','closed','legacy',now(),opened,opened + minutes * interval '1 minute',
					opened + minutes * interval '1 minute',bucket,'b2b','fixture',kind,subtype,description,${prefix} || '-' || service,
					CASE WHEN label = 'ENT-K3-CHILD' THEN ${prefix + '-PARENT'} END
				FROM (VALUES
					('ENT-K1', 0, 35, 'DATIN','ASTINET','DATIN K1','kpi_customer','DATIN-A'),
					('ENT-K2', 1, 216, 'DATIN','ASTINET K2','K1','kpi_customer','DATIN-A'),
					('ENT-K3-CHILD', 2, 433, 'DATIN','ASTINET K3',null,'kpi_customer','DATIN-B'),
					('ENT-K2-ONLY', 5, 217, 'DATIN','ASTINET K2',null,'kpi_customer','DATIN-C'),
					('ENT-INDIBIZ', 3, 1440, 'NON DATIN','INDIBIZ',null,'kpi_customer','INDI'),
					('ENT-WIFI', 4, 1441, 'NON DATIN','WIFI-ID',null,'kpi_customer','WIFI'),
					('ENT-WIFI-EXCLUDED', 4, 60, 'NON DATIN','WIFI-ID',null,'kpi_proactive','EXCLUDED')
				) v(label,day_offset,minutes,kind,subtype,description,bucket,service)
				CROSS JOIN LATERAL (SELECT ${reported}::timestamptz + day_offset * interval '24 hours' AS opened) dates`;
			return { area: area!.id, region: region!.id, branch: branch!.id, service: service!.id, visible: visible!.id,
				hidden: hidden!.id, empty: empty!.id, outside: outside!.id, root: root!.id, operator: operator!.id, role: role!.id };
		});
		const ids = fixtureIds;
		const base = '/api/pengawalan/iofn';
		const admin = '/api/admin/pengawalan/iofn-targets';
		const session = await auth.handle(request('/auth/me', operatorToken));
		expect(session.status).toBe(200);
		const { iofnEnabled } = await session.json() as { iofnEnabled?: boolean };
		expect(iofnEnabled).toBe(Bun.env.PENGAWALAN_IOFN_ENABLED === 'true' ? true : undefined);
		const rootFilter = `month=${reportMonth}`;
		const readSummary = async (suffix = '') => {
			const response = await fetchRoute(`${base}/summary?${rootFilter}${suffix}`, operatorToken);
			expect(response.status).toBe(200);
			return response.json() as Promise<IofnReport>;
		};
		const scoped = await readSummary();
		expect(await (await disabled.handle(request(base + '/availability', operatorToken))).json()).toEqual({ enabled: false });
		expect((await disabled.handle(request(base + '/summary?' + rootFilter, operatorToken))).status).toBe(404);
		expect(scoped.targets).toEqual(defaultIofnTargets);
		expect(scoped.indicators[0]).toMatchObject({ pi: 1, status: 'below_target', repeat: {
			gaulServices: 3, lapulServices: 1, closedTickets: 6, missingClosure: 1
		} });
		expect(scoped.indicators[1]).toEqual({ pi: 2, status: 'unavailable', real: null });
		expect(scoped.indicators[2]).toMatchObject({ pi: 3, status: 'by_segment', real: null, segments: [
			{ segment: 'regular', comply: 1, notComply: 0, waiting: 1, real: 100 }, { segment: 'gold', real: 0, notComply: 1 }
		] });
		const resolvedMonthReport = await (async () => {
			const response = await fetchRoute(`${base}/summary?month=${resolutionMonth}&group=WHF&whfView=ttr`, operatorToken);
			expect(response.status).toBe(200);
			return response.json() as Promise<IofnReport>;
		})();
		expect(resolvedMonthReport.indicators[0]).toMatchObject({ pi: 3, segments: [
			{ segment: 'regular', comply: 0, notComply: 1, waiting: 0, real: 0 }
		] });
		expect(scoped.indicators[3]).toMatchObject({ pi: 4, status: 'by_segment', segments: [
			{ segment: 'diamond', real: 100, comply: 1 }, { segment: 'vvip', real: null, waiting: 1, status: 'waiting_assessment' }
		] });
		expect(scoped.indicators[4]).toMatchObject({ pi: 5, real: null, segments: [{ segment: 'platinum', invalidDates: 1 }] });
		const whfTtr = await readSummary('&group=WHF&whfView=ttr');
		const ent = await readSummary(`&group=ENT&level=workzone&unitId=${ids.visible}`);
		expect(ent.indicators.slice(5, 11)).toMatchObject([
			{ pi: 6, repeat: { eligibleTickets: 3, gaulServices: 1, closedTickets: 3 } },
			{ pi: 7, real: 100, comply: 1, notComply: 0 },
			{ pi: 8, real: null, status: 'waiting_data' },
			{ pi: 9, real: 100, comply: 1, notComply: 0 },
			{ pi: 10, real: 0, comply: 0, notComply: 1 },
			{ pi: 11, real: 0, comply: 0, notComply: 1 }
		]);
		const entGroups = await fetchRoute(`${base}/groups/ENT?${rootFilter}&groupBy=workzone&pi=9`, operatorToken);
		expect(entGroups.status).toBe(200);
		const entUnits = (await entGroups.json() as { items: { id: string; indicators: IofnReport['indicators'] }[] }).items;
		expect(entUnits.find(({ id }) => id === ids.visible)?.indicators).toEqual(ent.indicators.slice(8, 9));
		const entWithoutK1 = await readSummary(`&group=ENT&level=workzone&unitId=${ids.outside}`);
		expect(entWithoutK1.indicators.slice(7, 9)).toEqual([
			{ pi: 8, real: 100, status: 'achieved' }, { pi: 9, real: 100, status: 'achieved' }
		]);
		const emptyEnt = await readSummary(`&group=ENT&level=workzone&unitId=${ids.empty}`);
		expect(emptyEnt.indicators.slice(5, 11)).toMatchObject(
			[6, 7, 8, 9, 10, 11].map((pi) => ({ pi, real: 100, status: 'achieved' }))
		);
		const overviewResponse = await fetchRoute(`${base}/groups/all?${rootFilter}`, operatorToken);
		expect(overviewResponse.status).toBe(200);
		const overview = await overviewResponse.json() as {
			overview: { targets: IofnReport['targets']; month: string };
			snapshot: { asOf: string };
			items: { id: string; level: string; indicators: IofnReport['indicators'] }[];
		};
		expect(overview.overview).toMatchObject({ month: reportMonth, targets: defaultIofnTargets });
		expect(overview.snapshot.asOf).toBeString();
		expect(overview.items.map(({ id, level }) => ({ id, level }))).toEqual([{ id: ids.branch, level: 'branch' }]);
		const branchReport = await readSummary(`&level=branch&unitId=${ids.branch}`);
		expect(overview.items[0]?.indicators.map(({ pi }) => pi)).toEqual(defaultIofnTargets.map(({ pi }) => pi));
		expect(overview.items[0]?.indicators).toEqual(branchReport.indicators);
		const snapshotWorker = new SQL(owner.href, { max: 1 });
		try {
			await snapshotWorker`SET ROLE dompis_worker`;
			const capture = createIofnSnapshotWriter(snapshotWorker);
			const yesterday = new Date(Date.now() - 86_400_000);
			await capture(reportMonth, 'branch', yesterday);
			await capture(reportMonth, 'workzone', yesterday);
			await capture(reportMonth, 'branch', yesterday);
		} finally { await snapshotWorker.close(); }
		const captured = await fetchRoute(`${base}/groups/all?${rootFilter}`);
		expect(captured.status).toBe(200);
		expect(await captured.json()).toMatchObject({ items: expect.arrayContaining([
			expect.objectContaining({ id: ids.branch, trends: expect.objectContaining({ '3:regular': 'same', '12': 'same' }) })
		]) });
		const partial = await fetchRoute(`${base}/groups/all?${rootFilter}`, operatorToken);
		expect((await partial.json() as { items: { trends?: object }[] }).items[0]?.trends).toBeUndefined();
		const completeWorkzone = await readSummary(`&level=workzone&unitId=${ids.visible}`);
		expect(completeWorkzone.trends).toMatchObject({ '3:regular': 'same' });
		expect(completeWorkzone.trends?.['1']).toBeUndefined();
		const overviewWorkzones = await fetchRoute(`${base}/groups/all?${rootFilter}&groupBy=workzone`, operatorToken);
		expect(overviewWorkzones.status).toBe(200);
		const workzones = await overviewWorkzones.json() as { items: typeof overview.items };
		expect(workzones.items.some(({ id }) => id === ids.hidden)).toBe(false);
		expect(workzones.items.find(({ id }) => id === ids.empty)?.indicators.slice(5, 11)).toEqual(emptyEnt.indicators.slice(5, 11));
		expect((await fetchRoute(`${base}/groups/all?${rootFilter}&pi=9`, operatorToken)).status).toBe(400);
		expect(whfTtr.indicators).toEqual(scoped.indicators.slice(2, 5));
		expect((await readSummary('&group=WHF&whfView=assurance')).indicators).toEqual(scoped.indicators.slice(0, 1));
		expect((await readSummary('&group=WHF&whfView=availability')).indicators).toEqual(scoped.indicators.slice(1, 2));
		expect((await fetchRoute(`${base}/summary?${rootFilter}&group=WHM&whfView=ttr`, operatorToken)).status).toBe(400);
		expect(await (await fetchRoute(`${base}/summary?${rootFilter}`)).json()).toMatchObject({ indicators: expect.arrayContaining([
			{ ...scoped.indicators[0], real: expect.any(Number), repeat: expect.objectContaining({ gaulServices: 4 }) }
		]) });
		const whfGroups = await fetchRoute(`${base}/groups/WHF?${rootFilter}&groupBy=workzone&pi=1`, operatorToken);
		expect(whfGroups.status).toBe(200);
		const whfRows = (await whfGroups.json() as { items: { id: string; indicators: IofnReport['indicators'] }[] }).items;
		const visibleAssurance = await readSummary(`&group=WHF&whfView=assurance&level=workzone&unitId=${ids.visible}`);
		expect(whfRows.find(({ id }) => id === ids.visible)?.indicators[0]).toEqual(visibleAssurance.indicators[0]);
		expect(whfRows.find(({ id }) => id === ids.empty)?.indicators[0]).toMatchObject({
			pi: 1, real: 100, status: 'achieved', repeat: { eligibleTickets: 0 }
		});
		expect(whfRows.find(({ id }) => id === ids.outside)?.indicators[0]).toMatchObject({
			pi: 1, real: null, status: 'waiting_data', repeat: { eligibleTickets: 1, closedTickets: 0 }
		});
		expect(JSON.stringify(whfRows)).not.toContain(`${prefix}-SERVICE`);
		const ttrUrl = `${base}/groups/WHF?${rootFilter}&groupBy=workzone&whfView=ttr`;
		const ttrGroups = await fetchRoute(ttrUrl, operatorToken);
		expect(ttrGroups.status).toBe(200);
		const { items: ttrRows, snapshot: fixedSnapshot } = (await ttrGroups.json() as {
			items: typeof whfRows; snapshot: Pick<IofnReport, 'asOf' | 'ruleRevision' | 'ticketRevision'>
		});
		expect(ttrRows.find(({ id }) => id === ids.visible)?.indicators).toEqual(whfTtr.indicators);
		const fixedDetails = new URLSearchParams({
			month: reportMonth, level: 'workzone', unitId: ids.visible, asOf: fixedSnapshot.asOf,
			ruleRevision: String(fixedSnapshot.ruleRevision), ticketRevision: String(fixedSnapshot.ticketRevision),
			targetRevision: String(scoped.targetRevision), result: 'comply', segment: 'regular'
		});
		const readFixed = (pi: number) => fetchRoute(`${base}/metrics/${pi}/details?${fixedDetails}`, operatorToken);
		const regularDetails = await readFixed(3);
		expect(regularDetails.status).toBe(200);
		expect(await regularDetails.json()).toMatchObject({ items: [{ incident: prefix + '-REG', duration: 24 }], nextCursor: null });
		// Native HTTP in Bun supplies route params differently from app.handle().
		api.listen({ hostname: '127.0.0.1', port: 0 });
		try {
			const url = `http://127.0.0.1:${api.server!.port}${base}/metrics/3/details`;
			const headers = request(base, operatorToken).headers;
			for (const [result, segment, expected] of [
				['comply', 'regular', 'REG'], ['not_comply', 'gold', 'GOLD']
			] as const) {
				const params = new URLSearchParams(fixedDetails);
				params.set('result', result);
				params.set('segment', segment);
				const response = await fetch(`${url}?${params}`, { headers });
				expect(response.status).toBe(200);
				expect(await response.json()).toMatchObject({ items: [{ incident: prefix + '-' + expected }] });
			}
		} finally {
			api.server?.stop(true);
		}
		expect((await readFixed(4)).status).toBe(400);
		fixedDetails.set('result', 'not_comply');
		fixedDetails.set('segment', 'gold');
		expect(await (await readFixed(3)).json()).toMatchObject({ items: [{ incident: prefix + '-GOLD' }], nextCursor: null });
		fixedDetails.set('unitId', ids.hidden);
		expect((await readFixed(3)).status).toBe(404);
		fixedDetails.set('unitId', ids.visible);
		fixedDetails.delete('segment');
		fixedDetails.set('result', 'comply');
		expect(await (await readFixed(9)).json()).toMatchObject({ items: [{ incident: prefix + '-ENT-K2', duration: 3.6 }], nextCursor: null });
		fixedDetails.set('result', 'not_comply');
		expect(await (await readFixed(10)).json()).toMatchObject({ items: [{ incident: prefix + '-ENT-K3-CHILD' }], nextCursor: null });
		fixedDetails.set('unitId', ids.outside);
		expect(await (await readFixed(9)).json()).toEqual({ items: [], nextCursor: null });
		expect(ttrRows.some(({ id }) => id === ids.hidden)).toBe(false);
		expect((await fetchRoute(ttrUrl + '&pi=3', operatorToken)).status).toBe(400);
		expect(scoped.indicators[11]).toMatchObject({ comply: 52, notComply: 1, unassessable: 1, status: 'achieved' });
		expect(scoped.indicators[11]).not.toHaveProperty('excluded');
		expect(scoped.indicators[15]).toMatchObject({ comply: 0, notComply: 1, real: 0 });
		const empty = await readSummary(`&level=workzone&unitId=${ids.empty}`);
		expect(empty.indicators[11]).toMatchObject({ comply: 0, notComply: 0, real: 100, status: 'achieved' });
		expect((await fetchRoute(`${base}/summary?${rootFilter}&level=workzone&unitId=${ids.hidden}`, operatorToken)).status).toBe(404);

		for (const [level, unitId, child] of [['area', ids.area, ids.region], ['region', ids.region, ids.branch],
			['branch', ids.branch, ids.service], ['service_area', ids.service, ids.empty]]) {
			const response = await fetchRoute(`${base}/groups/WHM?${rootFilter}&pi=12&level=${level}&unitId=${unitId}`, operatorToken);
			expect(response.status).toBe(200);
			const { items } = await response.json() as { items: { id: string; indicators: IofnReport['indicators'] }[] };
			expect(items.find(({ id }) => id === child)?.indicators[0]?.pi).toBe(12);
			expect(items.some(({ id }) => id === ids.hidden)).toBe(false);
		}

		type UnitPage = { items: { id: string; level: string; scopeLabel?: string; indicators: IofnReport['indicators'] }[]; nextCursor: string | null;
			targetRevision: number; snapshot?: Pick<IofnReport, 'asOf' | 'ruleRevision' | 'ticketRevision'> };
		const byLevel = `${base}/groups/WHM?${rootFilter}&pi=12`;
		for (const [level, expected] of [['region', ids.region], ['branch', ids.branch], ['service_area', ids.service], ['workzone', ids.visible]]) {
			const direct = await fetchRoute(`${byLevel}&groupBy=${level}`, operatorToken);
			expect(direct.status).toBe(200);
			const { items } = await direct.json() as UnitPage;
			expect(items.find(({ id }) => id === expected)).toMatchObject({ level, indicators: [{ pi: 12, comply: 52 }] });
			expect(items.some(({ id }) => id === ids.hidden)).toBe(false);
		}
		const areaWorkzones = await fetchRoute(`${byLevel}&groupBy=workzone&level=area&unitId=${ids.area}`, operatorToken);
		expect(await areaWorkzones.json()).toMatchObject({ items: expect.arrayContaining([
			{ id: ids.visible, level: 'workzone', parentId: ids.service, name: 'Terlihat', scopeLabel: 'Region sintetis / Branch sintetis / Service Area sintetis',
				indicators: [{ pi: 12, real: 52 * 100 / 53, status: 'achieved', comply: 52, notComply: 1, unassessable: 1 }] }
		]) });
		const serviceWorkzones = `${byLevel}&groupBy=workzone&level=service_area&unitId=${ids.service}`;
		const withinService = await (await fetchRoute(serviceWorkzones, operatorToken)).json() as UnitPage;
		expect(withinService.items.map(({ id }) => id).sort()).toEqual([ids.empty, ids.visible].sort());
		const snapshot = withinService.snapshot;
		expect(snapshot).toMatchObject({ ruleRevision: scoped.ruleRevision, ticketRevision: scoped.ticketRevision });
		if (!snapshot) throw new Error('missing_iofn_group_snapshot');
		const cellQuery = new URLSearchParams({
			month: reportMonth, asOf: snapshot.asOf, ruleRevision: String(snapshot.ruleRevision), ticketRevision: String(snapshot.ticketRevision),
			targetRevision: String(withinService.targetRevision), level: 'workzone', unitId: ids.visible, result: 'not_comply'
		});
		const cellTickets = await fetchRoute(`${base}/metrics/12/details?${cellQuery}`, operatorToken);
		expect(cellTickets.status).toBe(200);
		expect(await cellTickets.json()).toMatchObject({ items: [{ incident: prefix + '-53' }], nextCursor: null });
		expect(await (await fetchRoute(`${serviceWorkzones}&after=${ids.outside}`, operatorToken)).json()).toEqual({
			targetRevision: 1, items: [], nextCursor: null
		});
		expect((await fetchRoute(`${byLevel}&groupBy=region&level=branch&unitId=${ids.branch}`, operatorToken)).status).toBe(400);
		const workzonePage = await (await fetchRoute(`${byLevel}&groupBy=workzone`)).json() as UnitPage;
		expect(workzonePage.items).toHaveLength(50);
		expect(workzonePage.nextCursor).toBeTruthy();
		const remainder = await (await fetchRoute(`${byLevel}&groupBy=workzone&after=${workzonePage.nextCursor}`)).json() as UnitPage;
		expect(remainder.items).toHaveLength(4);
		expect(remainder.nextCursor).toBeNull();
		expect(new Set([...workzonePage.items, ...remainder.items].map(({ id }) => id)).size).toBe(54);

		const detailQuery = new URLSearchParams({
			month: reportMonth, asOf: scoped.asOf, ruleRevision: String(scoped.ruleRevision), targetRevision: String(scoped.targetRevision),
			ticketRevision: String(scoped.ticketRevision), result: 'comply'
		});
		const detail = `${base}/metrics/12/details`;
		const first = await fetchRoute(`${detail}?${detailQuery}`, operatorToken);
		expect(first.status).toBe(200);
		const one = await first.json() as { items: { id: string }[]; nextCursor: string };
		expect(one.items).toHaveLength(50);
		detailQuery.set('after', one.nextCursor);
		const two = await (await fetchRoute(`${detail}?${detailQuery}`, operatorToken)).json() as typeof one;
		expect(two.items).toHaveLength(2);
		expect(two.items.some(({ id }) => one.items.some((item) => item.id === id))).toBe(false);
		detailQuery.delete('after');
		detailQuery.set('result', 'excluded');
		expect((await fetchRoute(`${detail}?${detailQuery}`, operatorToken)).status).toBe(403);
		const excluded = await fetchRoute(`${detail}?${detailQuery}`);
		expect(excluded.status).toBe(200);
		expect(await excluded.json()).toMatchObject({ items: [{ incident: prefix + '-55', exclusionReasons: ['POWER'] }] });

		const old = `/api/pengawalan/pemenangan-balnus/mttr-cnop?${rootFilter}&level=branch`;
		expect((await event.handle(request(old, operatorToken))).status).toBe(404);
		await client`INSERT INTO pengawalan_topics(slug,title,summary,area_id,start_date,end_date,destination,internal_path,publication,created_by,updated_by)
			VALUES(${'iofn-test-' + key}, 'Event sintetis','',${ids.area},${reportMonth + '-01'}::date,${month + '-01'}::date,'cnop',
				'/pengawalan/pemenangan-balnus','published',${ids.root},${ids.root})`;
		expect(await (await event.handle(request(old, operatorToken))).json()).toMatchObject({ rows: [{
			unitId: ids.branch, metrics: { critical: { comply: 52, not_comply: 1, unassessable: 1 } }
		}] });

		const targets = defaultIofnTargets.map((target) => target.pi === 12 ? { ...target, lower: 10000 } :
			target.pi === 3 ? { ...target, lower: 5000 } : target.pi === 11 ? { ...target, lower: 0 } : target);
		const payload = { currentPassword: password, effectiveMonth: scheduledMonth, expectedRevision: 1, targets };
		expect((await fetchRoute(admin, operatorToken, payload)).status).toBe(403);
		expect((await fetchRoute(admin, adminToken, payload, false)).status).toBe(403);
		expect((await fetchRoute(admin, adminToken, { ...payload, currentPassword: 'incorrect' })).status).toBe(403);
		expect((await fetchRoute(admin, adminToken, { ...payload, effectiveMonth: reportMonth })).status).toBe(400);
		const preview = await fetchRoute(admin + '/preview', adminToken, {
			month: reportMonth, effectiveMonth: scheduledMonth, expectedRevision: 1, targets
		});
		expect(preview.status).toBe(200);
		const compared = await preview.json() as { before: IofnReport['indicators']; after: IofnReport['indicators'] };
		expect(compared.after[11]).toMatchObject({ pi: 12, real: expect.any(Number),
			status: 'below_target', comply: 52, notComply: 2, excluded: 1, unassessable: 1 });
		expect(compared.before[2]?.segments?.[0]).toMatchObject({ segment: 'regular', real: 100, status: 'achieved' });
		expect(compared.after[2]?.segments?.[0]).toMatchObject({ segment: 'regular', real: 100, status: 'achieved' });
		expect(compared.before[10]).toMatchObject({ pi: 11, real: 0, status: 'below_target' });
		expect(compared.after[10]).toMatchObject({ pi: 11, real: 0, status: 'achieved' });
		const submissions = await Promise.all([fetchRoute(admin, adminToken, payload), fetchRoute(admin, adminToken, payload)]);
		expect(submissions.map(({ status }) => status).sort()).toEqual([200, 409]);
		expect(await (await fetchRoute(`${admin}?month=${scheduledMonth}`)).json()).toMatchObject({ config: { revision: 2, targets } });
		expect(await (await fetchRoute(`${admin}?month=${month}`)).json()).toMatchObject({ config: { revision: 1 } });
		expect((await readSummary()).targetRevision).toBe(1);
		expect(await client<{ action: string }[]>`SELECT action FROM audit_events WHERE actor_id=${ids.root}`)
			.toEqual([{ action: 'iofn.targets_published' }]);
		detailQuery.set('result', 'comply');
		detailQuery.set('ticketRevision', String(scoped.ticketRevision + 1));
		expect((await fetchRoute(`${detail}?${detailQuery}`, operatorToken)).status).toBe(409);
		await client.begin(async (tx) => {
			await tx`LOCK TABLE tickets IN ACCESS EXCLUSIVE MODE`;
			const delayed = await fetchRoute(`${base}/groups/WHF?${rootFilter}&groupBy=workzone&pi=1`, operatorToken);
			expect(delayed.status).toBe(200);
			const body = await delayed.json() as { items: { indicators: IofnReport['indicators'] }[] };
			expect(body.items[0]?.indicators[0]).toEqual({ pi: 1, real: null, status: 'calculation_limited' });
			fixedDetails.set('unitId', ids.visible);
			fixedDetails.set('segment', 'regular');
			fixedDetails.set('result', 'comply');
			const delayedDetails = await readFixed(3);
			expect(delayedDetails.status).toBe(503);
			expect(await delayedDetails.json()).toEqual({ error: 'iofn_unavailable' });
		});
		expect((await readSummary()).indicators[0]).toEqual(scoped.indicators[0]);
		await client`DELETE FROM role_permissions WHERE role_id=${ids.role} AND permission_id IN (SELECT id FROM permissions WHERE code='pengawalan.read')`;
		expect((await fetchRoute(`${base}/summary?${rootFilter}`, operatorToken)).status).toBe(403);
	} finally {
		const ids = fixtureIds;
		if (ids) await client.begin(async (tx) => {
			await tx`DELETE FROM audit_events WHERE actor_id=${ids.root}`;
			await tx`DELETE FROM iofn_daily_snapshots WHERE unit_id=${ids.branch} OR unit_id IN (
				SELECT w.id FROM workzones w JOIN service_areas s ON s.id=w.service_area_id WHERE s.branch_id=${ids.branch})`;
			await tx`DELETE FROM iofn_targets WHERE revision_id IN (SELECT id FROM iofn_target_revisions WHERE created_by=${ids.root})`;
			await tx`DELETE FROM iofn_target_revisions WHERE created_by=${ids.root}`;
			await tx`DELETE FROM pengawalan_topics WHERE area_id=${ids.area}`;
			await tx`DELETE FROM tickets WHERE incident LIKE ${prefix + '-%'}`;
			await tx`DELETE FROM user_scopes WHERE user_id=${ids.operator}`;
			await tx`DELETE FROM sessions WHERE user_id IN (${ids.root},${ids.operator})`;
			await tx`DELETE FROM users WHERE id IN (${ids.root},${ids.operator})`;
			await tx`DELETE FROM role_permissions WHERE role_id=${ids.role}`;
			await tx`DELETE FROM roles WHERE id=${ids.role}`;
			await tx`DELETE FROM workzones WHERE service_area_id IN (SELECT id FROM service_areas WHERE branch_id=${ids.branch})`;
			await tx`DELETE FROM service_areas WHERE branch_id=${ids.branch}`;
			await tx`DELETE FROM branches WHERE id=${ids.branch}`;
			await tx`DELETE FROM regions WHERE id=${ids.region}`;
			await tx`DELETE FROM areas WHERE id=${ids.area}`;
		});
		await client.close();
		await closeDatabase();
	}
}, 20000);
