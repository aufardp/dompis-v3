<script lang="ts">
	import { onMount } from 'svelte';
	import { jakartaDate } from '@dompis/contracts';
	import GeographyMultiSelect from '#lib/pengawalan/GeographyMultiSelect.svelte';
	import { pengawalanRequest, topicDate } from '#lib/pengawalan/client.js';
	import '#lib/pengawalan/pengawalan.css';

	type Geography = { regionId: string; regionName: string; branchId: string; branchName: string; serviceAreaId: string; serviceAreaName: string };
	type GeographyFilter = { regionIds: string[]; branchIds: string[]; serviceAreaIds: string[] };
	const emptyGeography = (): GeographyFilter => ({ regionIds: [], branchIds: [], serviceAreaIds: [] });
	type Level = 'area' | 'region' | 'branch' | 'service_area';
	type Metric = 'all' | 'diamond' | 'platinum' | 'gold' | 'reguler' | 'manja';
	type Result = 'comply_manja' | 'comply' | 'not_comply';
	type Reason = 'osla' | 'gamas' | 'open_nwh' | 'open_wh' | 'unclassified';
	type RecordRow = { unitId: string; name: string; day: string | null; hours: number | null; manja: boolean;
		classResult: Result | null; h1ClassResult: Result | null; manjaResult: Result | null; h1ManjaResult: Result | null;
		classReason: Reason | null; h1Population: boolean; total: number };
	type Ticket = { id: string; incident: string; status: string; reportedAt: string; resolvedAt: string | null };
	type Selection = { unitId: string; name: string; metric: Metric; result: Result; asOf: string; day?: string; reason?: Reason };
	type OverviewSelection = { unitId: string; name: string; metric: Metric; asOf: string };
	const indicators = [
		{ id: 'platinum', name: 'Platinum', hours: 6, target: 9500 },
		{ id: 'gold', name: 'Gold', hours: 12, target: 8300 },
		{ id: 'diamond', name: 'Diamond', hours: 3, target: 9525 },
		{ id: 'reguler', name: 'Reguler', hours: 24, target: 9904 },
		{ id: 'manja', name: 'MANJA', hours: 3, target: 9479 }
	] as const;
	const levels: { id: Level; label: string }[] = [
		{ id: 'area', label: 'Area' }, { id: 'region', label: 'Region' },
		{ id: 'branch', label: 'Branch' }, { id: 'service_area', label: 'Service Area' }
	];
	const resultNames = { comply_manja: 'Comply MANJA', comply: 'Comply', not_comply: 'Not Comply' };
	const reasonNames: Record<Reason, string> = { osla: 'OSLA · Open di luar bulan berjalan', gamas: 'GAMAS', open_nwh: 'Open NWH · di luar jam kerja', open_wh: 'Open WH · dalam jam kerja', unclassified: 'Belum terpetakan' };
	const dates = Array.from({ length: 31 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);
	const endpoint = '/api/pengawalan/pemenangan-balnus';
	let level = $state<Level>('region');
	let organization = $state<Geography[]>([]);
	let draft = $state<GeographyFilter>(emptyGeography());
	let applied = $state<GeographyFilter>(emptyGeography());
	let filterError = $state('');
	let optionsError = $state('');
	let optionsLoading = $state(true);
	let regionOptions = $derived([...new Map(organization.map((item) => [item.regionId, { id: item.regionId, label: item.regionName }])).values()]);
	let branchOptions = $derived([...new Map(organization
		.filter((item) => !draft.regionIds.length || draft.regionIds.includes(item.regionId))
		.map((item) => [item.branchId, { id: item.branchId, label: item.branchName, context: item.regionName }])).values()]);
	let serviceAreaOptions = $derived(organization
		.filter((item) => (!draft.regionIds.length || draft.regionIds.includes(item.regionId)) &&
			(!draft.branchIds.length || draft.branchIds.includes(item.branchId)))
		.map((item) => ({ id: item.serviceAreaId, label: item.serviceAreaName, context: `${item.regionName} / ${item.branchName}` })));
	let activeFilterCount = $derived(applied.regionIds.length + applied.branchIds.length + applied.serviceAreaIds.length);
	let draftFilterCount = $derived(draft.regionIds.length + draft.branchIds.length + draft.serviceAreaIds.length);
	let metric = $state<Metric>('all');
	let search = $state('');
	let rows = $state<RecordRow[]>([]);
	let asOf = $state('');
	let loading = $state(true);
	let error = $state('');
	let selection = $state<Selection | null>(null);
	let overview = $state<OverviewSelection | null>(null);
	let items = $state<Ticket[]>([]);
	let next = $state<string | null>(null);
	let detailLoading = $state(false);
	let detailError = $state('');
	let summaryRequest = 0;
	let detailRequest = 0;
	const number = new Intl.NumberFormat('id-ID');
	const percent = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
	const dateTime = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });
	let cutoff = $derived(asOf ? jakartaDate(new Date(asOf)) : '');
	let units = $derived.by(() => {
		const mapped = new Map<string, { id: string; name: string; rows: RecordRow[] }>();
		for (const row of rows) {
			const unit = mapped.get(row.unitId);
			if (unit) unit.rows.push(row);
			else mapped.set(row.unitId, { id: row.unitId, name: row.name, rows: [row] });
		}
		return [...mapped.values()].filter((unit) => unit.name.toLowerCase().includes(search.trim().toLowerCase()));
	});

	function summarize(source: RecordRow[], id: Metric, day?: string, snapshot: 'current' | 'h1' = 'current') {
		const counts = { comply_manja: 0, comply: 0, not_comply: 0, unassessable: 0 };
		for (const row of source) {
			if (day && row.day !== day) continue;
			if (id === 'manja' ? !row.manja : id === 'all' ? row.hours === null : row.hours !== indicators.find((item) => item.id === id)?.hours) continue;
			if (snapshot === 'h1' && !row.h1Population) continue;
			const result = snapshot === 'h1'
				? (id === 'manja' ? row.h1ManjaResult : row.h1ClassResult)
				: (id === 'manja' ? row.manjaResult : row.classResult);
			if (result) counts[result] += row.total;
			else counts.unassessable += row.total;
		}
		return counts;
	}
	function complianceRate(stats: { comply_manja: number; comply: number; not_comply: number }) {
		const compliantCount = stats.comply_manja + stats.comply;
		const evaluated = compliantCount + stats.not_comply;
		return evaluated ? compliantCount / evaluated * 100 : null;
	}
	function compliant(stats: { comply_manja: number; comply: number }) { return stats.comply_manja + stats.comply; }
	function amount(stats: { comply_manja: number; comply: number; not_comply: number }, key: 'comply' | 'not_comply') {
		return key === 'comply' ? compliant(stats) : stats.not_comply;
	}
	function categoryCounts(source: RecordRow[], id: Metric) {
		const counts: Record<Reason, number> = { osla: 0, gamas: 0, open_nwh: 0, open_wh: 0, unclassified: 0 };
		for (const row of source) {
			if (id === 'manja' ? !row.manja : id === 'all' ? row.hours === null : row.hours !== indicators.find((item) => item.id === id)?.hours) continue;
			if (row.classResult === 'not_comply' && row.classReason) counts[row.classReason] += row.total;
		}
		return counts;
	}
	function extraComply(comply: number, total: number, target: number) {
		return Math.max(0, Math.ceil((target * total - 10000 * comply) / (10000 - target)));
	}

	function setGeography<K extends keyof GeographyFilter>(key: K, ids: string[]) {
		filterError = '';
		draft[key] = ids;
		if (key === 'regionIds') {
			const available = new Set(branchOptions.map((option) => option.id));
			draft.branchIds = draft.branchIds.filter((id) => available.has(id));
		}
		if (key !== 'serviceAreaIds') {
			const available = new Set(serviceAreaOptions.map((option) => option.id));
			draft.serviceAreaIds = draft.serviceAreaIds.filter((id) => available.has(id));
		}
	}

	function geographyQuery(query: URLSearchParams) {
		for (const key of ['regionIds', 'branchIds', 'serviceAreaIds'] as const) {
			if (applied[key].length) query.set(key, applied[key].join(','));
		}
		return query;
	}

	function applyGeography(reset = false) {
		if (reset) draft = emptyGeography();
		const count = draft.regionIds.length + draft.branchIds.length + draft.serviceAreaIds.length;
		if (count > 150) {
			filterError = 'Pilih maksimal 150 wilayah atau gunakan Region dan Branch untuk mencakup wilayah yang lebih luas.';
			return;
		}
		filterError = '';
		applied = { ...draft };
		void load();
	}

	async function loadOrganization() {
		optionsLoading = true;
		optionsError = '';
		try {
			organization = (await pengawalanRequest<{ rows: Geography[] }>(`${endpoint}/organization`)).rows;
		} catch (cause) {
			optionsError = cause instanceof Error ? cause.message : 'Pilihan wilayah belum dapat dimuat.';
		} finally { optionsLoading = false; }
	}

	async function load() {
		const request = ++summaryRequest;
		detailRequest++;
		selection = null; overview = null; rows = []; loading = true; error = '';
		try {
			const response = await pengawalanRequest<{ rows: RecordRow[]; asOf: string }>(`${endpoint}?${geographyQuery(new URLSearchParams({ level }))}`);
			if (request !== summaryRequest) return;
			rows = response.rows; asOf = response.asOf;
		} catch (cause) {
			if (request === summaryRequest) error = cause instanceof Error ? cause.message : 'Laporan belum dapat dimuat.';
		} finally { if (request === summaryRequest) loading = false; }
	}

	async function showTickets(value: Selection, after?: string) {
		const request = ++detailRequest;
		overview = null;
		selection = value; detailLoading = true; detailError = '';
		if (!after) { items = []; next = null; }
		const query = geographyQuery(new URLSearchParams({ level, unitId: value.unitId, metric: value.metric, result: value.result, asOf: value.asOf }));
		if (value.day) query.set('day', value.day);
		if (after) query.set('after', after);
		try {
			const data = await pengawalanRequest<{ items: Ticket[]; nextCursor: string | null }>(`${endpoint}/tickets?${query}`);
			if (request !== detailRequest) return;
			items = after ? [...items, ...data.items] : data.items;
			next = data.nextCursor;
		} catch (cause) {
			if (request === detailRequest) detailError = cause instanceof Error ? cause.message : 'Daftar tiket belum dapat dimuat.';
		} finally { if (request === detailRequest) detailLoading = false; }
	}

	onMount(() => { void load(); void loadOrganization(); });
