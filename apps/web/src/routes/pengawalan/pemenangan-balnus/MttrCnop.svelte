<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { jakartaDate, mttrCnopMetrics, mttrCnopRates, type MttrCnopLevel,
		type MttrCnopDetailMetric, type MttrCnopMetric, type MttrCnopResult, type MttrCnopRow } from '@dompis/contracts';
	import GeographyMultiSelect from '#lib/pengawalan/GeographyMultiSelect.svelte';
	import { pengawalanRequest } from '#lib/pengawalan/client.js';

	type Geography = { regionId: string; regionName: string; branchId: string; branchName: string };
	type Reply = { rows: MttrCnopRow[]; generatedAt: string; month: string };
	type Ticket = { id: string; incident: string; ticketType: string | null; branch: string;
		reportedAt: string; resolvedAt: string | null; duration: number | null; target: number | null; result: MttrCnopResult };
	type Selection = { name: string; title: string; query: URLSearchParams };
	const endpoint = '/api/pengawalan/pemenangan-balnus';
	const metrics = Object.keys(mttrCnopMetrics) as MttrCnopMetric[];
	const emptyCounts = { comply: 0, not_comply: 0, unassessable: 0 };
	const counts = ['comply', 'not_comply'] as const;
	const resultNames = { comply: 'Comply', not_comply: 'Not Comply', unassessable: 'Belum dapat dinilai' };
	const exceptionNames = { unclassified: 'Jenis belum terpetakan', all_classified: 'Resolved Date belum valid' };
	const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
	const date = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });
	const monthLabel = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });
	const currentMonth = jakartaDate().slice(0, 7);

	let month = $state(currentMonth);
	let level = $state<MttrCnopLevel>('branch');
	let mobileMetric = $state<MttrCnopMetric>('low');
	let geography = $state<Geography[]>([]);
	let regions = $state<string[]>([]);
	let branches = $state<string[]>([]);
	let regionOptions = $derived([...new Map(geography.map((item) => [item.regionId, { id: item.regionId, label: item.regionName }])).values()]);
	let branchOptions = $derived([...new Map(geography.filter((item) => !regions.length || regions.includes(item.regionId))
		.map((item) => [item.branchId, { id: item.branchId, label: item.branchName, context: item.regionName }])).values()]);
	let report = $state<Reply | null>(null);
	let unassessedRows = $derived((report?.rows ?? []).map((row) => {
		const classes = metrics.map((metric) => ({ metric, count: row.metrics[metric].unassessable }))
			.filter(({ count }) => count > 0);
		return { row, classes, invalidResolution: classes.reduce((sum, { count }) => sum + count, 0) };
	}).filter(({ row, invalidResolution }) => row.unclassified > 0 || invalidResolution > 0));
	let applied = $state<{ query: string; level: MttrCnopLevel } | null>(null);
	let loading = $state(true);
	let error = $state('');
	let geographyError = $state('');
	let dialog: HTMLDialogElement;
	let selection = $state<Selection | null>(null);
	let items = $state<Ticket[]>([]);
	let cursor = $state<string | null>(null);
	let detailError = $state('');
	let detailLoading = $state(false);
	let reportRequest = 0;
	let detailRequest = 0;

	function changeRegions(ids: string[]) {
		regions = ids;
		const allowed = new Set(geography.filter((row) => !ids.length || ids.includes(row.regionId)).map((row) => row.branchId));
		branches = branches.filter((id) => allowed.has(id));
	}

	async function loadGeography() {
		geographyError = '';
		try {
			geography = (await pengawalanRequest<{ rows: Geography[] }>(`${endpoint}/organization`)).rows;
		} catch (err) {
			geographyError = (err as Error).message;
		}
	}

	async function load() {
		const id = ++reportRequest;
		const requestedLevel = level;
		const query = new URLSearchParams({ month, level: requestedLevel });
		if (regions.length) query.set('regionIds', regions.join(','));
		if (branches.length) query.set('branchIds', branches.join(','));
		loading = true;
		error = '';
		report = null;
		try {
			const reply = await pengawalanRequest<Reply>(`${endpoint}/mttr-cnop?${query}`);
			if (id !== reportRequest) return;
			report = reply;
			applied = { query: String(query), level: requestedLevel };
		} catch (err) {
			if (id === reportRequest) error = (err as Error).message;
		} finally {
			if (id === reportRequest) loading = false;
		}
	}

	async function open(row: MttrCnopRow, metric: MttrCnopDetailMetric, result: MttrCnopResult) {
		if (!report || !applied) return;
		const query = new URLSearchParams(applied.query);
		query.set('unitId', row.unitId);
		query.set('metric', metric);
		query.set('result', result);
		query.set('asOf', report.generatedAt);
		items = [];
		cursor = null;
		const title = metric === 'unclassified' || metric === 'all_classified' ? exceptionNames[metric]
			: `${mttrCnopMetrics[metric].label} · ${resultNames[result]}`;
		selection = { name: row.name, title, query };
		await tick();
		if (!dialog.open) dialog.showModal();
		await loadTickets();
	}

	async function loadTickets(after?: string) {
		if (!selection) return;
		const id = ++detailRequest;
		const query = new URLSearchParams(selection.query);
		if (after) query.set('after', after);
		detailLoading = true;
		detailError = '';
		try {
			const result = await pengawalanRequest<{ items: Ticket[]; nextCursor: string | null }>(`${endpoint}/mttr-cnop/tickets?${query}`);
			if (id !== detailRequest) return;
			items = after ? [...items, ...result.items] : result.items;
			cursor = result.nextCursor;
		} catch (err) {
			if (id === detailRequest) detailError = (err as Error).message;
		} finally {
			if (id === detailRequest) detailLoading = false;
		}
	}

	function closeDetail() {
		detailRequest++;
		selection = null;
		detailLoading = false;
	}

	onMount(() => { void loadGeography(); void load(); });
