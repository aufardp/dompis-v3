<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { iofnCatalog, iofnGroups, iofnLevelLabels, iofnLevels, iofnWhfViews, jakartaDate, mttrCnopMonthBounds, mttrCnopMetrics,
		mttrCnopReportMetrics, ttrRatesAtTarget, type IofnGroup, type IofnLocation, type IofnReport, type IofnUnit,
		type IofnWhfView, type MttrCnopDetailResult, type MttrCnopMetric, type WhfSegment } from '@dompis/contracts';
	import TableCapture from '#lib/components/TableCapture.svelte';
	import { pengawalanRequest } from './client.js';
	import { iofnAchPercent, iofnPercent, iofnStatusLabels, iofnTargetLabel, iofnTimestamp, type IofnGroupRows,
		type IofnGroupUnit, type IofnTicketSnapshot } from './iofn-client';
	import IofnDetails from './IofnDetails.svelte';
	import IofnOverviewTable from './IofnOverviewTable.svelte';
	import IofnWhfDetail from './IofnWhfDetail.svelte';
	import TtrKpiTable from './TtrKpiTable.svelte';
	import WhfKpiTable from './WhfKpiTable.svelte';

	const groups = Object.keys(iofnGroups) as IofnGroup[];
	const whfViews = Object.keys(iofnWhfViews) as IofnWhfView[];
	const currentMonth = jakartaDate().slice(0, 7);
	const root = '/api/pengawalan/iofn';
	const month = $derived(page.url.searchParams.get('month') ?? currentMonth);
	const tab = $derived(groups.find((key) => key === page.url.searchParams.get('group')));
	const filterPi = $derived(iofnCatalog.find((entry) => entry.group === tab && String(entry.pi) === page.url.searchParams.get('pi'))?.pi);
	const whfView = $derived(tab === 'WHF' ? whfViews.find((key) => key === page.url.searchParams.get('whfView')) ??
		(filterPi === 1 ? 'assurance' : filterPi === 2 ? 'availability' : 'ttr') : undefined);
	const level = $derived(iofnLevels.find((key) => key === page.url.searchParams.get('level')));
	const unitId = $derived(page.url.searchParams.get('unitId'));
	const validLocation = $derived((level && unitId) || (!page.url.searchParams.has('level') && !page.url.searchParams.has('unitId')));
	const breakdownLevels = $derived(iofnLevels.slice(level ? iofnLevels.indexOf(level) + 1 : 0));
	const groupByParam = $derived(page.url.searchParams.get('groupBy'));
	const selectedBreakdown = $derived(breakdownLevels.find((key) => key === groupByParam));
	const breakdownLevel = $derived.by(() => {
		if (!tab && groupByParam === 'summary') return undefined;
		if (!level) return selectedBreakdown ?? 'branch';
		return selectedBreakdown ?? (tab ? breakdownLevels[0] : undefined);
	});
	const showBreakdownFirst = $derived(!level || selectedBreakdown !== undefined);
	const whmCatalog = new Map<MttrCnopMetric, typeof iofnCatalog[number]>();
	for (const indicator of iofnCatalog) if (indicator.metric) whmCatalog.set(indicator.metric, indicator);
	const whmColumns = $derived(mttrCnopReportMetrics.filter((metric) => !filterPi ||
		whmCatalog.get(metric)?.pi === filterPi));
	const useWhmKpi = $derived(tab === 'WHM' && whmColumns.length > 0);
	const fixedView = $derived(tab === 'ENT' ? 'ent' : whfView);
	const useKpiMatrix = $derived(!tab || useWhmKpi || fixedView !== undefined);
	let draftMonth = $state(currentMonth);
	$effect(() => { draftMonth = month; });

	let report = $state<IofnReport | null>(null);
	type BreakdownUnit = IofnGroupUnit & { snapshot?: IofnTicketSnapshot };
	let groupRows = $state<BreakdownUnit[]>([]);
	let next = $state<string | null>(null);
	let loading = $state(true);
	let unitsLoading = $state(false);
	let error = $state('');
	let groupError = $state('');
	let detail = $state<{ report: IofnReport; pi: number; result?: MttrCnopDetailResult | undefined; segment?: WhfSegment | undefined } | null>(null);
	let whmTable = $state<HTMLTableElement>();
	let whmMobileMetric = $state<MttrCnopMetric>();
	let fixedTable = $state<HTMLTableElement>();
	let fixedMobileMetric = $state<string>();
	let overviewTable = $state<HTMLTableElement>();
	let refreshed = $state(0);
	let pending: AbortController | undefined;
	const shown = $derived(iofnCatalog.filter(({ group, pi }) => (!tab || group === tab) && (!filterPi || pi === filterPi)));
	const breakdownIndicators = $derived(shown);
	const parentLocation = $derived.by(() => {
		const location = report?.location;
		const parentLevel = location ? iofnLevels[iofnLevels.indexOf(location.level) - 1] : undefined;
		return location?.parentId && parentLevel ? { level: parentLevel, id: location.parentId } : null;
	});

	function href(changes: Record<string, string | null>) {
		const params = new URLSearchParams(page.url.searchParams.toString());
		for (const [key, value] of Object.entries(changes)) {
			if (value === null) params.delete(key);
			else params.set(key, value);
		}
		return `${page.url.pathname}${params.size ? '?' + params : ''}`;
	}

	function locationHref(location: IofnLocation | null, drill = false) {
		const nextLevel = location ? iofnLevels[iofnLevels.indexOf(location.level) + 1] : undefined;
		return href({ level: location?.level ?? null, unitId: location?.id ?? null,
			groupBy: drill && !tab ? nextLevel ?? null : null });
	}

	function reportParams(reportMonth: string, location: Pick<IofnUnit, 'level' | 'id'> | null) {
		const params = new URLSearchParams({ month: reportMonth });
		if (location) { params.set('level', location.level); params.set('unitId', location.id); }
		return params;
	}

	function errorMessage(cause: unknown) { return cause instanceof Error ? cause.message : 'Data IOFN belum dapat dimuat.'; }

	function whmRows(units: readonly BreakdownUnit[], drill: boolean) {
		return units.map((unit) => ({ unitId: unit.id, name: unit.name,
			...(drill ? { href: locationHref(unit, true) } : {}), ...(unit.scopeLabel ? { scopeLabel: unit.scopeLabel } : {}),
			metrics: Object.fromEntries(whmColumns.map((metric) => {
				const result = unit.indicators.find((indicator) => indicator.pi === whmCatalog.get(metric)?.pi);
				return [metric, { comply: result?.comply ?? 0, not_comply: result?.notComply ?? 0 }];
			})) }));
	}

	function whmRates(comply: number, notComply: number, metric: MttrCnopMetric) {
		const indicator = whmCatalog.get(metric);
		return ttrRatesAtTarget(comply, notComply, report?.targets.find(({ pi }) => pi === indicator?.pi)?.lower ?? null);
	}

	function openWhmCount(unit: BreakdownUnit | undefined, metric: MttrCnopMetric, result: MttrCnopDetailResult) {
		const indicator = whmCatalog.get(metric);
		if (!unit || !report || !indicator) return;
		detail = { pi: indicator.pi, result, report: { ...report, ...unit.snapshot, location: unit, indicators: unit.indicators } };
	}

	function openCount(units: readonly BreakdownUnit[], grouped: boolean, id: string, pi: number,
		result?: MttrCnopDetailResult, segment?: WhfSegment) {
		const unit = units.find((row) => row.id === id);
		if (!report || !unit) return;
		detail = { pi, result, segment, report: { ...report, ...unit.snapshot,
			location: grouped ? unit : report.location, indicators: unit.indicators } };
	}

	async function loadBreakdown(config: IofnReport, group: IofnGroup | 'all', groupBy: typeof iofnLevels[number],
		pi: number | undefined, view: IofnWhfView | undefined, signal: AbortSignal, after?: string) {
		unitsLoading = true;
		groupError = '';
		try {
			const params = reportParams(config.month, config.location);
			params.set('groupBy', groupBy);
			if (after) params.set('after', after);
			if (view) params.set('whfView', view);
			else if (pi) params.set('pi', String(pi));
			const result = await pengawalanRequest<IofnGroupRows>(`${root}/groups/${group}?${params}`, { signal });
			if (signal.aborted) return;
			if (config.targetRevision !== result.targetRevision) {
				throw new Error('Target IOFN telah berubah. Muat ulang laporan untuk melanjutkan.');
			}
			const snapshot = result.snapshot;
			const units = snapshot ? result.items.map((unit) => ({ ...unit, snapshot })) : result.items;
			groupRows = after ? [...groupRows, ...units] : units;
			next = result.nextCursor;
		} catch (cause) { if (!signal.aborted) groupError = errorMessage(cause); }
		finally { if (!signal.aborted) unitsLoading = false; }
	}

	async function loadSummary(params: URLSearchParams, signal: AbortSignal) {
		try {
			const data = await pengawalanRequest<IofnReport>(`${root}/summary?${params}`, { signal });
			if (signal.aborted) return;
			report = data;
			loading = false;
		} catch (cause) {
			if (!signal.aborted) { error = errorMessage(cause); loading = false; }
		}
	}

	async function loadOverview(params: URLSearchParams, groupBy: typeof iofnLevels[number], signal: AbortSignal) {
		params.set('groupBy', groupBy);
		try {
			const result = await pengawalanRequest<IofnGroupRows>(`${root}/groups/all?${params}`, { signal });
			if (signal.aborted) return;
			const { overview, snapshot } = result;
			if (!overview || !snapshot) throw new Error('Ringkasan IOFN belum dapat dimuat.');
			report = { ...overview, ...snapshot, targetRevision: result.targetRevision, indicators: [] };
			groupRows = result.items.map((row) => ({ ...row, snapshot }));
			next = result.nextCursor;
			loading = false;
		} catch (cause) {
			if (!signal.aborted) { error = errorMessage(cause); loading = false; }
		}
	}

	$effect(() => {
		refreshed;
		const params = reportParams(month, level && unitId ? { level, id: unitId } : null);
		if (tab) params.set('group', tab);
		if (whfView) params.set('whfView', whfView);
		const abort = new AbortController();
		report = null;
		error = '';
		loading = true;
		if (!tab) {
			pending = abort;
			groupRows = [];
			groupError = '';
			unitsLoading = false;
			next = null;
			detail = null;
		}
		if (!validLocation || !mttrCnopMonthBounds(month) || month > currentMonth) {
			error = 'Bulan laporan atau wilayah tidak valid.';
			loading = false;
		} else if (!tab && breakdownLevel) void loadOverview(params, breakdownLevel, abort.signal);
		else void loadSummary(params, abort.signal);
		return () => abort.abort();
	});

	$effect(() => {
		const group = tab;
		if (!group) return;
		const groupBy = breakdownLevel;
		const pi = filterPi;
		const view = whfView;
		const data = report;
		const abort = new AbortController();
		pending = abort;
		groupRows = [];
		groupError = '';
		unitsLoading = false;
		next = null;
		detail = null;
		if (data && groupBy && view !== 'availability') void loadBreakdown(data, group, groupBy, pi, view, abort.signal);
		return () => abort.abort();
	});