</script>

<svelte:head><title>Pemenangan Balnus | DOMPIS</title></svelte:head>
<main class="pengawalan pg-stack">
	<div><a href="/pengawalan">Kembali ke Pengawalan</a></div>
	<header class="pg-head">
		<div><h1>Pemenangan Balnus</h1><p class="pg-muted">Tiket Customer yang dilaporkan pada Desember 2026 (WIB)</p></div>
		<button class="pg-button" disabled={loading} onclick={() => void load()}>Muat ulang</button>
	</header>
	<section class="pg-panel pg-stack geography-panel dashboard-section" aria-labelledby="filter-wilayah">
		<div class="geography-heading">
			<div><h2 id="filter-wilayah">Wilayah laporan</h2><p class="pg-muted">Pilih Region, Branch, atau Service Area yang ingin disertakan.</p></div>
			<span class="selection-state" class:has-selection={activeFilterCount > 0}>
				<span class="state-dot" aria-hidden="true"></span>
				{activeFilterCount ? `${activeFilterCount} pilihan aktif` : 'Semua wilayah'}
			</span>
		</div>
		{#if optionsError}
			<p class="pg-error" role="alert">{optionsError}</p>
			<div><button class="pg-button" onclick={() => void loadOrganization()}>Muat ulang pilihan</button></div>
		{:else if optionsLoading}<p role="status">Memuat pilihan wilayah…</p>
		{:else}
			<div class="geography-levels">
				<GeographyMultiSelect label="Region" options={regionOptions} selected={draft.regionIds} onChange={(ids) => setGeography('regionIds', ids)} />
				<GeographyMultiSelect label="Branch" options={branchOptions} selected={draft.branchIds} onChange={(ids) => setGeography('branchIds', ids)} />
				<GeographyMultiSelect label="Service Area" options={serviceAreaOptions} selected={draft.serviceAreaIds} onChange={(ids) => setGeography('serviceAreaIds', ids)} />
			</div>
			<div class="filter-footer">
				<div class="view-options">
					<label>Tampilkan per <select bind:value={level} onchange={() => { search = ''; void load(); }}>
						{#each levels as item (item.id)}<option value={item.id}>{item.label}</option>{/each}
					</select></label>
					<label class="search-unit">Cari wilayah <input bind:value={search} placeholder="Nama wilayah" /></label>
				</div>
				<div class="filter-actions">
					<button class="pg-button" disabled={loading || draftFilterCount === 0} onclick={() => applyGeography(true)}>Reset</button>
					<button class="pg-button pg-primary" disabled={loading} onclick={() => applyGeography()}>Terapkan filter</button>
				</div>
			</div>
			{#if filterError}<p role="alert" class="pg-error">{filterError}</p>{/if}
		{/if}
	</section>
	{#if loading}<p role="status">Memuat laporan…</p>{/if}
	{#if error}<p role="alert" class="pg-error">{error}</p>{/if}
	{#if !loading && !error}
		<section class="pg-panel pg-stack dashboard-section" aria-labelledby="forecast">
			<h2 id="forecast">Prognosa TTR</h2>
			<p class="pg-muted">Persentase tiket yang sudah dinilai sampai hari ini. H-1 menunjukkan posisi kumulatif sampai kemarin; panah membandingkan perubahan hari ini.</p>
			<div class="pg-scroll">
				<table class="forecast-table">
					<thead><tr><th scope="col">Wilayah</th>{#each indicators as item (item.id)}<th scope="col">{item.name} · {item.hours} jam<small>Target {percent.format(item.target / 100)}%</small></th>{/each}</tr></thead>
					<tbody>
						{#each units as unit (unit.id)}
							<tr><th scope="row">{unit.name}</th>{#each indicators as item (item.id)}
								{@const stats = summarize(unit.rows, item.id)}
								{@const total = compliant(stats) + stats.not_comply}
								{@const reached = total > 0 && compliant(stats) * 10000 >= item.target * total}
								{@const h1Stats = summarize(unit.rows, item.id, undefined, 'h1')}
								{@const todayRate = complianceRate(stats)}
								{@const h1Rate = complianceRate(h1Stats)}
								{@const change = todayRate !== null && h1Rate !== null ? todayRate - h1Rate : null}
								<td>
									<div class="forecast-readout">
										<div class="h1-value"><span>H-1</span><strong>{h1Rate !== null ? `${percent.format(h1Rate)}%` : '—'}</strong></div>
										<div class="today-value">
							<div class="today-rate"><strong class:met={reached} class:missed={total > 0 && !reached}>{todayRate !== null ? `${percent.format(todayRate)}%` : '—'}</strong>
												{#if change !== null}<span class="trend-arrow" class:up={change > 0} class:down={change < 0} aria-label={change > 0 ? 'Naik dibanding kemarin' : change < 0 ? 'Turun dibanding kemarin' : 'Sama dengan kemarin'}>{change > 0 ? '↑' : change < 0 ? '↓' : '='}</span>{/if}
											</div>
											{#if change !== null}<small class="trend" class:up={change > 0} class:down={change < 0}>{change > 0 ? '+' : ''}{percent.format(change)} poin persentase hari ini</small>{/if}
										</div>
									</div>
									{#if total}<small class="forecast-needed">{reached ? 'Target tercapai' : `Perlu ${number.format(extraComply(compliant(stats), total, item.target))} tiket comply tambahan`}</small>
									{:else}<small class="forecast-needed">Belum ada tiket dalam penilaian</small>{/if}
									<div class="counts">
										{#each ['comply_manja', 'comply', 'not_comply'] as result}
											{@const key = result as Result}
							{#if stats[key]}<button type="button" class="metric-link" onclick={() => void showTickets({ unitId: unit.id, name: unit.name, metric: item.id, result: key, asOf })}>{number.format(stats[key])} {resultNames[key]}</button>{/if}
										{/each}
									</div>
									<button type="button" class="metric-link detail-link" onclick={() => { overview = { unitId: unit.id, name: unit.name, metric: item.id, asOf }; selection = null; }}>{number.format(stats.not_comply)} tiket Not Comply · lihat rincian</button>
									{#if stats.unassessable}<small class="data-quality">{number.format(stats.unassessable)} tiket dikeluarkan dari persentase karena data penilaian belum lengkap</small>{/if}
								</td>
							{/each}</tr>
						{:else}<tr><td colspan="6">Tidak ada tiket yang cocok.</td></tr>{/each}
					</tbody>
				</table>
			</div>
		</section>
		<section class="pg-panel pg-stack dashboard-section" aria-labelledby="runrate">
			<div class="pg-head">
				<div><h2 id="runrate">Runrate harian</h2><p class="pg-muted">Jumlah tiket berdasarkan Resolved Date (WIB).</p></div>
				<label>Indikator <select bind:value={metric}><option value="all">Semua kelas TTR B2C</option>{#each indicators as item (item.id)}<option value={item.id}>{item.name}</option>{/each}</select></label>
			</div>
			{#each ['not_comply', 'comply'] as result}
				{@const key = result as 'not_comply' | 'comply'}
				{@const totals = dates.map((day) => units.reduce((sum, unit) => sum + amount(summarize(unit.rows, metric, day), key), 0))}
				{@const total = totals.reduce((sum, day) => sum + day, 0)}
				{@const peak = Math.max(...totals)}
			{@const maxCell = Math.max(1, ...units.flatMap((unit) => dates.map((day) => amount(summarize(unit.rows, metric, day), key))))}
			{@const elapsed = dates.filter((day) => day <= cutoff).length}
				<h3>{resultNames[key]}</h3>
				<p class="pg-muted">Total {number.format(total)} · Rata-rata {elapsed ? number.format(Math.round(total / elapsed)) : '—'}/hari · Puncak {peak ? `tanggal ${totals.indexOf(peak) + 1} (${number.format(peak)})` : '—'}</p>
				<div class="pg-scroll">
					<table class="daily">
						<thead><tr><th scope="col">Wilayah</th>{#each dates as day (day)}<th scope="col" title={topicDate(day)}>{Number(day.slice(-2))}</th>{/each}<th scope="col">Total</th></tr></thead>
						<tbody>{#each units as unit (unit.id)}
							{@const counts = dates.map((day) => amount(summarize(unit.rows, metric, day), key))}
							<tr><th scope="row">{unit.name}</th>{#each counts as amount, i (dates[i])}
								<td class:met={amount > 0 && key === 'comply'} class:missed={amount > 0 && key === 'not_comply'}
									style:--heat={`${8 + amount / maxCell * 12}%`}>
									{#if amount}<button type="button" class="metric-link" aria-label={`${resultNames[key]} ${unit.name}, tanggal ${i + 1}`} onclick={() => void showTickets({ unitId: unit.id, name: unit.name, metric, result: key, day: dates[i]!, asOf })}>{number.format(amount)}</button>
									{:else}{dates[i]! > cutoff ? '·' : '0'}{/if}
								</td>
							{/each}<td>{number.format(counts.reduce((sum, amount) => sum + amount, 0))}</td></tr>
						{/each}</tbody>
						<tfoot><tr><th scope="row">Total</th>{#each totals as amount, i (dates[i])}<td>{dates[i]! > cutoff && !amount ? '·' : number.format(amount)}</td>{/each}<td>{number.format(total)}</td></tr></tfoot>
					</table>
				</div>
			{/each}
		</section>
	{/if}
	{#if overview}
		{@const stats = summarize(units.find((unit) => unit.id === overview?.unitId)?.rows ?? [], overview.metric)}
		{@const total = compliant(stats) + stats.not_comply}
		{@const causes = categoryCounts(units.find((unit) => unit.id === overview?.unitId)?.rows ?? [], overview.metric)}
		<div class="detail-layer">
			<button class="detail-backdrop" type="button" aria-label="Tutup rincian prognosa" onclick={() => { overview = null; }}></button>
			<dialog open class="detail pg-panel pg-stack" aria-modal="true" aria-labelledby="pemenangan-overview">
			<div class="pg-head"><div><h2 id="pemenangan-overview">Rincian Prognosa · {overview.name}</h2><p class="pg-muted">{indicators.find((item) => item.id === overview?.metric)?.name ?? 'Semua kelas TTR B2C'}</p></div>
				<button class="pg-button" onclick={() => { overview = null; }}>Tutup</button>
			</div>
			<div class="detail-totals"><section><span>Comply</span><strong>{number.format(compliant(stats))}</strong><small>Termasuk {number.format(stats.comply_manja)} Comply MANJA</small></section><section><span>Total Not Comply</span><strong>{number.format(stats.not_comply)}</strong><small>Total tiket dinilai {number.format(total)}</small></section></div>
			{#if stats.unassessable}<p class="pg-muted">{number.format(stats.unassessable)} tiket dikeluarkan dari persentase karena tanggal atau kelas TTR belum memadai.</p>{/if}
			<h3>Alasan Not Comply</h3>
			<p class="pg-muted">Satu tiket masuk ke satu kategori, mengikuti urutan OSLA, GAMAS, lalu jam kerja dari NOSSA.</p>
			<div class="cause-list">
				{#each ['osla', 'gamas', 'open_nwh', 'open_wh', 'unclassified'] as cause}
					{@const key = cause as Reason}
					<div><span>{reasonNames[key]}</span><button type="button" class="metric-link" disabled={!causes[key]} onclick={() => overview && void showTickets({ unitId: overview.unitId, name: overview.name, metric: overview.metric, result: 'not_comply', reason: key, asOf: overview.asOf })}>{number.format(causes[key])}</button></div>
				{/each}
			</div>
			{#if causes.unclassified}<p class="pg-error">Sebagian tiket belum memiliki C_WORKING_HOUR YES/NO. Tiket ini tetap tercatat sebagai Not Comply, tetapi belum dapat dibagi ke WH atau NWH.</p>{/if}
			</dialog>
		</div>
	{/if}
	{#if selection}
		<div class="detail-layer">
			<button class="detail-backdrop" type="button" aria-label="Tutup daftar tiket" onclick={() => { detailRequest++; selection = null; }}></button>
			<dialog open class="detail pg-panel pg-stack" aria-modal="true" aria-labelledby="pemenangan-detail">
			<div class="pg-head"><h2 id="pemenangan-detail">{resultNames[selection.result]} · {selection.name}</h2>
				<button class="pg-button" onclick={() => { detailRequest++; selection = null; }}>Tutup</button>
			</div>
			<p class="pg-muted">{indicators.find((item) => item.id === selection?.metric)?.name ?? 'Semua kelas TTR B2C'}{#if selection.day} · {topicDate(selection.day)}{/if}</p>
			{#if detailLoading}<p role="status">Memuat tiket…</p>{/if}
			{#if detailError}<p role="alert" class="pg-error">{detailError}</p>{/if}
			<div class="pg-scroll"><table><thead><tr><th scope="col">Incident</th><th scope="col">Status NOSSA</th><th scope="col">Reported</th><th scope="col">Resolved</th></tr></thead>
				<tbody>{#each items as ticket (ticket.id)}<tr><th scope="row"><a href={`/ticket-management?detail=${encodeURIComponent(ticket.incident)}`}>{ticket.incident}</a></th><td>{ticket.status}</td><td>{dateTime.format(new Date(ticket.reportedAt))}</td><td>{ticket.resolvedAt ? dateTime.format(new Date(ticket.resolvedAt)) : '—'}</td></tr>{/each}</tbody>
			</table></div>
			{#if next}<button class="pg-button" disabled={detailLoading} onclick={() => selection && void showTickets(selection, next ?? undefined)}>Muat tiket berikutnya</button>{/if}
			</dialog>
		</div>
	{/if}
</main>

<style>
	.dashboard-section { margin-block: 8px; }
	.geography-panel { gap: 14px; }
	.geography-heading { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
	.geography-heading > div { display: grid; gap: 4px; }
	.selection-state { display: inline-flex; align-items: center; gap: 7px; flex: 0 0 auto; border: 1px solid var(--line); border-radius: 999px; padding: 6px 10px; color: var(--muted); font-size: .8rem; font-weight: 600; }
	.selection-state.has-selection { color: var(--text); }
	.state-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--muted); }
	.has-selection .state-dot { background: var(--primary); }
	.geography-levels { display: grid; align-items: start; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
	.filter-footer { display: flex; align-items: end; justify-content: space-between; gap: 16px; border-top: 1px solid var(--line); padding-top: 14px; }
	.view-options { display: grid; grid-template-columns: minmax(150px, 190px) minmax(200px, 280px); gap: 12px; flex: 1; }
	.filter-actions { display: flex; align-items: center; flex: 0 0 auto; gap: 8px; }
	@media (max-width: 760px) {
		.geography-levels { grid-template-columns: 1fr; }
		.filter-footer { align-items: stretch; flex-direction: column; }
		.view-options { grid-template-columns: repeat(2, minmax(0, 1fr)); }
		.filter-actions { justify-content: flex-end; }
	}
	@media (max-width: 480px) {
		.geography-heading { align-items: flex-start; flex-direction: column; }
		.view-options { grid-template-columns: 1fr; }
		.filter-actions { display: grid; grid-template-columns: 1fr 1fr; }
	}
	.forecast-table { min-width: 760px; }
	.forecast-table td { vertical-align: top; }
	small { display: block; color: var(--muted); }
	.forecast-readout { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 10px; min-height: 58px; }
	.h1-value { display: grid; justify-items: center; gap: 1px; min-width: 64px; border: 1px solid var(--danger-text); border-radius: 5px; padding: 4px 6px; color: var(--text); font-variant-numeric: tabular-nums; }
	.h1-value span { color: var(--muted); font-size: .62rem; font-weight: 650; letter-spacing: .04em; text-transform: uppercase; }
	.h1-value strong { font-size: .72rem; }
	.today-value { min-width: 0; }
	.today-rate { display: flex; align-items: center; gap: 6px; white-space: nowrap; font-variant-numeric: tabular-nums; }
	.today-rate > strong { font-size: 1.1rem; }
	.trend-arrow { font-size: 1.1rem; font-weight: 800; line-height: 1; }
	.trend-arrow.up,.trend.up { color: var(--success-text, #287a46); }
	.trend-arrow.down,.trend.down { color: var(--danger-text); }
	.forecast-table .trend { font-size: .72rem; font-variant-numeric: tabular-nums; }
	.forecast-needed { min-height: 2.4em; margin-top: 7px; color: var(--text); font-size: .76rem; line-height: 1.25; }
	.counts { display: flex; flex-wrap: wrap; gap: 5px 9px; padding-top: 6px; }
	.metric-link { color: inherit; font-size: .75rem; font-variant-numeric: tabular-nums; text-decoration: underline; text-underline-offset: .16em; padding: 0; border: 0; background: none; cursor: pointer; }
	.met { color: var(--status-open, var(--text)); background: color-mix(in srgb, var(--status-open, var(--text)) var(--heat, 8%), var(--surface)); }
	.missed { color: var(--danger-text); background: color-mix(in srgb, var(--danger-text) var(--heat, 8%), var(--surface)); }
	.daily { white-space: nowrap; font-variant-numeric: tabular-nums; }
	.daily th:first-child { position: sticky; left: 0; background: var(--surface); min-width: 8rem; }
	.daily td { text-align: right; }
	h3 { font-size: .95rem; }
	.detail-layer { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; padding: 20px; }
	.detail-backdrop { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; background: rgb(12 18 25 / 55%); cursor: default; }
	.detail { position: relative; inset: auto; z-index: 1; width: min(780px, 100%); max-width: none; max-height: min(82vh, 760px); min-height: 0; overflow-y: auto; margin: 0; color: var(--text); background: var(--surface); box-shadow: 0 12px 40px #0004; }
	.detail-totals { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
	.detail-totals section { display: grid; gap: 4px; border: 1px solid var(--line); border-radius: 6px; padding: 12px; }
	.detail-totals strong { font-size: 1.5rem; font-variant-numeric: tabular-nums; }
	.cause-list { display: grid; }
	.cause-list > div { display: flex; align-items: center; justify-content: space-between; gap: 12px; border-bottom: 1px solid var(--line); padding: 9px 2px; }
	.detail-link { margin-top: 5px; text-align: left; }
	.data-quality { padding-top: 5px; line-height: 1.35; }
	@media (max-width: 600px) {
		.detail-layer { padding: 10px; }
		.detail { width: 100%; max-height: 90vh; }
		.detail-totals { grid-template-columns: 1fr; }
	}
</style>
