<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { jakartaDate, mttrCnopMetrics, mttrCnopRates, mttrCnopReportMetrics, type MttrCnopLevel,
		type MttrCnopMetric, type MttrCnopDetailResult, type MttrCnopExclusionSummary, type MttrCnopRow } from '@dompis/contracts';
	import GeographyMultiSelect from '#lib/pengawalan/GeographyMultiSelect.svelte';
	import TableCapture from '#lib/components/TableCapture.svelte';
	import { cnopRulesChangedMessage, pengawalanRequest } from '#lib/pengawalan/client.js';

	type Geography = { regionId: string; regionName: string; branchId: string; branchName: string };
	type Revisions = { ruleRevision: number; ticketRevision: number };
	type Reply = Revisions & { rows: MttrCnopRow[]; exclusions?: MttrCnopExclusionSummary[]; generatedAt: string;
		month: string; showCalculationGuide: boolean };
	type AppliedFilters = { query: string; level: MttrCnopLevel };
	type Ticket = { id: string; incident: string; ticketType: string | null; branch: string;
		reportedAt: string; resolvedAt: string | null; duration: number | null; target: number | null;
		exclusionReasons: readonly string[] | null };
	type Selection = { name: string; title: string; excluded: boolean; query: URLSearchParams };
	const endpoint = '/api/pengawalan/pemenangan-balnus';
	const refreshInterval = 15_000;
	const requests = new AbortController();
	const kpiMetrics = mttrCnopReportMetrics;
	const emptyCounts = { comply: 0, not_comply: 0, unassessable: 0 };
	const counts = ['comply', 'not_comply'] as const;
	const resultNames = { comply: 'Comply', not_comply: 'Not Comply', unassessable: 'Belum dapat dinilai', excluded: 'Tiket dikecualikan' };
	const invalidResolutionLabel = 'Resolved Date belum valid';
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
	let kpiTable = $state<HTMLTableElement>();
	let unassessedRows = $derived((report?.rows ?? []).map((row) => {
		const classes = kpiMetrics.map((metric) => ({ metric, count: row.metrics[metric].unassessable }))
			.filter(({ count }) => count > 0);
		return { row, classes, invalidResolution: classes.reduce((sum, { count }) => sum + count, 0) };
	}).filter(({ invalidResolution }) => invalidResolution > 0));
	let applied = $state<AppliedFilters | null>(null);
	let loading = $state(true);
	let refreshing = $state(false);
	let error = $state('');
	let geographyError = $state('');
	let geographyLoading = $state(true);
	let dialog: HTMLDialogElement;
	let selection = $state<Selection | null>(null);
	let items = $state<Ticket[]>([]);
	let cursor = $state<string | null>(null);
	let detailError = $state('');
	let detailLoading = $state(false);
	let reportRequest = 0;
	let detailRequest = 0;
	let checkingRevisions = false;

	function changeRegions(ids: string[]) {
		regions = ids;
		const allowed = new Set(geography.filter((row) => !ids.length || ids.includes(row.regionId)).map((row) => row.branchId));
		branches = branches.filter((id) => allowed.has(id));
	}

	async function loadGeography() {
		geographyLoading = true;
		geographyError = '';
		try {
			geography = (await pengawalanRequest<{ rows: Geography[] }>(`${endpoint}/organization`)).rows;
		} catch (err) {
			geographyError = (err as Error).message;
		} finally {
			geographyLoading = false;
		}
	}

	function load() {
		const query = new URLSearchParams({ month, level });
		if (regions.length) query.set('regionIds', regions.join(','));
		if (branches.length) query.set('branchIds', branches.join(','));
		applied = { query: String(query), level };
		return loadReport(applied);
	}

	async function loadReport(filters: AppliedFilters, background = false) {
		const id = ++reportRequest;
		loading = !background;
		refreshing = background;
		error = '';
		if (!background) report = null;
		try {
			const reply = await pengawalanRequest<Reply>(`${endpoint}/mttr-cnop?${filters.query}`, { signal: requests.signal });
			if (id !== reportRequest) return;
			report = reply;
		} catch (err) {
			if (id === reportRequest && !requests.signal.aborted) {
				report = null;
				error = (err as Error).message;
			}
		} finally {
			if (id === reportRequest) {
				loading = false;
				refreshing = false;
			}
		}
	}

	async function checkRevisions() {
		if (document.hidden || checkingRevisions || loading || refreshing || selection || !applied) return;
		const filters = applied;
		checkingRevisions = true;
		try {
			const response = await fetch(`${endpoint}/mttr-cnop/revisions`, {
				credentials: 'same-origin', cache: 'no-store', signal: requests.signal
			});
			if (applied !== filters || document.hidden || loading || refreshing || selection) return;
			if (response.status === 401 || response.status === 403) {
				report = null;
				error = response.status === 401 ? 'Sesi berakhir. Masuk kembali ke DOMPIS.' : 'Akses TTR CNOP tidak tersedia.';
				return;
			}
			if (!response.ok) return;
			const revisions = await response.json() as Revisions;
			if (applied !== filters || document.hidden || loading || refreshing || selection) return;
			if (!report || revisions.ruleRevision !== report.ruleRevision || revisions.ticketRevision !== report.ticketRevision) {
				await loadReport(filters, Boolean(report));
			}
		} catch {
			// Pertahankan laporan yang sudah tampil saat cek revisi berikutnya dicoba.
		} finally {
			checkingRevisions = false;
		}
	}

	async function open(row: Pick<MttrCnopRow, 'name' | 'unitId'>, metric: MttrCnopMetric | 'all_classified', result: MttrCnopDetailResult) {
		if (!report || !applied) return;
		const query = new URLSearchParams(applied.query);
		query.set('unitId', row.unitId);
		query.set('metric', metric);
		query.set('result', result);
		query.set('asOf', report.generatedAt);
		query.set('ruleRevision', String(report.ruleRevision));
		items = [];
		cursor = null;
		const excluded = result === 'excluded';
		const title = excluded ? resultNames.excluded : metric === 'all_classified' ? invalidResolutionLabel
			: `${mttrCnopMetrics[metric].label} · ${resultNames[result]}`;
		selection = { name: row.name, title, excluded, query };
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

	function closeDetail(refresh = true) {
		if (dialog.open) dialog.close();
		detailRequest++;
		selection = null;
		detailLoading = false;
		if (refresh) void checkRevisions();
	}

	onMount(() => {
		void loadGeography();
		void load();
		const timer = window.setInterval(checkRevisions, refreshInterval);
		document.addEventListener('visibilitychange', checkRevisions);
		window.addEventListener('focus', checkRevisions);
		return () => {
			window.clearInterval(timer);
			document.removeEventListener('visibilitychange', checkRevisions);
			window.removeEventListener('focus', checkRevisions);
			requests.abort();
		};
	});
</script>

{#snippet metricTable(columns: readonly MttrCnopMetric[], rows: MttrCnopRow[], reportLevel: MttrCnopLevel)}
	<div class="summary" style:--metric-columns={columns.length * 4} role="region" aria-label="Tabel KPI TTR">
		<table bind:this={kpiTable}>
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
							{@const additionalComply = rates.additionalComply}
							{@const belowTarget = additionalComply !== null && additionalComply > 0}
							{#each counts as result}
								<td data-metric={metric} class:metric-start={result === 'comply'} class:hidden-mobile={metric !== mobileMetric}>
									{#if group[result]}<button class="count" onclick={() => open(row, metric, result)} aria-label={`${row.name}, ${mttrCnopMetrics[metric].label}, ${resultNames[result]}, ${group[result]} tiket`}>{number.format(group[result])}</button>
									{:else}0{/if}
								</td>
							{/each}
							<td class="rate" data-metric={metric} class:hidden-mobile={metric !== mobileMetric}><span>{number.format(rates.real)}%</span></td>
							<td class="rate" data-metric={metric} class:hidden-mobile={metric !== mobileMetric} class:below-target={belowTarget}
								title={belowTarget ? `Perlu ${number.format(additionalComply)} tiket Comply tambahan` : undefined}>
								<span>{rates.ach === null ? '—' : `${number.format(Math.min(rates.ach, 100))}%`}</span>
								{#if rates.target !== null}
									<small class="forecast">{belowTarget ? `+${number.format(additionalComply)} Comply` : 'Tercapai'}</small>
								{/if}
							</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
{/snippet}

<section class="pg-stack cnop-report" aria-labelledby="mttr-heading">
	<div class="pg-head">
		<div><h1 id="mttr-heading">TTR CNOP</h1><p class="pg-muted">Kepatuhan waktu pemulihan tiket TSEL berdasarkan bulan laporan (WIB).</p></div>
	</div>
	<form class="pg-panel filters" onsubmit={(event) => { event.preventDefault(); void load(); }}>
		<div class="report-settings">
			<label>Bulan laporan <input type="month" lang="id" bind:value={month} max={currentMonth} required /></label>
			<label>Tampilkan per <select bind:value={level}><option value="area">Area</option><option value="region">Region</option><option value="branch">Branch</option></select></label>
		</div>
		<fieldset class="territory-filter" aria-label="Wilayah laporan">
			{#if geographyLoading}
				<p class="pg-muted" role="status">Memuat pilihan wilayah…</p>
			{:else if geographyError}
				<p class="pg-error" role="alert">{geographyError}</p>
				<button type="button" class="pg-button" onclick={loadGeography}>Muat ulang wilayah</button>
			{:else}
				<div class="territory-options">
					<GeographyMultiSelect label="Region" group="cnop-territory" compact options={regionOptions} selected={regions} onChange={changeRegions} />
					<GeographyMultiSelect label="Branch" group="cnop-territory" compact options={branchOptions} selected={branches} onChange={(ids) => branches = ids} />
				</div>
			{/if}
		</fieldset>
		<div class="filter-actions">
			{#if regions.length || branches.length}
				<button type="button" class="pg-button" onclick={() => { regions = []; branches = []; }}>Reset wilayah</button>
			{/if}
			<button type="submit" class="pg-button pg-primary" disabled={loading || refreshing}>Terapkan filter</button>
		</div>
	</form>
	{#if loading}<p role="status">Memuat TTR CNOP…</p>{/if}
	{#if error}<p class="pg-error" role="alert">{error} <button class="pg-button" onclick={load}>Coba lagi</button></p>{/if}
	{#if report && applied}
		<section class="pg-panel pg-stack kpi-panel" aria-label="KPI TTR bulanan">
			<div class="pg-head">
				<h2>{monthLabel.format(new Date(`${report.month}-15T00:00:00+07:00`))}</h2>
				<div class="kpi-actions">
					<p class="pg-muted">{refreshing ? 'Memperbarui laporan…' : `Dihitung ${date.format(new Date(report.generatedAt))} WIB · Revisi aturan ${report.ruleRevision}`}</p>
					{#if report.rows.length}
						<TableCapture table={kpiTable} filename={`ttr-cnop-${report.month}-${applied.level}`} />
					{/if}
				</div>
			</div>
			{#if report.rows.length}
				<label class="mobile-picker">Kelas TTR <select bind:value={mobileMetric}>{#each kpiMetrics as metric}<option value={metric}>{mttrCnopMetrics[metric].label}</option>{/each}</select></label>
				{@render metricTable(kpiMetrics, report.rows, applied.level)}
			{:else}<p>Belum ada tiket Include dari lima kelas TTR CNOP untuk bulan dan wilayah yang dipilih.</p>{/if}
			{#if report.showCalculationGuide === true && report.exclusions?.length}
				<section class="excluded-summary" aria-labelledby="cnop-excluded">
					<h2 id="cnop-excluded">Tiket dikecualikan</h2>
					<table class="exceptions" aria-labelledby="cnop-excluded">
						<thead><tr><th scope="col">Wilayah</th><th scope="col" class="numeric">Jumlah tiket</th></tr></thead>
						<tbody>
							{#each report.exclusions as row (row.unitId)}
								<tr>
									<th scope="row">{row.name}</th>
									<td class="numeric"><button class="count" onclick={() => open(row, 'all_classified', 'excluded')}
										aria-label={`${row.name}, ${number.format(row.total)} tiket dikecualikan`}>{number.format(row.total)}</button></td>
								</tr>
							{/each}
						</tbody>
					</table>
				</section>
			{/if}
			{#if report.rows.length}
				{#if report.showCalculationGuide === true}
					<div class="calculation-guide">
						<section class="formula-section" aria-label="Rumus Real dan Ach">
							<dl class="formulas">
								<div>
									<dt>Real (%)</dt>
									<dd><p class="equation">Comply ÷ (Comply + Not Comply) × 100</p>
										<p class="pg-muted">Real tampil 100% jika belum ada tiket yang dapat dinilai.</p></dd>
								</div>
								<div>
									<dt>Ach (%)</dt>
									<dd><p class="equation">Real (%) ÷ Target (%) × 100</p>
									<p class="pg-muted">Ach ditampilkan maksimal 100%.</p>
										<p class="pg-muted">+N Comply menunjukkan jumlah minimum tiket Comply tambahan agar Real mencapai target, jika jumlah Not Comply tetap.</p></dd>
								</div>
							</dl>
						</section>
						<section class="target-section" aria-labelledby="cnop-target-heading">
							<h3 id="cnop-target-heading">Batas TTR dan target</h3>
							<table class="targets" aria-labelledby="cnop-target-heading">
								<thead><tr><th scope="col">Kelas TTR</th><th scope="col">Batas waktu</th><th scope="col">Target</th></tr></thead>
								<tbody>{#each kpiMetrics as metric (metric)}
									{@const target = mttrCnopRates(0, 0, applied.level, metric).target}
									<tr><th scope="row">{mttrCnopMetrics[metric].label}</th><td>{mttrCnopMetrics[metric].hours} jam</td><td>{target === null ? 'Belum ditetapkan' : `${target}%`}</td></tr>
								{/each}</tbody>
							</table>
						</section>
					</div>
				{/if}
				<section aria-labelledby="cnop-unassessed">
					<h2 id="cnop-unassessed">Belum dapat dinilai</h2>
					{#if unassessedRows.length}
						<p class="pg-muted">Tiket pada lima kelas laporan yang Resolved Date-nya kosong atau di luar rentang Reported Date hingga waktu laporan.</p>
						<table class="exceptions" aria-labelledby="cnop-unassessed">
							<thead>
								<tr>
									<th scope="col">Wilayah</th>
									<th scope="col" class="numeric">{invalidResolutionLabel}</th>
									<th scope="col">Rincian per kelas</th>
								</tr>
							</thead>
							<tbody>
								{#each unassessedRows as { row, classes, invalidResolution } (row.unitId)}
									<tr>
										<th scope="row">{row.name}</th>
										<td class="numeric"><button class="count" onclick={() => open(row, 'all_classified', 'unassessable')} aria-label={`${row.name}, ${invalidResolutionLabel}, ${number.format(invalidResolution)} tiket`}>{number.format(invalidResolution)}</button></td>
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
			{/if}
		</section>
	{/if}
</section>

<dialog bind:this={dialog} oncancel={(event) => { event.preventDefault(); closeDetail(); }} aria-labelledby="cnop-detail-heading">
	{#if selection}
		<div class="pg-stack">
			<div class="pg-head">
				<div><h2 id="cnop-detail-heading">{selection.title}</h2><p class="pg-muted">{selection.name} · {report?.month}</p></div>
				<button class="pg-button" onclick={() => closeDetail()}>Tutup</button>
			</div>
			{#if detailLoading}<p role="status">Memuat tiket…</p>{/if}
			{#if detailError}
				<p role="alert" class="pg-error">{detailError}
					{#if detailError === cnopRulesChangedMessage}
						<button class="pg-button" onclick={() => { closeDetail(false); if (applied) void loadReport(applied); }}>Muat laporan</button>
					{:else}<button class="pg-button" onclick={() => loadTickets(cursor ?? undefined)}>Coba lagi</button>{/if}
				</p>
			{/if}
			{#if items.length}
				<div class="pg-scroll"><table>
					<thead><tr><th>Incident</th><th>Jenis</th><th>Branch</th>
						{#if selection.excluded}<th>Alasan Exclude</th>
						{:else}<th>Dilaporkan (WIB)</th><th>Resolved (WIB)</th><th>Durasi</th><th>Batas</th>{/if}
					</tr></thead>
					<tbody>{#each items as item (item.id)}<tr>
						<td>{item.incident}</td><td>{item.ticketType?.trim() || '—'}</td><td>{item.branch}</td>
						{#if selection.excluded}<td>{item.exclusionReasons?.join(', ') || '—'}</td>
						{:else}
							<td>{date.format(new Date(item.reportedAt))}</td>
							<td>{item.resolvedAt ? date.format(new Date(item.resolvedAt)) : '—'}</td>
							<td>{item.duration !== null ? `${number.format(item.duration)} jam` : '—'}</td><td>{item.target !== null ? `${number.format(item.target)} jam` : '—'}</td>
						{/if}
					</tr>{/each}</tbody>
				</table></div>
			{:else if !detailLoading && !detailError}<p>Tidak ada tiket dalam hasil ini.</p>{/if}
			{#if cursor && !detailError}<button class="pg-button" disabled={detailLoading} onclick={() => loadTickets(cursor ?? undefined)}>Muat tiket berikutnya</button>{/if}
		</div>
	{/if}
</dialog>

<style>
	.cnop-report { container: cnop-layout / inline-size; }
	.filters {
		--filter-control-height: 36px;
		--filter-label-line: 16px;
		--filter-label-gap: 4px;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr)) auto;
		align-items: start;
		gap: 8px;
		padding: 10px;
	}
	.report-settings, .territory-options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; align-items: start; }
	.report-settings label { gap: var(--filter-label-gap); font-size: .8rem; line-height: var(--filter-label-line); }
	.report-settings :is(input, select) { height: var(--filter-control-height); padding: 3px 6px; }
	.territory-filter { display: grid; gap: 4px; min-width: 0; margin: 0; padding: 0; border: 0; }
	.filter-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
	.filter-actions .pg-button { min-height: var(--filter-control-height); padding: 4px 8px; font-size: .8rem; }
	@container cnop-layout (width >= 760px) {
		.filter-actions { margin-block-start: calc(var(--filter-label-line) + var(--filter-label-gap)); }
	}
	.kpi-panel { container: cnop-kpi / inline-size; min-width: 0; padding-inline: clamp(8px, 1vw, 12px); }
	.kpi-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
	.calculation-guide { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); border: 1px solid var(--line); border-radius: var(--radius-surface); }
	.calculation-guide section { min-width: 0; padding: 12px; }
	.calculation-guide h3 { margin: 0 0 10px; font-size: .95rem; }
	.formulas { display: grid; gap: 12px; margin: 0; }
	.formulas dt { margin-bottom: 4px; font-weight: 650; }
	.formulas dd { display: grid; gap: 4px; margin: 0; }
	.equation { font-size: .875rem; font-variant-numeric: tabular-nums; }
	.target-section { border-inline-start: 1px solid var(--line); }
	.targets { width: 100%; font-size: .8rem; }
	.targets :is(th, td) { padding: 5px 8px; font-variant-numeric: tabular-nums; }
	.targets thead { background: var(--raised); }
	.targets tbody th { font-weight: 550; }
	.targets tr :not(:first-child) { text-align: center; }
	.targets tbody tr:last-child > * { border-block-end: 0; }
	@container cnop-kpi (width < 640px) {
		.calculation-guide { grid-template-columns: minmax(0, 1fr); }
		.target-section { border-inline-start: 0; border-block-start: 1px solid var(--line); }
	}
	.summary {
		--unit-width: 128px;
		min-width: 0;
		overflow-x: auto;
		border: 1px solid var(--line);
		border-radius: var(--radius-surface);
	}
	.summary table {
		width: 100%;
		min-width: 1040px;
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
	.summary td.below-target { background: color-mix(in srgb, var(--danger-text) 15%, var(--surface)); color: var(--danger-text); }
	.summary .forecast { display: block; margin-top: 2px; font-size: 10px; color: var(--muted); }
	.summary .below-target .forecast { color: inherit; }
	.summary .rate span { white-space: nowrap; }
	.summary .count { max-width: 100%; padding: 2px 0; overflow-wrap: anywhere; }
	.count { color: inherit; background: transparent; border: 0; padding: 3px; text-decoration: underline dotted; text-underline-offset: 4px; cursor: pointer; }
	.mobile-picker { display: none; }
	.excluded-summary { display: grid; gap: 8px; }
	.excluded-summary .exceptions { max-width: 480px; }
	.excluded-summary .count { color: var(--danger-text); white-space: nowrap; }
	.exceptions { table-layout: fixed; width: 100%; font-size: 12px; border-collapse: collapse; }
	.exceptions th, .exceptions td { padding: 6px 8px; white-space: normal; overflow-wrap: anywhere; text-align: left; vertical-align: middle; border: 1px solid var(--line); }
	.exceptions thead th { background: var(--raised); }
	.exceptions thead th:first-child { width: 24%; }
	.excluded-summary .exceptions thead th:first-child { width: auto; }
	.exceptions .numeric { width: 19%; text-align: center; font-variant-numeric: tabular-nums; }
	.excluded-summary .numeric { width: 34%; }
	.exception-classes { display: flex; flex-wrap: wrap; gap: 3px 10px; }
	.exception-classes .count { text-align: left; max-width: 100%; }
	dialog { margin: auto; width: min(1040px, calc(100% - 28px)); max-height: 85dvh; overflow: auto; padding: 18px; border: 1px solid var(--line); border-radius: var(--radius-dialog); background: var(--surface); color: var(--text); }
	dialog::backdrop { background: rgb(0 0 0 / .48); }
	@container cnop-kpi (width < 1320px) {
		.summary [data-metric] { padding-inline: 3px; }
		.summary thead .metric-label { font-size: 10px; }
		.summary td.rate { padding-inline: 2px; font-size: 9.5px; }
	}
	@container cnop-kpi (1320px <= width < 1440px) {
		.summary td.rate { font-size: 10px; }
	}
	@media (max-width: 760px) {
		.mobile-picker { display: grid; max-width: 18rem; }
		.summary { --unit-width: min(128px, 32%); }
		.summary table { min-width: 0; }
		.summary .metric-column { width: calc((100% - var(--unit-width)) / 4); }
		.hidden-mobile { display: none; }
	}
	@container cnop-layout (width < 760px) {
		.filters { grid-template-columns: minmax(0, 1fr); }
	}
</style>
