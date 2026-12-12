<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { page as routePage } from '$app/state';
	import { ticketAgeMilliseconds } from '#lib/ticket-age.js';
	type View = 'semesta' | 'rekap' | 'detail';
	type ReportTicket = {
		incident: string; status: string; lifecycle: string; operationalBucket: string;
		reportedAt: string | null; bookingAt: string | null; resolvedAt: string | null; closedAt: string | null;
		jenisTiket1: string | null; jenisTiket2: string | null; displayedMaxTtrAt: string | null;
		workzone: { id: string; code: string; name: string; serviceArea: string; branch: string };
	};
	type PagedResponse = { asOf: string; items: ReportTicket[]; nextCursor: string | null; total?: number; dateFrom?: string | null; dateTo?: string | null; population?: string };
	type SemestaResponse = {
		period: string; dateFrom: string | null; dateTo: string | null; asOf: string; total: number;
		lifecycle: { open: number; closed: number; unknown: number };
		kpiSeg: { b2c: number; b2b: number; netral: number; unknown: number };
		byType: Array<{ date: string; type: string | null; count: number }>;
		byKpiSegment: Array<{ date: string; segment: string; count: number }>;
		byWorkzone: Array<{ workzoneId: string; workzoneCode: string; workzoneName: string; count: number }>;
	};
	type MatrixRow = { workzoneId: string; workzoneCode: string; workzoneName: string; serviceArea: string; branch: string; bucket: string; lifecycle: string; count: number };
	type ScopeOption = { id: string; code: string; name: string };
	type RekapResponse = {
		asOf: string; population: string;
		summary: { total: number; lifecycle: { open: number; closed: number; unknown: number } };
		rows: MatrixRow[]; hourlyClosed: Array<{ hour: number; count: number }>;
	};
	const viewTitles: Record<View, string> = { semesta: 'Semesta', rekap: 'Rekap Workorder', detail: 'Detail WO HI' };
	let view = $state<View>('semesta');
	let dateFrom = $state('');
	let dateTo = $state('');
	let period = $state<'30d' | '90d' | 'ytd' | 'all' | 'custom'>('30d');
	let statusDateFrom = $state(''); let statusDateTo = $state('');
	let lifecycle = $state(''); let status = $state(''); let bucket = $state(''); let kpiSeg = $state('');
	let jenisTiket1 = $state(''); let jenisTiket2 = $state(''); let incident = $state('');
	let exports = $state<Array<{ id: string; format: string; status: string; rowsWritten: number; expiresAt: string; failureCode: string | null }>>([]);
	let exportBusy = $state(false);
	let downloadingExportId = $state<string | null>(null);
	let canExportSourcePayload = $state(false);
	let filtersHydrated = false;
	let areas = $state<ScopeOption[]>([]); let regions = $state<ScopeOption[]>([]); let branches = $state<ScopeOption[]>([]);
	let serviceAreas = $state<ScopeOption[]>([]); let workzones = $state<ScopeOption[]>([]);
	let areaId = $state(''); let regionId = $state(''); let branchId = $state(''); let serviceAreaId = $state(''); let workzoneId = $state('');
	let classifications = $state<string[]>([]); let classificationFlag = $state('');
	let semesta = $state<SemestaResponse | null>(null);
	let rekap = $state<RekapResponse | null>(null);
	let page = $state<PagedResponse | null>(null);
	let items = $state<ReportTicket[]>([]);
	let selectedCell = $state<MatrixRow | null>(null);
	let loading = $state(false);
	let errorMessage = $state('');
	let pageLoading = $state(false);
	let theme = $state<'light' | 'dark'>('dark');
	let loadedRouteView: View | null = null;

	function applyTheme(nextTheme: 'light' | 'dark'): void {
		theme = nextTheme;
		document.documentElement.dataset.theme = nextTheme;
		const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
		if (themeColor) themeColor.content = nextTheme === 'light' ? '#F3F5F7' : '#111820';
	}

	function queryFilters(): string {
		const params = new URLSearchParams();
		params.set('period', period);
		if (period === 'custom') {
			if (!dateFrom || !dateTo) throw new Error('Isi tanggal awal dan akhir untuk rentang khusus.');
			params.set('dateFrom', dateFrom); params.set('dateTo', dateTo);
		}
		if (Boolean(statusDateFrom) !== Boolean(statusDateTo)) throw new Error('Isi kedua tanggal perubahan status.');
		if (statusDateFrom && statusDateTo) { params.set('statusDateFrom', statusDateFrom); params.set('statusDateTo', statusDateTo); }
		for (const [key, value] of Object.entries({ lifecycle, status, bucket, kpiSeg, jenisTiket1, jenisTiket2, incident, classificationFlag, areaId, regionId, branchId, serviceAreaId, workzoneId })) if (value) params.set(key, value);
		return params.toString();
	}
	async function loadScopeOptions(level: string, parentId?: string): Promise<ScopeOption[]> {
		const params = new URLSearchParams({ level }); if (parentId) params.set('parentId', parentId);
		return (await request<{ options: ScopeOption[] }>(`/reports/semesta/filter-options?${params}`)).options;
	}
	async function loadFilterOptions(): Promise<void> {
		const [areaOptions, values] = await Promise.all([
			loadScopeOptions('area'), request<{ classificationFlags: string[] }>('/reports/semesta/filter-values')
		]);
		areas = areaOptions; classifications = values.classificationFlags;
	}
	async function request<T>(url: string): Promise<T> {
		const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
		if (!response.ok) throw new Error(`Permintaan laporan gagal (${response.status}).`);
		return await response.json() as T;
	}
	async function loadView(next: View = view) {
		loadedRouteView = next;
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
				const params = filtersHydrated ? new URLSearchParams() : new URLSearchParams(window.location.search);
				filtersHydrated = true;
				for (const key of ['period','dateFrom','dateTo','statusDateFrom','statusDateTo','lifecycle','status','bucket','kpiSeg','jenisTiket1','jenisTiket2','incident','classificationFlag','areaId','regionId','branchId','serviceAreaId','workzoneId']) {
					const value = params.get(key); if (value === null) continue;
					if (key === 'period' && ['30d','90d','ytd','all','custom'].includes(value)) period = value as typeof period;
					else if (key === 'dateFrom') dateFrom = value; else if (key === 'dateTo') dateTo = value;
					else if (key === 'statusDateFrom') statusDateFrom = value; else if (key === 'statusDateTo') statusDateTo = value;
					else if (key === 'lifecycle') lifecycle = value; else if (key === 'status') status = value;
					else if (key === 'bucket') bucket = value; else if (key === 'kpiSeg') kpiSeg = value;
					else if (key === 'jenisTiket1') jenisTiket1 = value; else if (key === 'jenisTiket2') jenisTiket2 = value;
					else if (key === 'incident') incident = value; else if (key === 'classificationFlag') classificationFlag = value;
					else if (key === 'areaId') areaId = value; else if (key === 'regionId') regionId = value;
					else if (key === 'branchId') branchId = value; else if (key === 'serviceAreaId') serviceAreaId = value;
					else if (key === 'workzoneId') workzoneId = value;
				}
				if (!params.has('period') && dateFrom && dateTo) period = 'custom';
				await loadFilterOptions();
				if (areaId) regions = await loadScopeOptions('region', areaId);
				if (regionId) branches = await loadScopeOptions('branch', regionId);
				if (branchId) serviceAreas = await loadScopeOptions('service_area', branchId);
				if (serviceAreaId) workzones = await loadScopeOptions('workzone', serviceAreaId);
				const range = queryFilters();
				semesta = await request<SemestaResponse>(`/reports/semesta${range ? `?${range}` : ''}`);
				const list = await request<PagedResponse>(`/reports/semesta/tickets${range ? `?${range}` : ''}`);
				page = list; items = list.items;
				await loadExports();
				const url = new URL(window.location.href); url.search = range; url.searchParams.set('view', 'semesta'); history.replaceState(null, '', url);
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
			if (view === 'semesta') new URLSearchParams(queryFilters()).forEach((value, key) => params.set(key, value));
			const url = view === 'semesta' ? `/reports/semesta/tickets?${params}` : `/reports/detail-wo-hi?${params}`;
			const next = await request<PagedResponse>(url);
			page = next; items = next.items;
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
	async function csrfToken(): Promise<string> {
		const response = await fetch('/auth/csrf', { credentials: 'same-origin', cache: 'no-store' });
		if (!response.ok) throw new Error('Token keamanan tidak dapat dimuat.');
		return (await response.json() as { csrfToken: string }).csrfToken;
	}
	async function loadExports(): Promise<void> {
		const data = await request<{ jobs: typeof exports }>('/reports/semesta/exports');
		exports = data.jobs;
	}
	async function downloadExport(job: (typeof exports)[number]): Promise<void> {
		const extension = job.format === 'xlsx' ? 'xlsx' : job.format === 'source_zip' ? 'source.zip' : 'csv.zip';
		const filename = `semesta-${job.id}.${extension}`;
		const url = `/reports/semesta/exports/${job.id}/download`;
		const pickerWindow = window as Window & {
			showSaveFilePicker?: (options: {
				suggestedName: string;
				types: Array<{ description: string; accept: Record<string, string[]> }>;
			}) => Promise<{ createWritable: () => Promise<WritableStream<Uint8Array>> }>;
		};
		if (!pickerWindow.showSaveFilePicker) {
			window.location.assign(url);
			return;
		}
		downloadingExportId = job.id;
		errorMessage = '';
		try {
			const fileHandle = await pickerWindow.showSaveFilePicker({
				suggestedName: filename,
				types: [{ description: job.format === 'xlsx' ? 'Excel' : job.format === 'source_zip' ? 'ZIP JSONL' : 'ZIP CSV', accept: job.format === 'xlsx'
					? { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'] }
					: { 'application/zip': ['.zip'] } }]
			});
			const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
			if (!response.ok || !response.body) throw new Error(`Unduhan gagal (${response.status}).`);
			await response.body.pipeTo(await fileHandle.createWritable());
		} catch (error: unknown) {
			if (!(error instanceof DOMException && error.name === 'AbortError')) {
				errorMessage = error instanceof Error ? error.message : 'Unduhan gagal disimpan.';
			}
		} finally {
			downloadingExportId = null;
		}
	}
	async function queueExport(format: 'csv_zip' | 'xlsx' | 'source_zip'): Promise<void> {
		exportBusy = true; errorMessage = '';
		try {
			const payload = Object.fromEntries(new URLSearchParams(queryFilters()).entries());
			const csrf = await csrfToken();
			const response = await fetch('/reports/semesta/exports', { method: 'POST', credentials: 'same-origin', cache: 'no-store',
				headers: { 'content-type': 'application/json', 'x-csrf-token': csrf }, body: JSON.stringify({ ...payload, format }) });
			if (!response.ok) {
				const result = await response.json().catch(() => null) as { error?: string } | null;
				const message = result?.error === 'export_storage_unavailable'
					? 'Penyimpanan ekspor belum dikonfigurasi. Atur SEMESTA_EXPORT_DIR lalu restart API.'
					: result?.error === 'ticket_data_unavailable'
						? 'Koneksi database untuk laporan belum tersedia.'
						: result?.error === 'active_export_limit'
							? 'Masih ada dua ekspor aktif. Tunggu sampai salah satunya selesai.'
							: `Ekspor gagal dibuat (${response.status}).`;
				throw new Error(message);
			}
			await loadExports();
		} catch (error: unknown) { errorMessage = error instanceof Error ? error.message : 'Ekspor gagal dibuat.'; }
		finally { exportBusy = false; }
	}
	async function retryExport(job: (typeof exports)[number]): Promise<void> {
		exportBusy = true; errorMessage = '';
		try {
			const csrf = await csrfToken();
			const response = await fetch(`/reports/semesta/exports/${job.id}/retry`, { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'x-csrf-token': csrf } });
			if (!response.ok) {
				const result = await response.json().catch(() => null) as { error?: string } | null;
				const message = result?.error === 'scope_changed' ? 'Scope akses berubah sejak job dibuat. Atur ulang filter lalu antrekan ekspor baru.'
					: result?.error === 'active_export_limit' ? 'Masih ada dua ekspor aktif. Tunggu sampai salah satunya selesai.'
						: `Ekspor ulang gagal (${response.status}).`;
				throw new Error(message);
			}
			await loadExports();
		} catch (error: unknown) { errorMessage = error instanceof Error ? error.message : 'Ekspor ulang gagal.'; }
		finally { exportBusy = false; }
	}
	function exportUrl(): string {
		return '/reports/detail-wo-hi.csv';
	}
	function clearFilters(): void {
		dateFrom=''; dateTo=''; period='30d'; statusDateFrom=''; statusDateTo=''; lifecycle=''; status=''; bucket=''; kpiSeg='';
		jenisTiket1=''; jenisTiket2=''; incident=''; classificationFlag=''; areaId=''; regionId=''; branchId=''; serviceAreaId=''; workzoneId='';
		regions=[]; branches=[]; serviceAreas=[]; workzones=[]; void loadView('semesta');
	}
	function formatDate(value: string | null): string {
		if (!value) return '—';
		const parsed = new Date(value);
		return Number.isNaN(parsed.getTime()) ? '—' : new Intl.DateTimeFormat('id-ID', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(parsed);
	}
	function labelBucket(value: string): string { return value.replaceAll('_', ' '); }
	function barWidth(value: number, maximum: number): string { return `${maximum > 0 ? Math.max(3, Math.round(value / maximum * 100)) : 0}%`; }
	function labelLifecycle(value: string): string { return value === 'open' ? 'Aktif' : value === 'closed' ? 'Ditutup' : 'Belum dikenal'; }
	function formatAge(item: ReportTicket): string {
		const ageMilliseconds = ticketAgeMilliseconds(item.reportedAt, item.lifecycle, item.resolvedAt, Date.parse(page?.asOf ?? ''));
		if (ageMilliseconds === null) return '—';
		const hours = Math.floor(ageMilliseconds / 3_600_000);
		const days = Math.floor(hours / 24);
		return days > 0 ? `${days}h ${hours % 24}j` : `${hours}j`;
	}
	onMount(() => {
		let storedTheme: string | null = null;
		try { storedTheme = window.localStorage.getItem('dompis-theme'); } catch { /* Storage may be disabled. */ }
		const prefersLight = window.matchMedia('(prefers-color-scheme: light)').matches;
		applyTheme(storedTheme === 'light' || storedTheme === 'dark' ? storedTheme : prefersLight ? 'light' : 'dark');
		void request<{ globalScope: boolean; permissions: string[] }>('/auth/me')
			.then((session) => { canExportSourcePayload = session.globalScope && session.permissions.includes('sync.manage'); })
			.catch(() => { canExportSourcePayload = false; });
	});
	$effect(() => {
		const requestedView = routePage.url.searchParams.get('view');
		const next: View = requestedView === 'rekap' || requestedView === 'detail' ? requestedView : 'semesta';
		if (loadedRouteView === next) return;
		loadedRouteView = next;
		untrack(() => { void loadView(next); });
	});
	$effect(() => {
		if (!exports.some((job) => job.status === 'queued' || job.status === 'running')) return;
		const timer = window.setInterval(() => { void loadExports().catch(() => undefined); }, 3000);
		return () => window.clearInterval(timer);
	});
</script>

<svelte:head>
	<title>Laporan operasional — DOMPIS</title>
	<meta name="description" content="Semesta, rekap workorder, dan detail WO HI dalam scope akses Anda." />
	<meta name="theme-color" content={theme === 'light' ? '#F3F5F7' : '#111820'} />
</svelte:head>

<div class="report-shell min-h-screen bg-canvas text-ink">
	<main class="mx-auto w-full max-w-[1240px] px-4 pb-12 pt-7 md:px-7 md:pt-9">
		<section class="intro mb-6">
			<p class="eyebrow">Laporan tiket</p>
			<h1>{viewTitles[view]}</h1>
			<p>Ringkasan dan detail mengikuti scope akses akun Anda. Waktu laporan menggunakan WIB.</p>
		</section>
		{#if view === 'semesta'}
			<form class="filters" onsubmit={(event) => { event.preventDefault(); void loadView('semesta'); }}>
				<label>Periode<select bind:value={period}><option value="30d">30 hari</option><option value="90d">90 hari</option><option value="ytd">Tahun ini</option><option value="all">Semua data</option><option value="custom">Rentang khusus</option></select></label>
				{#if period === 'custom'}<label>Dari tanggal<input type="date" bind:value={dateFrom} /></label><label>Sampai tanggal<input type="date" bind:value={dateTo} /></label>{/if}
				<label>Status berubah dari<input type="date" bind:value={statusDateFrom} /></label><label>Status berubah sampai<input type="date" bind:value={statusDateTo} /></label>
				<label>Lifecycle<select bind:value={lifecycle}><option value="">Semua</option><option value="open">Open</option><option value="closed">Closed</option><option value="unknown">Unknown</option></select></label>
				<label>Status<input bind:value={status} maxlength="64" /></label>
				<label>Bucket<select bind:value={bucket}><option value="">Semua</option><option value="kpi_customer">Customer</option><option value="kpi_proactive">Proactive</option><option value="non_kpi_unspec">Unspec</option><option value="non_technical">Non Technical</option><option value="sqm_update">SQM Update</option><option value="obsolete">Obsolete</option><option value="unknown">Unknown</option></select></label>
				<label>Segmen KPI<select bind:value={kpiSeg}><option value="">Semua</option><option value="b2c">B2C</option><option value="b2b">B2B</option><option value="netral">Netral</option><option value="unknown">Unknown</option></select></label>
			<label>Jenis tiket 1<input bind:value={jenisTiket1} maxlength="50" /></label><label>Jenis tiket 2<input bind:value={jenisTiket2} maxlength="50" /></label>
			<label>Flag klasifikasi<select bind:value={classificationFlag}><option value="">Semua</option>{#each classifications as option}<option value={option}>{option}</option>{/each}</select></label>
				<label>Incident<input bind:value={incident} maxlength="100" /></label>
			<label>Area<select bind:value={areaId} onchange={async () => { regionId='';branchId='';serviceAreaId='';workzoneId='';regions=areaId?await loadScopeOptions('region',areaId):[];branches=[];serviceAreas=[];workzones=[]; }}><option value="">Semua area</option>{#each areas as item}<option value={item.id}>{item.code} · {item.name}</option>{/each}</select></label>
			<label>Region<select bind:value={regionId} onchange={async () => { branchId='';serviceAreaId='';workzoneId='';branches=regionId?await loadScopeOptions('branch',regionId):[];serviceAreas=[];workzones=[]; }}><option value="">Semua region</option>{#each regions as item}<option value={item.id}>{item.code} · {item.name}</option>{/each}</select></label>
			<label>Branch<select bind:value={branchId} onchange={async () => { serviceAreaId='';workzoneId='';serviceAreas=branchId?await loadScopeOptions('service_area',branchId):[];workzones=[]; }}><option value="">Semua branch</option>{#each branches as item}<option value={item.id}>{item.code} · {item.name}</option>{/each}</select></label>
			<label>Service area<select bind:value={serviceAreaId} onchange={async () => { workzoneId='';workzones=serviceAreaId?await loadScopeOptions('workzone',serviceAreaId):[]; }}><option value="">Semua service area</option>{#each serviceAreas as item}<option value={item.id}>{item.code} · {item.name}</option>{/each}</select></label>
			<label>Workzone<select bind:value={workzoneId}><option value="">Semua workzone</option>{#each workzones as item}<option value={item.id}>{item.code} · {item.name}</option>{/each}</select></label>
				<button class="primary" type="submit">Terapkan</button>
				<button class="export" type="button" onclick={clearFilters}>Hapus filter</button>
				{#if canExportSourcePayload}<button class="export" type="button" disabled={exportBusy} onclick={() => queueExport('csv_zip')}>Antrekan CSV lengkap · kolom v2</button>
				<button class="export" type="button" disabled={exportBusy} onclick={() => queueExport('xlsx')}>Antrekan Excel lengkap · kolom v2</button>
				<button class="export" type="button" disabled={exportBusy} onclick={() => queueExport('source_zip')}>Antrekan payload NOSSA JSONL</button>{/if}
			</form>
			{#if exports.length}<section class="panel"><h2>Ekspor Semesta</h2><div class="compact-list">{#each exports as job}<div><span>{job.format === 'xlsx' ? 'Excel · kolom v2' : job.format === 'source_zip' ? 'Payload NOSSA · ZIP JSONL' : 'CSV ZIP · kolom v2'} · {job.status} · {job.rowsWritten.toLocaleString('id-ID')} baris{job.failureCode ? ` · ${job.failureCode}` : ''} · berlaku sampai {formatDate(job.expiresAt)}</span>{#if job.status === 'succeeded'}<button class="cell-button" onclick={() => downloadExport(job)} disabled={downloadingExportId !== null}>{downloadingExportId === job.id ? 'Menyimpan…' : 'Unduh'}</button>{:else if job.status === 'failed'}<button class="cell-button" onclick={() => retryExport(job)} disabled={exportBusy}>Coba lagi</button>{/if}</div>{/each}</div><p class="panel-note">Jika browser mendukung, pilih lokasi dan nama file. Browser lain memakai pengaturan unduhan.</p>{#if canExportSourcePayload}<p class="panel-note">Ekspor lengkap memuat data sumber sensitif; hanya tersedia bagi akun dengan scope global dan izin sinkronisasi.</p>{/if}</section>{/if}
		{:else if view === 'detail'}
			<div class="filters"><span>Populasi: aktif + ditutup hari ini</span><a class="export" href={exportUrl()}>Unduh CSV</a></div>
		{:else}
			<div class="filters"><span>Populasi: aktif + ditutup hari ini</span></div>
		{/if}
		{#if loading}<div class="state">Memuat laporan…</div>{/if}
		{#if errorMessage}<div class="state error" role="alert">{errorMessage}</div>{/if}
		{#if semesta && view === 'semesta'}
			<section class="summary-grid my-4 grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Ringkasan Semesta">
				<article class="summary-card prominent"><span>Total tiket</span><strong>{semesta.total.toLocaleString('id-ID')}</strong><small>{semesta.dateFrom ?? 'Semua tanggal'}{semesta.dateTo ? ` sampai ${semesta.dateTo}` : ''}</small></article>
				<article class="summary-card"><span>Aktif</span><strong>{semesta.lifecycle.open.toLocaleString('id-ID')}</strong></article>
				<article class="summary-card"><span>Ditutup</span><strong>{semesta.lifecycle.closed.toLocaleString('id-ID')}</strong></article>
				<article class="summary-card"><span>Status belum dikenal</span><strong>{semesta.lifecycle.unknown.toLocaleString('id-ID')}</strong></article>
			</section>
			<section class="section-grid mb-3 grid grid-cols-1 gap-3 md:grid-cols-[1fr_1.35fr]">
				<article class="panel"><h2>Segmen KPI</h2><div class="segment-list">
					{#each [['B2C', semesta.kpiSeg.b2c], ['B2B', semesta.kpiSeg.b2b], ['Netral', semesta.kpiSeg.netral], ['Belum dipetakan', semesta.kpiSeg.unknown]] as [label, count]}
						<div><span>{label}</span><strong>{Number(count).toLocaleString('id-ID')}</strong></div>
					{/each}
				</div></article>
				<article class="panel"><h2>Tren jenis tiket</h2><div class="trend-list">
					{#each semesta.byType as row}<div><span>{row.date} · {row.type ?? 'Tidak diketahui'}</span><div class="bar-track"><i style={`width:${barWidth(row.count, Math.max(...semesta.byType.map((item) => item.count), 1))}`}></i></div><strong>{row.count.toLocaleString('id-ID')}</strong></div>{/each}
					{#if semesta.byType.length === 0}<p class="empty">Tidak ada data pada rentang ini.</p>{/if}
				</div></article>
			</section>
			<section class="panel"><h2>Tren segmen KPI</h2><div class="trend-list">
				{#each semesta.byKpiSegment as row}<div><span>{row.date} · {row.segment}</span><div class="bar-track"><i class="kpi-bar" style={`width:${barWidth(row.count, Math.max(...semesta.byKpiSegment.map((item) => item.count), 1))}`}></i></div><strong>{row.count.toLocaleString('id-ID')}</strong></div>{/each}
				{#if semesta.byKpiSegment.length === 0}<p class="empty">Tidak ada data pada rentang ini.</p>{/if}
			</div></section>
			<section class="panel"><h2>Tiket per workzone</h2><div class="table-scroll"><table><thead><tr><th>Kode</th><th>Workzone</th><th>Jumlah</th></tr></thead><tbody>
				{#each semesta.byWorkzone as row}<tr><td>{row.workzoneCode}</td><td>{row.workzoneName}</td><td>{row.count.toLocaleString('id-ID')}</td></tr>{/each}
				{#if semesta.byWorkzone.length === 0}<tr><td colspan="3" class="empty">Tidak ada data pada rentang ini.</td></tr>{/if}
			</tbody></table></div></section>
		{/if}
		{#if rekap && view === 'rekap'}
			<section class="summary-grid my-4 grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Ringkasan Rekap Workorder">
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
	:global(body) { background: var(--canvas); color: var(--text); }




	.eyebrow { margin: 0 0 7px; color: var(--primary); font-size: 12px; font-weight: 700; letter-spacing: .04em; }
	h1 { margin: 0; color: var(--text); font-size: 30px; letter-spacing: -.025em; }
	.intro > p:last-child { margin: 10px 0 0; color: var(--muted); font-size: 14px; }
	.filters { display: flex; align-items: end; flex-wrap: wrap; gap: 12px; padding: 14px 16px; margin-bottom: 16px; border: 1px solid var(--line); border-radius: 9px; background: var(--surface); color: var(--muted); font-size: 13px; }
	.filters label { display: grid; gap: 5px; color: var(--text); font-size: 12px; }
	.filters input,.filters select { min-height: 40px; min-width: 145px; border: 1px solid var(--line); border-radius: 6px; padding: 8px 9px; color: var(--text); background: var(--canvas); font: inherit; }
	.primary,.export { display: inline-flex; min-height: 40px; align-items: center; justify-content: center; border: 0; border-radius: 6px; padding: 0 13px; background: var(--primary); color: #fff; text-decoration: none; font: inherit; font-size: 13px; cursor: pointer; }
	.primary:hover:not(:disabled) { background: var(--primary-deep); }
	.primary:disabled { opacity: .55; cursor: wait; }
	.export { margin-left: auto; border: 1px solid var(--line); background: transparent; color: var(--text); }
	.summary-card,.panel { border: 1px solid var(--line); border-radius: 9px; background: var(--surface); }
	.summary-card { display: grid; gap: 8px; padding: 16px 18px; }
	.summary-card span,.panel-note { color: var(--muted); font-size: 12px; }
	.summary-card strong { color: var(--text); font-size: 25px; font-variant-numeric: tabular-nums; }
	.summary-card small { color: var(--muted); font-size: 11px; }
	.summary-card.prominent { background: var(--surface-soft); }
	.panel { padding: 17px 19px; margin-bottom: 12px; overflow: hidden; }
	.panel h2 { margin: 0 0 14px; color: var(--text); font-size: 15px; letter-spacing: -.015em; }
	.panel-note { margin: -7px 0 12px; }
	.segment-list,.compact-list { display: grid; gap: 2px; }
	.trend-list { display: grid; gap: 7px; max-height: 340px; overflow: auto; }
	.trend-list > div { display: grid; grid-template-columns: minmax(130px, 1fr) minmax(70px, 1.5fr) auto; align-items: center; gap: 9px; padding: 5px 2px; font-size: 12px; }
	.trend-list > div > span { overflow: hidden; color: var(--muted); text-overflow: ellipsis; }
	.trend-list strong { color: var(--text); font-variant-numeric: tabular-nums; }
	.bar-track { height: 8px; overflow: hidden; border-radius: 8px; background: var(--raised); }
	.bar-track i { display: block; height: 100%; border-radius: inherit; background: var(--primary); }
	.bar-track i.kpi-bar { background: #44a58c; }
	.segment-list > div,.compact-list > div { display: flex; justify-content: space-between; gap: 10px; border-bottom: 1px solid var(--line); padding: 10px 2px; font-size: 13px; }
	.segment-list > div:last-child,.compact-list > div:last-child { border-bottom: 0; }
	.segment-list span,.compact-list span { color: var(--muted); }
	.segment-list strong { color: var(--text); font-variant-numeric: tabular-nums; }
	.table-scroll { width: 100%; overflow-x: auto; }
	table { width: 100%; border-collapse: collapse; text-align: left; font-size: 12px; white-space: nowrap; }
	th { padding: 10px 11px; color: var(--muted); background: var(--raised); font-weight: 600; }
	td { padding: 11px; color: var(--text); border-bottom: 1px solid var(--line); }
	tbody tr:last-child td { border-bottom: 0; }
	td a { color: var(--primary); text-decoration: none; font-weight: 650; }
	.cell-button { min-height: 32px; border: 0; border-radius: 5px; padding: 5px 8px; color: var(--primary); background: var(--surface-soft); font: inherit; font-weight: 700; cursor: pointer; }
	.empty { padding: 22px 12px; color: var(--muted); text-align: center; }
	.hour-grid { display: flex; gap: 7px; overflow-x: auto; }
	.hour-grid div { min-width: 62px; display: grid; gap: 7px; padding: 10px 8px; border-radius: 6px; background: var(--raised); text-align: center; }
	.hour-grid span { color: var(--muted); font-size: 11px; }
	.hour-grid strong { color: var(--text); font-size: 14px; }
	.panel-heading,.table-footer { display: flex; align-items: center; justify-content: space-between; gap: 14px; }
	.panel-heading h2 { margin-bottom: 12px; }
	.table-footer { border-top: 1px solid var(--line); padding-top: 13px; color: var(--muted); font-size: 12px; }
	.state { padding: 18px; color: var(--muted); }
	.state.error { border: 1px solid #d88e9a; border-radius: 8px; color: var(--danger-text); background: var(--surface); }
	@media (max-width: 760px) { .summary-grid { grid-template-columns: repeat(auto-fit,minmax(140px,1fr)); }.section-grid { grid-template-columns: 1fr; }.filters { align-items: stretch; }.filters label { flex: 1 1 130px; }.filters .primary { align-self: end; } }
</style>
