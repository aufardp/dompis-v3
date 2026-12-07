import { formatNossaWibSecond, scanNossaAdaptiveWindowPages } from '../apps/worker/src/nossa-adaptive-window';
import { scanNossaWindowPages, type NossaPageFetcher } from '../apps/worker/src/nossa-window-driver';
import type { NossaWindowObservation } from '../packages/contracts/src/nossa-window-response';

const start = Date.parse('2026-12-04T08:00:00+07:00') / 1000;
const end = start + 7;
const size = 1000;
const maxWindows = 16;
const request = { baseUrl: 'https://fixture.invalid', resource: 'nossa' as const, limit: size };
const bound = (second: number) => formatNossaWibSecond(second);
type Strategy = 'offset' | 'split_at_ceiling' | 'split_on_full' | 'split_after_two_full' | 'split_with_boundary_overlap';
type Scan = { observations: readonly NossaWindowObservation[]; unresolved: boolean; coverageProven: false };

async function earlySplit(fetchPage: NossaPageFetcher, fullPagesBeforeSplit: number, overlapUpperBound: boolean): Promise<Scan> {
	const kept = new Map<string, NossaWindowObservation>();
	let visited = 0;
	let unresolved = false;
	const save = (rows: readonly NossaWindowObservation[], from: number, to: number) => {
		for (const row of rows) {
			const clock = Date.parse(row.sourceStatusDate ?? '');
			if (clock >= from * 1000 && clock < (to + 1) * 1000) kept.set(row.incident, row);
		}
	};
	const visit = async (from: number, to: number): Promise<void> => {
		if (visited >= maxWindows) {
			unresolved = true;
			return;
		}
		visited++;
		const window = { ...request, dateFrom: bound(from), dateTo: bound(to + Number(overlapUpperBound)) };
		const cached = new Map<number, Awaited<ReturnType<NossaPageFetcher>>>();
		const fetchWithCache: NossaPageFetcher = query => {
			const page = cached.get(query.offset);
			return page ? Promise.resolve(page) : fetchPage(query);
		};
		for (let i = 0; i < fullPagesBeforeSplit && i * size <= 5000; i++) {
			const offset = i * size;
			const page = await fetchPage({ ...window, offset });
			cached.set(offset, page);
			if (!page.ok || page.page.observations.length < size || from === to) {
				const result = await scanNossaWindowPages(window, fetchWithCache);
				save(result.observations, from, to);
				unresolved ||= result.scanState !== 'observed_end';
				return;
			}
			save(page.page.observations, from, to);
		}
		const mid = from + Math.floor((to - from) / 2);
		await visit(mid + 1, to);
		await visit(from, mid);
	};
	await visit(start, end);
	return { observations: [...kept.values()], unresolved, coverageProven: false };
}

function fixture(density: readonly number[], fractional = false) {
	return density.flatMap((count, second) => Array.from({ length: count }, (_, index) => ({
		incident: `S${second}-${index}`, status: 'BACKEND',
		sourceStatusDate: new Date((start + second) * 1000 + (fractional ? 500 : 0)).toISOString(),
		sourceLastUpdate: null, sourceRow: {}
	}))).sort((a, b) => b.sourceStatusDate.localeCompare(a.sourceStatusDate));
}

async function measure(name: string, density: readonly number[], strategy: Strategy, fractional = false, changes = false, report = true) {
	const rows = fixture(density, fractional);
	let requests = 0;
	let transferred = 0;
	const fetchPage: NossaPageFetcher = async ({ resource, dateFrom, dateTo, offset, limit }) => {
		const visible = changes && requests > 0 ? rows.slice(1) : rows;
		const from = Date.parse(`${dateFrom.replace(' ', 'T')}+07:00`);
		const to = Date.parse(`${dateTo.replace(' ', 'T')}+07:00`);
		const observations = visible.filter(row => {
			const clock = Date.parse(row.sourceStatusDate);
			return clock >= from && clock <= to;
		}).slice(offset, offset + limit);
		requests++;
		transferred += observations.length;
		return { ok: true, page: { ok:true, requestedResource: resource, observedResource: resource,
			generatedAt: new Date(0).toISOString(), limit, offset, rowCount: observations.length, rejections: [], observations } };
	};
	const input = { ...request, dateFrom: bound(start), dateTo: bound(end) };
	let result: Scan;
	if (strategy === 'split_on_full' || strategy === 'split_after_two_full' || strategy === 'split_with_boundary_overlap') {
		result = await earlySplit(fetchPage, strategy === 'split_after_two_full' ? 2 : 1, strategy === 'split_with_boundary_overlap');
	}
	else {
		const scan = strategy === 'offset' ? await scanNossaWindowPages(input, fetchPage) : await scanNossaAdaptiveWindowPages(input, fetchPage);
		result = { observations: scan.observations, unresolved: scan.scanState !== 'observed_end', coverageProven: scan.coverageProven };
	}
	const unique = new Set(result.observations.map(row => row.incident)).size;
	if (result.coverageProven || unique > rows.length) throw new Error('fixture_invariant_failed');
	const counts = new Map<string, number>();
	for (const row of result.observations) {
		const key = row.sourceStatusDate ?? '';
		counts.set(key, (counts.get(key) ?? 0) + 1);
	}
	const hotShare = unique ? [...counts.values()].sort((a, b) => b - a).slice(0, 2).reduce((a, b) => a + b, 0) / unique : 0;
	const metrics = { name, strategy, requests, transferred, unique, missing: rows.length - unique,
		unresolved: result.unresolved, coverageProven: result.coverageProven };
	if (report) console.log(JSON.stringify(metrics));
	return { ...metrics, hotShare };
}

