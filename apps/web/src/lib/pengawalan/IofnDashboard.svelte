<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { iofnCatalog, iofnGroups, iofnLevelLabels, iofnLevels, jakartaDate, mttrCnopMonthBounds, mttrCnopMetrics,
		type IofnGroup, type IofnLocation, type IofnReport, type IofnUnit } from '@dompis/contracts';
	import { pengawalanRequest } from './client.js';
	import { iofnPercent, iofnStatusLabels, iofnTargetLabel, iofnTimestamp, type IofnGroupRows } from './iofn-client';
	import IofnDetails from './IofnDetails.svelte';

	const groups = Object.keys(iofnGroups) as IofnGroup[];
	const currentMonth = jakartaDate().slice(0, 7);
	const root = '/api/pengawalan/iofn';
	const month = $derived(page.url.searchParams.get('month') ?? currentMonth);
	const tab = $derived(groups.find((key) => key === page.url.searchParams.get('group')));
	const filterPi = $derived(iofnCatalog.find((entry) => entry.group === tab && String(entry.pi) === page.url.searchParams.get('pi'))?.pi);
	const level = $derived(iofnLevels.find((key) => key === page.url.searchParams.get('level')));
	const unitId = $derived(page.url.searchParams.get('unitId'));
	const validLocation = $derived((level && unitId) || (!page.url.searchParams.has('level') && !page.url.searchParams.has('unitId')));
	let draftMonth = $state(currentMonth);
	$effect(() => { draftMonth = month; });

	let report = $state<IofnReport | null>(null);
	let units = $state<IofnUnit[]>([]);
	let groupRows = $state<IofnGroupRows['items']>([]);
	let next = $state<string | null>(null);
	let summaryFilter = $state('all');
	let loading = $state(true);
	let unitsLoading = $state(false);
	let error = $state('');
	let groupError = $state('');
	let detailPi = $state<number | null>(null);
	let refreshed = $state(0);
	let pending: AbortController | undefined;
	const shown = $derived(iofnCatalog.filter(({ group, pi }) => (!tab || group === tab) && (!filterPi || pi === filterPi)));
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

	function locationHref(location: IofnLocation | null) {
		return href({ level: location?.level ?? null, unitId: location?.id ?? null });
	}

	function reportParams(reportMonth: string, location: Pick<IofnUnit, 'level' | 'id'> | null) {
		const params = new URLSearchParams({ month: reportMonth });
		if (location) { params.set('level', location.level); params.set('unitId', location.id); }
		return params;
	}

	function errorMessage(cause: unknown) { return cause instanceof Error ? cause.message : 'Data IOFN belum dapat dimuat.'; }

	async function loadChildren(config: IofnReport, group: IofnGroup | undefined, pi: number | undefined, signal: AbortSignal, after?: string) {
		unitsLoading = true;
		groupError = '';
		try {
			const params = reportParams(config.month, config.location);
			if (after) params.set('after', after);
			if (group) {
				if (pi) params.set('pi', String(pi));
				const result = await pengawalanRequest<IofnGroupRows>(`${root}/groups/${group}?${params}`, { signal });
				if (signal.aborted) return;
				if (config.targetRevision !== result.targetRevision) {
					throw new Error('Target IOFN telah berubah. Muat ulang laporan untuk melanjutkan.');
				}
				groupRows = after ? [...groupRows, ...result.items] : result.items;
				units = groupRows;
				next = result.nextCursor;
			} else {
				params.delete('month');
				const result = await pengawalanRequest<{ items: IofnUnit[]; nextCursor: string | null }>(`${root}/organization?${params}`, { signal });
				if (signal.aborted) return;
				units = after ? [...units, ...result.items] : result.items;
				next = result.nextCursor;
			}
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

	$effect(() => {
		refreshed;
		const params = reportParams(month, level && unitId ? { level, id: unitId } : null);
		const abort = new AbortController();
		report = null;
		error = '';
		loading = true;
		if (!validLocation || !mttrCnopMonthBounds(month) || month > currentMonth) {
			error = 'Bulan laporan atau wilayah tidak valid.';
			loading = false;
		} else void loadSummary(params, abort.signal);
		return () => abort.abort();
	});

	$effect(() => {
		const group = tab;
		const pi = filterPi;
		const data = report;
		const abort = new AbortController();
		pending = abort;
		units = [];
		groupRows = [];
		groupError = '';
		unitsLoading = false;
		next = null;
		detailPi = null;
		if (data && data.location?.level !== 'workzone') void loadChildren(data, group, pi, abort.signal);
		return () => abort.abort();
	});
</script>

<section class="pg-stack" aria-label="Dashboard IOFN">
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
		<a href={href({ group: null, pi: null })} aria-current={!tab ? 'page' : undefined} data-sveltekit-noscroll>Ringkasan</a>
		{#each groups as group (group)}
			<a href={href({ group, pi: null })} aria-current={tab === group ? 'page' : undefined} data-sveltekit-noscroll>{group}<span class="group-name"> · {iofnGroups[group]}</span></a>
		{/each}
	</nav>

	<div class="report-filters">
		<form class="iofn-form" onsubmit={(event) => { event.preventDefault(); void goto(href({ month: draftMonth }), { reset: false }); }}>
			<label>Bulan laporan (WIB)<input type="month" max={currentMonth} bind:value={draftMonth} required /></label>
			<button class="pg-button" type="submit">Terapkan</button>
		</form>
		{#if tab}
			<label>Indikator
				<select value={filterPi ?? ''} onchange={(event) => void goto(href({ pi: event.currentTarget.value || null }), { reset: false })}>
					<option value="">Semua PI {tab}</option>
					{#each iofnCatalog.filter(({ group }) => group === tab) as indicator (indicator.pi)}
						<option value={indicator.pi}>{indicator.label}</option>
					{/each}
				</select>
			</label>
		{:else}
			<label>Status capaian
				<select bind:value={summaryFilter}>
					<option value="all">Semua status</option>
					{#each Object.entries(iofnStatusLabels) as [key, label] (key)}<option value={key}>{label}</option>{/each}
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
			<div class="pg-head">
				<div>
					<h2>{report.location?.name ?? 'Seluruh wilayah dalam akses Anda'}</h2>
					{#if report.location}<p class="pg-muted">{iofnLevelLabels[report.location.level]}</p>{/if}
				</div>
				{#if report.location}<a class="pg-button" href={locationHref(parentLocation)} data-sveltekit-noscroll>Naik satu tingkat</a>{/if}
			</div>
			{#if !tab && (units.length || unitsLoading)}
				<div class="iofn-form">
					<label>Rincian wilayah
						<select value="" disabled={unitsLoading && !units.length} onchange={(event) => {
							const unit = units.find(({ id }) => id === event.currentTarget.value);
							if (unit) void goto(locationHref(unit), { reset: false });
						}}>
							<option value="">Pilih {units[0] ? iofnLevelLabels[units[0].level] : 'wilayah'}</option>
							{#each units as unit (unit.id)}<option value={unit.id}>{unit.name}</option>{/each}
						</select>
					</label>
					{#if next}<button class="pg-button" onclick={() => { if (report && next && pending) void loadChildren(report, tab, filterPi, pending.signal, next); }} disabled={unitsLoading}>Muat wilayah lainnya</button>{/if}
				</div>
			{/if}
			{#if !tab && groupError}<p role="alert" class="pg-error">{groupError}</p>{/if}
			<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard access to the horizontally scrolling table.) -->
			<div class="pg-panel pg-scroll" tabindex="0" role="region" aria-label="Tabel hasil indikator IOFN">
				<table class="iofn-table">
					<thead><tr><th scope="col">PI</th><th scope="col">Indikator</th><th scope="col" class="iofn-number">Real</th><th scope="col" class="iofn-number">Target</th><th scope="col">Status</th><th scope="col">Rincian</th></tr></thead>
					{#each (tab ? [tab] : groups) as group (group)}
						{@const indicators = shown.filter((pi) => pi.group === group && (summaryFilter === 'all' || tab || report?.indicators.find((entry) => entry.pi === pi.pi)?.status === summaryFilter))}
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
										<td>{#if indicator.metric && measure}<button class="pg-button detail-button" aria-label={`Rincian ${indicator.label}`} onclick={() => detailPi = indicator.pi}>Lihat</button>{:else}—{/if}</td>
									</tr>
								{/each}
							</tbody>
						{/if}
					{/each}
					{#if !tab && summaryFilter !== 'all' && !report.indicators.some((pi) => pi.status === summaryFilter)}
						<tbody><tr><td colspan="6">Tidak ada indikator yang cocok dengan status ini.</td></tr></tbody>
					{/if}
				</table>
			</div>
		</section>

		{#if tab && report.location?.level !== 'workzone'}
			<section class="pg-stack iofn-separation" aria-label="Rincian per wilayah">
				<h2>Rincian per {units[0] ? iofnLevelLabels[units[0].level] : 'wilayah'}</h2>
				{#if groupError}<p role="alert" class="pg-error">{groupError}</p>{/if}
				{#if unitsLoading && !groupRows.length}<p role="status">Memuat wilayah…</p>
				{:else if groupRows.length}
					<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard access to the horizontally scrolling table.) -->
					<div class="pg-panel pg-scroll" tabindex="0" role="region" aria-label="Tabel indikator per wilayah">
						<table class="iofn-table region-table">
							<thead><tr><th scope="col">Wilayah</th>{#each shown as indicator (indicator.pi)}<th scope="col">{indicator.label}</th>{/each}</tr></thead>
							<tbody>
								{#each groupRows as unit (unit.id)}
									<tr><th scope="row"><a class="iofn-link" href={locationHref(unit)} data-sveltekit-noscroll>{unit.name}</a></th>
										{#each unit.indicators as result (result.pi)}
											<td>
												{#if result.real !== null}
													<strong>{iofnPercent(result.real)}</strong>
													<span class="iofn-status" data-state={result.status}>{iofnStatusLabels[result.status]}</span>
													<small class="pg-muted">{result.comply ?? 0} Comply · {result.notComply ?? 0} Not Comply</small>
												{:else}<span class="iofn-status" data-state="unavailable">{iofnStatusLabels.unavailable}</span>{/if}
											</td>
										{/each}
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{:else if !groupError}<p class="pg-muted">Tidak ada subwilayah dalam cakupan ini.</p>{/if}
				{#if next}<div><button class="pg-button" disabled={unitsLoading} onclick={() => {
					if (report && next && pending) void loadChildren(report, tab, filterPi, pending.signal, next);
				}}>Muat wilayah lainnya</button></div>{/if}
			</section>
		{/if}

		{#if detailPi !== null}
			{#key detailPi}
				<IofnDetails {report} pi={detailPi} close={() => { detailPi = null; }}
					reload={() => { detailPi = null; refreshed++; }} />
			{/key}
		{/if}
	{/if}
</section>

<style>
	.report-filters { display: flex; flex-wrap: wrap; align-items: end; gap: 12px 18px; }
	.metric-limit { display: block; font-weight: normal; }
	.detail-button { min-height: 32px; padding: 4px 10px; }
	.region-table td { min-width: 122px; }
	.region-table :is(td, th) { vertical-align: top; }
	.region-table :is(span, small) { display: block; }
	@media (max-width: 780px) { .group-name { display: none; } }
</style>
