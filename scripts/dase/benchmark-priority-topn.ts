import type { SQL } from 'bun';

/** Compares two plans for the first open page in a single authorized synthetic area. */
export async function comparePriorityTopN(db: SQL, areaId: string) {
	const workzones = `SELECT w.id FROM public.workzones w
		JOIN public.service_areas sa ON sa.id=w.service_area_id AND sa.active
		JOIN public.branches b ON b.id=sa.branch_id AND b.active
		JOIN public.regions r ON r.id=b.region_id AND r.active
		JOIN public.areas a ON a.id=r.area_id AND a.active AND a.is_scope_grantable
		WHERE w.active AND a.id=$1::uuid`;
	const priority = `CASE WHEN t.booking_at IS NOT NULL OR upper(btrim(t.customer_type)) IN
		('HVC_DIAMOND','HVC DIAMOND','DIAMOND','HVC_PLATINUM','HVC PLATINUM','PLATINUM') THEN 0 ELSE 1 END`;
	const projection = `t.id,t.reported_at,t.reported_at::text AS cursor_time,${priority} AS priority`;
	const order = 'ORDER BY priority,reported_at DESC NULLS LAST,id DESC LIMIT 51';
	type PageRow = { id:string; cursor_time:string|null; priority:0|1 };
	let cursor: PageRow | undefined;
	for (const pageNumber of [1,2]) {
		const args = cursor ? [areaId,cursor.priority,cursor.cursor_time,cursor.id] : [areaId];
		const seek = !cursor ? '' : `AND ((${priority}) > $2::int OR ((${priority})=$2::int AND (
			($3::timestamptz IS NULL AND t.reported_at IS NULL AND t.id<$4::uuid) OR
			($3::timestamptz IS NOT NULL AND (t.reported_at<$3::timestamptz OR
				(t.reported_at=$3::timestamptz AND t.id<$4::uuid) OR t.reported_at IS NULL))
		)))`;
		const candidates = [
			{ name:'global_top_n', statement:`WITH scope AS (${workzones})
				SELECT ${projection} FROM scope w JOIN public.tickets t ON t.workzone_id=w.id
				WHERE t.lifecycle='open' ${seek} ${order}` },
			{ name:'per_workzone_top_n', statement:`WITH scope AS (${workzones})
				SELECT page.* FROM scope w CROSS JOIN LATERAL (
					SELECT ${projection} FROM public.tickets t WHERE t.lifecycle='open' AND t.workzone_id=w.id ${seek} ${order}
				) page ${order}` }
		];
		const expected = await db.unsafe(candidates[0]!.statement,args) as readonly PageRow[];
		if (expected.length !== 51 || expected.some(row=>row.id===cursor?.id)) throw new Error('dase_priority_fixture_has_wrong_size');
		for (const candidate of candidates) {
			const results = [];
			for (let run=0;run<5;run++) {
				const actual = await db.unsafe(candidate.statement,args) as readonly PageRow[];
				if (actual.length !== expected.length || actual.some((row,i)=>row.id!==expected[i]?.id)) {
					throw new Error('dase_priority_fixture_order_changed');
				}
				const [explain] = await db.unsafe('EXPLAIN (ANALYZE,BUFFERS,TIMING OFF,FORMAT JSON) '+candidate.statement,args);
				const [entry] = explain?.['QUERY PLAN'] ?? [];
				results.push({ elapsed: entry?.['Execution Time'], hits:entry?.Plan?.['Shared Hit Blocks'] });
			}
			console.log(JSON.stringify({plan:candidate.name,pageNumber,matchingRows:expected.length,results}));
		}
		// Row 51 is the lookahead. Continue strictly after row 50.
		cursor = expected[49];
	}
}