for (const strategy of ['offset', 'split_at_ceiling', 'split_on_full', 'split_after_two_full', 'split_with_boundary_overlap'] as const) {
	await measure('sparse', [20, 30, 20, 40, 20, 40, 20, 30], strategy);
	await measure('medium', [150, 150, 150, 150, 150, 150, 150, 150], strategy);
	await measure('uniform_dense', [1400, 1400, 1400, 1400, 1400, 1400, 1400, 1400], strategy);
	await measure('skewed_burst', [0, 0, 0, 0, 0, 0, 3500, 3500], strategy);
	await measure('saturated_second', [0, 0, 0, 0, 0, 0, 0, 6100], strategy);
	await measure('moving_window', [0, 0, 0, 0, 0, 0, 600, 600], strategy, false, true);
	await measure('fractional_bounds', [400, 400, 400, 400, 400, 400, 400, 400], strategy, true);
}

// Replay actual scanner costs with one window arriving each minute and one slot every 3s.
const patterns = {
	sparse: [20, 30, 20, 40, 20, 40, 20, 30],
	uniform: [1400, 1400, 1400, 1400, 1400, 1400, 1400, 1400],
	clustered: [0, 0, 0, 0, 0, 0, 3500, 3500],
	saturated: [0, 0, 0, 0, 0, 0, 0, 6100]
};
type Pattern = keyof typeof patterns;
const outcomes = new Map<Pattern, Awaited<ReturnType<typeof measure>>[]>();
for (const name of ['sparse', 'uniform', 'clustered', 'saturated'] as const) {
	outcomes.set(name, await Promise.all([
		measure(name, patterns[name], 'split_at_ceiling', false, false, false),
		measure(name, patterns[name], 'split_on_full', false, false, false)
	]));
}

const sequence = (count: number, select: (index: number) => Pattern) => Array.from({ length: count }, (_, index) => select(index));
const workloads = {
	clustered_stable: sequence(24, () => 'clustered'),
	uniform_stable: sequence(24, () => 'uniform'),
	regime_shift: sequence(24, index => index < 8 ? 'sparse' : index < 16 ? 'clustered' : 'uniform'),
	isolated_bursts: sequence(24, index => index % 6 === 5 ? 'clustered' : 'sparse'),
	mixed_dense: sequence(24, index => index % 4 === 3 ? 'saturated' : index % 2 === 0 ? 'uniform' : 'clustered')
};
for (const [workload, windows] of Object.entries(workloads)) {
	for (const policy of ['baseline', 'early_always', 'ema_volume', 'ema_volume_and_skew'] as const) {
		let estimatedRows = 0;
		let estimatedSkew = 0;
		let requests = 0;
		let transferred = 0;
		let misses = 0;
		let early = 0;
		let finish = 0;
		const lags: number[] = [];
		windows.forEach((pattern, index) => {
			const tryEarly = policy === 'early_always' || (estimatedRows >= 5000 &&
				(policy === 'ema_volume' || (policy === 'ema_volume_and_skew' && estimatedSkew >= 0.65)));
			const result = outcomes.get(pattern)?.[Number(tryEarly)];
			if (!result) throw new Error('missing_fixture_strategy');
			early += Number(tryEarly);
			requests += result.requests;
			transferred += result.transferred;
			misses += result.missing;
			const arrival = index * 60;
			finish = Math.max(arrival, finish) + 3 * result.requests;
			lags.push(finish - arrival);
			if (!result.unresolved) {
				estimatedRows = (estimatedRows + result.unique) / 2;
				estimatedSkew = (estimatedSkew + result.hotShare) / 2;
			}
		});
		const p95 = lags.sort((a,b) => a-b)[Math.ceil(lags.length * 0.95) - 1];
		console.log(JSON.stringify({ workload, policy, windows: windows.length, requests, transferred, misses,
			early, modelLagP95Seconds: p95, finalLagSeconds: finish - (windows.length - 1) * 60 }));
	}
}
