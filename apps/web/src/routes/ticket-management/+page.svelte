<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';

	type TicketPopulation = 'current' | 'open' | 'closed_today' | 'unknown' | 'anomaly' | 'all';
	type TicketBucket = 'kpi_customer' | 'kpi_proactive' | 'non_kpi_unspec' | 'non_technical' | 'sqm_update' | 'obsolete' | 'unknown';
	type TicketListItem = {
		incident: string;
		status: string;
		lifecycle: string;
		reportedAt: string | null;
		statusAt: string | null;
		bookingAt: string | null;
		operationalBucket: string;
		jenisTiket1: string | null;
		jenisTiket2: string | null;
		customerType: string | null;
		classificationFlag: string | null;
		displayedMaxTtrAt: string | null;
		displayedMaxTtrSource: string | null;
		priorityCountdownAt: string | null;
		priorityCountdownNearThresholdMilliseconds: number | null;
		ttrComplianceStatus: 'comply' | 'not_comply' | null;
		manjaTtrComplianceStatus: 'comply' | 'not_comply' | null;
		qualityFlags: string[];
		workzone: { code: string; name: string; serviceArea: string; branch: string; region: string; area: string };
	};
	type TicketDetail = TicketListItem & {
		sourceUpdatedAt: string | null;
		resolvedAt: string | null;
		closedAt: string | null;
	};
	type CountdownState = 'safe' | 'near' | 'over' | null;
	type TicketListResponse = { items: TicketListItem[]; nextCursor: string | null };
	type TicketOverview = {
		total: number;
		lifecycle: { open: number; closed: number; unknown: number };
		buckets: Record<TicketBucket, number>;
		kpiSeg: { b2c: number; b2b: number; netral: number; unknown: number };
		flagOverlays: { manja: number; datin: number };
		asOf: string;
	};
	type SyncResourceHealth = {
		status: 'running' | 'succeeded' | 'partial' | 'failed' | 'unknown' | 'never';
		freshness: 'fresh' | 'stale' | 'unknown';
		startedAt: string | null;
		finishedAt: string | null;
		rejected: number | null;
		lastSuccessfulAt: string | null;
	};
	type TicketSyncHealth = {
		resources: { nossa: SyncResourceHealth; nossa_closed: SyncResourceHealth };
		quarantinePending: number | null;
		asOf: string;
	};
	type SessionResponse = { displayName?: unknown; globalScope?: unknown; permissions?: unknown };
	type ScopeLevel = 'area' | 'region' | 'branch' | 'service_area';
	type ScopeOption = { id: string; code: string; name: string; grantable?: boolean };

	const populationOptions: ReadonlyArray<{ value: TicketPopulation; label: string }> = [
		{ value: 'current', label: 'Aktif + ditutup hari ini' },
		{ value: 'open', label: 'Aktif' },
		{ value: 'closed_today', label: 'Ditutup hari ini' },
		{ value: 'unknown', label: 'Status belum dikenal' },
		{ value: 'anomaly', label: 'Anomali data' },
		{ value: 'all', label: 'Semua riwayat' }
	];
	const bucketOptions: ReadonlyArray<{ value: TicketBucket; label: string }> = [
		{ value: 'kpi_customer', label: 'Customer' },
		{ value: 'kpi_proactive', label: 'Proactive' },
		{ value: 'non_kpi_unspec', label: 'Unspec' },
		{ value: 'non_technical', label: 'Non Technical' },
		{ value: 'sqm_update', label: 'SQM Update' },
		{ value: 'obsolete', label: 'Obsolete' },
		{ value: 'unknown', label: 'Unknown' }
	];
	const pageSize = 50;

	let search = $state('');
	let population = $state<TicketPopulation>('current');
	let bucket = $state<TicketBucket | ''>('');
	let status = $state('');
	let jenisTiket1 = $state('');
	let jenisTiket2 = $state('');
	let classificationFlag = $state('');
	let ownerGroup = $state('');
	let flaggingManja = $state('');
	let flaggingDatin = $state('');
	let workzone = $state('');
	let selectedAreaId = $state('');
	let selectedRegionId = $state('');
	let selectedBranchId = $state('');
	let selectedServiceAreaId = $state('');
	let areaOptions = $state<ScopeOption[]>([]);
	let regionOptions = $state<ScopeOption[]>([]);
	let branchOptions = $state<ScopeOption[]>([]);
	let serviceAreaOptions = $state<ScopeOption[]>([]);
	let scopeOptionsError = $state('');
	let tickets = $state<TicketListItem[]>([]);
	let ticketOverview = $state<TicketOverview | null>(null);
	let overviewLoading = $state(false);
	let overviewError = $state(false);
	let overviewRequest = 0;
	let syncHealth = $state<TicketSyncHealth | null>(null);
	let syncHealthError = $state(false);
	let syncHealthLoading = $state(false);
	let syncHealthRequest = 0;
	let selectedTicket = $state<TicketDetail | null>(null);
	let nextCursor = $state<string | null>(null);
	let currentCursor = $state<string | undefined>(undefined);
	let previousCursors = $state<Array<string | undefined>>([]);
	let loading = $state(true);
	let loadingDetail = $state(false);
	let errorMessage = $state('');
	let detailError = $state('');
	let displayName = $state('');
	let canManageUsers = $state(false);
	let theme = $state<'light' | 'dark'>('dark');
	let pageNumber = $state(1);
	let currentTimeMilliseconds = $state(Date.now());
	let ticketRevisionSource: EventSource | undefined;
	let syncHealthRefreshInterval: number | undefined;
	let pageMounted = false;
	let revisionRefreshInProgress = false;
	let revisionRefreshPending = false;

	onMount(() => {
		pageMounted = true;
		const countdownRefreshInterval = window.setInterval(() => {
			currentTimeMilliseconds = Date.now();
		}, 1000);
		const storedTheme = window.localStorage.getItem('dompis-theme');
		const prefersLight = window.matchMedia('(prefers-color-scheme: light)').matches;
		setTheme(storedTheme === 'light' || storedTheme === 'dark' ? storedTheme : prefersLight ? 'light' : 'dark');
		void initializePage();
		return () => {
			pageMounted = false;
			ticketRevisionSource?.close();
			ticketRevisionSource = undefined;
			window.clearInterval(countdownRefreshInterval);
			if (syncHealthRefreshInterval !== undefined) window.clearInterval(syncHealthRefreshInterval);
		};
	});

	async function initializePage(): Promise<void> {
		try {
			const sessionResponse = await fetch('/auth/me', { credentials: 'same-origin', cache: 'no-store' });
			if (sessionResponse.status === 401) {
				await goto('/');
				return;
			}
			if (!sessionResponse.ok) throw new Error('session_check_failed');
			const session = await sessionResponse.json() as SessionResponse;
			const permissions = Array.isArray(session.permissions) ? session.permissions : [];
			if (!permissions.includes('tickets.read')) {
				errorMessage = 'Akun ini belum memiliki akses ke Ticket Management.';
				loading = false;
				return;
			}
			displayName = typeof session.displayName === 'string' ? session.displayName : 'Pengguna DOMPIS';
			canManageUsers = permissions.includes('users.manage') && session.globalScope === true;
			readFiltersFromUrl();
			await loadSelectedScopeOptions();
			await loadTickets(undefined);
			await loadTicketSyncHealth();
			syncHealthRefreshInterval = window.setInterval(() => void loadTicketSyncHealth(), 30_000);
			connectTicketRevisionFeed();
		} catch {
			errorMessage = 'Layanan ticket belum dapat dijangkau. Periksa API dan database lokal.';
		} finally {
			loading = false;
		}
	}

	function connectTicketRevisionFeed(): void {
		if (!pageMounted || typeof EventSource === 'undefined') return;
		ticketRevisionSource?.close();
		const source = new EventSource('/api/tickets/events');
		ticketRevisionSource = source;
		let highestRevision = -1;
		source.addEventListener('tickets_changed', (event: MessageEvent<string>) => {
			let payload: unknown;
			try {
				payload = JSON.parse(event.data) as unknown;
			} catch {
				return;
			}
			if (typeof payload !== 'object' || payload === null || !('revision' in payload) ||
				typeof payload.revision !== 'number' || !Number.isSafeInteger(payload.revision) ||
				payload.revision <= highestRevision) return;
			highestRevision = payload.revision;
			void refreshForTicketRevision();
		});
	}

	async function refreshForTicketRevision(): Promise<void> {
		if (revisionRefreshInProgress) {
			revisionRefreshPending = true;
			return;
		}
		revisionRefreshInProgress = true;
		try {
			do {
				revisionRefreshPending = false;
				const activeCursor = currentCursor;
				const selectedIncident = selectedTicket?.incident;
				await loadTickets(activeCursor);
				await loadTicketSyncHealth();
				if (selectedIncident) await openTicket(selectedIncident);
			} while (revisionRefreshPending && pageMounted);
		} finally {
			revisionRefreshInProgress = false;
		}
	}

	function readFiltersFromUrl(): void {
		const parameters = new URLSearchParams(window.location.search);
		search = parameters.get('search') ?? '';
		population = parsePopulation(parameters.get('population'));
		bucket = parseBucket(parameters.get('bucket'));
		status = parameters.get('status') ?? '';
		jenisTiket1 = parameters.get('jenisTiket1') ?? '';
		jenisTiket2 = parameters.get('jenisTiket2') ?? '';
		classificationFlag = parameters.get('classificationFlag') ?? '';
		ownerGroup = parameters.get('ownerGroup') ?? '';
		flaggingManja = parameters.get('flaggingManja') ?? '';
		flaggingDatin = parameters.get('flaggingDatin') ?? '';
		workzone = parameters.get('workzone') ?? '';
		selectedAreaId = parameters.get('areaId') ?? '';
		selectedRegionId = parameters.get('regionId') ?? '';
		selectedBranchId = parameters.get('branchId') ?? '';
		selectedServiceAreaId = parameters.get('serviceAreaId') ?? '';
		currentCursor = parameters.get('cursor') ?? undefined;
	}

	async function loadSelectedScopeOptions(): Promise<void> {
		if (!canManageUsers) return;
		try {
			areaOptions = await loadScopeOptions('area');
			if (selectedAreaId) regionOptions = await loadScopeOptions('region', selectedAreaId);
			if (selectedRegionId) branchOptions = await loadScopeOptions('branch', selectedRegionId);
			if (selectedBranchId) serviceAreaOptions = await loadScopeOptions('service_area', selectedBranchId);
		} catch {
			scopeOptionsError = 'Pilihan wilayah belum dapat dimuat. Filter ticket lainnya tetap tersedia.';
		}
	}

	async function loadScopeOptions(level: ScopeLevel, parentId?: string): Promise<ScopeOption[]> {
		const parameters = new URLSearchParams({ level, limit: '100' });
		if (parentId) parameters.set('parentId', parentId);
		const response = await fetch(`/api/admin/scope-options?${parameters.toString()}`, {
			credentials: 'same-origin', cache: 'no-store'
		});
		if (!response.ok) throw new Error('scope_options_unavailable');
		const payload = await response.json() as { options: ScopeOption[] };
		return payload.options;
	}

	async function changeArea(): Promise<void> {
		selectedRegionId = ''; selectedBranchId = ''; selectedServiceAreaId = '';
		regionOptions = []; branchOptions = []; serviceAreaOptions = [];
		try {
			if (selectedAreaId) regionOptions = await loadScopeOptions('region', selectedAreaId);
			scopeOptionsError = '';
		} catch { scopeOptionsError = 'Pilihan Region belum dapat dimuat.'; }
	}

	async function changeRegion(): Promise<void> {
		selectedBranchId = ''; selectedServiceAreaId = '';
		branchOptions = []; serviceAreaOptions = [];
		try {
			if (selectedRegionId) branchOptions = await loadScopeOptions('branch', selectedRegionId);
			scopeOptionsError = '';
		} catch { scopeOptionsError = 'Pilihan Branch belum dapat dimuat.'; }
	}

	async function changeBranch(): Promise<void> {
		selectedServiceAreaId = ''; serviceAreaOptions = [];
		try {
			if (selectedBranchId) serviceAreaOptions = await loadScopeOptions('service_area', selectedBranchId);
			scopeOptionsError = '';
		} catch { scopeOptionsError = 'Pilihan Service Area belum dapat dimuat.'; }
	}

	function parsePopulation(value: string | null): TicketPopulation {
		return populationOptions.some((option) => option.value === value) ? value as TicketPopulation : 'current';
	}

	function parseBucket(value: string | null): TicketBucket | '' {
		return bucketOptions.some((option) => option.value === value) ? value as TicketBucket : '';
	}

	function setTheme(nextTheme: 'light' | 'dark'): void {
		theme = nextTheme;
		document.documentElement.dataset.theme = nextTheme;
		const color = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
		if (color) color.content = nextTheme === 'light' ? '#FFFFFF' : '#101220';
	}

	function toggleTheme(): void {
		const nextTheme = theme === 'dark' ? 'light' : 'dark';
		try { window.localStorage.setItem('dompis-theme', nextTheme); } catch { /* Theme remains active for this page view. */ }
		setTheme(nextTheme);
	}

	function buildFilterParameters(): URLSearchParams {
		const parameters = new URLSearchParams();
		parameters.set('population', population);
		if (search.trim()) parameters.set('search', search.trim());
		if (bucket) parameters.set('bucket', bucket);
		if (status.trim()) parameters.set('status', status.trim());
		if (jenisTiket1.trim()) parameters.set('jenisTiket1', jenisTiket1.trim());
		if (jenisTiket2.trim()) parameters.set('jenisTiket2', jenisTiket2.trim());
		if (classificationFlag.trim()) parameters.set('classificationFlag', classificationFlag.trim());
		if (ownerGroup.trim()) parameters.set('ownerGroup', ownerGroup.trim());
		if (flaggingManja.trim()) parameters.set('flaggingManja', flaggingManja.trim());
		if (flaggingDatin.trim()) parameters.set('flaggingDatin', flaggingDatin.trim());
		if (workzone.trim()) parameters.set('workzone', workzone.trim());
		if (selectedAreaId) parameters.set('areaId', selectedAreaId);
		if (selectedRegionId) parameters.set('regionId', selectedRegionId);
		if (selectedBranchId) parameters.set('branchId', selectedBranchId);
		if (selectedServiceAreaId) parameters.set('serviceAreaId', selectedServiceAreaId);
		return parameters;
	}

	async function applyFilters(event?: SubmitEvent): Promise<void> {
		event?.preventDefault();
		currentCursor = undefined;
		previousCursors = [];
		pageNumber = 1;
		const parameters = buildFilterParameters();
		await goto(`/ticket-management?${parameters.toString()}`);
		loading = true;
		await loadTickets(undefined);
		loading = false;
	}

	async function loadTickets(cursor: string | undefined): Promise<void> {
		loading = true;
		errorMessage = '';
		void loadTicketOverview();
		const parameters = buildFilterParameters();
		parameters.set('limit', String(pageSize));
		if (cursor) parameters.set('cursor', cursor);
		try {
			const response = await fetch(`/tickets?${parameters.toString()}`, {
				credentials: 'same-origin', cache: 'no-store'
			});
			if (response.status === 401) {
				await goto('/');
				return;
			}
			if (response.status === 403) {
				errorMessage = 'Akses ticket tidak tersedia untuk akun ini.';
				tickets = [];
				nextCursor = null;
				return;
			}
			if (!response.ok) throw new Error('ticket_list_failed');
			const payload = await response.json() as TicketListResponse;
			tickets = payload.items;
			nextCursor = payload.nextCursor;
		} catch {
			errorMessage = 'Daftar ticket belum dapat dimuat. Coba muat ulang.';
			tickets = [];
			nextCursor = null;
		} finally {
			loading = false;
		}
	}

	async function loadTicketOverview(): Promise<void> {
		const request = ++overviewRequest;
		overviewLoading = true;
		overviewError = false;
		const parameters = buildFilterParameters();
		try {
			const response = await fetch(`/tickets/overview?${parameters.toString()}`, {
				credentials: 'same-origin', cache: 'no-store'
			});
			if (response.status === 401) {
				await goto('/');
				return;
			}
			if (!response.ok) throw new Error('ticket_overview_failed');
			const payload = await response.json() as TicketOverview;
			if (request === overviewRequest) ticketOverview = payload;
		} catch {
			if (request === overviewRequest) overviewError = true;
		} finally {
			if (request === overviewRequest) overviewLoading = false;
		}
	}

	async function loadTicketSyncHealth(): Promise<void> {
		const request = ++syncHealthRequest;
		syncHealthLoading = true;
		syncHealthError = false;
		try {
			const response = await fetch('/tickets/sync-health', {
				credentials: 'same-origin', cache: 'no-store'
			});
			if (response.status === 401) {
				await goto('/');
				return;
			}
			if (!response.ok) throw new Error('ticket_sync_health_failed');
			const payload = await response.json() as TicketSyncHealth;
			if (request === syncHealthRequest) syncHealth = payload;
		} catch {
			if (request === syncHealthRequest) syncHealthError = true;
		} finally {
			if (request === syncHealthRequest) syncHealthLoading = false;
		}
	}

	function syncStatusLabel(statusValue: SyncResourceHealth['status']): string {
		if (statusValue === 'running') return 'Berjalan';
		if (statusValue === 'succeeded') return 'Selesai';
		if (statusValue === 'partial') return 'Terbatas';
		if (statusValue === 'failed') return 'Gagal';
		if (statusValue === 'never') return 'Belum sinkron';
		return 'Tidak dikenal';
	}

	function syncFreshnessLabel(freshness: SyncResourceHealth['freshness']): string {
		if (freshness === 'fresh') return 'data segar';
		if (freshness === 'stale') return 'data tertunda';
		return 'kesegaran belum diketahui';
	}

	function selectOverviewBucket(nextBucket: TicketBucket | ''): void {
		bucket = nextBucket;
		void applyFilters();
	}

	async function goToNextPage(): Promise<void> {
		if (!nextCursor) return;
		previousCursors = [...previousCursors, currentCursor];
		currentCursor = nextCursor;
		pageNumber += 1;
		const parameters = buildFilterParameters();
		parameters.set('cursor', currentCursor);
		await goto(`/ticket-management?${parameters.toString()}`);
		await loadTickets(currentCursor);
	}

	async function goToPreviousPage(): Promise<void> {
		if (pageNumber <= 1) return;
		currentCursor = previousCursors.at(-1);
		previousCursors = previousCursors.slice(0, -1);
		pageNumber -= 1;
		const parameters = buildFilterParameters();
		if (currentCursor) parameters.set('cursor', currentCursor);
		await goto(`/ticket-management?${parameters.toString()}`);
		await loadTickets(currentCursor);
	}

	async function openTicket(incident: string): Promise<void> {
		selectedTicket = null;
		detailError = '';
		loadingDetail = true;
		try {
			const response = await fetch(`/tickets/${encodeURIComponent(incident)}`, {
				credentials: 'same-origin', cache: 'no-store'
			});
			if (response.status === 401) {
				await goto('/');
				return;
			}
			if (response.status === 404) {
				detailError = 'Ticket tidak ditemukan dalam cakupan akun ini.';
				return;
			}
			if (!response.ok) throw new Error('ticket_detail_failed');
			selectedTicket = await response.json() as TicketDetail;
		} catch {
			detailError = 'Detail ticket belum dapat dimuat.';
		} finally {
			loadingDetail = false;
		}
	}

	function closeTicket(): void {
		selectedTicket = null;
		detailError = '';
	}

	function formatDate(value: string | null): string {
		if (!value) return '—';
		const parsedDate = new Date(value);
		if (!Number.isFinite(parsedDate.getTime())) return '—';
		return new Intl.DateTimeFormat('id-ID', {
			timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
		}).format(parsedDate);
	}

	function formatAge(value: string | null): string {
		if (!value) return 'Tanggal laporan belum tersedia';
		const ageMilliseconds = Date.now() - new Date(value).getTime();
		if (!Number.isFinite(ageMilliseconds) || ageMilliseconds < 0) return 'Usia belum tersedia';
		const totalHours = Math.floor(ageMilliseconds / 3_600_000);
		const days = Math.floor(totalHours / 24);
		const remainingHours = totalHours % 24;
		return days > 0 ? `${days} hari ${remainingHours} jam` : `${totalHours} jam`;
	}

	function bucketLabel(value: string): string {
		return bucketOptions.find((option) => option.value === value)?.label ?? 'Belum terklasifikasi';
	}

	function lifecycleLabel(value: string): string {
		if (value === 'open') return 'Aktif';
		if (value === 'closed') return 'Ditutup';
		return 'Belum dikenal';
	}

	function countdownLabel(value: CountdownState): string {
		if (value === 'near') return 'Mendekati';
		if (value === 'over') return 'Lewat';
		if (value === 'safe') return 'Aman';
		return '—';
	}

	function currentCountdownState(ticket: TicketListItem): CountdownState {
		if (!ticket.priorityCountdownAt || ticket.priorityCountdownNearThresholdMilliseconds === null) return null;
		const remainingMilliseconds = new Date(ticket.priorityCountdownAt).getTime() - currentTimeMilliseconds;
		if (!Number.isFinite(remainingMilliseconds)) return null;
		if (remainingMilliseconds <= 0) return 'over';
		return remainingMilliseconds <= ticket.priorityCountdownNearThresholdMilliseconds ? 'near' : 'safe';
	}

	function countdownRemainingLabel(deadline: string | null): string {
		if (!deadline) return '—';
		const remainingMilliseconds = new Date(deadline).getTime() - currentTimeMilliseconds;
		if (!Number.isFinite(remainingMilliseconds)) return '—';
		const absoluteMinutes = Math.floor(Math.abs(remainingMilliseconds) / 60_000);
		const hours = Math.floor(absoluteMinutes / 60);
		const minutes = absoluteMinutes % 60;
		const durationLabel = hours > 0 ? `${hours}j ${minutes}m` : `${minutes}m`;
		return remainingMilliseconds <= 0 ? `Lewat ${durationLabel}` : `${durationLabel} tersisa`;
	}

	function complianceLabel(value: TicketListItem['ttrComplianceStatus']): string {
		if (value === 'comply') return 'Patuh';
		if (value === 'not_comply') return 'Tidak patuh';
		return 'Belum dinilai';
	}

	function manjaComplianceLabel(value: TicketListItem['manjaTtrComplianceStatus']): string {
		if (value === 'comply') return 'Patuh';
		if (value === 'not_comply') return 'Tidak patuh';
		return 'Belum dinilai';
	}

	function maxTtrSourceLabel(value: string | null): string {
		if (value === 'booking_date') return 'Waktu booking';
		if (value === 'guarantee_manja_flag') return 'Guarantee / flag';
		if (value === 'compliance_threshold') return 'Batas compliance';
		if (value === 'ticket_type_display') return 'Jenis ticket';
		if (value === 'customer_type_fallback') return 'Customer type';
		return '—';
	}

	function isPriorityTicket(ticket: TicketListItem): boolean {
		const normalizedType = (ticket.customerType ?? '').trim().toLowerCase().replaceAll('-', '_').replaceAll(' ', '_');
		return ticket.bookingAt !== null || normalizedType.includes('diamond') || normalizedType.includes('platinum');
	}

	async function logout(): Promise<void> {
		try {
			const csrfResponse = await fetch('/auth/csrf', { credentials: 'same-origin', cache: 'no-store' });
			if (!csrfResponse.ok) return;
			const csrfPayload = await csrfResponse.json() as { csrfToken?: unknown };
			if (typeof csrfPayload.csrfToken !== 'string') return;
			const response = await fetch('/auth/logout', {
				method: 'POST', credentials: 'same-origin', cache: 'no-store',
				headers: { 'x-csrf-token': csrfPayload.csrfToken }
			});
			if (response.ok) await goto('/');
		} catch {
			errorMessage = 'Sesi belum dapat ditutup. Periksa koneksi lalu coba lagi.';
		}
	}