</script>

<section class="pg-stack iofn-dashboard" aria-label="Dashboard IOFN">
	<div class="pg-head">
		<div>
			<h2>Dashboard IOFN</h2>
			{#if report}
				<p class="pg-muted">Dihitung {iofnTimestamp.format(new Date(report.asOf))} WIB</p>
			{/if}
		</div>
		<button class="pg-button" disabled={loading} onclick={() => refreshed++}>Muat ulang</button>
	</div>

	<nav class="iofn-nav" aria-label="Kelompok indikator">
		<a href={href({ group: null, pi: null, whfView: null })} aria-current={!tab ? 'page' : undefined} data-sveltekit-reset="false">Ringkasan</a>
		{#each groups as group (group)}
			<a href={href({ group, pi: null, whfView: group === 'WHF' ? whfView ?? 'ttr' : null })} aria-current={tab === group ? 'page' : undefined} data-sveltekit-reset="false">{group}<span class="group-name"> · {iofnGroups[group]}</span></a>
		{/each}
	</nav>
	{#if whfView}
		<nav class="whf-views" aria-label="Tampilan WHF">
			{#each whfViews as view (view)}
				<a href={href({ whfView: view, pi: null })} aria-current={whfView === view ? 'page' : undefined} data-sveltekit-reset="false">{iofnWhfViews[view].label}</a>
			{/each}
		</nav>
	{/if}

	<div class="report-filters">
		<form class="iofn-form" onsubmit={(event) => { event.preventDefault(); void goto(href({ month: draftMonth }), { reset: false }); }}>
			<label>Bulan laporan (WIB)<input type="month" max={currentMonth} bind:value={draftMonth} required /></label>
			<button class="pg-button" type="submit">Terapkan</button>
		</form>
		{#if breakdownLevels.length && whfView !== 'availability'}
			<label>Tampilkan per
				<select value={breakdownLevel ?? 'summary'} onchange={(event) => void goto(href({ groupBy: event.currentTarget.value }), { reset: false })}>
					{#if !tab}<option value="summary">Ringkasan saja</option>{/if}
					{#each breakdownLevels as unitLevel (unitLevel)}
						<option value={unitLevel}>{iofnLevelLabels[unitLevel]}</option>
					{/each}
				</select>
			</label>
		{/if}
		{#if tab && !whfView}
			<label>Indikator
				<select value={filterPi ?? ''} onchange={(event) => void goto(href({ pi: event.currentTarget.value || null }), { reset: false })}>
					<option value="">Semua PI {tab}</option>
					{#each iofnCatalog.filter(({ group }) => group === tab) as indicator (indicator.pi)}
						<option value={indicator.pi}>{indicator.label}</option>
					{/each}
				</select>
			</label>
		{/if}
	</div>

	{#if error}
		<p class="pg-panel pg-error" role="alert">{error} <a href="/pengawalan/iofn">Buka ringkasan IOFN</a></p>
	{:else if loading}
		<p role="status">Memuat hasil IOFN…</p>
	{:else if report}
		<section class="pg-stack" aria-label="Hasil wilayah">
			{#if report.location}
				<div class="pg-head">
					<div>
						<h2>{report.location.name}</h2>
						<p class="pg-muted">{iofnLevelLabels[report.location.level]}</p>
					</div>
					<div class="scope-links">
						<a class="pg-button" href={locationHref(parentLocation, true)} data-sveltekit-reset="false">Naik satu tingkat</a>
						{#if parentLocation}<a class="pg-button" href={locationHref(null)} data-sveltekit-reset="false">Semua wilayah</a>{/if}
					</div>
				</div>
			{/if}
			{#if whfView === 'availability'}
				{@const measure = report.indicators.find(({ pi }) => pi === 2)}
				<div class="pg-panel pg-scroll">
					<table class="iofn-table" aria-label="Service Availability WHF">
						<thead><tr><th scope="col">Indikator</th><th scope="col" class="iofn-number">Target</th>
							<th scope="col" class="iofn-number">Real</th><th scope="col" class="iofn-number">Ach (%)</th></tr></thead>
						<tbody><tr><th scope="row">Service Availability</th><td class="iofn-number">{iofnTargetLabel(report.targets[1])}</td>
							<td class="iofn-number">{iofnPercent(measure?.real ?? null)}</td>
							<td class="iofn-number availability-ach"><span>{iofnAchPercent(measure?.real ?? null, report.targets[1])}</span>
								<small class="iofn-status" data-state={measure?.status ?? 'unavailable'}>{iofnStatusLabels[measure?.status ?? 'unavailable']}</small></td></tr></tbody>
					</table>
				</div>
			{:else if breakdownLevel && (showBreakdownFirst || useKpiMatrix)}
				{@render wilayah(breakdownLevel)}
			{:else if useKpiMatrix && (!tab || report.location)}
				{@render kpiMatrix([{
					id: report.location?.id ?? 'overview', name: report.location?.name ?? 'Semua wilayah',
					level: report.location?.level ?? 'area', parentId: report.location?.parentId ?? null,
					indicators: report.indicators, ...(report.trends ? { trends: report.trends } : {})
				}], false)}
			{/if}
			{#if !useKpiMatrix}
			<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard access to the horizontally scrolling table.) -->
			<div class="pg-panel pg-scroll" tabindex="0" role="region" aria-label="Tabel hasil indikator IOFN">
				<table class="iofn-table">
					<thead><tr><th scope="col">PI</th><th scope="col">Indikator</th><th scope="col" class="iofn-number">Real</th><th scope="col" class="iofn-number">Target</th><th scope="col">Status</th><th scope="col">Rincian</th></tr></thead>
					{#each (tab ? [tab] : groups) as group (group)}
						{@const indicators = shown.filter((pi) => pi.group === group)}
						{#if indicators.length}
							<tbody>
								{#if !tab}<tr class="iofn-group"><th scope="rowgroup" colspan="6">{iofnGroups[group]} ({group})</th></tr>{/if}
								{#each indicators as indicator (indicator.pi)}
									{@const measure = report.indicators.find(({ pi }) => pi === indicator.pi)}
									<tr>
										<td>{indicator.pi}</td>
										<th scope="row">{indicator.label}{#if indicator.metric}<small class="pg-muted metric-limit">Batas {mttrCnopMetrics[indicator.metric].hours} jam</small>{/if}</th>
										<td class="iofn-number">{iofnPercent(measure?.real ?? null)}</td>
										<td class="iofn-number">{iofnTargetLabel(report.targets[indicator.pi - 1])}</td>
										<td><span class="iofn-status" data-state={measure?.status ?? 'unavailable'}>{iofnStatusLabels[measure?.status ?? 'unavailable']}</span></td>
										<td>{#if indicator.metric && measure}<button class="pg-button detail-button" aria-label={`Rincian ${indicator.label}`} onclick={() => { if (report) detail = { report, pi: indicator.pi }; }}>Lihat</button>
										{:else if measure && (measure.repeat || measure.segments)}<IofnWhfDetail {measure} />
										{:else if measure?.comply !== undefined}{measure.comply} Comply · {measure.notComply ?? 0} Not Comply
										{:else}—{/if}</td>
									</tr>
								{/each}
							</tbody>
						{/if}
					{/each}
				</table>
			</div>
			{:else if useWhmKpi && !filterPi}
				<p class="pg-muted">Transport Service Availability Access* · Belum tersedia</p>
			{/if}
		</section>

		{#if breakdownLevel && !showBreakdownFirst && !useKpiMatrix}{@render wilayah(breakdownLevel)}{/if}

		{#if detail}
			{#key detail}
				<IofnDetails report={detail.report} pi={detail.pi} initialResult={detail.result} segment={detail.segment} overview={!tab} close={() => { detail = null; }}
					reload={() => { detail = null; refreshed++; }} />
			{/key}
		{/if}
	{/if}
</section>

{#snippet kpiMatrix(units: readonly BreakdownUnit[], grouped: boolean)}
	{@const title = !tab ? 'Ringkasan PI IOFN' : whfView ? iofnWhfViews[whfView].label : fixedView === 'ent' ? 'KPI ENT' : 'KPI TTR'}
	<div class="pg-panel pg-stack kpi-panel">
		<div class="pg-head">
			<h2>{grouped && breakdownLevel ? `${!tab || fixedView ? title : 'Rincian'} per ${iofnLevelLabels[breakdownLevel]}` : title}</h2>
			{#if !tab && overviewTable}
				<TableCapture table={overviewTable} filename={`iofn-ringkasan-${month}-${breakdownLevel ?? level ?? 'wilayah'}`} />
			{:else if tab && (!fixedView || fixedTable)}
				<TableCapture table={fixedView ? fixedTable : whmTable} filename={`iofn-${whfView ? `whf-${whfView}` : fixedView ?? 'whm'}-${month}-${breakdownLevel ?? level ?? 'wilayah'}`} />
			{/if}
		</div>
		{#if !tab && report}
			<IofnOverviewTable rows={units.map((unit) => ({ ...unit, ...(grouped ? { href: locationHref(unit, true) } : {}) }))}
				targets={report.targets} regionLabel={grouped && breakdownLevel ? iofnLevelLabels[breakdownLevel] : 'Wilayah'}
				bind:table={overviewTable} onDetail={(id, pi, segment) => openCount(units, grouped, id, pi, undefined, segment)} />
		{:else if fixedView && fixedView !== 'availability' && report}
			<WhfKpiTable rows={units.map((unit) => ({ ...unit, ...(grouped ? { href: locationHref(unit, true) } : {}) }))}
				summary={report.indicators} targets={report.targets} view={fixedView} pi={filterPi}
				onCount={(id, pi, result, segment) => openCount(units, grouped, id, pi, result, segment)}
				bind:table={fixedTable} bind:mobileMetric={fixedMobileMetric} />
		{:else if useWhmKpi}
			<TtrKpiTable columns={whmColumns} rows={whmRows(units, grouped)} bind:table={whmTable} bind:mobileMetric={whmMobileMetric}
				ratesFor={whmRates} onCount={(unitId, metric, result) => openWhmCount(units.find(({ id }) => id === unitId), metric, result)} />
		{/if}
	</div>
{/snippet}

{#snippet wilayah(groupBy: typeof iofnLevels[number])}
	<section class="pg-stack iofn-separation" aria-label="Rincian per wilayah">
		{#if tab && (!useKpiMatrix || !groupRows.length)}<h2>Rincian per {iofnLevelLabels[groupBy]}</h2>{/if}
		{#if groupError}<p role="alert" class="pg-error">{groupError}</p>{/if}
		{#if unitsLoading && !groupRows.length}<p role="status">Memuat wilayah…</p>
		{:else if useKpiMatrix && (groupRows.length || (!tab && !groupError))}{@render kpiMatrix(groupRows, true)}
		{:else if groupRows.length}
			<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard access to the horizontally scrolling table.) -->
			<div class="pg-panel pg-scroll" tabindex="0" role="region" aria-label="Tabel indikator per wilayah">
				<table class="iofn-table region-table">
					<thead><tr><th scope="col">{iofnLevelLabels[groupBy]}</th>{#each breakdownIndicators as indicator (indicator.pi)}<th scope="col">{indicator.label}</th>{/each}</tr></thead>
					<tbody>
						{#each groupRows as unit (unit.id)}
							<tr>
								<th scope="row">
									<a class="iofn-link" href={locationHref(unit, true)} data-sveltekit-reset="false">{unit.name}</a>
									{#if unit.scopeLabel}<small class="pg-muted">{unit.scopeLabel}</small>{/if}
								</th>
								{#each breakdownIndicators as indicator (indicator.pi)}
									{@const result = unit.indicators.find(({ pi }) => pi === indicator.pi)}
									<td>
										{#if result}
											{#if result.status !== 'unavailable' && result.status !== 'by_segment'}<strong>{iofnPercent(result.real)}</strong>{/if}
											<span class="iofn-status" data-state={result.status}>{iofnStatusLabels[result.status]}</span>
											{#if result.repeat || result.segments}<IofnWhfDetail measure={result} />
											{:else if result.comply !== undefined}<small class="pg-muted">{result.comply} Comply · {result.notComply ?? 0} Not Comply</small>{/if}
										{:else}<span class="iofn-status" data-state="unavailable">{iofnStatusLabels.unavailable}</span>{/if}
									</td>
								{/each}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{:else if !groupError}<p class="pg-muted">Tidak ada {iofnLevelLabels[groupBy]} dalam cakupan ini.</p>{/if}
		{#if next}<div><button class="pg-button" disabled={unitsLoading} onclick={() => {
			if (report && next && pending) void loadBreakdown(report, tab ?? 'all', groupBy, filterPi, whfView, pending.signal, next);
		}}>Muat wilayah lainnya</button></div>{/if}
	</section>
{/snippet}

<style>
	.iofn-dashboard, .iofn-dashboard .pg-stack { min-width: 0; grid-template-columns: minmax(0, 1fr); }
	.whf-views { display: flex; flex-wrap: wrap; gap: 6px; }
	.whf-views a { padding: 7px 11px; color: var(--muted); text-decoration: none; border: 1px solid transparent; border-radius: var(--radius-surface); }
	.whf-views a:hover { color: var(--text); }
	.whf-views a[aria-current="page"] { color: var(--text); background: var(--raised); border-color: var(--line); font-weight: 650; }
	.report-filters { display: flex; flex-wrap: wrap; align-items: end; gap: 12px 18px; }
	.scope-links { display: flex; flex-wrap: wrap; gap: 8px; }
	.metric-limit { display: block; font-weight: normal; }
	.detail-button { min-height: 32px; padding: 4px 10px; }
	.kpi-panel { min-width: 0; padding-inline: clamp(8px, 1vw, 12px); }
	.availability-ach .iofn-status { display: block; margin-top: 2px; }
	.region-table td { min-width: 122px; }
	.region-table :is(td, th) { vertical-align: top; }
	.region-table :is(span, small) { display: block; }
	@media (max-width: 780px) { .group-name { display: none; } }
</style>
