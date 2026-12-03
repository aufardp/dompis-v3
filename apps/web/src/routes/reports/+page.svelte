<script lang="ts">
	import { onMount } from 'svelte';
	type View = 'semesta' | 'rekap' | 'detail';
	type ReportTicket = {
		incident: string; status: string; lifecycle: string; operationalBucket: string;
		reportedAt: string | null; bookingAt: string | null; resolvedAt: string | null; closedAt: string | null;
		jenisTiket1: string | null; jenisTiket2: string | null; displayedMaxTtrAt: string | null;
		workzone: { id: string; code: string; name: string; serviceArea: string; branch: string };
	};
	type PagedResponse = { asOf: string; items: ReportTicket[]; nextCursor: string | null; total?: number; dateFrom?: string; dateTo?: string; population?: string };
	type SemestaResponse = {
		dateFrom: string; dateTo: string; asOf: string; total: number;
		lifecycle: { open: number; closed: number; unknown: number };
		kpiSeg: { b2c: number; b2b: number; netral: number; unknown: number };
		byType: Array<{ date: string; type: string | null; count: number }>;
		byWorkzone: Array<{ date: string; workzoneId: string; workzoneCode: string; workzoneName: string; count: number }>;
	};
	type MatrixRow = { workzoneId: string; workzoneCode: string; workzoneName: string; serviceArea: string; branch: string; bucket: string; lifecycle: string; count: number };
	type RekapResponse = {
		asOf: string; population: string;
		summary: { total: number; lifecycle: { open: number; closed: number; unknown: number } };
		rows: MatrixRow[]; hourlyClosed: Array<{ hour: number; count: number }>;
	};
	const viewTitles: Record<View, string> = { semesta: 'Semesta', rekap: 'Rekap Workorder', detail: 'Detail WO HI' };
	let view = $state<View>('semesta');
	let dateFrom = $state('');
	let dateTo = $state('');
	let semesta = $state<SemestaResponse | null>(null);
	let rekap = $state<RekapResponse | null>(null);
	let page = $state<PagedResponse | null>(null);
	let items = $state<ReportTicket[]>([]);
	let selectedCell = $state<MatrixRow | null>(null);
	let loading = $state(false);
	let errorMessage = $state('');
	let pageLoading = $state(false);

	function queryDateRange(): string {
		const params = new URLSearchParams();
		if (Boolean(dateFrom) !== Boolean(dateTo)) throw new Error('Isi tanggal awal dan tanggal akhir, atau kosongkan keduanya.');
		if (dateFrom && dateTo) { params.set('dateFrom', dateFrom); params.set('dateTo', dateTo); }
		return params.toString();
	}
	async function request<T>(url: string): Promise<T> {
		const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
		if (!response.ok) throw new Error(`Permintaan laporan gagal (${response.status}).`);
		return await response.json() as T;
	}
	async function loadView(next: View = view) {
		view = next;
		selectedCell = null;
		semesta = null;
		rekap = null;
		page = null;
		items = [];
		loading = true;
		errorMessage = '';
		try {
			if (next === 'semesta') {
				const range = queryDateRange();
				semesta = await request<SemestaResponse>(`/reports/semesta${range ? `?${range}` : ''}`);
				const list = await request<PagedResponse>(`/reports/semesta/tickets${range ? `?${range}` : ''}`);
				page = list; items = list.items;
			} else if (next === 'rekap') {
				rekap = await request<RekapResponse>('/reports/rekap-workorder');
			} else {
				const result = await request<PagedResponse>('/reports/detail-wo-hi');
				page = result; items = result.items;
			}
		} catch (error: unknown) {
			errorMessage = error instanceof Error ? error.message : 'Laporan tidak dapat dimuat.';
		} finally { loading = false; }
	}
	async function loadMore() {
		if (!page?.nextCursor || pageLoading) return;
		pageLoading = true;
		errorMessage = '';
		try {
			const params = new URLSearchParams({ cursor: page.nextCursor });
			if (view === 'semesta' && dateFrom && dateTo) { params.set('dateFrom', dateFrom); params.set('dateTo', dateTo); }
			const url = view === 'semesta' ? `/reports/semesta/tickets?${params}` : `/reports/detail-wo-hi?${params}`;
			const next = await request<PagedResponse>(url);
			page = next; items = [...items, ...next.items];
		} catch (error: unknown) {
			errorMessage = error instanceof Error ? error.message : 'Halaman berikutnya gagal dimuat.';
		} finally { pageLoading = false; }
	}
	async function openCell(row: MatrixRow) {
		selectedCell = row;
		pageLoading = true;
		errorMessage = '';
		try {
			const params = new URLSearchParams({ workzoneId: row.workzoneId, bucket: row.bucket, lifecycle: row.lifecycle });
			page = await request<PagedResponse>(`/reports/rekap-workorder/drilldown?${params}`);
			items = page.items;
		} catch (error: unknown) {
			errorMessage = error instanceof Error ? error.message : 'Drilldown gagal dimuat.';
		} finally { pageLoading = false; }
	}
	function exportUrl(): string {
		if (view === 'semesta') {
			if (Boolean(dateFrom) !== Boolean(dateTo)) return '#';
			const range = queryDateRange(); return `/reports/semesta.csv${range ? `?${range}` : ''}`;
		}
		return '/reports/detail-wo-hi.csv';
	}
	function formatDate(value: string | null): string {
		if (!value) return '—';
		const parsed = new Date(value);
		return Number.isNaN(parsed.getTime()) ? '—' : new Intl.DateTimeFormat('id-ID', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(parsed);
	}
	function labelBucket(value: string): string { return value.replaceAll('_', ' '); }
	function labelLifecycle(value: string): string { return value === 'open' ? 'Aktif' : value === 'closed' ? 'Ditutup' : 'Belum dikenal'; }
	function formatAge(item: ReportTicket): string {
		if (!item.reportedAt) return '—';
		const start = Date.parse(item.reportedAt);
		const finish = Date.parse(item.lifecycle === 'closed' && item.closedAt ? item.closedAt : page?.asOf ?? '');
		if (!Number.isFinite(start) || !Number.isFinite(finish) || finish < start) return '—';
		const hours = Math.floor((finish - start) / 3_600_000);
		const days = Math.floor(hours / 24);
		return days > 0 ? `${days}h ${hours % 24}j` : `${hours}j`;
	}
	onMount(() => {
		const requestedView = new URLSearchParams(window.location.search).get('view');
		void loadView(requestedView === 'rekap' || requestedView === 'detail' ? requestedView : 'semesta');
	});
</script>

<svelte:head>
	<title>Laporan operasional — DOMPIS</title>
	<meta name="description" content="Semesta, rekap workorder, dan detail WO HI dalam scope akses Anda." />
</svelte:head>

<div class="report-shell">
	<header class="topline">
		<a href="/ticket-management" class="brand"><span class="brand-mark">D</span> DOMPIS</a>
		<a href="/ticket-management" class="back-link">Kembali ke Ticket Management</a>
	</header>
	<main>
		<section class="intro">
			<p class="eyebrow">Laporan tiket</p>
			<h1>{viewTitles[view]}</h1>
			<p>Ringkasan dan detail mengikuti scope akses akun Anda. Waktu laporan menggunakan WIB.</p>
		</section>
		<nav class="tabs" aria-label="Jenis laporan">
			{#each Object.entries(viewTitles) as [key, title]}
				<button class:active={view === key} onclick={() => loadView(key as View)} aria-current={view === key ? 'page' : undefined}>{title}</button>
			{/each}
		</nav>
		{#if view === 'semesta'}
			<form class="filters" onsubmit={(event) => { event.preventDefault(); void loadView('semesta'); }}>
				<label>Dari tanggal<input type="date" bind:value={dateFrom} /></label>
				<label>Sampai tanggal<input type="date" bind:value={dateTo} /></label>
				<button class="primary" type="submit">Terapkan</button>
				<a class="export" href={exportUrl()}>Unduh CSV</a>
			</form>
		{:else if view === 'detail'}
			<div class="filters"><span>Populasi: aktif + ditutup hari ini</span><a class="export" href={exportUrl()}>Unduh CSV</a></div>
		{:else}
			<div class="filters"><span>Populasi: aktif + ditutup hari ini</span></div>
		{/if}
		{#if loading}<div class="state">Memuat laporan…</div>{/if}
		{#if errorMessage}<div class="state error" role="alert">{errorMessage}</div>{/if}
		{#if semesta && view === 'semesta'}
			<section class="summary-grid" aria-label="Ringkasan Semesta">
				<article class="summary-card prominent"><span>Total tiket</span><strong>{semesta.total.toLocaleString('id-ID')}</strong><small>{semesta.dateFrom} sampai {semesta.dateTo}</small></article>
				<article class="summary-card"><span>Aktif</span><strong>{semesta.lifecycle.open.toLocaleString('id-ID')}</strong></article>
				<article class="summary-card"><span>Ditutup</span><strong>{semesta.lifecycle.closed.toLocaleString('id-ID')}</strong></article>
				<article class="summary-card"><span>Status belum dikenal</span><strong>{semesta.lifecycle.unknown.toLocaleString('id-ID')}</strong></article>
			</section>
			<section class="section-grid">
				<article class="panel"><h2>Segmen KPI</h2><div class="segment-list">
					{#each [['B2C', semesta.kpiSeg.b2c], ['B2B', semesta.kpiSeg.b2b], ['Netral', semesta.kpiSeg.netral], ['Belum dipetakan', semesta.kpiSeg.unknown]] as [label, count]}
						<div><span>{label}</span><strong>{Number(count).toLocaleString('id-ID')}</strong></div>
					{/each}
				</div></article>
				<article class="panel"><h2>Jenis tiket</h2><div class="compact-list">
					{#each semesta.byType as row}<div><span>{row.date} · {row.type ?? 'Tidak diketahui'}</span><strong>{row.count.toLocaleString('id-ID')}</strong></div>{/each}
					{#if semesta.byType.length === 0}<p class="empty">Tidak ada data pada rentang ini.</p>{/if}
				</div></article>
			</section>
			<section class="panel"><h2>Workzone per hari</h2><div class="table-scroll"><table><thead><tr><th>Tanggal</th><th>Kode</th><th>Workzone</th><th>Jumlah</th></tr></thead><tbody>
				{#each semesta.byWorkzone as row}<tr><td>{row.date}</td><td>{row.workzoneCode}</td><td>{row.workzoneName}</td><td>{row.count.toLocaleString('id-ID')}</td></tr>{/each}
				{#if semesta.byWorkzone.length === 0}<tr><td colspan="4" class="empty">Tidak ada data pada rentang ini.</td></tr>{/if}
			</tbody></table></div></section>
		{/if}
		{#if rekap && view === 'rekap'}
			<section class="summary-grid" aria-label="Ringkasan Rekap Workorder">
				<article class="summary-card prominent"><span>Total tiket</span><strong>{rekap.summary.total.toLocaleString('id-ID')}</strong><small>As of {formatDate(rekap.asOf)}</small></article>
				<article class="summary-card"><span>Aktif</span><strong>{rekap.summary.lifecycle.open.toLocaleString('id-ID')}</strong></article>
				<article class="summary-card"><span>Ditutup</span><strong>{rekap.summary.lifecycle.closed.toLocaleString('id-ID')}</strong></article>
			</section>
			<section class="panel"><h2>Workorder per workzone</h2><p class="panel-note">Pilih jumlah untuk membuka tiket pada sel tersebut.</p><div class="table-scroll"><table><thead><tr><th>Workzone</th><th>Service area</th><th>Bucket</th><th>Status</th><th>Jumlah</th></tr></thead><tbody>
				{#each rekap.rows as row}<tr><td>{row.workzoneCode} · {row.workzoneName}</td><td>{row.serviceArea}</td><td>{labelBucket(row.bucket)}</td><td>{labelLifecycle(row.lifecycle)}</td><td><button class="cell-button" onclick={() => openCell(row)}>{row.count.toLocaleString('id-ID')}</button></td></tr>{/each}
				{#if rekap.rows.length === 0}<tr><td colspan="5" class="empty">Tidak ada tiket dalam populasi ini.</td></tr>{/if}
			</tbody></table></div></section>
			<section class="panel"><h2>Penutupan per jam (WIB)</h2><div class="hour-grid">{#each rekap.hourlyClosed as row}<div><span>{String(row.hour).padStart(2, '0')}:00</span><strong>{row.count}</strong></div>{/each}</div></section>
		{/if}
		{#if (view === 'detail' || (view === 'semesta' && semesta) || selectedCell) && !loading}
			<section class="panel detail-panel"><div class="panel-heading"><div><h2>{selectedCell ? `Drilldown ${selectedCell.workzoneCode} · ${labelBucket(selectedCell.bucket)} · ${labelLifecycle(selectedCell.lifecycle)}` : view === 'semesta' ? 'Daftar tiket pada rentang' : 'Detail WO HI hari ini'}</h2><p class="panel-note">{page?.total !== undefined ? `${page.total.toLocaleString('id-ID')} tiket` : 'Data dan halaman berikutnya memakai scope yang sama.'}</p></div></div>
				<div class="table-scroll"><table><thead><tr><th>Incident</th><th>Status</th><th>Workzone</th><th>Jenis</th><th>Usia</th><th>Dilaporkan</th><th>Booking</th><th>Resolved</th><th>Closed</th><th>Max TTR</th></tr></thead><tbody>
					{#each items as item}<tr><td><a href={`/ticket-management?incident=${encodeURIComponent(item.incident)}`}>{item.incident}</a></td><td>{item.status}</td><td>{item.workzone.code} · {item.workzone.name}</td><td>{item.jenisTiket2 ?? item.jenisTiket1 ?? '—'}</td><td>{formatAge(item)}</td><td>{formatDate(item.reportedAt)}</td><td>{formatDate(item.bookingAt)}</td><td>{formatDate(item.resolvedAt)}</td><td>{formatDate(item.closedAt)}</td><td>{formatDate(item.displayedMaxTtrAt)}</td></tr>{/each}
					{#if items.length === 0}<tr><td colspan="10" class="empty">Tidak ada tiket pada daftar ini.</td></tr>{/if}
				</tbody></table></div>
				{#if page?.nextCursor}<div class="table-footer"><span>Menampilkan {items.length.toLocaleString('id-ID')} baris</span><button class="primary" onclick={loadMore} disabled={pageLoading}>{pageLoading ? 'Memuat…' : 'Muat berikutnya'}</button></div>{/if}
			</section>
		{/if}
	</main>
</div>

<style>
	:global(body) { margin: 0; background: #f4f6f8; color: #202833; font-family: Inter, ui-sans-serif, system-ui, sans-serif; }
	.report-shell { min-height: 100vh; background: radial-gradient(ellipse at 0% 0%, rgba(176, 22, 49, .07), transparent 32rem), #f4f6f8; }
	.topline { height: 64px; display: flex; align-items: center; justify-content: space-between; padding: 0 clamp(20px, 5vw, 76px); background: #111a24; color: #fff; }
	.brand { display: inline-flex; align-items: center; gap: 10px; color: inherit; text-decoration: none; font-weight: 750; letter-spacing: .12em; }
	.brand-mark { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 8px 8px 8px 2px; color: white; background: #ac1732; font-weight: 800; }
	.back-link { color: #d8e0e8; font-size: 13px; text-decoration: none; }
	main { max-width: 1240px; margin: 0 auto; padding: 36px 28px 72px; }
	.intro { margin-bottom: 26px; }.eyebrow { margin: 0 0 7px; color: #a71c36; font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; }
	h1 { margin: 0; color: #17222e; font-size: clamp(30px, 4vw, 42px); letter-spacing: -.045em; }.intro > p:last-child { margin: 10px 0 0; color: #637180; font-size: 14px; }
	.tabs { display: flex; gap: 5px; padding: 5px; border: 1px solid #dde3e9; border-radius: 11px; background: #e9edf1; width: fit-content; margin-bottom: 17px; }
	.tabs button { border: 0; border-radius: 7px; padding: 10px 15px; color: #586575; background: transparent; font: inherit; font-size: 13px; cursor: pointer; }.tabs button.active { color: #19232d; background: #fff; box-shadow: 0 1px 3px #15212e1a; font-weight: 650; }
	.filters { display: flex; align-items: end; flex-wrap: wrap; gap: 12px; padding: 14px 16px; margin-bottom: 16px; border: 1px solid #dce3e9; border-radius: 10px; background: white; color: #637180; font-size: 13px; }
	.filters label { display: grid; gap: 5px; color: #4c5865; font-size: 12px; }.filters input { border: 1px solid #d2dae2; border-radius: 6px; padding: 8px 9px; color: #26323e; font: inherit; }
	.primary,.export { display: inline-flex; align-items: center; justify-content: center; border: 0; border-radius: 6px; padding: 9px 13px; background: #a91c37; color: white; text-decoration: none; font: inherit; font-size: 13px; cursor: pointer; }.primary:disabled { opacity: .55; cursor: wait; }.export { margin-left: auto; border: 1px solid #cbd4dd; background: white; color: #334252; }
	.summary-grid { display: grid; grid-template-columns: 1.25fr repeat(3, 1fr); gap: 12px; margin: 14px 0; }.summary-card,.panel { border: 1px solid #dce3e9; border-radius: 10px; background: white; box-shadow: 0 3px 12px #1c2c3b05; }.summary-card { display: grid; gap: 8px; padding: 17px 19px; }.summary-card span { color: #687786; font-size: 12px; }.summary-card strong { color: #17222e; font-size: 26px; letter-spacing: -.04em; }.summary-card small { color: #798592; font-size: 11px; }.summary-card.prominent { border-top: 3px solid #ad1734; }
	.section-grid { display: grid; grid-template-columns: 1fr 1.35fr; gap: 14px; margin-bottom: 14px; }.panel { padding: 17px 19px; margin-bottom: 14px; overflow: hidden; }.panel h2 { margin: 0 0 14px; color: #253342; font-size: 15px; letter-spacing: -.02em; }.panel-note { margin: -7px 0 12px; color: #75818d; font-size: 12px; }
	.segment-list,.compact-list { display: grid; gap: 2px; }.segment-list > div,.compact-list > div { display: flex; justify-content: space-between; gap: 10px; border-bottom: 1px solid #edf0f3; padding: 10px 2px; font-size: 13px; }.segment-list > div:last-child,.compact-list > div:last-child { border-bottom: 0; }.segment-list span,.compact-list span { color: #697785; }.segment-list strong,.compact-list strong { color: #273544; font-variant-numeric: tabular-nums; }
	.table-scroll { width: 100%; overflow-x: auto; }table { width: 100%; border-collapse: collapse; text-align: left; font-size: 12px; white-space: nowrap; }th { padding: 10px 11px; color: #74808c; background: #f5f7f9; font-weight: 600; }td { padding: 11px; color: #344150; border-bottom: 1px solid #edf0f3; }tbody tr:last-child td { border-bottom: 0; }td a { color: #9e1831; text-decoration: none; font-weight: 650; }.cell-button { border: 0; border-radius: 5px; padding: 5px 8px; color: #97152e; background: #f9e9ed; font: inherit; font-weight: 700; cursor: pointer; }.empty { padding: 22px 12px; color: #89939c; text-align: center; }
	.hour-grid { display: flex; gap: 7px; overflow-x: auto; }.hour-grid div { min-width: 62px; display: grid; gap: 7px; padding: 10px 8px; border-radius: 6px; background: #f4f6f8; text-align: center; }.hour-grid span { color: #77838f; font-size: 11px; }.hour-grid strong { color: #293643; font-size: 14px; }
	.panel-heading,.table-footer { display: flex; align-items: center; justify-content: space-between; gap: 14px; }.panel-heading h2 { margin-bottom: 12px; }.table-footer { border-top: 1px solid #edf0f3; padding-top: 13px; color: #75818d; font-size: 12px; }.state { padding: 18px; color: #637180; }.state.error { border: 1px solid #e5bdc4; border-radius: 8px; color: #8f1830; background: #fff5f6; }
	@media (max-width: 760px) { main { padding: 27px 14px 46px; }.topline { height: 56px; padding: 0 14px; }.back-link { font-size: 11px; }.summary-grid { grid-template-columns: 1fr 1fr; }.section-grid { grid-template-columns: 1fr; }.tabs { width: 100%; overflow-x: auto; }.tabs button { flex: 1; white-space: nowrap; padding-inline: 9px; }.filters { align-items: stretch; }.filters label { flex: 1 1 130px; }.filters .primary { align-self: end; }.export { margin-left: auto; } }
</style>