</script>

<svelte:head>
	<title>Ticket Management · DOMPIS</title>
	<meta name="description" content="Pantau status dan prioritas ticket pada cakupan Anda." />
	<meta name="theme-color" content={theme === 'light' ? '#FFFFFF' : '#101220'} />
</svelte:head>

<a class="skip-link" href="#ticket-content">Lewati ke daftar ticket</a>

<div class="workspace">
	<aside class="sidebar" aria-label="Navigasi DOMPIS">
		<a class="brand" href="/ticket-management" aria-label="DOMPIS Ticket Management">
			<span class="brand-mark">D</span><span>DOMPIS</span>
		</a>
		<p class="sidebar-caption">RUANG OPERASIONAL</p>
		<nav class="main-navigation" aria-label="Menu utama">
			<a class="navigation-link active" href="/ticket-management" aria-current="page">
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5h16v13H4zM4 9.5h16M8 5.5v13" /></svg>
				<span>Ticket Management</span>
			</a>
			<div class="navigation-divider"></div>
			<p class="sidebar-caption secondary-caption">MENU LAINNYA</p>
			<span class="navigation-link unavailable"><span class="nav-dot"></span><span>Semesta</span><small>Segera</small></span>
			<span class="navigation-link unavailable"><span class="nav-dot"></span><span>Rekap Workorder</span><small>Segera</small></span>
			<span class="navigation-link unavailable"><span class="nav-dot"></span><span>Detail WO HI</span><small>Segera</small></span>
		</nav>
		<div class="sidebar-bottom">
			{#if canManageUsers}
				<a class="admin-link" href="/admin/users">User Management</a>
				<a class="admin-link" href="/admin/organization">Organisasi</a>
				<a class="admin-link" href="/admin/audit">Audit log</a>
			{/if}
			<div class="account-row">
				<span class="avatar" aria-hidden="true">{displayName.slice(0, 1).toUpperCase() || 'D'}</span>
				<span class="account-name">{displayName || 'Pengguna DOMPIS'}</span>
				<button class="icon-button logout-button" type="button" onclick={logout} aria-label="Keluar dari DOMPIS" title="Keluar">↗</button>
			</div>
		</div>
	</aside>

	<main id="ticket-content" class="main-content">
		<header class="topbar">
			<div class="breadcrumb"><span>Operasional</span><span aria-hidden="true">/</span><strong>Ticket Management</strong></div>
			<div class="topbar-actions">
				<span class="local-status"><span></span> Data lokal</span>
				<button class="theme-toggle" type="button" onclick={toggleTheme} aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}>
					{theme === 'dark' ? 'Terang' : 'Gelap'}
				</button>
			</div>
		</header>

		<section class="page-heading">
			<div>
				<p class="eyebrow">PEMANTAUAN TICKET</p>
				<h1>Ticket Management</h1>
				<p class="page-description">Pantau ticket aktif dan perubahan terbaru dalam cakupan Anda.</p>
			</div>
			<div class="page-summary">
				<strong>{tickets.length.toString().padStart(2, '0')}</strong>
				<span>baris pada halaman ini</span>
			</div>
		</section>

		<section class="filter-panel" aria-label="Filter ticket">
			<form class="filter-form" onsubmit={applyFilters}>
				<label class="search-field">
					<span>Cari incident atau service number</span>
					<div class="input-with-icon">
						<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.3"/><path d="m16 16 4.2 4.2"/></svg>
						<input bind:value={search} maxlength="160" placeholder="Contoh: INC12345678" autocomplete="off" />
					</div>
				</label>
				<label>
					<span>Tampilan</span>
					<select bind:value={population}>
						{#each populationOptions as option (option.value)}<option value={option.value}>{option.label}</option>{/each}
					</select>
				</label>
				<label>
					<span>Kelompok ticket</span>
					<select bind:value={bucket}>
						<option value="">Semua kelompok</option>
						{#each bucketOptions as option (option.value)}<option value={option.value}>{option.label}</option>{/each}
					</select>
				</label>
				<button class="primary-button" type="submit" disabled={loading}>Terapkan filter</button>
			</form>
			<details class="more-filters">
				<summary>Filter tambahan <span aria-hidden="true">＋</span></summary>
				<div class="more-filter-grid">
					<label><span>Status NOSSA</span><input bind:value={status} maxlength="64" placeholder="Contoh: BACKEND" /></label>
					<label><span>Jenis ticket 1</span><input bind:value={jenisTiket1} maxlength="50" placeholder="Cari jenis ticket" /></label>
					<label><span>Jenis ticket 2</span><input bind:value={jenisTiket2} maxlength="50" placeholder="Cari subjenis" /></label>
					<label><span>Flag klasifikasi</span><input bind:value={classificationFlag} maxlength="50" placeholder="Cari flag" /></label>
					<label><span>Unit penanggung jawab</span><input bind:value={ownerGroup} maxlength="100" placeholder="Cari unit" /></label>
					<label><span>Flag MANJA</span><input bind:value={flaggingManja} maxlength="20" placeholder="Nilai persis" /></label>
					<label><span>Flag DATIN</span><input bind:value={flaggingDatin} maxlength="20" placeholder="Nilai persis" /></label>
					<label><span>Kode Workzone</span><input bind:value={workzone} maxlength="100" placeholder="Kode persis, tanpa parent" /></label>
					<label><span>Area</span><select bind:value={selectedAreaId} onchange={() => void changeArea()}><option value="">Semua Area</option>{#each areaOptions as option (option.id)}<option value={option.id}>{option.code} · {option.name}</option>{/each}</select></label>
					<label><span>Region</span><select bind:value={selectedRegionId} disabled={!selectedAreaId} onchange={() => void changeRegion()}><option value="">Semua Region</option>{#each regionOptions as option (option.id)}<option value={option.id}>{option.code} · {option.name}</option>{/each}</select></label>
					<label><span>Branch</span><select bind:value={selectedBranchId} disabled={!selectedRegionId} onchange={() => void changeBranch()}><option value="">Semua Branch</option>{#each branchOptions as option (option.id)}<option value={option.id}>{option.code} · {option.name}</option>{/each}</select></label>
					<label><span>Service Area</span><select bind:value={selectedServiceAreaId} disabled={!selectedBranchId}><option value="">Semua Service Area</option>{#each serviceAreaOptions as option (option.id)}<option value={option.id}>{option.code} · {option.name}</option>{/each}</select></label>
					{#if scopeOptionsError}<p class="scope-options-error" role="status">{scopeOptionsError}</p>{/if}
					<button class="text-button" type="button" onclick={() => {
						search = ''; population = 'current'; bucket = ''; status = ''; jenisTiket1 = ''; jenisTiket2 = ''; classificationFlag = ''; ownerGroup = ''; flaggingManja = ''; flaggingDatin = ''; workzone = '';
						selectedAreaId = ''; selectedRegionId = ''; selectedBranchId = ''; selectedServiceAreaId = '';
						void applyFilters();
					}}>Hapus semua filter</button>
				</div>
			</details>
		</section>

		<div class="view-tabs" role="group" aria-label="Tampilan ticket cepat">
			{#each populationOptions.slice(0, 5) as option (option.value)}
				<button class:tab-active={population === option.value} type="button" onclick={() => { population = option.value; void applyFilters(); }} aria-pressed={population === option.value}>{option.label}</button>
			{/each}
		</div>

		<section class="overview-panel" aria-label="Ringkasan ticket sesuai cakupan dan filter aktif" aria-busy={overviewLoading}>
			{#if overviewError}
				<p class="overview-state" role="status">Ringkasan belum dapat dimuat.</p>
			{:else if ticketOverview}
				<div class="overview-topline">
					<div class="overview-total"><span>Total hasil filter</span><strong>{ticketOverview.total.toLocaleString('id-ID')}</strong></div>
					<div class="overview-lifecycle" aria-label="Ringkasan lifecycle">
						<span>Open <strong>{ticketOverview.lifecycle.open.toLocaleString('id-ID')}</strong></span>
						<span>Closed <strong>{ticketOverview.lifecycle.closed.toLocaleString('id-ID')}</strong></span>
						<span>Unknown <strong>{ticketOverview.lifecycle.unknown.toLocaleString('id-ID')}</strong></span>
					</div>
				</div>
				<div class="overview-buckets" role="group" aria-label="Jumlah ticket per kelompok">
					{#each bucketOptions as option (option.value)}
						<button type="button" class:overview-chip-active={bucket === option.value} aria-pressed={bucket === option.value} onclick={() => selectOverviewBucket(bucket === option.value ? '' : option.value)}>
							<span>{option.label}</span><strong>{ticketOverview.buckets[option.value].toLocaleString('id-ID')}</strong>
						</button>
					{/each}
				</div>
				<div class="overview-footnote">
					<span>B2C {ticketOverview.kpiSeg.b2c.toLocaleString('id-ID')} · B2B {ticketOverview.kpiSeg.b2b.toLocaleString('id-ID')} · Netral {ticketOverview.kpiSeg.netral.toLocaleString('id-ID')} · Unknown {ticketOverview.kpiSeg.unknown.toLocaleString('id-ID')}</span>
					<span>Flag overlay: MANJA {ticketOverview.flagOverlays.manja.toLocaleString('id-ID')} · DATIN {ticketOverview.flagOverlays.datin.toLocaleString('id-ID')}</span>
				</div>
			{:else}
				<p class="overview-state">Memuat ringkasan cakupan…</p>
			{/if}
			<div class="sync-health" aria-live="polite" aria-busy={syncHealthLoading}>
				{#if syncHealthError}
					<span role="status">Status sinkronisasi tidak tersedia.</span>
				{:else if syncHealth}
					<span>NOSSA: {syncStatusLabel(syncHealth.resources.nossa.status)} · {syncFreshnessLabel(syncHealth.resources.nossa.freshness)} · percobaan {formatDate(syncHealth.resources.nossa.startedAt)} · sukses {formatDate(syncHealth.resources.nossa.lastSuccessfulAt)}{#if syncHealth.resources.nossa.rejected !== null} · ditolak terakhir {syncHealth.resources.nossa.rejected.toLocaleString('id-ID')}{/if}</span>
					<span>NOSSA-closed: {syncStatusLabel(syncHealth.resources.nossa_closed.status)} · {syncFreshnessLabel(syncHealth.resources.nossa_closed.freshness)} · percobaan {formatDate(syncHealth.resources.nossa_closed.startedAt)} · sukses {formatDate(syncHealth.resources.nossa_closed.lastSuccessfulAt)}{#if syncHealth.resources.nossa_closed.rejected !== null} · ditolak terakhir {syncHealth.resources.nossa_closed.rejected.toLocaleString('id-ID')}{/if}</span>
					<span>{syncHealth.quarantinePending === null ? 'Hitungan quarantine hanya tersedia pada scope global.' : `Quarantine belum terselesaikan: ${syncHealth.quarantinePending.toLocaleString('id-ID')}`}</span>
				{:else}
					<span>Status sinkronisasi sedang dimuat.</span>
				{/if}
			</div>
		</section>

		{#if errorMessage}
			<section class="state-card error-state" role="alert">
				<span class="state-symbol" aria-hidden="true">!</span>
				<div><h2>Ticket belum tersedia</h2><p>{errorMessage}</p></div>
				<button class="secondary-button" type="button" onclick={() => void loadTickets(currentCursor)}>Coba lagi</button>
			</section>
		{:else if loading && tickets.length === 0}
			<section class="table-panel loading-panel" aria-label="Memuat ticket" aria-busy="true">
				<div class="loading-row"></div><div class="loading-row"></div><div class="loading-row"></div>
			</section>
		{:else if tickets.length === 0}
			<section class="state-card empty-state">
				<span class="empty-mark" aria-hidden="true">—</span>
				<div><h2>Belum ada ticket pada tampilan ini</h2><p>Ubah filter atau cari incident untuk memeriksa ticket lain dalam cakupan Anda.</p></div>
				<button class="text-button" type="button" onclick={() => { search = ''; population = 'current'; bucket = ''; status = ''; jenisTiket1 = ''; jenisTiket2 = ''; classificationFlag = ''; ownerGroup = ''; flaggingManja = ''; flaggingDatin = ''; workzone = ''; selectedAreaId = ''; selectedRegionId = ''; selectedBranchId = ''; selectedServiceAreaId = ''; void applyFilters(); }}>Reset filter</button>
			</section>
		{:else}
			<section class="table-panel" aria-label="Daftar ticket" aria-busy={loading}>
				<div class="table-scroll">
					<table>
						<thead><tr>
							<th scope="col">Incident</th><th scope="col">Status</th><th scope="col">Kelompok</th>
							<th scope="col">Jenis ticket</th><th scope="col">Workzone</th><th scope="col">Dilaporkan</th>
							<th scope="col">Max TTR</th><th scope="col">Countdown</th><th scope="col">Compliance</th><th scope="col">Usia</th>
						</tr></thead>
						<tbody>
							{#each tickets as ticket (ticket.incident)}
								<tr class:priority-row={isPriorityTicket(ticket)}>
									<td><button class="incident-link" type="button" onclick={() => void openTicket(ticket.incident)}>{ticket.incident}</button>{#if isPriorityTicket(ticket)}<span class="priority-tag">Prioritas</span>{/if}</td>
									<td><span class="status-pill" class:status-open={ticket.lifecycle === 'open'} class:status-closed={ticket.lifecycle === 'closed'} class:status-unknown={ticket.lifecycle === 'unknown'}><i></i>{ticket.status || lifecycleLabel(ticket.lifecycle)}</span></td>
									<td><span class={`bucket-mark bucket-${ticket.operationalBucket}`}></span>{bucketLabel(ticket.operationalBucket)}</td>
									<td><span>{ticket.jenisTiket1 ?? '—'}</span>{#if ticket.jenisTiket2}<small class="cell-subtitle">{ticket.jenisTiket2}</small>{/if}</td>
									<td><span>{ticket.workzone.code || '—'}</span><small class="cell-subtitle">{ticket.workzone.name}</small></td>
									<td>{formatDate(ticket.reportedAt)}</td>
									<td>{formatDate(ticket.displayedMaxTtrAt)}<small class="cell-subtitle">{maxTtrSourceLabel(ticket.displayedMaxTtrSource)}</small></td>
									<td><span class:warning-text={currentCountdownState(ticket) === 'near'} class:danger-text={currentCountdownState(ticket) === 'over'}>{countdownLabel(currentCountdownState(ticket))}</span>{#if ticket.priorityCountdownAt}<small class="cell-subtitle">{countdownRemainingLabel(ticket.priorityCountdownAt)}</small>{/if}</td>
									<td><span class:warning-text={ticket.ttrComplianceStatus === 'not_comply'}>{complianceLabel(ticket.ttrComplianceStatus)}</span>{#if ticket.manjaTtrComplianceStatus}<small class="cell-subtitle">MANJA: {manjaComplianceLabel(ticket.manjaTtrComplianceStatus)}</small>{/if}</td>
									<td class="age-cell">{formatAge(ticket.reportedAt)}{#if ticket.qualityFlags.length}<small class="cell-subtitle warning-text">Perlu pemeriksaan</small>{/if}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				<footer class="table-footer">
					<span>Menampilkan {tickets.length} ticket · 50 per halaman</span>
					<div class="pagination">
						<button class="secondary-button" type="button" onclick={() => void goToPreviousPage()} disabled={pageNumber === 1 || loading}>Sebelumnya</button>
						<span>Halaman {pageNumber}</span>
						<button class="secondary-button" type="button" onclick={() => void goToNextPage()} disabled={!nextCursor || loading}>Berikutnya</button>
					</div>
				</footer>
			</section>
		{/if}
		<p class="data-note"><span aria-hidden="true">ⓘ</span> Data berasal dari penyimpanan lokal. Halaman ini tidak memanggil NOSSA.</p>
	</main>
</div>

{#if loadingDetail || selectedTicket || detailError}
	<div class="drawer-backdrop" role="presentation" onclick={(event) => { if (event.target === event.currentTarget) closeTicket(); }}>
		<dialog open class="ticket-drawer" aria-modal="true" aria-labelledby="drawer-title">
			<header class="drawer-header"><div><p class="eyebrow">RINCIAN TICKET</p><h2 id="drawer-title">{selectedTicket?.incident ?? 'Ticket'}</h2></div><button class="icon-button" type="button" onclick={closeTicket} aria-label="Tutup rincian">×</button></header>
			{#if loadingDetail}<div class="drawer-loading" aria-live="polite">Memuat rincian ticket…</div>
			{:else if detailError}<p class="drawer-error" role="alert">{detailError}</p>
			{:else if selectedTicket}
				<div class="drawer-status"><span class="status-pill" class:status-open={selectedTicket.lifecycle === 'open'} class:status-closed={selectedTicket.lifecycle === 'closed'} class:status-unknown={selectedTicket.lifecycle === 'unknown'}><i></i>{selectedTicket.status}</span><span>{lifecycleLabel(selectedTicket.lifecycle)}</span></div>
				{#if selectedTicket.qualityFlags.length}<div class="quality-notice"><strong>Perlu pemeriksaan data</strong><ul>{#each selectedTicket.qualityFlags as qualityFlag (qualityFlag)}<li>{qualityFlag.replaceAll('_', ' ')}</li>{/each}</ul></div>{/if}
				<section class="detail-section"><h3>Ringkasan operasional</h3><dl>
					<div><dt>Kelompok ticket</dt><dd>{bucketLabel(selectedTicket.operationalBucket)}</dd></div>
					<div><dt>Jenis ticket 1</dt><dd>{selectedTicket.jenisTiket1 ?? '—'}</dd></div>
					<div><dt>Jenis ticket 2</dt><dd>{selectedTicket.jenisTiket2 ?? '—'}</dd></div>
					<div><dt>Customer type</dt><dd>{selectedTicket.customerType ?? '—'}</dd></div>
					<div><dt>Flag klasifikasi</dt><dd>{selectedTicket.classificationFlag ?? '—'}</dd></div>
					<div><dt>Workzone</dt><dd>{selectedTicket.workzone.code} · {selectedTicket.workzone.name}</dd></div>
					<div><dt>Wilayah</dt><dd>{selectedTicket.workzone.area} / {selectedTicket.workzone.region} / {selectedTicket.workzone.branch} / {selectedTicket.workzone.serviceArea}</dd></div>
				</dl></section>
				<section class="detail-section"><h3>Waktu ticket</h3><dl>
					<div><dt>Tanggal laporan</dt><dd>{formatDate(selectedTicket.reportedAt)}</dd></div>
					<div><dt>Terakhir update status</dt><dd>{formatDate(selectedTicket.statusAt)}</dd></div>
					<div><dt>Booking</dt><dd>{formatDate(selectedTicket.bookingAt)}</dd></div>
					<div><dt>Resolve</dt><dd>{formatDate(selectedTicket.resolvedAt)}</dd></div>
					<div><dt>Ditutup</dt><dd>{formatDate(selectedTicket.closedAt)}</dd></div>
					<div><dt>Pembaruan sumber</dt><dd>{formatDate(selectedTicket.sourceUpdatedAt)}</dd></div>
				</dl></section>
				<section class="detail-section"><h3>Kecepatan penanganan</h3><dl>
					<div><dt>Usia ticket</dt><dd>{formatAge(selectedTicket.reportedAt)}</dd></div>
					<div><dt>Max TTR</dt><dd>{formatDate(selectedTicket.displayedMaxTtrAt)} · {maxTtrSourceLabel(selectedTicket.displayedMaxTtrSource)}</dd></div>
					<div><dt>Countdown</dt><dd>{countdownLabel(currentCountdownState(selectedTicket))} · {countdownRemainingLabel(selectedTicket.priorityCountdownAt)} · {formatDate(selectedTicket.priorityCountdownAt)}</dd></div>
					<div><dt>Compliance SLA</dt><dd>{complianceLabel(selectedTicket.ttrComplianceStatus)}</dd></div>
					<div><dt>Compliance MANJA</dt><dd>{manjaComplianceLabel(selectedTicket.manjaTtrComplianceStatus)}</dd></div>
				</dl></section>
				<p class="drawer-footnote">Rincian ini hanya memuat field operasional yang diizinkan. Kontak pelanggan dan arsip historis tidak ditampilkan.</p>
			{/if}
		</dialog>
	</div>
{/if}

<style>
	:global(:root) {
		--canvas: #101220; --surface: #181a29; --raised: #2a2f45; --text: #ffffff;
		--muted: #c5cad3; --primary: #ad0e27; --primary-deep: #750a1c;
		--line: rgba(197, 202, 211, .15); --surface-soft: rgba(42, 47, 69, .56);
		--status-open: #71bd91; --status-unknown: #e5b55c; --warning: #e5b55c; --accent-text: #ee7385; --danger-text: #f17d8e;
		color-scheme: dark;
	}
	:global(:root[data-theme='light']) {
		--canvas: #ffffff; --surface: #f4f5f7; --raised: #2a2f45; --text: #101220;
		--muted: #2a2f45; --primary: #750a1c; --primary-deep: #ad0e27;
		--line: rgba(42, 47, 69, .18); --surface-soft: #c5cad3;
		--status-open: #24663f; --status-unknown: #805100; --warning: #805100; --accent-text: #750a1c; --danger-text: #750a1c;
		color-scheme: light;
	}
	:global(*) { box-sizing: border-box; }
	:global(html) { min-width: 320px; background: var(--canvas); }
	:global(body) { margin: 0; background: var(--canvas); color: var(--text); font: 14px/1.45 Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; -webkit-font-smoothing: antialiased; }
	:global(button), :global(input), :global(select) { font: inherit; }
	:global(button:focus-visible), :global(a:focus-visible), :global(input:focus-visible), :global(select:focus-visible), :global(summary:focus-visible) { outline: 2px solid var(--primary); outline-offset: 2px; }
	.skip-link { position: fixed; z-index: 20; top: 12px; left: 12px; transform: translateY(-150%); padding: 10px 14px; color: #fff; background: var(--primary-deep); border-radius: 6px; }
	.skip-link:focus { transform: translateY(0); }
	.workspace { min-height: 100vh; display: grid; grid-template-columns: 232px minmax(0, 1fr); background: var(--canvas); }
	.sidebar { position: sticky; top: 0; height: 100vh; display: flex; flex-direction: column; padding: 22px 14px 14px; background: var(--surface); border-right: 1px solid var(--line); }
	.brand { display: flex; align-items: center; gap: 10px; padding: 3px 8px 24px; color: var(--text); font-size: 14px; font-weight: 760; letter-spacing: .09em; text-decoration: none; }
	.brand-mark { display: grid; width: 30px; height: 30px; place-items: center; border-radius: 7px; background: var(--primary); color: #fff; font-weight: 700; }
	.sidebar-caption { margin: 0 8px 9px; color: var(--muted); font-size: 10px; font-weight: 750; letter-spacing: .1em; }
	.main-navigation { display: grid; gap: 3px; }
	.navigation-link { min-height: 42px; display: flex; align-items: center; gap: 11px; padding: 0 10px; border-radius: 7px; color: var(--muted); text-decoration: none; }
	.navigation-link svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.6; }
	.navigation-link.active { background: rgba(173, 14, 39, .18); color: var(--text); box-shadow: inset 2px 0 var(--primary); }
	.navigation-link.active svg { color: #e75d70; }
	.navigation-divider { height: 1px; margin: 12px 5px; background: var(--line); }
	.secondary-caption { margin-top: 0; }
	.navigation-link.unavailable { cursor: default; opacity: .58; font-size: 13px; }
	.navigation-link small { margin-left: auto; font-size: 10px; color: var(--muted); }
	.nav-dot { width: 6px; height: 6px; border-radius: 50%; border: 1px solid currentColor; }
	.sidebar-bottom { display: grid; gap: 4px; margin-top: auto; }
	.admin-link { padding: 7px 10px; color: var(--muted); font-size: 12px; text-decoration: none; border-radius: 5px; }
	.admin-link:hover { background: var(--surface-soft); color: var(--text); }
	.account-row { display: flex; align-items: center; gap: 9px; margin-top: 10px; padding: 11px 7px 4px; border-top: 1px solid var(--line); }
	.avatar { display: grid; width: 30px; height: 30px; place-items: center; border: 1px solid var(--line); border-radius: 50%; color: var(--text); font-size: 12px; font-weight: 700; }
	.account-name { min-width: 0; overflow: hidden; color: var(--text); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
	.icon-button { width: 36px; height: 36px; display: grid; place-items: center; border: 1px solid var(--line); border-radius: 7px; background: transparent; color: var(--text); cursor: pointer; font-size: 21px; }
	.logout-button { width: 28px; height: 28px; margin-left: auto; color: var(--muted); font-size: 14px; }
	.main-content { min-width: 0; padding: 0 28px 28px; }
	.topbar { height: 58px; display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid var(--line); }
	.breadcrumb { display: flex; align-items: center; gap: 10px; color: var(--muted); font-size: 12px; }
	.breadcrumb strong { color: var(--text); font-weight: 600; }
	.topbar-actions { display: flex; align-items: center; gap: 17px; }
	.local-status { display: inline-flex; align-items: center; gap: 7px; color: var(--muted); font-size: 11px; }
	.local-status span { width: 7px; height: 7px; border-radius: 50%; background: #629779; }
	.theme-toggle { min-height: 34px; padding: 0 12px; border: 1px solid var(--line); border-radius: 6px; background: transparent; color: var(--text); cursor: pointer; font-size: 12px; }
	.page-heading { display: flex; align-items: end; justify-content: space-between; gap: 20px; padding: 29px 0 22px; }
	.eyebrow { margin: 0 0 7px; color: var(--muted); font-size: 10px; font-weight: 740; letter-spacing: .11em; }
	h1 { margin: 0; font-size: clamp(24px, 2.4vw, 30px); font-weight: 620; letter-spacing: -.035em; }
	.page-description { margin: 7px 0 0; color: var(--muted); font-size: 13px; }
	.page-summary { display: grid; gap: 2px; text-align: right; }
	.page-summary strong { font-size: 22px; font-variant-numeric: tabular-nums; font-weight: 620; }
	.page-summary span { color: var(--muted); font-size: 11px; }
	.filter-panel, .table-panel, .state-card { border: 1px solid var(--line); border-radius: 9px; background: var(--surface); }
	.filter-panel { padding: 14px; }
	.filter-form { display: grid; grid-template-columns: minmax(250px, 1.6fr) minmax(165px, .85fr) minmax(170px, .9fr) auto; align-items: end; gap: 11px; }
	.filter-form label, .more-filter-grid label { min-width: 0; display: grid; gap: 6px; }
	.filter-form label > span, .more-filter-grid label > span { color: var(--muted); font-size: 11px; }
	input, select { width: 100%; min-height: 40px; padding: 0 11px; border: 1px solid var(--line); border-radius: 6px; outline: none; background: var(--canvas); color: var(--text); }
	input::placeholder { color: var(--muted); opacity: .72; }
	.input-with-icon { position: relative; }
	.input-with-icon svg { position: absolute; top: 11px; left: 11px; width: 18px; height: 18px; fill: none; stroke: var(--muted); stroke-width: 1.7; }
	.input-with-icon input { padding-left: 37px; }
	.primary-button, .secondary-button { min-height: 40px; padding: 0 14px; border-radius: 6px; cursor: pointer; font-size: 12px; font-weight: 650; }
	.primary-button { border: 1px solid var(--primary); background: var(--primary); color: #fff; }
	.primary-button:hover:not(:disabled) { background: var(--primary-deep); border-color: var(--primary-deep); }
	.primary-button:disabled, .secondary-button:disabled { cursor: not-allowed; opacity: .55; }
	.secondary-button { border: 1px solid var(--line); background: transparent; color: var(--text); }
	.secondary-button:hover:not(:disabled) { background: var(--surface-soft); }
	.more-filters { margin-top: 12px; border-top: 1px solid var(--line); }
	.more-filters summary { width: fit-content; display: flex; align-items: center; gap: 8px; padding: 12px 1px 0; color: var(--muted); cursor: pointer; font-size: 11px; }
	.more-filters summary span { font-size: 14px; }
	.more-filter-grid { display: grid; grid-template-columns: repeat(5, minmax(130px, 1fr)) auto; align-items: end; gap: 10px; padding-top: 12px; }
	.text-button { min-height: 36px; padding: 0 5px; border: 0; background: transparent; color: var(--primary); cursor: pointer; font-size: 11px; font-weight: 650; white-space: nowrap; }
	.text-button:hover { text-decoration: underline; }
	.view-tabs { display: flex; gap: 3px; overflow-x: auto; margin: 16px 0 11px; padding-bottom: 1px; border-bottom: 1px solid var(--line); }
	.view-tabs button { min-height: 37px; padding: 0 12px; border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--muted); cursor: pointer; font-size: 11px; white-space: nowrap; }
	.view-tabs button:hover { color: var(--text); }
	.view-tabs button.tab-active { border-bottom-color: var(--primary); color: var(--text); }
	.overview-panel { margin-bottom: 13px; padding: 13px 14px 11px; border: 1px solid var(--line); border-radius: 9px; background: var(--surface); }
	.overview-topline { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
	.overview-total, .overview-lifecycle { display: flex; align-items: baseline; gap: 11px; }
	.overview-total > span, .overview-lifecycle, .overview-footnote, .overview-state { color: var(--muted); font-size: 11px; }
	.overview-total strong { color: var(--text); font-size: 22px; font-variant-numeric: tabular-nums; }
	.overview-lifecycle span { white-space: nowrap; }
	.overview-lifecycle strong { color: var(--text); font-variant-numeric: tabular-nums; }
	.overview-buckets { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 11px; }
	.overview-buckets button { min-height: 34px; display: inline-flex; align-items: center; gap: 10px; padding: 0 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--canvas); color: var(--muted); cursor: pointer; font-size: 11px; }
	.overview-buckets button:hover, .overview-buckets button.overview-chip-active { border-color: var(--primary); color: var(--text); }
	.overview-buckets strong { color: var(--text); font-variant-numeric: tabular-nums; }
	.overview-footnote { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 4px 14px; margin-top: 9px; font-size: 10px; }
	.overview-state { margin: 0; }
	.sync-health { display: flex; flex-wrap: wrap; gap: 5px 16px; margin-top: 9px; padding-top: 8px; border-top: 1px solid var(--line); color: var(--muted); font-size: 10px; }
	.sync-health span { font-variant-numeric: tabular-nums; }
	.table-panel { overflow: hidden; }
	.table-scroll { width: 100%; overflow-x: auto; }
	table { width: 100%; min-width: 920px; border-collapse: collapse; text-align: left; }
	thead { position: sticky; top: 0; z-index: 1; background: var(--surface); }
	th { height: 42px; padding: 0 13px; border-bottom: 1px solid var(--line); color: var(--muted); font-size: 10px; font-weight: 700; white-space: nowrap; }
	td { max-width: 260px; height: 54px; padding: 7px 13px; border-bottom: 1px solid var(--line); color: var(--text); font-size: 11px; vertical-align: middle; }
	tbody tr:last-child td { border-bottom: 0; }
	tbody tr:hover { background: var(--surface-soft); }
	tbody tr.priority-row td:first-child { box-shadow: inset 2px 0 rgba(173, 14, 39, .8); }
	.incident-link { padding: 0; border: 0; background: transparent; color: var(--text); cursor: pointer; font-size: 12px; font-weight: 720; font-variant-numeric: tabular-nums; }
	.incident-link:hover { color: var(--accent-text); text-decoration: underline; }
	.priority-tag { display: block; width: fit-content; margin-top: 2px; color: #e96c7d; font-size: 9px; }
	.status-pill { width: fit-content; display: inline-flex; align-items: center; gap: 6px; padding: 4px 7px; border: 1px solid var(--line); border-radius: 999px; font-size: 10px; white-space: nowrap; }
	.status-pill i { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
	.status-open { color: var(--status-open); }
	.status-closed { color: var(--muted); }
	.status-unknown { color: var(--status-unknown); }
	.bucket-mark { display: inline-block; width: 6px; height: 6px; margin: 0 7px 1px 0; border-radius: 2px; background: #7381a5; }
	.bucket-kpi_customer { background: #6fb88a; }.bucket-kpi_proactive { background: #71a7d4; }.bucket-non_kpi_unspec { background: #c79c55; }.bucket-non_technical { background: #a28acb; }.bucket-sqm_update { background: #d1768a; }.bucket-obsolete { background: #858b9d; }.bucket-unknown { background: #e5b55c; }
	.cell-subtitle { display: block; margin-top: 2px; color: var(--muted); font-size: 10px; }
	.warning-text { color: var(--warning); }
	.danger-text { color: var(--danger-text); }
	.age-cell { font-variant-numeric: tabular-nums; white-space: nowrap; }
	.table-footer { min-height: 55px; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 13px; border-top: 1px solid var(--line); color: var(--muted); font-size: 10px; }
	.pagination { display: flex; align-items: center; gap: 9px; }
	.pagination .secondary-button { min-height: 32px; padding: 0 10px; font-size: 10px; }
	.pagination span { min-width: 68px; text-align: center; font-variant-numeric: tabular-nums; }
	.state-card { min-height: 112px; display: flex; align-items: center; gap: 14px; padding: 20px; }
	.state-card > div { flex: 1; }
	.state-card h2 { margin: 0; font-size: 15px; font-weight: 640; }
	.state-card p { margin: 5px 0 0; color: var(--muted); font-size: 12px; }
	.state-symbol, .empty-mark { width: 34px; height: 34px; display: grid; flex: 0 0 auto; place-items: center; border: 1px solid var(--line); border-radius: 50%; color: var(--muted); font-weight: 700; }
	.error-state .state-symbol { border-color: rgba(173, 14, 39, .5); color: #e96c7d; }
	.loading-panel { display: grid; gap: 1px; padding: 14px; }
	.loading-row { height: 44px; border-radius: 4px; background: linear-gradient(90deg, var(--surface-soft), var(--surface), var(--surface-soft)); background-size: 200% 100%; animation: shimmer 1.4s ease-in-out infinite; }
	@keyframes shimmer { to { background-position: -200% 0; } }
	.data-note { display: flex; align-items: center; gap: 7px; margin: 12px 2px; color: var(--muted); font-size: 10px; }
	.drawer-backdrop { position: fixed; z-index: 10; inset: 0; display: flex; justify-content: end; background: rgba(6, 7, 13, .62); }
	.ticket-drawer { position: fixed; z-index: 11; inset: 0 0 0 auto; width: min(520px, 100%); max-width: none; max-height: none; height: 100%; margin: 0; overflow-y: auto; padding: 20px 22px 28px; border: 0; border-left: 1px solid var(--line); background: var(--canvas); color: var(--text); box-shadow: -18px 0 54px rgba(0, 0, 0, .25); }
	.drawer-header { display: flex; align-items: center; justify-content: space-between; padding-bottom: 17px; border-bottom: 1px solid var(--line); }
	.drawer-header h2 { margin: 0; font-size: 21px; font-weight: 660; letter-spacing: -.02em; }
	.drawer-status { display: flex; align-items: center; gap: 10px; margin: 17px 0; color: var(--muted); font-size: 11px; }
	.detail-section { padding: 15px 0; border-top: 1px solid var(--line); }
	.detail-section h3 { margin: 0 0 10px; font-size: 12px; font-weight: 700; }
	dl { display: grid; gap: 0; margin: 0; }
	dl > div { display: grid; grid-template-columns: minmax(130px, .8fr) minmax(0, 1.2fr); gap: 12px; padding: 7px 0; }
	dt { color: var(--muted); font-size: 11px; }
	dd { margin: 0; overflow-wrap: anywhere; color: var(--text); font-size: 11px; text-align: right; }
	.quality-notice { margin-bottom: 14px; padding: 11px 12px; border: 1px solid rgba(229, 181, 92, .35); border-radius: 7px; color: var(--warning); font-size: 11px; }
	.quality-notice ul { margin: 5px 0 0; padding-left: 17px; }
	.drawer-footnote, .drawer-loading, .drawer-error { margin: 12px 0; color: var(--muted); font-size: 11px; }
	.drawer-error { color: var(--danger-text); }
	@media (max-width: 1100px) { .workspace { grid-template-columns: 200px minmax(0, 1fr); }.main-content { padding: 0 18px 22px; }.filter-form { grid-template-columns: minmax(220px, 1.4fr) minmax(150px, .9fr) minmax(150px, .9fr); }.filter-form .primary-button { grid-column: 3; }.more-filter-grid { grid-template-columns: repeat(3, minmax(130px, 1fr)); } }
	@media (max-width: 760px) { .workspace { display: block; }.sidebar { position: relative; width: 100%; height: auto; padding: 10px 12px; border-right: 0; border-bottom: 1px solid var(--line); }.brand { padding: 0 2px; }.sidebar-caption, .secondary-caption, .navigation-divider, .navigation-link.unavailable, .sidebar-bottom .admin-link, .account-name { display: none; }.main-navigation { display: flex; margin-top: 9px; overflow-x: auto; }.navigation-link { min-height: 36px; white-space: nowrap; }.navigation-link.active { box-shadow: inset 0 -2px var(--primary); }.sidebar-bottom { position: absolute; top: 10px; right: 10px; margin: 0; }.account-row { margin: 0; padding: 0; border: 0; }.avatar { width: 29px; height: 29px; }.logout-button { display: none; }.main-content { padding: 0 12px 22px; }.topbar { height: 48px; }.local-status { display: none; }.page-heading { padding: 22px 0 16px; }.page-summary { display: none; }.filter-form { grid-template-columns: 1fr 1fr; }.filter-form .search-field { grid-column: 1 / -1; }.filter-form .primary-button { grid-column: 1 / -1; }.more-filter-grid { grid-template-columns: 1fr 1fr; }.view-tabs { margin-top: 12px; }.overview-topline { align-items: flex-start; flex-direction: column; gap: 4px; }.overview-lifecycle { width: 100%; justify-content: space-between; }.overview-footnote, .sync-health { display: grid; }.table-footer { align-items: flex-start; flex-direction: column; }.pagination { width: 100%; justify-content: space-between; }.state-card { align-items: flex-start; flex-wrap: wrap; }.state-card > div { min-width: calc(100% - 52px); }.state-card .secondary-button { margin-left: 48px; }.ticket-drawer { padding: 15px 16px 22px; } }
	@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; scroll-behavior: auto !important; } }
</style>