</script>

{#snippet metricTable(columns: readonly MttrCnopMetric[], rows: MttrCnopRow[], reportLevel: MttrCnopLevel)}
	<div class="summary" style:--metric-columns={columns.length * 4} role="region" aria-label="Tabel KPI MTTR">
		<table>
			<colgroup><col class="unit-column" /></colgroup>
			{#each columns as metric (metric)}
				<colgroup class:hidden-mobile={metric !== mobileMetric}><col span="4" class="metric-column" /></colgroup>
			{/each}
			<thead><tr><th rowspan="2" class="unit" scope="col">Wilayah</th>
				{#each columns as metric}<th class="metric-heading metric-start" data-metric={metric} class:hidden-mobile={metric !== mobileMetric} colspan="4" scope="colgroup">{mttrCnopMetrics[metric].label}</th>{/each}
			</tr><tr>
				{#each columns as metric}
					{#each ['Comply', 'Not Comply', 'Real', 'Ach (%)'] as label, index}
						<th class="metric-label" data-metric={metric} class:metric-start={index === 0} class:hidden-mobile={metric !== mobileMetric} scope="col">{label}</th>
					{/each}
				{/each}
			</tr></thead>
			<tbody>
				{#each rows as row (row.unitId)}
					<tr><th class="unit" scope="row">{row.name}</th>
						{#each columns as metric}
							{@const group = row.metrics[metric] ?? emptyCounts}
							{@const rates = mttrCnopRates(group.comply, group.not_comply, reportLevel, metric)}
							{#each counts as result}
								<td data-metric={metric} class:metric-start={result === 'comply'} class:hidden-mobile={metric !== mobileMetric}>
									{#if group[result]}<button class="count" onclick={() => open(row, metric, result)} aria-label={`${row.name}, ${mttrCnopMetrics[metric].label}, ${resultNames[result]}, ${group[result]} tiket`}>{number.format(group[result])}</button>
									{:else}0{/if}
								</td>
							{/each}
							<td class="rate" data-metric={metric} class:hidden-mobile={metric !== mobileMetric}><span>{number.format(rates.real)}%</span></td>
							<td class="rate" data-metric={metric} class:hidden-mobile={metric !== mobileMetric}><span>{rates.ach === null ? '—' : `${number.format(rates.ach)}%`}</span></td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
{/snippet}

<section class="pg-stack" aria-labelledby="mttr-heading">
	<div class="pg-head">
		<div><h1 id="mttr-heading">MTTR CNOP</h1><p class="pg-muted">Kepatuhan waktu pemulihan tiket TSEL berdasarkan bulan laporan (WIB).</p></div>
	</div>
	<form class="pg-panel filters" onsubmit={(event) => { event.preventDefault(); void load(); }}>
		<label>Bulan laporan <input type="month" bind:value={month} max={currentMonth} required /></label>
		<GeographyMultiSelect label="Region" options={regionOptions} selected={regions} onChange={changeRegions} />
		<GeographyMultiSelect label="Branch" options={branchOptions} selected={branches} onChange={(ids) => branches = ids} />
		<label>Tampilkan per <select bind:value={level}><option value="area">Area</option><option value="region">Region</option><option value="branch">Branch</option></select></label>
		<button class="pg-button pg-primary" disabled={loading}>Terapkan</button>
		{#if geographyError}<p class="pg-error" role="alert">{geographyError} <button type="button" class="pg-button" onclick={loadGeography}>Muat ulang wilayah</button></p>{/if}
	</form>
	{#if loading}<p role="status">Memuat MTTR CNOP…</p>{/if}
	{#if error}<p class="pg-error" role="alert">{error} <button class="pg-button" onclick={load}>Coba lagi</button></p>{/if}
	{#if report && applied}
		<section class="pg-panel pg-stack kpi-panel" aria-label="KPI MTTR bulanan">
			<div class="pg-head">
				<h2>{monthLabel.format(new Date(`${report.month}-15T00:00:00+07:00`))}</h2>
				<p class="pg-muted">Dihitung {date.format(new Date(report.generatedAt))} WIB</p>
			</div>
			{#if report.rows.length}
				<label class="mobile-picker">Kelas MTTR <select bind:value={mobileMetric}>{#each metrics as metric}<option value={metric}>{mttrCnopMetrics[metric].label}</option>{/each}</select></label>
				{@render metricTable(metrics, report.rows, applied.level)}
				<p class="pg-muted">Real ditampilkan sebagai 100% jika belum ada tiket yang dapat dinilai.</p>
				<details><summary>Cara baca dan target Ach</summary>
					<p>Real = Comply ÷ jumlah tiket yang dinilai. Ach = Real ÷ target × 100.</p>
					<ul>{#each metrics as metric}
						{@const target = mttrCnopRates(0, 0, applied.level, metric).target}
						<li>{mttrCnopMetrics[metric].label} · batas {mttrCnopMetrics[metric].hours} jam · {target === null ? 'Target Ach belum ditetapkan' : `target ${target}%`}</li>
					{/each}</ul>
				</details>
				<section aria-labelledby="cnop-unassessed">
					<h2 id="cnop-unassessed">Belum dapat dinilai</h2>
					{#if unassessedRows.length}
						<p class="pg-muted">Untuk tiket yang sudah memiliki kelas MTTR, Resolved Date harus terisi dan berada antara Reported Date dan waktu laporan.</p>
						<table class="exceptions" aria-labelledby="cnop-unassessed">
							<thead>
								<tr>
									<th scope="col">Wilayah</th>
								<th scope="col" class="numeric">{exceptionNames.unclassified}</th>
								<th scope="col" class="numeric">{exceptionNames.all_classified}</th>
									<th scope="col">Rincian per kelas</th>
								</tr>
							</thead>
							<tbody>
								{#each unassessedRows as { row, classes, invalidResolution } (row.unitId)}
									<tr>
										<th scope="row">{row.name}</th>
									<td class="numeric">{@render exceptionCount(row, 'unclassified', row.unclassified)}</td>
									<td class="numeric">{@render exceptionCount(row, 'all_classified', invalidResolution)}</td>
										<td><div class="exception-classes">
											{#each classes as { metric, count } (metric)}
												<button class="count" onclick={() => open(row, metric, 'unassessable')} aria-label={`${row.name}, ${mttrCnopMetrics[metric].label}, ${number.format(count)} tiket belum dapat dinilai`}>{mttrCnopMetrics[metric].label}: {number.format(count)}</button>
											{:else}—{/each}
										</div></td>
									</tr>
								{/each}
							</tbody>
						</table>
					{:else}
						<p class="pg-muted">Semua tiket dalam hasil dapat dinilai.</p>
					{/if}
				</section>
			{:else}<p>Belum ada tiket TSEL untuk bulan dan wilayah yang dipilih.</p>{/if}
		</section>
	{/if}
</section>

{#snippet exceptionCount(row: MttrCnopRow, metric: keyof typeof exceptionNames, count: number)}
	{#if count > 0}
		<button class="count" onclick={() => open(row, metric, 'unassessable')} aria-label={`${row.name}, ${exceptionNames[metric]}, ${number.format(count)} tiket`}>{number.format(count)}</button>
	{:else}0{/if}
{/snippet}

<dialog bind:this={dialog} onclose={closeDetail} aria-labelledby="cnop-detail-heading">
	{#if selection}
		<div class="pg-stack">
			<div class="pg-head">
				<div><h2 id="cnop-detail-heading">{selection.title}</h2><p class="pg-muted">{selection.name} · {report?.month}</p></div>
				<button class="pg-button" onclick={() => dialog.close()}>Tutup</button>
			</div>
			{#if detailLoading}<p role="status">Memuat tiket…</p>{/if}
			{#if detailError}<p role="alert" class="pg-error">{detailError} <button class="pg-button" onclick={() => loadTickets(cursor ?? undefined)}>Coba lagi</button></p>{/if}
			{#if items.length}
				<div class="pg-scroll"><table>
					<thead><tr><th>Incident</th><th>Jenis</th><th>Branch</th><th>Dilaporkan (WIB)</th><th>Resolved (WIB)</th><th>Durasi</th><th>Batas</th></tr></thead>
					<tbody>{#each items as item (item.id)}<tr>
						<td>{item.incident}</td><td>{item.ticketType?.trim() || '—'}</td><td>{item.branch}</td><td>{date.format(new Date(item.reportedAt))}</td>
						<td>{item.resolvedAt ? date.format(new Date(item.resolvedAt)) : '—'}</td>
						<td>{item.duration !== null ? `${number.format(item.duration)} jam` : '—'}</td><td>{item.target !== null ? `${number.format(item.target)} jam` : '—'}</td>
					</tr>{/each}</tbody>
				</table></div>
			{:else if !detailLoading && !detailError}<p>Tidak ada tiket dalam hasil ini.</p>{/if}
			{#if cursor && !detailError}<button class="pg-button" disabled={detailLoading} onclick={() => loadTickets(cursor ?? undefined)}>Muat tiket berikutnya</button>{/if}
		</div>
	{/if}
</dialog>

<style>
	.filters { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)) auto; align-items: end; gap: 12px; }
	.kpi-panel { container: cnop-kpi / inline-size; min-width: 0; padding-inline: clamp(8px, 1vw, 12px); }
	.summary {
		--unit-width: 128px;
		border: 1px solid var(--line);
		border-radius: 8px;
	}
	.summary table {
		width: 100%;
		table-layout: fixed;
		font-size: 12px;
		line-height: 1.3;
		border-collapse: separate;
		border-spacing: 0;
	}
	.summary .unit-column { width: var(--unit-width); }
	.summary .metric-column { width: calc((100% - var(--unit-width)) / var(--metric-columns)); }
	.summary th, .summary td { overflow-wrap: anywhere; padding: 5px 4px; text-align: center; vertical-align: middle; }
	.summary .unit {
		text-align: left;
		padding-inline: 8px;
		white-space: normal;
		overflow-wrap: anywhere;
		position: sticky;
		inset-inline-start: 0;
		background: var(--surface);
		border-inline-end: 1px solid var(--line);
		z-index: 1;
	}
	.summary thead .unit { background: var(--raised); }
	.summary [data-metric="low"] { --metric-color: #23836b; }
	.summary [data-metric="minor"] { --metric-color: #b28128; }
	.summary [data-metric="major"] { --metric-color: #bb6537; }
	.summary [data-metric="critical"] { --metric-color: #b54862; }
	.summary [data-metric="premium"] { --metric-color: #5a6aba; }
	.summary [data-metric="cnq"] { --metric-color: #397a95; }
	.summary [data-metric] {
		--metric-tint: 8%;
		background: color-mix(in srgb, var(--metric-color) var(--metric-tint), var(--surface));
		border-inline-start: 1px solid var(--line);
		font-variant-numeric: tabular-nums;
	}
	.summary thead [data-metric] {
		--metric-tint: 15%;
		text-align: center;
		white-space: normal;
		font-size: 11px;
	}
	.summary thead .metric-heading { --metric-tint: 27%; }
	.summary thead .metric-label { overflow-wrap: normal; padding-inline: 2px; }
	.summary .metric-start { border-inline-start: 2px solid color-mix(in srgb, var(--metric-color) 65%, var(--line)); }
	.summary tbody tr:hover [data-metric] { --metric-tint: 15%; }
	.summary tbody tr:hover .unit { background: var(--raised); }
	.summary tbody tr:last-child > * { border-block-end: 0; }
	.summary td.rate { padding-inline: 3px; font-size: 11px; }
	.summary .rate span { white-space: nowrap; }
	.summary .count { max-width: 100%; padding: 2px 0; overflow-wrap: anywhere; }
	.count { color: inherit; background: transparent; border: 0; padding: 3px; text-decoration: underline dotted; text-underline-offset: 4px; cursor: pointer; }
	.mobile-picker { display: none; }
	.exceptions { table-layout: fixed; width: 100%; font-size: 12px; border-collapse: collapse; }
	.exceptions th, .exceptions td { padding: 6px 8px; white-space: normal; overflow-wrap: anywhere; text-align: left; vertical-align: middle; border: 1px solid var(--line); }
	.exceptions thead th { background: var(--raised); }
	.exceptions thead th:first-child { width: 24%; }
	.exceptions .numeric { width: 19%; text-align: center; font-variant-numeric: tabular-nums; }
	.exception-classes { display: flex; flex-wrap: wrap; gap: 3px 10px; }
	.exception-classes .count { text-align: left; max-width: 100%; }
	dialog { margin: auto; width: min(1040px, calc(100% - 28px)); max-height: 85dvh; overflow: auto; padding: 18px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); color: var(--text); }
	dialog::backdrop { background: rgb(0 0 0 / .48); }
	@container cnop-kpi (1212px <= width < 1320px) {
		.summary [data-metric] { padding-inline: 3px; }
		.summary thead .metric-label { font-size: 10px; }
		.summary td.rate { padding-inline: 2px; font-size: 9.5px; }
	}
	@container cnop-kpi (1320px <= width < 1440px) {
		.summary td.rate { font-size: 10px; }
	}
	@container cnop-kpi (width < 1212px) {
		.mobile-picker { display: grid; max-width: 18rem; }
		.summary { --unit-width: min(128px, 32%); }
		.summary .metric-column { width: calc((100% - var(--unit-width)) / 4); }
		.hidden-mobile { display: none; }
	}
	@media (max-width: 850px) { .filters { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
	@media (max-width: 460px) { .filters { grid-template-columns: minmax(0, 1fr); } }
</style>
