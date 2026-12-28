<script lang="ts">
	import { isTodayInJakarta } from '#lib/jakarta-day.js';
	import { ticketComplianceLabels, type TicketComplianceLabel } from '@dompis/contracts';
	import { onMount, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { page as routePage } from '$app/state';
	import { ticketAgeMilliseconds } from '#lib/ticket-age.js';
	import SemestaChart from '#lib/components/SemestaChart.svelte';
	import RekapHourlyClose from '#lib/components/RekapHourlyClose.svelte';
	import RekapWorkorderTable from '#lib/components/RekapWorkorderTable.svelte';
	import type { RekapCellSelection } from '#lib/components/RekapWorkorderTable.svelte';
	import type { EChartsOption } from 'echarts';
	type View = 'semesta' | 'rekap' | 'detail';
	type ReportTicket = {
		incident: string; status: string; lifecycle: string; operationalBucket: string;
		reportedAt: string | null; bookingAt: string | null; resolvedAt: string | null; closedAt: string | null;
		jenisTiket1: string | null; jenisTiket2: string | null; actualSolution?: string | null; lastUpdatedWorkLog?: string | null; displayedMaxTtrAt: string | null;
		compliance?: TicketComplianceLabel; assignTo?: string | null; technicianName?: string | null;
		workzone: { id: string; code: string; name: string; serviceArea: string; branch: string };
	};
	let ticketTextDialog: HTMLDialogElement;
	let ticketText = $state<{ incident: string; title: string; value: string } | null>(null);
	const compactTicketDate = new Intl.DateTimeFormat('id-ID', {
		timeZone: 'Asia/Jakarta', day: '2-digit', month: '2-digit', year: '2-digit',
		hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
	});

	function formatTicketTableDate(value: string | null): string {
		if (!value) return '—';
		const date = new Date(value);
		return Number.isNaN(date.getTime()) ? '—' : compactTicketDate.format(date);
	}

	function openTicketText(incident: string, title: string, value: string): void {
		ticketText = { incident, title, value };
		ticketTextDialog.showModal();
	}
	type PagedResponse = { asOf: string; items: ReportTicket[]; nextCursor: string | null; total?: number; dateFrom?: string | null; dateTo?: string | null; population?: string; resolvedAtFrom?: string; resolvedAtBefore?: string };
	class ReportRequestError extends Error {
		readonly status: number;
		readonly code: string | null;
		constructor(message: string, status: number, code: string | null) {
			super(message);
			this.status = status;
			this.code = code;
		}
	}
	type SemestaResponse = {
		period: string; dateFrom: string | null; dateTo: string | null; asOf: string; total: number;
		lifecycle: { open: number; closed: number; unknown: number };
		kpiSeg: { b2c: number; b2b: number; netral: number; unknown: number };
		byType: Array<{ date: string; type: string | null; count: number }>;
		byKpiSegment: Array<{ date: string; segment: string; count: number }>;
		byWorkzone: Array<{ workzoneId: string; workzoneCode: string; workzoneName: string; count: number }>;
	};
	type MatrixRow = { workzoneId: string; workzoneName: string; regionId: string; region: string; branchId: string; branch: string; serviceAreaId: string; serviceArea: string; bucket: string; lifecycle: string; kpiSeg: string; count: number };
	type MatrixDetailRow = { workzoneId: string; bucket: string; lifecycle: string; kpiSeg: string; detailType: string; count: number };
	type ScopeOption = { id: string; code: string; name: string };
	type RekapResponse = {
		asOf: string; population: string;
		summary: { total: number; lifecycle: { open: number; closed: number; unknown: number } };
		rows: MatrixRow[]; details: MatrixDetailRow[];
	};
	const viewTitles: Record<View, string> = { semesta: 'Semesta', rekap: 'Rekap Workorder', detail: 'Detail WO HI' };
	let view = $state<View>('semesta');
	let dateFrom = $state('');
	let dateTo = $state('');
	let period = $state<'30d' | '90d' | 'ytd' | 'all' | 'custom'>('30d');
	let reportedDateFrom = $state('');
	let reportedDateTo = $state('');
	let statusDateFrom = $state(''); let statusDateTo = $state('');
	let appliedSemestaQuery = $state('');
	const appliedStatusRange = $derived.by(() => {
		const parameters = new URLSearchParams(appliedSemestaQuery);
		return { from: parameters.get('statusDateFrom'), to: parameters.get('statusDateTo') };
	});
	let lifecycle = $state(''); let status = $state(''); let bucket = $state(''); let kpiSeg = $state('');
	let jenisTiket1 = $state(''); let jenisTiket2 = $state(''); let incident = $state('');
	let exports = $state<Array<{ id: string; format: string; sourceFileFormat?: 'csv' | 'jsonl' | null; status: string; rowsWritten: number; expiresAt: string; failureCode: string | null; report: 'semesta' | 'detail_wo_hi'; expectedRows: number | null }>>([]);
	let detailExports = $derived(exports.filter((job) => job.report === 'detail_wo_hi'));
	let exportBusy = $state(false);
	let downloadingExportId = $state<string | null>(null);
	let canCreateFullExport = $state(false);
	let filtersHydrated = false;
	let areas = $state<ScopeOption[]>([]); let regions = $state<ScopeOption[]>([]); let branches = $state<ScopeOption[]>([]);
	let serviceAreas = $state<ScopeOption[]>([]); let workzones = $state<ScopeOption[]>([]);
	let areaId = $state(''); let regionId = $state(''); let branchId = $state(''); let serviceAreaId = $state(''); let workzoneId = $state('');
	let classifications = $state<string[]>([]); let classificationFlag = $state('');
	let semesta = $state<SemestaResponse | null>(null);
	let workzoneSearch = $state('');
	let workzonePage = $state(1);
	let rekap = $state<RekapResponse | null>(null);
	let page = $state<PagedResponse | null>(null);
	let items = $state<ReportTicket[]>([]);
	let selectedCell = $state<RekapCellSelection | null>(null);
	let drilldownDialog: HTMLDialogElement;
	let drilldownPage = $state<PagedResponse | null>(null);
	let drilldownItems = $state<ReportTicket[]>([]);
	let drilldownLoading = $state(false);
	let drilldownError = $state('');
	let drilldownCountMismatch = $state<number | null>(null);
	let drilldownGeneration = 0;
	let loading = $state(false);
	let errorMessage = $state('');
	let pageLoading = $state(false);
	let theme = $state<'light' | 'dark'>('dark');
	let loadedRouteView: View | null = null;
	let loadGeneration = 0;

	function applyTheme(nextTheme: 'light' | 'dark'): void {
		theme = nextTheme;
		document.documentElement.dataset.theme = nextTheme;
		const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
		if (themeColor) themeColor.content = nextTheme === 'light' ? '#F3F5F7' : '#111820';
	}
	function currentMonthReportedRange(): { from: string; to: string } {
		const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
		const value = (type: 'year' | 'month' | 'day') => parts.find((part) => part.type === type)?.value;
		const year = value('year'); const month = value('month'); const day = value('day');
		if (!year || !month || !day) throw new Error('Tanggal WIB tidak dapat ditentukan.');
		return { from: `${year}-${month}-01`, to: `${year}-${month}-${day}` };
	}

	function queryFilters(): string {
		const params = new URLSearchParams();
		params.set('period', period);
		if (period === 'custom') {
			if (!dateFrom || !dateTo) throw new Error('Isi tanggal awal dan akhir untuk rentang khusus.');
			params.set('dateFrom', dateFrom); params.set('dateTo', dateTo);
		}
		if (Boolean(reportedDateFrom) !== Boolean(reportedDateTo)) throw new Error('Isi tanggal awal dan akhir Reported Date.');
		if (reportedDateFrom && reportedDateTo) { params.set('reportedDateFrom', reportedDateFrom); params.set('reportedDateTo', reportedDateTo); }
		if (Boolean(statusDateFrom) !== Boolean(statusDateTo)) throw new Error('Isi tanggal awal dan akhir Status Date.');
		if (statusDateFrom && statusDateTo) {
			if (statusDateFrom > statusDateTo) throw new Error('Status Date dari harus sama dengan atau sebelum Status Date sampai.');
			params.set('statusDateFrom', statusDateFrom); params.set('statusDateTo', statusDateTo);
		}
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
		if (!response.ok) {
			let requestId = response.headers.get('x-request-id');
			let code: string | null = null;
			try {
				const body: unknown = await response.clone().json();
				if (body && typeof body === 'object') {
					if ('requestId' in body && typeof body.requestId === 'string') requestId = body.requestId;
					if ('error' in body && typeof body.error === 'string') code = body.error;
				}
			} catch { /* The proxy may return a non-JSON error page. */ }
			throw new ReportRequestError(`Permintaan laporan gagal (${response.status})${requestId ? ` · ID ${requestId}` : ''}.`, response.status, code);
		}
		return await response.json() as T;
	}
	function reportPageUrl(cursor?: string): string {
		if (view === 'semesta') {
			const params = new URLSearchParams(appliedSemestaQuery);
			if (cursor) params.set('cursor', cursor);
			return `/reports/semesta/tickets?${params}`;
		}
		const params = new URLSearchParams();
		if (cursor) params.set('cursor', cursor);
		const query = params.toString();
		return `/reports/detail-wo-hi${query ? `?${query}` : ''}`;
	}
	async function loadView(next: View = view) {
		const generation = ++loadGeneration;
		workzonePage = 1;
		loadedRouteView = next;
		view = next;
		selectedCell = null;
		semesta = null;
		rekap = null;
		page = null;
		items = [];
		pageLoading = false;
		if (next === 'semesta') appliedSemestaQuery = '';
		loading = true;
		errorMessage = '';
		try {
			if (next === 'semesta') {
				const hydrateFromUrl = !filtersHydrated;
				const params = hydrateFromUrl ? new URLSearchParams(window.location.search) : new URLSearchParams();
				filtersHydrated = true;
				for (const key of ['period','dateFrom','dateTo','reportedDateFrom','reportedDateTo','statusDateFrom','statusDateTo','lifecycle','status','bucket','kpiSeg','jenisTiket1','jenisTiket2','incident','classificationFlag','areaId','regionId','branchId','serviceAreaId','workzoneId']) {
					const value = params.get(key); if (value === null) continue;
					if (key === 'period' && ['30d','90d','ytd','all','custom'].includes(value)) period = value as typeof period;
					else if (key === 'dateFrom') dateFrom = value; else if (key === 'dateTo') dateTo = value;
					else if (key === 'reportedDateFrom') reportedDateFrom = value; else if (key === 'reportedDateTo') reportedDateTo = value;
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
				if (hydrateFromUrl && !params.has('reportedDateFrom') && !params.has('reportedDateTo') &&
					!params.has('statusDateFrom') && !params.has('statusDateTo') && !params.has('incident')) {
					const defaultRange = currentMonthReportedRange();
					reportedDateFrom = defaultRange.from; reportedDateTo = defaultRange.to;
				}
				await loadFilterOptions();
				if (generation !== loadGeneration) return;
				if (areaId) regions = await loadScopeOptions('region', areaId);
				if (generation !== loadGeneration) return;
				if (regionId) branches = await loadScopeOptions('branch', regionId);
				if (generation !== loadGeneration) return;
				if (branchId) serviceAreas = await loadScopeOptions('service_area', branchId);
				if (generation !== loadGeneration) return;
				if (serviceAreaId) workzones = await loadScopeOptions('workzone', serviceAreaId);
				if (generation !== loadGeneration) return;
				const range = queryFilters();
				const summary = await request<SemestaResponse>(`/reports/semesta${range ? `?${range}` : ''}`);
				if (generation !== loadGeneration) return;
				semesta = summary;
				const applied = new URLSearchParams(range);
				if (!applied.has('reportedDateFrom') && summary.dateFrom && summary.dateTo) {
					applied.set('reportedDateFrom', summary.dateFrom);
					applied.set('reportedDateTo', summary.dateTo);
				}
				const list = await request<PagedResponse>(`/reports/semesta/tickets?${applied}`);
				if (generation !== loadGeneration) return;
				page = list; items = list.items;
				appliedSemestaQuery = applied.toString();
				await loadExports();
				if (generation !== loadGeneration || (routePage.url.searchParams.get('view') ?? 'semesta') !== 'semesta') return;
				const url = new URL(window.location.href); url.search = range; url.searchParams.set('view', 'semesta');
				await goto(url, { replace: true, reset: false });
			} else if (next === 'rekap') {
				const result = await request<RekapResponse>('/reports/rekap-workorder');
				if (generation !== loadGeneration) return;
				rekap = result;
			} else {
				const result = await request<PagedResponse>('/reports/detail-wo-hi');
				if (generation !== loadGeneration) return;
				page = result; items = result.items;
				await loadExports();
			}
		} catch (error: unknown) {
			if (generation === loadGeneration) errorMessage = error instanceof Error ? error.message : 'Laporan tidak dapat dimuat.';
		} finally { if (generation === loadGeneration) loading = false; }
	}
	async function loadMore() {
		if (!page?.nextCursor || pageLoading) return;
		const generation = loadGeneration;
		pageLoading = true;
		errorMessage = '';
		try {
			const next = await request<PagedResponse>(reportPageUrl(page.nextCursor));
			if (generation !== loadGeneration) return;
			page = next; items = next.items;
		} catch (error: unknown) {
			if (generation !== loadGeneration) return;
			if (error instanceof ReportRequestError && error.status === 400 && error.code === 'invalid_cursor') {
				try {
					const first = await request<PagedResponse>(reportPageUrl());
					if (generation !== loadGeneration) return;
					page = first; items = first.items;
					return;
				} catch { /* Show the original pagination error if the first page also fails. */ }
			}
			if (generation === loadGeneration) errorMessage = error instanceof Error ? error.message : 'Halaman berikutnya gagal dimuat.';
		} finally { if (generation === loadGeneration) pageLoading = false; }
	}

	async function openCell(selection: RekapCellSelection) {
		if (rekap && !isTodayInJakarta(rekap.asOf)) {
			await loadView('rekap');
			return;
		}
		const generation = ++drilldownGeneration;
		selectedCell = selection;
		drilldownPage = null;
		drilldownItems = [];
		drilldownCountMismatch = null;
		drilldownError = '';
		drilldownLoading = true;
		if (!drilldownDialog.open) drilldownDialog.showModal();
		try {
			const first = await request<PagedResponse>(drilldownUrl(selection));
			if (generation !== drilldownGeneration) return;
			if (!drilldownPageMatches(first, selection)) {
				drilldownCountMismatch = first.total !== selection.count ? first.total ?? -1 : first.items.length;
				return;
			}
			drilldownPage = first;
			drilldownItems = first.items;
		} catch (error: unknown) {
			if (generation === drilldownGeneration) drilldownError = error instanceof Error ? error.message : 'Drilldown gagal dimuat.';
		} finally { if (generation === drilldownGeneration) drilldownLoading = false; }
	}
	function drilldownUrl(selection: RekapCellSelection, cursor?: string): string {
		const params = new URLSearchParams({ scopeLevel: selection.scopeLevel, scopeId: selection.scopeId, limit: '50' });
		if (selection.bucket) params.set('bucket', selection.bucket);
		if (selection.lifecycle) params.set('lifecycle', selection.lifecycle);
		if (selection.kpiSeg) params.set('kpiSeg', selection.kpiSeg);
		if (selection.detailType) params.set('detailType', selection.detailType);
		if (cursor) params.set('cursor', cursor);
		return `/reports/rekap-workorder/drilldown?${params}`;
	}
	function drilldownPageMatches(response: PagedResponse, selection: RekapCellSelection, loadedBefore = 0): boolean {
		const fetched = loadedBefore + response.items.length;
		return response.total === selection.count && fetched <= selection.count &&
			(response.nextCursor ? fetched < selection.count : fetched === selection.count);
	}
	async function loadDrilldownMore() {
		if (!selectedCell || !drilldownPage?.nextCursor || drilldownLoading) return;
		if (rekap && !isTodayInJakarta(rekap.asOf)) {
			drilldownDialog?.close();
			await loadView('rekap');
			return;
		}
		const generation = drilldownGeneration;
		drilldownLoading = true;
		drilldownError = '';
		try {
			const next = await request<PagedResponse>(drilldownUrl(selectedCell, drilldownPage.nextCursor));
			if (generation !== drilldownGeneration) return;
			if (!drilldownPageMatches(next, selectedCell, drilldownItems.length)) {
				const fetched = drilldownItems.length + next.items.length;
				drilldownItems = [];
				drilldownPage = null;
				drilldownCountMismatch = next.total !== selectedCell.count ? next.total ?? -1 : fetched;
				return;
			}
			drilldownPage = next;
			drilldownItems = [...drilldownItems, ...next.items];
		} catch (error: unknown) {
			if (generation === drilldownGeneration) drilldownError = error instanceof Error ? error.message : 'Halaman berikutnya gagal dimuat.';
		} finally { if (generation === drilldownGeneration) drilldownLoading = false; }
	}
	function closeDrilldown() {
		drilldownGeneration++;
		selectedCell = null;
		drilldownLoading = false;
		drilldownPage = null;
		drilldownItems = [];
		drilldownError = '';
		drilldownCountMismatch = null;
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
		const extension = job.format === 'xlsx' ? 'xlsx' : job.format === 'source_zip'
			? `source-${job.sourceFileFormat === 'csv' ? 'csv' : 'jsonl'}.zip` : 'csv.zip';
		const filename = `${job.report === 'detail_wo_hi' ? 'detail-wo-hi' : 'semesta'}-${job.id}.${extension}`;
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
				types: [{ description: job.format === 'xlsx' ? 'Excel' : job.format === 'source_zip' ? 'ZIP data sumber NOSSA' : 'ZIP CSV', accept: job.format === 'xlsx'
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
	async function queueExport(format: 'xlsx' | 'source_zip', sourceFileFormat?: 'csv' | 'jsonl'): Promise<void> {
		if (!appliedSemestaQuery || loading) return;
		exportBusy = true; errorMessage = '';
		try {
			const payload = Object.fromEntries(new URLSearchParams(appliedSemestaQuery));
			const csrf = await csrfToken();
			const response = await fetch('/reports/semesta/exports', { method: 'POST', credentials: 'same-origin', cache: 'no-store',
				headers: { 'content-type': 'application/json', 'x-csrf-token': csrf }, body: JSON.stringify({ ...payload, format, sourceFileFormat }) });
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
	async function queueDetailExport(): Promise<void> {
		if (!page?.resolvedAtFrom || !page.resolvedAtBefore || page.total === undefined) {
			errorMessage = 'Muat ulang Detail WO HI sebelum membuat file.';
			return;
		}
		exportBusy = true; errorMessage = '';
		try {
			const csrf = await csrfToken();
			const response = await fetch('/reports/detail-wo-hi/exports', { method: 'POST', credentials: 'same-origin', cache: 'no-store',
				headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
				body: JSON.stringify({ resolvedAtFrom: page.resolvedAtFrom, resolvedAtBefore: page.resolvedAtBefore, expectedRows: page.total }) });
			if (!response.ok) {
				const result = await response.json().catch(() => null) as { error?: string } | null;
				const message = result?.error === 'active_export_limit' ? 'Masih ada dua ekspor aktif. Tunggu sampai salah satunya selesai.'
					: result?.error === 'export_storage_unavailable' ? 'Penyimpanan ekspor belum dikonfigurasi.'
						: `Ekspor Detail WO HI gagal dibuat (${response.status}).`;
				throw new Error(message);
			}
			await loadExports();
		} catch (error: unknown) { errorMessage = error instanceof Error ? error.message : 'Ekspor Detail WO HI gagal dibuat.'; }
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
	function clearFilters(): void {
		dateFrom=''; dateTo=''; period='30d'; statusDateFrom=''; statusDateTo=''; lifecycle=''; status=''; bucket=''; kpiSeg='';
		const defaultRange = currentMonthReportedRange(); reportedDateFrom=defaultRange.from; reportedDateTo=defaultRange.to;
		jenisTiket1=''; jenisTiket2=''; incident=''; classificationFlag=''; areaId=''; regionId=''; branchId=''; serviceAreaId=''; workzoneId='';
		regions=[]; branches=[]; serviceAreas=[]; workzones=[]; void loadView('semesta');
	}
	function formatDate(value: string | null): string {
		if (!value) return '—';
		const parsed = new Date(value);
		return Number.isNaN(parsed.getTime()) ? '—' : new Intl.DateTimeFormat('id-ID', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(parsed);
	}
	function exportFormatLabel(format: string, sourceFileFormat?: 'csv' | 'jsonl' | null): string {
		return format === 'xlsx' ? 'Excel lengkap' : format === 'source_zip' ? `Data sumber NOSSA (${sourceFileFormat === 'csv' ? 'CSV' : 'JSONL'})` : 'CSV lengkap';
	}
	function exportStatusLabel(status: string): string {
		return status === 'queued' ? 'Menunggu' : status === 'running' ? 'Sedang dibuat' : status === 'succeeded' ? 'Siap diunduh'
			: status === 'failed' ? 'Gagal' : status === 'expired' ? 'Kedaluwarsa' : status;
	}
	function exportFailureLabel(code: string | null): string {
		if (!code) return '';
		if (code === 'authorization_changed') return 'Izin akses berubah. Buat ekspor baru.';
		if (code === 'row_count_changed') return 'Jumlah tiket berubah sejak tabel dimuat. Muat ulang Detail WO HI lalu buat file baru.';
		if (code === 'export_failed') return 'File gagal dibuat. Coba lagi.';
		return 'File gagal dibuat. Coba lagi.';
	}
	function detailExportPercent(job: (typeof exports)[number]): number {
		if (job.status === 'succeeded') return 100;
		if (job.expectedRows === null) return 0;
		if (job.expectedRows === 0) return job.status === 'running' ? 99 : 0;
		return Math.min(99, Math.floor(job.rowsWritten / job.expectedRows * 100));
	}
	function detailExportProgressLabel(job: (typeof exports)[number]): string {
		if (job.status === 'queued') return 'Menunggu giliran diproses.';
		if (job.rowsWritten > (job.expectedRows ?? 0)) return 'Jumlah baris melebihi total tabel; ekspor sedang dibatalkan.';
		if (job.status === 'running' && job.expectedRows !== null && job.rowsWritten >= job.expectedRows) return 'Menyiapkan berkas untuk diunduh.';
		const expected = job.expectedRows?.toLocaleString('id-ID') ?? '…';
		if (job.status === 'succeeded') return `${expected} dari ${expected} tiket`;
		return `${job.rowsWritten.toLocaleString('id-ID')} dari ${expected} tiket`;
	}
	function dateRangeLabel(from: string, to: string): string {
		if (!from || !to) return 'belum dipilih';
		const format = (value: string) => value.split('-').reverse().join('/');
		return `${format(from)}–${format(to)}`;
	}
	const chartText = () => theme === 'light' ? '#526071' : '#aeb9c6';
	let typeChartOption = $derived.by((): EChartsOption => {
		const rows = semesta?.byType ?? [];
		const totals = new Map<string, number>();
		for (const row of rows) {
			const name = row.type?.trim() || 'Tidak diketahui';
			totals.set(name, (totals.get(name) ?? 0) + row.count);
		}
		const topTypes = [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([name]) => name);
		const dates = [...new Set(rows.map((row) => row.date))].sort();
		const seriesNames = [...topTypes, ...(totals.size > topTypes.length ? ['Lainnya'] : [])];
		return {
			color: ['#4776d0', '#38a58c', '#e19a3e', '#8a67c7', '#d56d76', '#50a7c2', '#8793a2'],
			aria: { enabled: true },
			tooltip: { trigger: 'axis' },
			legend: { type: 'scroll', bottom: 0, textStyle: { color: chartText() } },
			grid: { left: 48, right: 18, top: 20, bottom: 58, outerBoundsMode: 'same', outerBoundsContain: 'axisLabel' },
			xAxis: { type: 'category', data: dates, axisLabel: { color: chartText(), hideOverlap: true } },
			yAxis: { type: 'value', axisLabel: { color: chartText() }, splitLine: { lineStyle: { color: theme === 'light' ? '#e4e8ed' : '#303b48' } } },
			series: seriesNames.map((name) => ({
				name, type: 'bar', stack: 'total', barMaxWidth: 34,
				data: dates.map((date) => rows.filter((row) => row.date === date && (name === 'Lainnya' ? !topTypes.includes(row.type?.trim() || 'Tidak diketahui') : (row.type?.trim() || 'Tidak diketahui') === name)).reduce((sum, row) => sum + row.count, 0))
			}))
		};
	});
	let kpiChartOption = $derived.by((): EChartsOption => {
		const rows = semesta?.byKpiSegment ?? [];
		const dates = [...new Set(rows.map((row) => row.date))].sort();
		const segments = [...new Set(rows.map((row) => row.segment))].sort();
		return {
			color: ['#4776d0', '#38a58c', '#e19a3e', '#a0a9b5'], aria: { enabled: true }, tooltip: { trigger: 'axis' },
			legend: { type: 'scroll', bottom: 0, textStyle: { color: chartText() } },
				grid: { left: 48, right: 18, top: 20, bottom: 58, outerBoundsMode: 'same', outerBoundsContain: 'axisLabel' },
			xAxis: { type: 'category', data: dates, axisLabel: { color: chartText(), hideOverlap: true } },
			yAxis: { type: 'value', axisLabel: { color: chartText() }, splitLine: { lineStyle: { color: theme === 'light' ? '#e4e8ed' : '#303b48' } } },
			series: segments.map((segment) => ({ name: segment, type: 'line', smooth: true, showSymbol: dates.length < 32, emphasis: { focus: 'series' }, data: dates.map((date) => rows.find((row) => row.date === date && row.segment === segment)?.count ?? 0) }))
		};
	});
	let topWorkzones = $derived([...(semesta?.byWorkzone ?? [])].sort((a, b) => b.count - a.count || a.workzoneName.localeCompare(b.workzoneName, 'id')).slice(0, 15));
	let workzoneChartOption = $derived.by((): EChartsOption => {
		const rows = [...topWorkzones].reverse();
		return {
			aria: { enabled: true }, tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
				grid: { left: 130, right: 42, top: 12, bottom: 20, outerBoundsMode: 'same', outerBoundsContain: 'axisLabel' },
			xAxis: { type: 'value', axisLabel: { color: chartText() }, splitLine: { lineStyle: { color: theme === 'light' ? '#e4e8ed' : '#303b48' } } },
			yAxis: { type: 'category', data: rows.map((row) => row.workzoneName), axisLabel: { color: chartText(), width: 112, overflow: 'truncate' } },
			series: [{ type: 'bar', data: rows.map((row) => row.count), barMaxWidth: 22, itemStyle: { color: '#4776d0', borderRadius: [0, 4, 4, 0] }, label: { show: true, position: 'right', color: chartText(), formatter: (params: { value: unknown }) => Number(params.value).toLocaleString('id-ID') } }]
		};
	});
	const workzonePageSize = 20;
	let filteredWorkzones = $derived.by(() => {
		const query = workzoneSearch.trim().toLocaleLowerCase('id');
		return [...(semesta?.byWorkzone ?? [])]
			.filter((row) => !query || row.workzoneName.toLocaleLowerCase('id').includes(query))
			.sort((a, b) => b.count - a.count || a.workzoneName.localeCompare(b.workzoneName, 'id'));
	});
	let visibleWorkzones = $derived(filteredWorkzones.slice((workzonePage - 1) * workzonePageSize, workzonePage * workzonePageSize));
	let workzonePageCount = $derived(Math.max(1, Math.ceil(filteredWorkzones.length / workzonePageSize)));
	async function chooseWorkzone(id: string | null): Promise<void> {
		workzoneId = id ?? '';
		workzonePage = 1;
		await loadView('semesta');
	}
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
			.then((session) => { canCreateFullExport = session.globalScope && session.permissions.includes('sync.manage'); })
			.catch(() => { canCreateFullExport = false; });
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
	<main class="reports-main mx-auto w-full pb-12 pt-7 md:pt-9">
		<section class="intro mb-6">
			<p class="eyebrow">Laporan tiket</p>
			<h1>{viewTitles[view]}</h1>
			<p>Ringkasan dan detail mengikuti scope akses akun Anda. Waktu laporan menggunakan WIB.</p>
		</section>
		{#if view === 'semesta'}
			<form class="filters" onsubmit={(event) => { event.preventDefault(); void loadView('semesta'); }}>
				<section class="filter-section">
					<h2>Periode dan tanggal tiket</h2>
					<p class="filter-hint">Periode mengatur ringkasan. Reported Date mengatur daftar tiket dan ekspor. Status Date menyaring semuanya berdasarkan tanggal perubahan status dalam WIB.</p>
					<div class="filter-grid">
						<label>Periode ringkasan<select bind:value={period}><option value="30d">30 hari terakhir</option><option value="90d">90 hari terakhir</option><option value="ytd">Tahun ini</option><option value="all">Semua data</option><option value="custom">Pilih tanggal</option></select></label>
						{#if period === 'custom'}<label>Periode dari<input type="date" bind:value={dateFrom} /></label><label>Periode sampai<input type="date" bind:value={dateTo} /></label>{/if}
						<label>Reported Date dari<input type="date" bind:value={reportedDateFrom} /></label>
						<label>Reported Date sampai<input type="date" bind:value={reportedDateTo} /></label>
						<label>Status Date dari<input type="date" bind:value={statusDateFrom} max={statusDateTo || undefined} /></label>
						<label>Status Date sampai<input type="date" bind:value={statusDateTo} min={statusDateFrom || undefined} /></label>
					</div>
				</section>
				<section class="filter-section">
					<h2>Data tiket</h2>
					<div class="filter-grid">
						<label>Siklus tiket<select bind:value={lifecycle}><option value="">Semua siklus</option><option value="open">Open</option><option value="closed">Close</option><option value="unknown">Belum diketahui</option></select></label>
						<label>Status<input bind:value={status} maxlength="64" placeholder="Semua status" /></label>
						<label>Bucket tiket<select bind:value={bucket}><option value="">Semua bucket</option><option value="kpi_customer">Customer</option><option value="kpi_proactive">Proactive</option><option value="gamas">GAMAS</option><option value="non_kpi_unspec">Unspec</option><option value="non_technical">Non Technical</option><option value="sqm_update">SQM Update</option><option value="obsolete">Obsolete</option><option value="unknown">Belum diketahui</option></select></label>
						<label>Segmen KPI<select bind:value={kpiSeg}><option value="">Semua segmen</option><option value="b2c">B2C</option><option value="b2b">B2B</option><option value="netral">Netral</option><option value="unknown">Belum diketahui</option></select></label>
						<label>Jenis tiket 1<input bind:value={jenisTiket1} maxlength="50" placeholder="Semua jenis" /></label>
						<label>Jenis tiket 2<input bind:value={jenisTiket2} maxlength="50" placeholder="Semua jenis" /></label>
						<label>Flag klasifikasi<select bind:value={classificationFlag}><option value="">Semua flag</option>{#each classifications as option}<option value={option}>{option}</option>{/each}</select></label>
						<label>Incident<input bind:value={incident} maxlength="100" placeholder="Cari nomor incident" /></label>
					</div>
				</section>
				<section class="filter-section">
					<h2>Wilayah</h2>
					<div class="filter-grid">
						<label>Area<select bind:value={areaId} onchange={async () => { regionId='';branchId='';serviceAreaId='';workzoneId='';regions=areaId?await loadScopeOptions('region',areaId):[];branches=[];serviceAreas=[];workzones=[]; }}><option value="">Semua area</option>{#each areas as item}<option value={item.id}>{item.code} · {item.name}</option>{/each}</select></label>
						<label>Region<select bind:value={regionId} onchange={async () => { branchId='';serviceAreaId='';workzoneId='';branches=regionId?await loadScopeOptions('branch',regionId):[];serviceAreas=[];workzones=[]; }}><option value="">Semua region</option>{#each regions as item}<option value={item.id}>{item.code} · {item.name}</option>{/each}</select></label>
						<label>Branch<select bind:value={branchId} onchange={async () => { serviceAreaId='';workzoneId='';serviceAreas=branchId?await loadScopeOptions('service_area',branchId):[];workzones=[]; }}><option value="">Semua branch</option>{#each branches as item}<option value={item.id}>{item.code} · {item.name}</option>{/each}</select></label>
						<label>Service area<select bind:value={serviceAreaId} onchange={async () => { workzoneId='';workzones=serviceAreaId?await loadScopeOptions('workzone',serviceAreaId):[]; }}><option value="">Semua service area</option>{#each serviceAreas as item}<option value={item.id}>{item.code} · {item.name}</option>{/each}</select></label>
						<label>Workzone<select bind:value={workzoneId}><option value="">Semua workzone</option>{#each workzones as item}<option value={item.id}>{item.code} · {item.name}</option>{/each}</select></label>
					</div>
				</section>
				<div class="filter-actions"><button class="primary" type="submit">Terapkan filter</button><button class="secondary" type="button" onclick={clearFilters}>Reset filter</button></div>
			</form>
				{#if canCreateFullExport}
				<section class="panel export-panel">
					<div class="panel-heading"><div><h2>Buat file ekspor</h2><p class="panel-note">Ekspor mencakup semua hasil filter terakhir yang diterapkan pada daftar tiket.</p></div></div>
					<div class="export-actions">
						<button class="export-action primary-action" type="button" disabled={exportBusy || loading || !appliedSemestaQuery} onclick={() => queueExport('xlsx')}>{exportBusy ? 'Menambahkan ke antrean…' : 'Buat file Excel'}</button>
						<button class="export-action" type="button" disabled={exportBusy || loading || !appliedSemestaQuery} onclick={() => queueExport('source_zip')}>{exportBusy ? 'Menambahkan ke antrean…' : 'Buat file JSONL'}</button>
						<button class="export-action" type="button" disabled={exportBusy || loading || !appliedSemestaQuery} onclick={() => queueExport('source_zip', 'csv')}>{exportBusy ? 'Menambahkan ke antrean…' : 'Buat file CSV'}</button>
					</div>
					<p class="panel-note export-note">File JSONL dan CSV hanya berisi tiket yang punya data sumber NOSSA tersimpan. Saat file siap, pilih <strong>Unduh file</strong>. Browser yang mendukung akan meminta lokasi penyimpanan.</p>
					<h3>Antrean ekspor</h3>
					{#if exports.length}
						<div class="export-queue">{#each exports as job}<article class="export-job">
							<div class="export-job-info"><div class="export-job-title"><strong>{job.report === 'detail_wo_hi' ? 'Detail WO HI · ' : ''}{exportFormatLabel(job.format, job.sourceFileFormat)}</strong><span class:ready={job.status === 'succeeded'} class:failed={job.status === 'failed'} class="export-status">{exportStatusLabel(job.status)}</span></div>
								<p>{detailExportProgressLabel(job)}{job.status === 'succeeded' ? ` · tersedia sampai ${formatDate(job.expiresAt)}` : ''}</p>
								{#if job.status === 'queued' || job.status === 'running'}<div class="export-progress" role="progressbar" aria-label="Progres pembuatan CSV Detail WO HI" aria-valuemin="0" aria-valuemax="100" aria-valuenow={detailExportPercent(job)}><span style={`width: ${detailExportPercent(job)}%`}></span></div><small class="export-progress-percent">{detailExportPercent(job)}%</small>{/if}
								{#if job.failureCode}<p class="export-error">{exportFailureLabel(job.failureCode)}</p>{/if}</div>
							<div class="export-job-actions">{#if job.status === 'succeeded'}<button class="cell-button" onclick={() => downloadExport(job)} disabled={downloadingExportId !== null}>{downloadingExportId === job.id ? 'Menyiapkan file…' : 'Unduh file'}</button>{:else if job.status === 'failed'}<button class="cell-button" onclick={() => retryExport(job)} disabled={exportBusy}>Coba lagi</button>{/if}</div>
						</article>{/each}</div>
					{:else}<p class="empty-queue">Belum ada file. Pilih format di atas untuk membuat ekspor.</p>{/if}
					<p class="panel-note sensitive-note">File ekspor lengkap memuat data pelanggan dan catatan tiket. Fitur ini tersedia untuk akun superadmin dengan akses global.</p>
				</section>
			{/if}
		{:else if view === 'detail'}
			<div class="filters"><span>Data mencakup tiket yang masih aktif dan tiket yang ditutup hari ini.</span></div>
			{#if canCreateFullExport}
				<section class="panel export-panel">
					<div class="panel-heading"><div><h2>Unduh Detail WO HI</h2><p class="panel-note">CSV lengkap 54 kolom untuk {page?.total?.toLocaleString('id-ID') ?? '…'} tiket pada tabel di bawah.</p></div></div>
					<div class="export-actions"><button class="export-action primary-action" type="button" disabled={exportBusy || !page} onclick={queueDetailExport}>{exportBusy ? 'Menambahkan ke antrean…' : 'Buat CSV lengkap'}</button></div>
					<p class="panel-note export-note">File hanya memuat tiket yang tercakup di tabel ini. Jika jumlah tiket berubah sebelum file dibuat, ekspor akan gagal dan meminta Anda memuat ulang tabel.</p>
					<h3>Antrean ekspor Detail WO HI</h3>
					{#if detailExports.length}
						<div class="export-queue">{#each detailExports as job}<article class="export-job">
							<div class="export-job-info"><div class="export-job-title"><strong>CSV lengkap · Detail WO HI</strong><span class:ready={job.status === 'succeeded'} class:failed={job.status === 'failed'} class="export-status">{exportStatusLabel(job.status)}</span></div>
								<p>{job.rowsWritten.toLocaleString('id-ID')} tiket{job.status === 'succeeded' ? ` · tersedia sampai ${formatDate(job.expiresAt)}` : ''}</p>
								{#if job.failureCode}<p class="export-error">{exportFailureLabel(job.failureCode)}</p>{/if}</div>
							<div class="export-job-actions">{#if job.status === 'succeeded'}<button class="cell-button" onclick={() => downloadExport(job)} disabled={downloadingExportId !== null}>{downloadingExportId === job.id ? 'Menyiapkan file…' : 'Unduh file'}</button>{:else if job.status === 'failed' && job.failureCode !== 'row_count_changed'}<button class="cell-button" onclick={() => retryExport(job)} disabled={exportBusy}>Coba lagi</button>{/if}</div>
						</article>{/each}</div>
					{:else}<p class="empty-queue">Belum ada file Detail WO HI.</p>{/if}
					<p class="panel-note sensitive-note">File berisi data pelanggan dan hanya tersedia untuk superadmin dengan akses global.</p>
				</section>
			{:else}
				<p class="filters">Ekspor lengkap 54 kolom tersedia untuk superadmin dengan akses global.</p>
			{/if}
		{:else}
			<div class="filters"><span>Data mencakup tiket yang masih aktif dan tiket yang ditutup hari ini.</span></div>
		{/if}
		{#if loading}<div class="state">Memuat laporan…</div>{/if}
		{#if errorMessage}<div class="state error" role="alert">{errorMessage}</div>{/if}
		{#if semesta && view === 'semesta'}
			<section class="summary-grid my-4 grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Ringkasan Semesta">
				<article class="summary-card prominent"><span>Total tiket</span><strong>{semesta.total.toLocaleString('id-ID')}</strong><small>{semesta.dateFrom ?? 'Semua tanggal'}{semesta.dateTo ? ` sampai ${semesta.dateTo}` : ''}</small></article>
				<article class="summary-card"><span>Open</span><strong>{semesta.lifecycle.open.toLocaleString('id-ID')}</strong></article>
				<article class="summary-card"><span>Close</span><strong>{semesta.lifecycle.closed.toLocaleString('id-ID')}</strong></article>
				<article class="summary-card"><span>Status belum dikenal</span><strong>{semesta.lifecycle.unknown.toLocaleString('id-ID')}</strong></article>
			</section>
			<section class="section-grid mb-3 grid grid-cols-1 gap-3 md:grid-cols-[1fr_1.35fr]">
				<article class="panel"><h2>Segmen KPI</h2><div class="segment-list">
					{#each [['B2C', semesta.kpiSeg.b2c], ['B2B', semesta.kpiSeg.b2b], ['Netral', semesta.kpiSeg.netral], ['Belum dipetakan', semesta.kpiSeg.unknown]] as [label, count]}
						<div><span>{label}</span><strong>{Number(count).toLocaleString('id-ID')}</strong></div>
					{/each}
				</div></article>
				<article class="panel"><h2>Tren jenis tiket</h2>
					{#if semesta.byType.length}<SemestaChart option={typeChartOption} label="Grafik tren jumlah tiket berdasarkan jenis tiket" />
						<details class="chart-details"><summary>Lihat angka tren jenis tiket</summary><div class="table-scroll"><table><thead><tr><th>Tanggal</th><th>Jenis tiket</th><th>Jumlah tiket</th></tr></thead><tbody>
							{#each semesta.byType as row}<tr><td>{row.date}</td><td>{row.type ?? 'Tidak diketahui'}</td><td>{row.count.toLocaleString('id-ID')}</td></tr>{/each}
						</tbody></table></div></details>
					{:else}<p class="empty">Tidak ada data pada rentang ini.</p>{/if}
				</article>
			</section>
			<section class="panel"><h2>Tren segmen KPI</h2>
				{#if semesta.byKpiSegment.length}<SemestaChart option={kpiChartOption} label="Grafik tren jumlah tiket berdasarkan segmen KPI" />
					<details class="chart-details"><summary>Lihat angka tren segmen KPI</summary><div class="table-scroll"><table><thead><tr><th>Tanggal</th><th>Segmen KPI</th><th>Jumlah tiket</th></tr></thead><tbody>
						{#each semesta.byKpiSegment as row}<tr><td>{row.date}</td><td>{row.segment}</td><td>{row.count.toLocaleString('id-ID')}</td></tr>{/each}
					</tbody></table></div></details>
				{:else}<p class="empty">Tidak ada data pada rentang ini.</p>{/if}
			</section>
			<section class="panel"><h2>15 workzone dengan tiket terbanyak</h2>
				{#if semesta.byWorkzone.length}<SemestaChart option={workzoneChartOption} height={Math.max(300, Math.min(560, Math.min(semesta.byWorkzone.length, 15) * 34 + 40))} label="Grafik peringkat 15 workzone dengan tiket terbanyak. Pilih batang untuk melihat tiket." onSelect={(index) => { const row = topWorkzones[topWorkzones.length - 1 - index]; if (row) void chooseWorkzone(row.workzoneId); }} />{:else}<p class="empty">Tidak ada data pada rentang ini.</p>{/if}
			</section>
			<section class="panel workzone-list-panel">
				<div class="workzone-list-heading"><div><h2>Daftar workzone</h2><p class="panel-note">{filteredWorkzones.length.toLocaleString('id-ID')} workzone dalam hasil. Cari nama untuk melihat tiketnya.</p></div>
					{#if workzoneId}<button type="button" class="workzone-reset" onclick={() => chooseWorkzone(null)}>Tampilkan semua</button>{/if}</div>
				<label class="workzone-search">Cari workzone<input type="search" bind:value={workzoneSearch} oninput={() => { workzonePage = 1; }} placeholder="Ketik nama workzone" /></label>
				<div class="table-scroll"><table class="workzone-list-table"><thead><tr><th>Workzone</th><th>Jumlah tiket</th><th></th></tr></thead><tbody>
					{#each visibleWorkzones as row}<tr><td>{row.workzoneName}</td><td>{row.count.toLocaleString('id-ID')}</td><td><button type="button" class="workzone-select" aria-label={`Tampilkan tiket workzone ${row.workzoneName}`} onclick={() => chooseWorkzone(row.workzoneId)}>{workzoneId === row.workzoneId ? 'Terpilih' : 'Lihat tiket'}</button></td></tr>{/each}
					{#if visibleWorkzones.length === 0}<tr><td colspan="3" class="empty">Workzone tidak ditemukan.</td></tr>{/if}
				</tbody></table></div>
				{#if filteredWorkzones.length > workzonePageSize}<div class="workzone-pagination"><span>Halaman {workzonePage} dari {workzonePageCount}</span><div><button type="button" class="workzone-page-button" disabled={workzonePage <= 1} onclick={() => workzonePage -= 1}>Sebelumnya</button><button type="button" class="workzone-page-button" disabled={workzonePage >= workzonePageCount} onclick={() => workzonePage += 1}>Berikutnya</button></div></div>{/if}
			</section>
		{/if}
		{#if rekap && view === 'rekap'}
			<section class="summary-grid my-4 grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Ringkasan Rekap Workorder">
				<article class="summary-card prominent"><span>Total tiket</span><strong>{rekap.summary.total.toLocaleString('id-ID')}</strong><small>As of {formatDate(rekap.asOf)}</small></article>
				<article class="summary-card"><span>Aktif</span><strong>{rekap.summary.lifecycle.open.toLocaleString('id-ID')}</strong></article>
				<article class="summary-card"><span>Ditutup</span><strong>{rekap.summary.lifecycle.closed.toLocaleString('id-ID')}</strong></article>
			</section>
			<section class="panel"><h2>Rekap per Bucket</h2><p class="panel-note">Customer dan Gamas memakai Status Date hari ini (WIB). Pilih bucket untuk melihat rincian per Region, Branch, Service Area, dan Workzone. Pilih angka untuk membuka daftar tiket.</p>
				<RekapWorkorderTable rows={rekap.rows} details={rekap.details} onCellClick={openCell} />
			</section>
			<RekapHourlyClose />
		{/if}
		{#if (view === 'detail' || (view === 'semesta' && semesta)) && !loading}
			<section class="panel detail-panel"><div class="panel-heading"><div><h2>{view === 'semesta' ? 'Daftar tiket' : 'Detail WO HI hari ini'}</h2><p class="panel-note">
					{#if view === 'semesta'}
						Reported Date {dateRangeLabel(page?.dateFrom ?? '', page?.dateTo ?? '')}{#if appliedStatusRange.from && appliedStatusRange.to}
							· Status Date {dateRangeLabel(appliedStatusRange.from, appliedStatusRange.to)}
						{/if}
					{:else if page?.total !== undefined}
						{page.total.toLocaleString('id-ID')} tiket · Customer dan Gamas memakai Status Date hari ini (WIB).
					{:else}
						Data dan halaman berikutnya memakai scope yang sama.
					{/if}
				</p></div></div>
				<div class="table-scroll">
					<table class="semesta-ticket-table" class:compact-ticket-table={view === 'semesta'}>
						<thead><tr>
							{#each ['Incident', 'Status', 'Workzone', 'Jenis', 'Technician', 'Usia', 'Reported Date', 'Booking', 'Resolved', 'Closed', 'Max TTR', 'Compliance', 'Worklog', 'Actual Solution'] as heading (heading)}
								<th scope="col">{heading}</th>
							{/each}
						</tr></thead>
						<tbody>
							{#each items as item (item.incident)}
								<tr>
									<td title={item.incident}><a href={`/ticket-management?incident=${encodeURIComponent(item.incident)}`}>{item.incident}</a></td>
									<td title={item.status}>{item.status}</td>
									<td title={item.workzone.name}>{item.workzone.name}</td>
									<td title={item.jenisTiket2 ?? item.jenisTiket1 ?? '—'}>{item.jenisTiket2 ?? item.jenisTiket1 ?? '—'}</td>
									<td class="technician-cell" title={item.technicianName ?? item.assignTo ?? ''}>
										{#if item.assignTo}<span class="technician-id">{item.assignTo}</span>{#if item.technicianName}<span class="technician-name" title={item.technicianName}>{item.technicianName}</span>{/if}{:else}—{/if}
									</td>
									<td>{formatAge(item)}</td>
									{#each [item.reportedAt, item.bookingAt, item.resolvedAt, item.closedAt, item.displayedMaxTtrAt] as date}
										<td title={formatDate(date)}>{view === 'semesta' ? formatTicketTableDate(date) : formatDate(date)}</td>
									{/each}
									<td>{item.compliance ? ticketComplianceLabels[item.compliance] : '—'}</td>
									{#each [['Worklog', item.lastUpdatedWorkLog], ['Actual Solution', item.actualSolution]] as [label, content] (label)}
										{@const text = content?.trim()}
										<td class="long-text-cell" title={text ?? ''}>
											{#if view === 'semesta' && text && label}
												<button class="ticket-text-button" type="button" aria-label={`Baca ${label} untuk ${item.incident}`} onclick={() => openTicketText(item.incident, label, text)}>{text}</button>
											{:else}
												{text || '—'}
											{/if}
										</td>
									{/each}
								</tr>
							{/each}
							{#if items.length === 0}<tr><td colspan="14" class="empty">Tidak ada tiket pada daftar ini.</td></tr>{/if}
						</tbody>
					</table>
				</div>
				{#if page?.nextCursor}<div class="table-footer"><span>Menampilkan {items.length.toLocaleString('id-ID')} baris</span><button class="primary" onclick={loadMore} disabled={pageLoading}>{pageLoading ? 'Memuat…' : 'Muat berikutnya'}</button></div>{/if}
			</section>
		{/if}
		<dialog bind:this={ticketTextDialog} class="ticket-text-dialog" aria-labelledby="ticket-text-title" onclose={() => { ticketText = null; }}>
			<div class="drilldown-header">
				<div><h2 id="ticket-text-title">{ticketText?.title ?? 'Catatan tiket'}</h2><p class="panel-note">{ticketText?.incident}</p></div>
				<button class="dialog-close" type="button" aria-label="Tutup catatan tiket" onclick={() => ticketTextDialog.close()}>×</button>
			</div>
			<p class="ticket-text-content">{ticketText?.value}</p>
		</dialog>
		<dialog bind:this={drilldownDialog} class="drilldown-dialog" aria-labelledby="drilldown-title" onclose={closeDrilldown}>
			{#if selectedCell}
				<div class="drilldown-header">
					<div><p class="eyebrow">Drilldown Rekap Workorder</p><h2 id="drilldown-title">{selectedCell.scopeName}</h2><p class="panel-note">{selectedCell.label} · {selectedCell.count.toLocaleString('id-ID')} tiket</p></div>
					<button type="button" class="dialog-close" aria-label="Tutup daftar tiket" onclick={() => drilldownDialog.close()}>×</button>
				</div>
				{#if drilldownLoading && drilldownItems.length === 0}
					<div class="drilldown-state" role="status">Memuat daftar tiket…</div>
				{:else if drilldownError}
					<div class="drilldown-state error" role="alert">{drilldownError}<button type="button" class="primary" onclick={() => selectedCell && openCell(selectedCell)}>Coba lagi</button></div>
				{:else if drilldownCountMismatch !== null}
					<div class="drilldown-state error" role="alert"><strong>Jumlah berubah sejak rekap dimuat.</strong><span>Angka pada sel: {selectedCell.count.toLocaleString('id-ID')}; hasil daftar terbaru: {drilldownCountMismatch < 0 ? 'tidak tersedia' : drilldownCountMismatch.toLocaleString('id-ID')}.</span><span>Daftar tidak ditampilkan agar angka dan tiket tidak menyesatkan.</span><button type="button" class="primary" onclick={() => { drilldownDialog.close(); void loadView('rekap'); }}>Muat ulang rekap</button></div>
				{:else}
					<div class="drilldown-meta"><span>{drilldownItems.length.toLocaleString('id-ID')} dari {selectedCell.count.toLocaleString('id-ID')} tiket</span><span>Scope: {selectedCell.scopeLevel.replace('_', ' ')}</span></div>
					<div class="table-scroll drilldown-table"><table><thead><tr><th class="incident-column">Incident</th><th class="status-column">Status</th><th class="workzone-column">Workzone</th><th class="type-column">Jenis tiket</th><th class="date-column">Reported Date</th><th class="date-column">Booking</th><th class="date-column">Resolved</th><th class="solution-column">Actual Solution</th></tr></thead><tbody>
						{#each drilldownItems as item}<tr><td class="incident-column" title={item.incident}><a href={`/ticket-management?incident=${encodeURIComponent(item.incident)}`}>{item.incident}</a></td><td class="status-column" title={item.status}>{item.status}</td><td class="workzone-column" title={item.workzone.name}>{item.workzone.name}</td><td class="type-column" title={item.jenisTiket2 ?? item.jenisTiket1 ?? '—'}>{item.jenisTiket2 ?? item.jenisTiket1 ?? '—'}</td><td class="date-column" title={formatDate(item.reportedAt)}>{formatDate(item.reportedAt)}</td><td class="date-column" title={formatDate(item.bookingAt)}>{formatDate(item.bookingAt)}</td><td class="date-column" title={formatDate(item.resolvedAt)}>{formatDate(item.resolvedAt)}</td><td class="solution-column" title={item.actualSolution ?? ''}>{item.actualSolution?.trim() || '—'}</td></tr>{/each}
						{#if drilldownItems.length === 0}<tr><td colspan="8" class="empty">Tidak ada tiket pada daftar ini.</td></tr>{/if}
					</tbody></table></div>
					{#if drilldownPage?.nextCursor}<div class="drilldown-footer"><span>Daftar memakai filter dan scope yang sama dengan angka sel.</span><button type="button" class="primary" onclick={loadDrilldownMore} disabled={drilldownLoading}>{drilldownLoading ? 'Memuat…' : 'Muat berikutnya'}</button></div>{/if}
				{/if}
			{/if}
		</dialog>
	</main>
</div>

<style>
	:global(body) { background: var(--canvas); color: var(--text); }
	.reports-main { max-width: 1600px; padding-right: 34px; padding-left: 34px; }




	.eyebrow { margin: 0 0 7px; color: var(--primary); font-size: 12px; font-weight: 700; letter-spacing: .04em; }
	h1 { margin: 0; color: var(--text); font-size: 30px; letter-spacing: -.025em; }
	.intro > p:last-child { margin: 10px 0 0; color: var(--muted); font-size: 14px; }
	.filters { display: flex; align-items: end; flex-wrap: wrap; gap: 12px; padding: 14px 16px; margin-bottom: 16px; border: 1px solid var(--line); border-radius: 9px; background: var(--surface); color: var(--muted); font-size: 13px; }
	form.filters { display: grid; align-items: stretch; gap: 18px; padding: 20px; }
	.filter-section { display: grid; gap: 11px; }
	.filter-section + .filter-section { padding-top: 16px; border-top: 1px solid var(--line); }
	.filter-section h2 { margin: 0; color: var(--text); font-size: 14px; font-weight: 700; }
	.filter-hint { margin: -5px 0 0; color: var(--muted); font-size: 12px; line-height: 1.45; }
	.filter-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
	.filters label { display: grid; gap: 5px; color: var(--text); font-size: 12px; }
	.filters input,.filters select { width: 100%; min-height: 40px; min-width: 0; border: 1px solid var(--line); border-radius: 6px; padding: 8px 9px; color: var(--text); background: var(--canvas); font: inherit; }
	.primary { display: inline-flex; min-height: 40px; align-items: center; justify-content: center; border: 0; border-radius: 6px; padding: 0 13px; background: var(--primary); color: #fff; text-decoration: none; font: inherit; font-size: 13px; cursor: pointer; }
	.primary:hover:not(:disabled) { background: var(--primary-deep); }
	.primary:disabled { opacity: .55; cursor: wait; }
	.filter-actions { display: flex; align-items: center; gap: 9px; padding-top: 2px; }
	.secondary { display: inline-flex; min-height: 40px; align-items: center; justify-content: center; border: 1px solid var(--line); border-radius: 6px; padding: 0 13px; background: transparent; color: var(--text); font: inherit; font-size: 13px; cursor: pointer; }
	.secondary:hover { background: var(--raised); }
	.summary-card,.panel { border: 1px solid var(--line); border-radius: 9px; background: var(--surface); }
	.summary-card { display: grid; gap: 8px; padding: 16px 18px; }
	.summary-card span,.panel-note { color: var(--muted); font-size: 12px; }
	.summary-card strong { color: var(--text); font-size: 25px; font-variant-numeric: tabular-nums; }
	.summary-card small { color: var(--muted); font-size: 11px; }
	.summary-card.prominent { background: var(--surface-soft); }
	.panel { padding: 17px 19px; margin-bottom: 12px; overflow: hidden; }
	.panel h2 { margin: 0 0 14px; color: var(--text); font-size: 15px; letter-spacing: -.015em; }
	.panel-note { margin: -7px 0 12px; }
	.workzone-list-heading, .workzone-pagination, .workzone-pagination > div { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
	.workzone-list-heading { margin-bottom: 12px; }
	.workzone-list-heading h2 { margin-bottom: 8px; }
	.workzone-list-heading .panel-note { margin: 0; }
	.workzone-search { display: grid; gap: 6px; max-width: 420px; margin-bottom: 12px; color: var(--muted); font-size: 12px; }
	.workzone-search input { min-height: 40px; border: 1px solid var(--line); border-radius: 6px; padding: 8px 10px; color: var(--text); background: var(--canvas); font: inherit; }
	.workzone-list-table th:nth-child(2), .workzone-list-table td:nth-child(2) { width: 140px; text-align: right; font-variant-numeric: tabular-nums; }
	.workzone-list-table th:last-child, .workzone-list-table td:last-child { width: 130px; text-align: right; }
	.workzone-select, .workzone-reset, .workzone-page-button { min-height: 34px; border: 1px solid var(--line); border-radius: 6px; padding: 0 10px; color: var(--text); background: var(--canvas); font: inherit; font-size: 12px; cursor: pointer; }
	.workzone-select { color: var(--primary); font-weight: 650; }
	.workzone-select:hover, .workzone-reset:hover, .workzone-page-button:hover:not(:disabled) { background: var(--raised); }
	.workzone-pagination { padding-top: 12px; color: var(--muted); font-size: 12px; }
	.workzone-page-button:disabled { opacity: .5; cursor: not-allowed; }
	.drilldown-dialog, .ticket-text-dialog {
		position: fixed;
		inset: 50% auto auto 50%;
		transform: translate(-50%, -50%);
		margin: 0;
	}
	.drilldown-dialog { width: min(1180px, calc(100vw - 32px)); max-width: 1180px; max-height: min(86vh, 900px); padding: 0; overflow: hidden; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); color: var(--text); box-shadow: 0 24px 80px #0008; }
	.drilldown-dialog::backdrop { background: #06101bb8; backdrop-filter: blur(3px); }
	.drilldown-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 20px 22px 16px; border-bottom: 1px solid var(--line); background: var(--raised); }
	.drilldown-header h2 { margin: 0; font-size: 20px; }
	.drilldown-header .eyebrow { margin: 0 0 5px; color: var(--primary); font-size: 10px; font-weight: 750; letter-spacing: .1em; text-transform: uppercase; }
	.drilldown-header .panel-note { margin: 5px 0 0; }
	.dialog-close { width: 34px; height: 34px; flex: 0 0 34px; border: 1px solid var(--line); border-radius: 6px; background: var(--surface); color: var(--text); font-size: 23px; line-height: 1; cursor: pointer; }
	.drilldown-meta, .drilldown-footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 11px 22px; color: var(--muted); font-size: 12px; }
	.drilldown-table { max-height: min(58vh, 620px); }
	.drilldown-table table { width: 100%; min-width: 1105px; table-layout: fixed; }
	.drilldown-table .incident-column { width: 130px; max-width: 130px; }
	.drilldown-table .status-column { width: 85px; max-width: 85px; }
	.drilldown-table .workzone-column { width: 145px; max-width: 145px; text-align: center; }
	.drilldown-table .type-column { width: 125px; max-width: 125px; }
	.drilldown-table .date-column { width: 130px; max-width: 130px; }
	.drilldown-table .solution-column { width: 230px; max-width: 230px; }
	.drilldown-table .incident-column, .drilldown-table .status-column, .drilldown-table .workzone-column, .drilldown-table .type-column, .drilldown-table .date-column, .drilldown-table .solution-column { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.drilldown-state { display: grid; justify-items: center; gap: 12px; padding: 56px 20px; color: var(--muted); text-align: center; }
	.drilldown-state.error { color: var(--danger-text); }
	.drilldown-footer { border-top: 1px solid var(--line); }
	.segment-list { display: grid; gap: 2px; }
	.chart-details { margin-top: 8px; border-top: 1px solid var(--line); padding-top: 9px; }
	.chart-details summary { color: var(--muted); font-size: 12px; cursor: pointer; }
	.chart-details .table-scroll { max-height: 300px; margin-top: 8px; }
	.segment-list > div { display: flex; justify-content: space-between; gap: 10px; border-bottom: 1px solid var(--line); padding: 10px 2px; font-size: 13px; }
	.segment-list > div:last-child { border-bottom: 0; }
	.segment-list span { color: var(--muted); }
	.segment-list strong { color: var(--text); font-variant-numeric: tabular-nums; }
	.table-scroll { width: 100%; overflow-x: auto; }
	table { width: 100%; border-collapse: collapse; text-align: left; font-size: 12px; white-space: nowrap; }
	th { padding: 10px 11px; color: var(--muted); background: var(--raised); font-weight: 600; }
	td { padding: 11px; color: var(--text); border-bottom: 1px solid var(--line); }
	tbody tr:last-child td { border-bottom: 0; }
	td a { color: var(--primary); text-decoration: none; font-weight: 650; }
	.semesta-ticket-table { min-width: 1980px; table-layout: fixed; }
	.semesta-ticket-table th:nth-child(1), .semesta-ticket-table td:nth-child(1) { width: 125px; }
	.semesta-ticket-table th:nth-child(2), .semesta-ticket-table td:nth-child(2) { width: 100px; }
	.semesta-ticket-table th:nth-child(3), .semesta-ticket-table td:nth-child(3) { width: 165px; }
	.semesta-ticket-table th:nth-child(4), .semesta-ticket-table td:nth-child(4) { width: 125px; }
	.semesta-ticket-table th:nth-child(5), .semesta-ticket-table td:nth-child(5) { width: 135px; }
	.semesta-ticket-table th:nth-child(6), .semesta-ticket-table td:nth-child(6) { width: 75px; }
	.semesta-ticket-table th:nth-child(7), .semesta-ticket-table td:nth-child(7),
	.semesta-ticket-table th:nth-child(8), .semesta-ticket-table td:nth-child(8),
	.semesta-ticket-table th:nth-child(9), .semesta-ticket-table td:nth-child(9),
	.semesta-ticket-table th:nth-child(10), .semesta-ticket-table td:nth-child(10),
	.semesta-ticket-table th:nth-child(11), .semesta-ticket-table td:nth-child(11) { width: 135px; }
	.semesta-ticket-table th:nth-child(12), .semesta-ticket-table td:nth-child(12) { width: 120px; }
	.semesta-ticket-table th:nth-child(13), .semesta-ticket-table td:nth-child(13),
	.semesta-ticket-table th:nth-child(14), .semesta-ticket-table td:nth-child(14) { width: 260px; }
	.semesta-ticket-table td:nth-child(1), .semesta-ticket-table td:nth-child(2),
	.semesta-ticket-table td:nth-child(3), .semesta-ticket-table td:nth-child(4),
	.semesta-ticket-table td:nth-child(5) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.semesta-ticket-table .long-text-cell { white-space: normal; overflow-wrap: anywhere; line-height: 1.45; vertical-align: top; }
	.semesta-ticket-table .technician-cell { overflow: hidden; white-space: normal; }
	.semesta-ticket-table .technician-id, .semesta-ticket-table .technician-name { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.semesta-ticket-table .technician-name { margin-top: 2px; color: var(--muted); font-size: 11px; }
	.semesta-ticket-table.compact-ticket-table { min-width: 1480px; }
	.compact-ticket-table th, .compact-ticket-table td:not(.empty) { padding: 6px 8px; line-height: 1.35; }
	.compact-ticket-table tbody tr:hover { background: var(--surface-soft); }
	.compact-ticket-table :is(th, td):nth-child(1) { width: 120px; }
	.compact-ticket-table :is(th, td):nth-child(2) { width: 92px; }
	.compact-ticket-table :is(th, td):nth-child(3) { width: 108px; }
	.compact-ticket-table :is(th, td):nth-child(4) { width: 84px; }
	.compact-ticket-table :is(th, td):nth-child(5) { width: 108px; }
	.compact-ticket-table :is(th, td):nth-child(6) { width: 58px; }
	.compact-ticket-table :is(th, td):nth-child(n+7):nth-child(-n+11) { width: 112px; font-variant-numeric: tabular-nums; }
	.compact-ticket-table :is(th, td):nth-child(12) { width: 110px; }
	.compact-ticket-table :is(th, td):nth-child(n+13) { width: 120px; }
	.compact-ticket-table .long-text-cell { vertical-align: middle; }
	.ticket-text-button { display: block; width: 100%; min-height: 22px; padding: 0; overflow: hidden; border: 0; color: var(--primary); background: transparent; font: inherit; text-align: left; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; }
	.ticket-text-button:hover { text-decoration: underline; }
	.ticket-text-dialog { width: min(600px, calc(100vw - 32px)); max-height: 85vh; padding: 0; overflow: auto; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); color: var(--text); }
	.ticket-text-dialog::backdrop { background: #06101bb8; }
	.ticket-text-content { margin: 0; padding: 16px 22px 22px; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.55; }
	.cell-button { min-height: 32px; border: 0; border-radius: 5px; padding: 5px 8px; color: var(--primary); background: var(--surface-soft); font: inherit; font-weight: 700; cursor: pointer; }
	.empty { padding: 22px 12px; color: var(--muted); text-align: center; }
	.panel-heading,.table-footer { display: flex; align-items: center; justify-content: space-between; gap: 14px; }
	.panel-heading h2 { margin-bottom: 12px; }
	.export-panel { padding: 20px; }
	.export-panel .panel-heading h2 { margin-bottom: 5px; }
	.export-panel .panel-note { margin: 0; line-height: 1.5; }
	.export-panel h3 { margin: 20px 0 8px; color: var(--text); font-size: 13px; }
	.export-actions { display: flex; flex-wrap: wrap; gap: 9px; margin-top: 15px; }
	.export-action { min-height: 38px; border: 1px solid var(--line); border-radius: 6px; padding: 0 12px; background: var(--canvas); color: var(--text); font: inherit; font-size: 13px; cursor: pointer; }
	.export-action:hover:not(:disabled) { background: var(--raised); }
	.export-action.primary-action { border-color: var(--primary); background: var(--primary); color: #fff; }
	.export-action:disabled { opacity: .55; cursor: wait; }
	.export-note { margin-top: 11px !important; }
	.export-queue { display: grid; }
	.export-job { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 12px 0; border-bottom: 1px solid var(--line); }
	.export-job:last-child { border-bottom: 0; }
	.export-job-info { min-width: 0; }
	.export-job-title { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; color: var(--text); font-size: 13px; }
	.export-job-info > p { margin: 4px 0 0; color: var(--muted); font-size: 12px; }
	.export-job-info > .export-error { color: var(--danger-text); }
	.export-progress { height: 7px; margin-top: 9px; overflow: hidden; border-radius: 999px; background: var(--raised); }
	.export-progress span { display: block; height: 100%; border-radius: inherit; background: var(--primary); transition: width 650ms ease; }
	.export-progress-percent { display: block; margin-top: 4px; color: var(--muted); font-size: 11px; font-variant-numeric: tabular-nums; }
	.export-status { display: inline-flex; align-items: center; min-height: 22px; border-radius: 99px; padding: 0 8px; background: var(--raised); color: var(--muted); font-size: 11px; font-weight: 650; }
	.export-status.ready { background: color-mix(in srgb, #25836d 12%, var(--surface)); color: #25836d; }
	.export-status.failed { background: color-mix(in srgb, #bd4356 12%, var(--surface)); color: var(--danger-text); }
	.export-job-actions { flex: 0 0 auto; }
	.empty-queue { margin: 0; padding: 12px 0; color: var(--muted); font-size: 12px; }
	.sensitive-note { margin-top: 12px !important; }
	.table-footer { border-top: 1px solid var(--line); padding-top: 13px; color: var(--muted); font-size: 12px; }
	.state { padding: 18px; color: var(--muted); }
	.state.error { border: 1px solid #d88e9a; border-radius: 8px; color: var(--danger-text); background: var(--surface); }
	@media (max-width: 900px) { .filter-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
	@media (max-width: 1100px) { .reports-main { padding-right: 22px; padding-left: 22px; } }
	@media (max-width: 760px) { .reports-main { padding-right: 14px; padding-left: 14px; } }
	@media (max-width: 600px) { .summary-grid { grid-template-columns: repeat(auto-fit,minmax(140px,1fr)); }.section-grid { grid-template-columns: 1fr; }.filter-grid { grid-template-columns: 1fr; }.filter-actions { align-items: stretch; }.filter-actions > button { flex: 1; }.export-actions { display: grid; grid-template-columns: 1fr; }.export-job { align-items: flex-start; }.export-job-actions .cell-button { white-space: nowrap; }.workzone-list-heading,.workzone-pagination { align-items: flex-start; flex-direction: column; }.workzone-pagination > div { width: 100%; }.workzone-pagination > div > button { flex: 1; }.drilldown-dialog { width: calc(100vw - 16px); max-height: 92vh; }.drilldown-header { padding: 16px; }.drilldown-meta,.drilldown-footer { align-items: flex-start; flex-direction: column; padding: 10px 16px; }.drilldown-table table { min-width: 1000px; }.drilldown-table .incident-column { width: 115px; max-width: 115px; }.drilldown-table .status-column { width: 75px; max-width: 75px; }.drilldown-table .workzone-column { width: 125px; max-width: 125px; text-align: center; }.drilldown-table .type-column { width: 115px; max-width: 115px; }.drilldown-table .date-column { width: 120px; max-width: 120px; }.drilldown-table .solution-column { width: 190px; max-width: 190px; } }
</style>
