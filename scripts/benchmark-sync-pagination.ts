import { scanNossaAdaptiveWindowPages } from '../apps/worker/src/nossa-adaptive-window';
import type { NossaPageFetcher } from '../apps/worker/src/nossa-window-driver';

const first = '2026-12-04 08:00:00';
const second = '2026-12-04 08:00:01';
const request = { baseUrl: 'https://fixture.invalid', resource: 'nossa' as const, dateFrom: first, dateTo: first, limit: 1000 };

function fixture(count: number, statusDate = first, prefix = 'SIM') {
	return Array.from({ length: count }, (_, index) => ({
		incident: `${prefix}-${index}`, status: 'BACKEND', sourceStatusDate: statusDate,
		sourceLastUpdate: null, sourceRow: {}
	}));
}

async function measure(name: string, rows: ReturnType<typeof fixture>, limit: number, end: string, removeFirstAfterPage = false, preSplit = false) {
	let requests = 0;
	let rowsTransferred = 0;
	const fetchPage: NossaPageFetcher = async ({ resource, limit, offset, dateFrom, dateTo }) => {
		const pool = removeFirstAfterPage && requests !== 0 ? rows.slice(1) : rows;
		requests++;
		const observations = pool.filter(row => row.sourceStatusDate >= dateFrom && row.sourceStatusDate <= dateTo)
			.slice(offset, offset + limit);
		rowsTransferred += observations.length;
		return { ok: true, page: { ok:true, requestedResource: resource, observedResource: resource,
			generatedAt: first, offset, limit, rowCount: observations.length, rejections: [], observations } };
	};
	const ranges = preSplit ? [[first, first], [second, second]] : [[first, end]];
	const results = [];
	for (const [dateFrom, dateTo] of ranges) {
		if (!dateFrom || !dateTo) throw new Error('fixture_window_missing');
		results.push(await scanNossaAdaptiveWindowPages({ ...request, limit, dateFrom, dateTo }, fetchPage));
	}
	const unique = new Set(results.flatMap(result => result.observations.map(row => row.incident))).size;
	console.log(JSON.stringify({ name, limit, requests, rowsTransferred, unique, missingFromInitialSet: rows.length - unique,
		states: results.map(result => result.scanState), coverageProven: results.every(result => result.coverageProven) }));
}

for (const count of [999, 1000, 1001, 3500, 5999, 6000, 6001]) {
	await measure(`same_second_${count}`, fixture(count), 1000, first);
}
await measure('offset_shift_after_first_page', fixture(4), 2, first, true);
await measure('two_dense_seconds', [...fixture(3500, second, 'NEW'), ...fixture(3500)], 1000, second);
await measure('two_dense_seconds_pre_split', [...fixture(3500, second, 'NEW'), ...fixture(3500)], 1000, second, false, true);

// Time is in minutes. The provider exposes a row only after publication and filters by event time.
const timeline = [
	{ event: 104, published: 106 },
	{ event: 104, published: 112 },
	{ event: 105, published: 122 },
	{ event: 110, published: 141 },
	{ event: 101, published: 171 },
	{ event: 115, published: 115 },
	{ event: 125, published: 125 }
];
const observationTimes = Array.from({ length: 51 }, (_, index) => 102 + index * 2)
	.filter(time => time < 114 || time >= 128);

function replayTimeline(overlap: number, recoverFromLastPoll: boolean, reconcile: boolean) {
	const seen = new Set<number>();
	let requests = 0;
	let rowsTransferred = 0;
	let previousPoll = 100;
	const query = (from: number, to: number, observedAt: number) => {
		requests++;
		timeline.forEach((row, id) => {
			if (row.event > from && row.event <= to && row.published <= observedAt) {
				seen.add(id);
				rowsTransferred++;
			}
		});
	};
	for (const now of observationTimes) {
		query(recoverFromLastPoll ? Math.min(now - overlap, previousPoll) : now - overlap, now, now);
		if (reconcile && (now === 140 || now === 180)) query(99, now, now);
		previousPoll = now;
	}
	return { overlapMinutes: overlap, recoverFromLastPoll, reconcile, requests, rowsTransferred,
		unique: seen.size, missing: timeline.length - seen.size };
}
for (const overlap of [2, 5, 10, 15, 30, 60]) {
	console.log(JSON.stringify(replayTimeline(overlap, false, false)));
}
console.log(JSON.stringify(replayTimeline(2, true, false)));
console.log(JSON.stringify(replayTimeline(5, true, true)));
