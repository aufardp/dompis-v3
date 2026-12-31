<script lang="ts">
	import { jakartaDayNumber } from '#lib/jakarta-day.js';
	import { goto } from '$app/navigation';
	import { gamasTicketTypes, isGamasTicketType, ticketComplianceLabels, type TicketComplianceLabel, SQM_UPDATE_NOTE_MAX_LENGTH, SQM_UPDATE_NOTE_MIN_LENGTH, SQM_UPDATE_REASON_OPTIONS, type SqmUpdateReasonCode } from '@dompis/contracts';
	import { onMount, tick } from 'svelte';
	import type { TicketServiceHistoryDays, TselCnopEligibility } from '@dompis/contracts';
	import { ticketManagementBuckets, type TicketBucket } from '#lib/ticket-management-buckets.js';
	import { ticketComplianceLabel } from './ticket-compliance-label';
	import TicketPriorityQueue from './TicketPriorityQueue.svelte';
	import TicketServiceHistory from './TicketServiceHistory.svelte';
	import { formatTicketAge } from './ticket-age';
	import { ticketWorkzoneServiceAreaLabel } from './ticket-workzone-label';
	import {
		applyTicketManagementView,
		readTicketManagementView,
		ticketManagementTabCount,
		type TicketManagementView
	} from './ticket-management-view';

	let { routeBucket = '', priorityView = false }: { routeBucket?: TicketBucket | ''; priorityView?: boolean } = $props();

	type TicketPopulation = 'open' | 'closed_today';
	type TicketKpiSegmentFilter = 'b2c' | 'b2b' | '';
	type TicketListItem = {
		incident: string;
		serviceNo: string | null;
		status: string;
		lifecycle: string;
		reportedAt: string | null;
		resolvedAt: string | null;
		statusAt: string | null;
		bookingAt: string | null;
		operationalBucket: string;
		jenisTiket1: string | null;
		jenisTiket2: string | null;
		hasGamasRelation?: boolean;
		customerType: string | null;
		classificationFlag: string | null;
		assignTo: string | null;
		technicianName: string | null;
		lastUpdatedWorkLog?: string | null;
		displayedMaxTtrAt: string | null;
		displayedMaxTtrSource: string | null;
		priorityCountdownAt: string | null;
		priorityCountdownState?: CountdownState;
		priorityCountdownNearThresholdMilliseconds: number | null;
		compliance: TicketComplianceLabel;
		ttrComplianceStatus: 'comply' | 'not_comply' | null;
		manjaTtrComplianceStatus: 'comply' | 'not_comply' | null;
		qualityFlags: string[];
		workzone: { code: string; name: string; serviceArea: string; branch: string; region: string; area: string };
	};
	type TicketDetail = TicketListItem & {
		serviceHistoryEnabled?: boolean;
		summary: string | null;
		sourceTicket: string | null;
		serviceId: string | null;
		serviceType: string | null;
		customerSegment: string | null;
		ownerGroup: string | null;
		realm: string | null;
		gamasIncident: string | null;
		actualSolution: string | null;
		incidentDomain?: string | null;
		cnopEligibility?: TselCnopEligibility | null;
		symptom: string | null;
		classificationId: string | null;
		assignTo: string | null;
		technicianName: string | null;
		lastWorkLogAt: string | null;
		sourceInsertedAt: string | null;
		displayDetails: {
			incidentDomain: string | null; deviceName: string | null; rkInformation: string | null; tknode: string | null;
			impactedSite: string | null; tscResult: string | null; tscResultCategory: string | null; sccResult: string | null;
			rca: string | null; rootCause: string | null; ctsCause: string | null; ctsResolution: string | null;
			solutionDescription: string | null; mycxResult: string | null; serviceCategory: string | null;
			serviceImpactGamas: string | null; workingHour: string | null; slgNcx: string | null; datek: string | null;
			dcType: string | null; oltHostname: string | null; gaul: string | null;
		} | null;
		sourceUpdatedAt: string | null;
		resolvedAt: string | null;
		closedAt: string | null;
		lastUpdatedWorkLog: string | null;
		hasGamasRelation: boolean;
	};
	type CountdownState = 'safe' | 'near' | 'over' | null;
	type TicketListResponse = { items: TicketListItem[]; nextCursor: string | null };
	type TicketOverview = {
		total: number;
		lifecycle: { open: number; closed: number; unknown: number };
		buckets: Record<TicketBucket, number>;
		kpiSeg: { b2c: number; b2b: number; netral: number; unknown: number };
		needsValidation: number;
		flagOverlays: { manja: number; datin: number };
		asOf: string;
	};
	type SyncResourceHealth = {
		status: 'running' | 'succeeded' | 'partial' | 'failed' | 'unknown' | 'never';
		freshness?: 'fresh' | 'stale' | 'unknown';
		finishedAt: string | null;
		lastSuccessfulAt: string | null;
	};
	type TicketSyncHealth = {
		resources: { nossa: SyncResourceHealth; nossa_closed: SyncResourceHealth };
		priorityQueueEnabled?: boolean;
	};
	type SessionResponse = { displayName?: unknown; globalScope?: unknown; permissions?: unknown };
	type SqmUpdateDialog = { incident: string; action: 'mark' | 'clear' };
	type ScopeLevel = 'area' | 'region' | 'branch' | 'service_area';
	type ScopeOption = { id: string; code: string; name: string; grantable?: boolean };

	const bucketOptions = ticketManagementBuckets;
	const kpiSegmentOptions: ReadonlyArray<{ value: TicketKpiSegmentFilter; label: string }> = [
		{ value: '', label: 'Semua (open)' },
		{ value: 'b2c', label: 'B2C' },
		{ value: 'b2b', label: 'B2B' }
	];
	const pagePath = $derived(routeBucket ? `/ticket-management/${routeBucket}` : '/ticket-management');
	const pageTitle = $derived(priorityView ? 'Perlu Ditangani' : routeBucket ? bucketLabel(routeBucket) : 'Ticket Management');
	const pageSize = 50;

	let search = $state('');
	let population = $state<TicketPopulation>('open');
	let kpiSeg = $state<TicketKpiSegmentFilter>('');
	let validationOnly = $state(false);
	let closeOnly = $state(false);
	let bucket = $state<TicketBucket | ''>('');
	let status = $state('');
	let statusOptions = $state<string[]>([]);
	let jenisTiket1 = $state('');
	let jenisTiket2 = $state('');
	let jenisTiket1Options = $state<string[]>([]);
	let jenisTiket2Options = $state<string[]>([]);
	const subtypeOptions: readonly string[] = $derived(routeBucket === 'gamas' || bucket === 'gamas' ? gamasTicketTypes : jenisTiket2Options);
	let reportedDateFrom = $state('');
	let reportedDateTo = $state('');
	let statusDateFrom = $state('');
	let statusDateTo = $state('');
	let hasBookingDate = $state(false);
	let compliance = $state<TicketComplianceLabel | ''>('');
	let filterNotice = $state('');
	let ticketTypeOptionsError = $state(false);
	let ticketTypeOptionsRequested = false;
	let ownerGroup = $state('');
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
	let openTabOverview = $state<TicketOverview | null>(null);
	let closeTabCount = $state<number | null>(null);
	let tabOverview = $derived(closeOnly ? openTabOverview : ticketOverview);
	let displayedOverviewTotal = $derived(ticketOverview
		? validationOnly ? ticketOverview.needsValidation
			: kpiSeg === 'b2c' ? ticketOverview.kpiSeg.b2c
			: kpiSeg === 'b2b' ? ticketOverview.kpiSeg.b2b
				: ticketOverview.total
		: null);
	let overviewLoading = $state(false);
	let overviewError = $state(false);
	let overviewRequest = 0;
	let syncHealth = $state<TicketSyncHealth | null>(null);
	let syncHealthError = $state(false);
	let syncHealthLoading = $state(false);
	let syncHealthRequest = 0;
	let selectedTicket = $state<TicketDetail | null>(null);
	let activeDetailTab = $state<'overview' | 'customer' | 'technical' | 'sla' | 'tracking' | 'service-history'>('overview');
	let serviceHistoryDays = $state<TicketServiceHistoryDays>(30);
	let serviceHistoryReturn = $state<{ incident: string; days: TicketServiceHistoryDays } | null>(null);
	let serviceHistoryTab = $state<HTMLButtonElement>();
	let nextCursor = $state<string | null>(null);
	let currentCursor = $state<string | undefined>(undefined);
	let previousCursors = $state<Array<string | undefined>>([]);
	let loading = $state(true);
	let loadingDetail = $state(false);
	let errorMessage = $state('');
	let paginationNotice = $state('');
	let detailError = $state('');
	let canManageUsers = $state(false);
	let canManageSqmUpdate = $state(false);
	let sqmUpdateDialog = $state<SqmUpdateDialog | null>(null);
	let sqmUpdateReasonCode = $state<SqmUpdateReasonCode | null>(null);
	let sqmUpdateReason = $state('');
	let sqmUpdateError = $state('');
	let sqmUpdateSaving = $state(false);
	let theme = $state<'light' | 'dark'>('dark');
	let pageNumber = $state(1);
	let currentTimeMilliseconds = $state(Date.now());
	let ticketRevisionSource: EventSource | undefined;
	let syncHealthRefreshInterval: number | undefined;
	let pageMounted = false;
	let revisionRefreshInProgress = false;
	let revisionRefreshPending = false;
	let ticketDetailRequest = 0;
	let ticketListRequest = 0;
	let priorityRevision = $state(-1);
	let priorityOpener: HTMLButtonElement | null = null;
	let drawerCloseButton = $state<HTMLButtonElement>();

	onMount(() => {
		pageMounted = true;
		const countdownRefreshInterval = window.setInterval(() => {
			const now = Date.now();
			const dayChanged = jakartaDayNumber(currentTimeMilliseconds) !== jakartaDayNumber(now);
			currentTimeMilliseconds = now;
			if (dayChanged && ticketRevisionSource) void refreshForTicketRevision();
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
			canManageUsers = permissions.includes('users.manage') && session.globalScope === true;
			canManageSqmUpdate = permissions.includes('tickets.sqm_update');
			readFiltersFromUrl();
			const detailIncident = new URLSearchParams(window.location.search).get('detail');
			if (detailIncident && /^[A-Z0-9_-]{1,100}$/.test(detailIncident)) void openTicket(detailIncident);
			if (!priorityView) {
				await loadSelectedScopeOptions();
				await loadTickets(undefined);
			}
			await loadTicketSyncHealth();
			syncHealthRefreshInterval = window.setInterval(() => void loadTicketSyncHealth(), 30_000);
			connectTicketRevisionFeed();
		} catch {
			errorMessage = 'Layanan ticket belum dapat dijangkau. Periksa API dan database lokal.';
		} finally {
			loading = false;
		}
	}

	function openSqmUpdateDialog(ticket: TicketListItem): void {
		const action = ticket.operationalBucket === 'sqm_update' ? 'clear' : 'mark';
		sqmUpdateDialog = { incident: ticket.incident, action };
		sqmUpdateReasonCode = null;
		sqmUpdateReason = '';
		sqmUpdateError = '';
	}

	async function saveSqmUpdate(): Promise<void> {
		if (!sqmUpdateDialog || sqmUpdateSaving) return;
		const dialog = sqmUpdateDialog;
		const reasonCode = dialog.action === 'clear' ? null : sqmUpdateReasonCode;
		const note = dialog.action === 'clear' ? null : sqmUpdateReason.trim();
		if (dialog.action === 'mark' && (!reasonCode || !note || note.length < SQM_UPDATE_NOTE_MIN_LENGTH || note.length > SQM_UPDATE_NOTE_MAX_LENGTH)) {
			sqmUpdateError = `Pilih alasan dan isi penjabaran ${SQM_UPDATE_NOTE_MIN_LENGTH}–${SQM_UPDATE_NOTE_MAX_LENGTH} karakter.`;
			return;
		}
		sqmUpdateSaving = true;
		sqmUpdateError = '';
		try {
			const csrfResponse = await fetch('/auth/csrf', { credentials: 'same-origin', cache: 'no-store' });
			if (!csrfResponse.ok) throw new Error('csrf');
			const csrfPayload = await csrfResponse.json() as { csrfToken?: unknown };
			if (typeof csrfPayload.csrfToken !== 'string') throw new Error('csrf');
			const response = await fetch(`/api/tickets/${encodeURIComponent(dialog.incident)}/sqm-update`, {
				method: 'PATCH', credentials: 'same-origin', cache: 'no-store',
				headers: { 'content-type': 'application/json', 'x-csrf-token': csrfPayload.csrfToken },
				body: JSON.stringify({ reasonCode, note })
			});
			if (!response.ok) {
				const errorPayload = await response.json().catch(() => null) as { error?: unknown } | null;
				if (errorPayload?.error === 'ticket_not_open') throw new Error('Tiket sudah tidak open. Muat ulang daftar tiket.');
				if (errorPayload?.error === 'ticket_not_sqm_update_eligible') throw new Error('Tiket ini sudah tidak memenuhi syarat untuk SQM Update.');
				throw new Error('Perubahan SQM Update gagal disimpan.');
			}
			const incident = dialog.incident;
			sqmUpdateDialog = null;
			await loadTickets(currentCursor);
			if (selectedTicket?.incident === incident) await openTicket(incident);
		} catch (error) {
			sqmUpdateError = error instanceof Error && error.message !== 'csrf'
				? error.message : 'Layanan belum dapat menyimpan perubahan SQM Update.';
		} finally {
			sqmUpdateSaving = false;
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
			if (priorityView) {
				priorityRevision = highestRevision;
				if (selectedTicket) void openTicket(selectedTicket.incident, true);
			} else {
				void refreshForTicketRevision();
			}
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
				await Promise.all([
					loadTickets(activeCursor),
					loadTicketSyncHealth(),
					selectedIncident ? openTicket(selectedIncident, true) : undefined
				]);
			} while (revisionRefreshPending && pageMounted);
		} finally {
			revisionRefreshInProgress = false;
		}
	}

	function readFiltersFromUrl(): void {
		const parameters = new URLSearchParams(window.location.search);
		search = parameters.get('search') ?? '';
		const selectedView = readTicketManagementView(parameters);
		validationOnly = selectedView === 'validation';
		closeOnly = selectedView === 'close';
		population = closeOnly ? 'closed_today' : 'open';
		kpiSeg = selectedView === 'b2c' || selectedView === 'b2b' ? selectedView : '';
		bucket = routeBucket || parseBucket(parameters.get('bucket'));
		status = parameters.get('status') ?? '';
		jenisTiket1 = parameters.get('jenisTiket1') ?? '';
		jenisTiket2 = parameters.get('jenisTiket2') ?? '';
		reportedDateFrom = parameters.get('reportedDateFrom') ?? '';
		reportedDateTo = parameters.get('reportedDateTo') ?? '';
		statusDateFrom = parameters.get('statusDateFrom') ?? '';
		statusDateTo = parameters.get('statusDateTo') ?? '';
		hasBookingDate = parameters.get('hasBookingDate') === 'true';
		const requestedCompliance = parameters.get('compliance');
		compliance = requestedCompliance && Object.hasOwn(ticketComplianceLabels, requestedCompliance) ? requestedCompliance as TicketComplianceLabel : '';
		ownerGroup = parameters.get('ownerGroup') ?? '';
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

	async function loadTicketTypeFilterOptions(): Promise<void> {
		if (ticketTypeOptionsRequested) return;
		ticketTypeOptionsRequested = true;
		ticketTypeOptionsError = false;
		try {
			const response = await fetch('/reports/semesta/filter-values', { credentials: 'same-origin', cache: 'no-store' });
			if (!response.ok) throw new Error('ticket_type_options_unavailable');
			const payload = await response.json() as { statuses: string[]; jenisTiket1: string[]; jenisTiket2: string[] };
			statusOptions = payload.statuses;
			jenisTiket1Options = payload.jenisTiket1;
			jenisTiket2Options = payload.jenisTiket2;
		} catch {
			ticketTypeOptionsError = true;
			ticketTypeOptionsRequested = false;
		}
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

	function parseBucket(value: string | null): TicketBucket | '' {
		return bucketOptions.some((option) => option.value === value) ? value as TicketBucket : '';
	}

	function selectKpiSegment(value: TicketKpiSegmentFilter): void {
		validationOnly = false;
		closeOnly = false;
		population = 'open';
		kpiSeg = value;
		void applyFilters();
	}

	function selectValidation(): void {
		validationOnly = true;
		closeOnly = false;
		population = 'open';
		kpiSeg = '';
		void applyFilters();
	}

	function selectClose(): void {
		validationOnly = false;
		closeOnly = true;
		population = 'closed_today';
		kpiSeg = '';
		void applyFilters();
	}

	function currentTicketManagementView(): TicketManagementView {
		if (closeOnly) return 'close';
		if (validationOnly) return 'validation';
		return kpiSeg || 'all';
	}

	function setTheme(nextTheme: 'light' | 'dark'): void {
		theme = nextTheme;
		document.documentElement.dataset.theme = nextTheme;
		const color = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
		if (color) color.content = nextTheme === 'light' ? '#F3F5F7' : '#111820';
	}


	function buildFilterParameters(): URLSearchParams {
		const parameters = new URLSearchParams();
		parameters.set('population', population);
		if (search.trim()) parameters.set('search', search.trim());
		const filterBucket = routeBucket || bucket;
		if (filterBucket) parameters.set('bucket', filterBucket);
		if (status.trim()) parameters.set('status', status.trim());
		if (jenisTiket1.trim()) parameters.set('jenisTiket1', jenisTiket1.trim());
		if (jenisTiket2.trim()) parameters.set('jenisTiket2', jenisTiket2.trim());
		if (reportedDateFrom) parameters.set('reportedDateFrom', reportedDateFrom);
		if (reportedDateTo) parameters.set('reportedDateTo', reportedDateTo);
		if (statusDateFrom) parameters.set('statusDateFrom', statusDateFrom);
		if (statusDateTo) parameters.set('statusDateTo', statusDateTo);
		if (hasBookingDate) parameters.set('hasBookingDate', 'true');
		if (compliance) parameters.set('compliance', compliance);
		if (ownerGroup.trim()) parameters.set('ownerGroup', ownerGroup.trim());
		if (workzone.trim()) parameters.set('workzone', workzone.trim());
		if (selectedAreaId) parameters.set('areaId', selectedAreaId);
		if (selectedRegionId) parameters.set('regionId', selectedRegionId);
		if (selectedBranchId) parameters.set('branchId', selectedBranchId);
		if (selectedServiceAreaId) parameters.set('serviceAreaId', selectedServiceAreaId);
		return applyTicketManagementView(parameters, currentTicketManagementView());
	}

	function bucketPageHref(nextBucket: TicketBucket): string {
		const bucketRoute = bucketOptions.find((option) => option.value === nextBucket)?.href;
		if (!bucketRoute) return '/ticket-management';
		const parameters = buildFilterParameters();
		parameters.delete('bucket');
		parameters.delete('cursor');
		return `${bucketRoute}?${parameters.toString()}`;
	}

	async function applyFilters(event?: SubmitEvent): Promise<void> {
		event?.preventDefault();
		filterNotice = '';
		if (Boolean(statusDateFrom) !== Boolean(statusDateTo)) {
			filterNotice = 'Isi Status Date dari dan sampai.';
			return;
		}
		if (statusDateFrom && statusDateFrom > statusDateTo) {
			filterNotice = 'Status Date dari harus sama dengan atau sebelum Status Date sampai.';
			return;
		}
		if (search.trim() && !statusDateFrom) {
			await searchAcrossTicketBuckets(search.trim());
			return;
		}
		if (Boolean(reportedDateFrom) !== Boolean(reportedDateTo)) {
			filterNotice = 'Isi tanggal Reported Date dari dan sampai agar rentangnya lengkap.';
			return;
		}
		if (reportedDateFrom && reportedDateTo && reportedDateFrom > reportedDateTo) {
			filterNotice = 'Tanggal mulai harus sama dengan atau sebelum tanggal akhir.';
			return;
		}
		paginationNotice = '';
		currentCursor = undefined;
		previousCursors = [];
		pageNumber = 1;
		const parameters = buildFilterParameters();
		const request = ++ticketListRequest;
		loading = true;
		await goto(`${pagePath}?${parameters.toString()}`);
		if (request !== ticketListRequest) return;
		await loadTickets(undefined, request, parameters);
	}

	async function searchAcrossTicketBuckets(query: string): Promise<void> {
		const parameters = new URLSearchParams({ population: 'all', search: query, limit: '2' });
		try {
			const response = await fetch(`/tickets?${parameters.toString()}`, {
				credentials: 'same-origin', cache: 'no-store'
			});
			if (response.status === 401) {
				await goto('/');
				return;
			}
			if (!response.ok) throw new Error('ticket_search_failed');
			const result = await response.json() as {
				items: Array<{ incident: string; lifecycle: string; operationalBucket: string; reportedAt: string | null; resolvedAt: string | null }>;
				nextCursor: string | null;
			};
			const uniqueTicket = result.items.length === 1 && result.nextCursor === null ? result.items[0] : undefined;
			if (uniqueTicket) {
				if (uniqueTicket.lifecycle === 'closed' && !isJakartaToday(uniqueTicket.resolvedAt)) {
					const semestaParameters = new URLSearchParams({ view: 'semesta', period: 'all', incident: uniqueTicket.incident });
					await goto(`/reports?${semestaParameters.toString()}`);
					return;
				}
				const target = bucketOptions.find((option) => option.value === uniqueTicket.operationalBucket);
				const targetPath = target?.href ?? '/ticket-management';
				const view = await resolveSearchView(uniqueTicket.incident, uniqueTicket.operationalBucket, uniqueTicket.lifecycle);
				const targetParameters = new URLSearchParams({ search: uniqueTicket.incident });
				if (view === 'close') {
					targetParameters.set('population', 'closed_today');
					targetParameters.set('lifecycle', 'closed');
				} else {
					targetParameters.set('population', 'open');
					if (view === 'validation') targetParameters.set('needsValidation', 'true');
					else if (view === 'b2c' || view === 'b2b') targetParameters.set('kpiSeg', view);
				}
				await navigateToGlobalSearch(targetPath, targetParameters, uniqueTicket.incident);
				return;
			}

			await navigateToGlobalSearch('/ticket-management', new URLSearchParams({ population: 'open', search: query }), query);
		} catch {
			filterNotice = 'Pencarian ticket lintas bucket belum dapat dijalankan.';
		}
	}

	function isJakartaToday(value: string | null): boolean {
		if (!value || !Number.isFinite(Date.parse(value))) return false;
		const dateInJakarta = (date: Date): string => {
			const parts = new Intl.DateTimeFormat('en-CA', {
				timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit'
			}).formatToParts(date);
			const part = (type: 'year' | 'month' | 'day') => parts.find((entry) => entry.type === type)?.value ?? '';
			return `${part('year')}-${part('month')}-${part('day')}`;
		};
		return dateInJakarta(new Date(value)) === dateInJakarta(new Date());
	}

	async function resolveSearchView(incident: string, foundBucket: string, lifecycle: string): Promise<TicketManagementView> {
		try {
			const parameters = new URLSearchParams({ population: 'all', search: incident });
			if (bucketOptions.some((option) => option.value === foundBucket)) parameters.set('bucket', foundBucket);
			const response = await fetch(`/tickets/overview?${parameters.toString()}`, {
				credentials: 'same-origin', cache: 'no-store'
			});
			if (!response.ok) throw new Error('ticket_search_overview_failed');
			const overview = await response.json() as {
				needsValidation: number;
				lifecycle: { closed: number };
				kpiSeg: { b2c: number; b2b: number };
			};
			if (overview.needsValidation > 0) return 'validation';
			if (overview.lifecycle.closed > 0 || lifecycle === 'closed') return 'close';
			if (overview.kpiSeg.b2c > 0) return 'b2c';
			if (overview.kpiSeg.b2b > 0) return 'b2b';
		} catch {
			if (lifecycle === 'closed') return 'close';
		}
		return 'all';
	}

	async function navigateToGlobalSearch(
		targetPath: string,
		parameters: URLSearchParams,
		query: string
	): Promise<void> {
		const targetUrl = `${targetPath}?${parameters.toString()}`;
		if (targetPath !== pagePath) {
			await goto(targetUrl);
			return;
		}

		search = query;
		population = 'open';
		kpiSeg = '';
		validationOnly = false;
		closeOnly = false;
		bucket = routeBucket || '';
		status = '';
		jenisTiket1 = '';
		jenisTiket2 = '';
		reportedDateFrom = '';
		reportedDateTo = '';
		statusDateFrom = '';
		statusDateTo = '';
		hasBookingDate = false; compliance = '';
		ownerGroup = '';
		workzone = '';
		selectedAreaId = '';
		selectedRegionId = '';
		selectedBranchId = '';
		selectedServiceAreaId = '';
		currentCursor = undefined;
		previousCursors = [];
		pageNumber = 1;
		await goto(targetUrl);
		const request = ++ticketListRequest;
		await loadTickets(undefined, request, parameters);
	}

	async function loadTickets(
		cursor: string | undefined,
		request = ++ticketListRequest,
		filterParameters = buildFilterParameters()
	): Promise<void> {
		loading = true;
		errorMessage = '';
		void loadTicketOverview();
		const parameters = new URLSearchParams(filterParameters);
		parameters.set('limit', String(pageSize));
		if (cursor) parameters.set('cursor', cursor);
		try {
			const response = await fetch(`/tickets?${parameters.toString()}`, {
				credentials: 'same-origin', cache: 'no-store'
			});
			if (request !== ticketListRequest) return;
			if (cursor && response.status === 400) {
				const failure = await response.json().catch(() => null) as { error?: unknown } | null;
				if (failure?.error === 'invalid_cursor') {
					currentCursor = undefined;
					previousCursors = [];
					pageNumber = 1;
					paginationNotice = 'Daftar dimuat ulang dari halaman pertama karena penanda halaman sudah kedaluwarsa.';
					const firstPageParameters = new URLSearchParams(filterParameters);
					firstPageParameters.delete('cursor');
					await goto(`${pagePath}?${firstPageParameters.toString()}`, { replaceState: true });
					if (request !== ticketListRequest) return;
					await loadTickets(undefined, request, firstPageParameters);
					return;
				}
			}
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
			if (request !== ticketListRequest) return;
			tickets = payload.items;
			nextCursor = payload.nextCursor;
		} catch {
			if (request !== ticketListRequest) return;
			errorMessage = 'Daftar ticket belum dapat dimuat. Coba muat ulang.';
			tickets = [];
			nextCursor = null;
		} finally {
			if (request === ticketListRequest) loading = false;
		}
	}

	async function loadTicketOverview(): Promise<void> {
		const request = ++overviewRequest;
		overviewLoading = true;
		overviewError = false;
		const parameters = buildFilterParameters();
		const selectedView = readTicketManagementView(parameters);
		closeTabCount = null;
		openTabOverview = null;
		if (selectedView === 'close') void loadOpenTabOverview(parameters, request);
		else void loadCloseTabCount(parameters, request);
		parameters.delete('kpiSeg');
		parameters.delete('needsValidation');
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
			if (request === overviewRequest) {
				ticketOverview = payload;
				if (selectedView === 'close') closeTabCount = payload.total;
			}
		} catch {
			if (request === overviewRequest) overviewError = true;
		} finally {
			if (request === overviewRequest) overviewLoading = false;
		}
	}

	async function loadOpenTabOverview(parameters: URLSearchParams, request: number): Promise<void> {
		const openParameters = applyTicketManagementView(parameters, 'all');
		openParameters.delete('kpiSeg');
		openParameters.delete('needsValidation');
		try {
			const response = await fetch(`/tickets/overview?${openParameters.toString()}`, {
				credentials: 'same-origin', cache: 'no-store'
			});
			if (response.status === 401) {
				await goto('/');
				return;
			}
			if (!response.ok) throw new Error('open_ticket_tab_counts_unavailable');
			const payload = await response.json() as TicketOverview;
			if (request === overviewRequest) openTabOverview = payload;
		} catch {
			if (request === overviewRequest) openTabOverview = null;
		}
	}

	async function loadCloseTabCount(parameters: URLSearchParams, request: number): Promise<void> {
		const closeParameters = applyTicketManagementView(parameters, 'close');
		try {
			const response = await fetch(`/tickets/overview?${closeParameters.toString()}`, {
				credentials: 'same-origin', cache: 'no-store'
			});
			if (response.status === 401) {
				await goto('/');
				return;
			}
			if (!response.ok) throw new Error('closed_ticket_count_unavailable');
			const payload = await response.json() as Pick<TicketOverview, 'total'>;
			if (request === overviewRequest) closeTabCount = payload.total;
		} catch {
			if (request === overviewRequest) closeTabCount = null;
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

	function syncUpdatedLabel(resource: SyncResourceHealth): string {
		if (resource.finishedAt) return `Run selesai ${formatDate(resource.finishedAt)}`;
		if (resource.status === 'running') return 'Sinkronisasi berjalan';
		return 'Belum ada run selesai';
	}

	async function goToNextPage(): Promise<void> {
		if (!nextCursor) return;
		paginationNotice = '';
		previousCursors = [...previousCursors, currentCursor];
		currentCursor = nextCursor;
		pageNumber += 1;
		const parameters = buildFilterParameters();
		const request = ++ticketListRequest;
		parameters.set('cursor', currentCursor);
		loading = true;
		await goto(`${pagePath}?${parameters.toString()}`);
		if (request !== ticketListRequest) return;
		parameters.delete('cursor');
		await loadTickets(currentCursor, request, parameters);
	}

	async function goToPreviousPage(): Promise<void> {
		if (pageNumber <= 1) return;
		paginationNotice = '';
		currentCursor = previousCursors.at(-1);
		previousCursors = previousCursors.slice(0, -1);
		pageNumber -= 1;
		const parameters = buildFilterParameters();
		const request = ++ticketListRequest;
		if (currentCursor) parameters.set('cursor', currentCursor);
		loading = true;
		await goto(`${pagePath}?${parameters.toString()}`);
		if (request !== ticketListRequest) return;
		parameters.delete('cursor');
		await loadTickets(currentCursor, request, parameters);
	}

	async function openTicket(incident: string, refresh = false): Promise<void> {
		const request = ++ticketDetailRequest;
		if (!refresh) {
			selectedTicket = null;
			activeDetailTab = 'overview';
			detailError = '';
			loadingDetail = true;
		}
		try {
			const response = await fetch(`/tickets/${encodeURIComponent(incident)}`, {
				credentials: 'same-origin', cache: 'no-store'
			});
			if (request !== ticketDetailRequest) return;
			if (response.status === 401) {
				await goto('/');
				return;
			}
			if (response.status === 404) {
				selectedTicket = null;
				detailError = 'Ticket tidak ditemukan dalam cakupan akun ini.';
				return;
			}
			if (!response.ok) throw new Error('ticket_detail_failed');
			const detail = await response.json() as TicketDetail;
			if (request === ticketDetailRequest) selectedTicket = detail;
		} catch {
			if (request === ticketDetailRequest && !refresh) detailError = 'Detail ticket belum dapat dimuat.';
		} finally {
			if (request === ticketDetailRequest) loadingDetail = false;
		}
	}

	function closeTicket(): void {
		ticketDetailRequest += 1;
		loadingDetail = false;
		selectedTicket = null;
		detailError = '';
		serviceHistoryReturn = null;
		serviceHistoryDays = 30;
		const opener = priorityOpener;
		priorityOpener = null;
		if (opener) void tick().then(() => { if (opener.isConnected) opener.focus(); });
	}

	function openServiceHistoryTicket(incident: string): void {
		if (!selectedTicket) return;
		serviceHistoryReturn = { incident: selectedTicket.incident, days: serviceHistoryDays };
		serviceHistoryDays = 30;
		void openTicket(incident);
		void tick().then(() => drawerCloseButton?.focus());
	}

	async function returnToServiceHistory(): Promise<void> {
		const origin = serviceHistoryReturn;
		if (!origin) return;
		await openTicket(origin.incident);
		if (selectedTicket?.incident !== origin.incident || serviceHistoryReturn !== origin) return;
		serviceHistoryReturn = null;
		if (selectedTicket.serviceHistoryEnabled) {
			serviceHistoryDays = origin.days;
			activeDetailTab = 'service-history';
			await tick();
			serviceHistoryTab?.focus();
		}
	}

	function formatDate(value: string | null): string {
		if (!value) return '—';
		const parsedDate = new Date(value);
		if (!Number.isFinite(parsedDate.getTime())) return '—';
		return new Intl.DateTimeFormat('id-ID', {
			timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
		}).format(parsedDate);
	}

	function bucketLabel(value: string): string {
		return bucketOptions.find((option) => option.value === value)?.label ?? 'Belum terklasifikasi';
	}

	function lifecycleLabel(value: string): string {
		if (value === 'open') return 'Aktif';
		if (value === 'closed') return 'Ditutup';
		return 'Belum dikenal';
	}

	function qualityFlagDescription(flag: string): string {
		const descriptions: Readonly<Record<string, string>> = {
			unknown_status: 'Status tiket belum dikenali, jadi belum bisa dipastikan apakah tiket masih aktif atau sudah selesai.',
			missing_reported_at: 'Tanggal laporan belum tersedia. Perhitungan usia dan SLA tiket bisa tidak akurat.',
			invalid_reported_at: 'Format tanggal laporan tidak dapat dibaca. Perhitungan usia dan SLA tiket bisa tidak akurat.',
			invalid_resolved_at: 'Format tanggal penyelesaian tidak dapat dibaca. Lama penanganan tiket bisa tidak akurat.',
			invalid_closed_at: 'Format tanggal penutupan tidak dapat dibaca.',
			open_with_legacy_closed_at: 'Tiket berstatus Aktif, tetapi tanggal penutupan juga tercatat. Status yang digunakan tetap Aktif.',
			closed_without_closed_at: 'Tiket berstatus selesai, tetapi tanggal penutupan belum tersedia.',
			resolved_before_reported: 'Tanggal penyelesaian tercatat lebih awal daripada tanggal laporan. Lama penanganan bisa tidak akurat.',
			closed_before_reported: 'Tanggal penutupan tercatat lebih awal daripada tanggal laporan. Lama penanganan bisa tidak akurat.',
			missing_workzone: 'Workzone belum tercatat. Informasi wilayah tiket tidak lengkap.',
			unmapped_workzone: 'Workzone belum cocok dengan daftar wilayah DOMPIS. Tiket mungkin tidak masuk ke ringkasan wilayah.',
			invalid_booking_date: 'Format tanggal booking tidak dapat dibaca. Tanggal booking belum bisa dipastikan.',
			invalid_status_date: 'Format tanggal perubahan status tidak dapat dibaca.'
		};
		return descriptions[flag] ?? 'Ada informasi tiket yang belum lengkap atau tidak cocok dan perlu diperiksa oleh administrator.';
	}

	function countdownLabel(value: CountdownState, closed = false): string {
		if (value === 'near') return 'Mendekati';
		if (value === 'over') return closed ? 'Tidak aman' : 'Lewat';
		if (value === 'safe') return 'Aman';
		return closed ? 'Belum dinilai' : '—';
	}

	function currentCountdownState(ticket: TicketListItem): CountdownState {
		if (ticket.lifecycle === 'closed') return ticket.priorityCountdownState ?? null;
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

	function maxTtrSourceLabel(value: string | null): string {
		if (value === 'booking_date') return 'Waktu booking';
		if (value === 'guarantee_manja_flag') return 'Guarantee / flag';
		if (value === 'compliance_threshold') return 'Batas compliance';
		if (value === 'ticket_type_display') return 'Jenis ticket';
		if (value === 'customer_type_fallback') return 'Customer type';
		return '—';
	}

	function ticketTimeline(ticket: TicketDetail): Array<{ label: string; value: string | null }> {
		return [
			{ label: 'Ticket dilaporkan', value: ticket.reportedAt },
			{ label: 'Booking', value: ticket.bookingAt },
			{ label: 'Status terakhir diperbarui', value: ticket.statusAt },
			{ label: ticket.lifecycle === 'closed' ? 'Resolve · akhir usia ticket' : 'Resolve', value: ticket.resolvedAt },
			{ label: 'Data terakhir diperbarui dari NOSSA', value: ticket.sourceUpdatedAt }
		]
			.filter((event): event is { label: string; value: string } => event.value !== null)
			.sort((left, right) => new Date(left.value).getTime() - new Date(right.value).getTime());
	}

	function isPriorityTicket(ticket: TicketListItem): boolean {
		const normalizedType = (ticket.customerType ?? '').trim().toLowerCase().replaceAll('-', '_').replaceAll(' ', '_');
		return ticket.bookingAt !== null || normalizedType.includes('diamond') || normalizedType.includes('platinum');
	}

</script>

<svelte:head>
	<title>{pageTitle} · Ticket Management · DOMPIS</title>
	<meta name="description" content="Pantau status dan prioritas ticket pada cakupan Anda." />
	<meta name="theme-color" content={theme === 'light' ? '#F3F5F7' : '#111820'} />
</svelte:head>

<a class="skip-link" href="#ticket-content">Lewati ke daftar ticket</a>

<div class="workspace bg-canvas text-ink">

	<main id="ticket-content" class="main-content">
		<header class="topbar">
			<div class="breadcrumb"><a href="/ticket-management">Ticket Management</a>{#if routeBucket || priorityView}<span aria-hidden="true">/</span><strong>{pageTitle}</strong>{/if}</div>
			<div class="topbar-actions">
				<span class="local-status"><span></span> Data lokal</span>
			</div>
		</header>

		<section class="page-heading">
			<div>
				<p class="eyebrow">{routeBucket ? 'BUCKET TICKET' : 'PEMANTAUAN TICKET'}</p>
				<h1>{pageTitle}</h1>
				<p class="page-description">{priorityView ? 'Prioritas tiket Open lintas tanggal dalam Workzone yang dipilih.'
					: routeBucket ? `Daftar ${pageTitle} dalam cakupan Anda.` : 'Pantau ticket aktif dan perubahan terbaru dalam cakupan Anda.'}</p>
			</div>
			{#if !priorityView}<div class="page-summary">
				<strong>{tickets.length.toString().padStart(2, '0')}</strong>
				<span>baris pada halaman ini</span>
			</div>{/if}
		</section>

		{#if !routeBucket && (priorityView || syncHealth?.priorityQueueEnabled)}
			<nav class="priority-tabs" aria-label="Tampilan Ticket Management">
				<a href="/ticket-management" aria-current={priorityView ? undefined : 'page'}>Daftar tiket</a>
				<a href="/ticket-management/perlu-ditangani" aria-current={priorityView ? 'page' : undefined}>Perlu Ditangani</a>
			</nav>
		{/if}
		{#if priorityView}
			{#if loading}<p role="status">Memuat akses antrean…</p>
			{:else if errorMessage}<p role="alert">{errorMessage}</p>
			{:else if syncHealth?.priorityQueueEnabled}
				<TicketPriorityQueue now={currentTimeMilliseconds} revision={priorityRevision}
					freshness={syncHealthError ? 'unknown' : syncHealth.resources.nossa.freshness ?? 'unknown'} onOpen={(incident, trigger) => {
						priorityOpener = trigger;
						void openTicket(incident);
						void tick().then(() => drawerCloseButton?.focus());
					}} />
			{:else if syncHealthError}<p role="alert">Status antrean belum tersedia. Muat ulang halaman untuk mencoba lagi.</p>
			{:else}<p role="status">Antrean Perlu Ditangani belum aktif.</p>{/if}
		{:else}
		<section class="filter-panel" aria-label="Filter ticket">
			<form class="filter-form" class:bucket-filter-form={Boolean(routeBucket)} onsubmit={applyFilters}>
				<label class="search-field">
					<span>Cari incident atau service number</span>
					<div class="input-with-icon">
						<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.3"/><path d="m16 16 4.2 4.2"/></svg>
						<input bind:value={search} maxlength="160" placeholder="Contoh: INC12345678" autocomplete="off" />
					</div>
				</label>
				<label>
					<span>Populasi ticket</span>
					<select bind:value={population} disabled>
						<option value="open">Open saja</option>
						<option value="closed_today">Close hari ini</option>
					</select>
				</label>
				{#if !routeBucket}<label>
					<span>Bucket ticket</span>
					<select bind:value={bucket}>
						<option value="">Semua bucket</option>
						{#each bucketOptions as option (option.value)}<option value={option.value}>{option.label}</option>{/each}
					</select>
				</label>{/if}
				<button class="primary-button" type="submit" disabled={loading}>Terapkan filter</button>
			</form>
			<details class="more-filters" ontoggle={(event) => { if ((event.currentTarget as HTMLDetailsElement).open) void loadTicketTypeFilterOptions(); }}>
				<summary>Filter tambahan <span aria-hidden="true">＋</span></summary>
				<div class="more-filter-grid">
					<label><span>Status NOSSA</span><select bind:value={status}><option value="">Semua status</option>{#if status && !statusOptions.includes(status)}<option value={status}>{status}</option>{/if}{#each statusOptions as option (option)}<option value={option}>{option}</option>{/each}</select></label>
					<label><span>Jenis ticket 1</span><select bind:value={jenisTiket1}><option value="">Semua jenis ticket</option>{#if jenisTiket1 && !jenisTiket1Options.includes(jenisTiket1)}<option value={jenisTiket1}>{jenisTiket1}</option>{/if}{#each jenisTiket1Options as option (option)}<option value={option}>{option}</option>{/each}</select></label>
					<label><span>Jenis ticket 2</span><select bind:value={jenisTiket2}><option value="">Semua subjenis</option>{#if jenisTiket2 && !subtypeOptions.includes(jenisTiket2)}<option value={jenisTiket2}>{jenisTiket2}</option>{/if}{#each subtypeOptions as option (option)}<option value={option}>{option}</option>{/each}</select></label>
					<label><span>Owner Group</span><input bind:value={ownerGroup} maxlength="100" placeholder="Cari owner group" /></label>
					<label><span>Kode Workzone</span><input bind:value={workzone} maxlength="100" placeholder="Kode persis, tanpa parent" /></label>
					<label><span>Reported Date · dari</span><input type="date" bind:value={reportedDateFrom} max={reportedDateTo || undefined} /></label>
					<label><span>Reported Date · sampai</span><input type="date" bind:value={reportedDateTo} min={reportedDateFrom || undefined} /></label>
					<label><span>Status Date dari</span><input type="date" bind:value={statusDateFrom} max={statusDateTo || undefined} /></label>
					<label><span>Status Date sampai</span><input type="date" bind:value={statusDateTo} min={statusDateFrom || undefined} /></label>
					<label>Compliance
						<select bind:value={compliance}><option value="">Semua hasil</option>{#each Object.entries(ticketComplianceLabels) as [value, label] (value)}<option {value}>{label}</option>{/each}</select>
					</label>
					<div class="booking-date-filter" role="group" aria-labelledby="booking-date-filter-label"><span id="booking-date-filter-label" class="booking-date-title">Booking Date</span><label><input type="checkbox" bind:checked={hasBookingDate} /><span>Ada</span></label></div>
					<label><span>Area</span><select bind:value={selectedAreaId} onchange={() => void changeArea()}><option value="">Semua Area</option>{#each areaOptions as option (option.id)}<option value={option.id}>{option.name}</option>{/each}</select></label>
					<label><span>Region</span><select bind:value={selectedRegionId} disabled={!selectedAreaId} onchange={() => void changeRegion()}><option value="">Semua Region</option>{#each regionOptions as option (option.id)}<option value={option.id}>{option.name}</option>{/each}</select></label>
					<label><span>Branch</span><select bind:value={selectedBranchId} disabled={!selectedRegionId} onchange={() => void changeBranch()}><option value="">Semua Branch</option>{#each branchOptions as option (option.id)}<option value={option.id}>{option.name}</option>{/each}</select></label>
					<label><span>Service Area</span><select bind:value={selectedServiceAreaId} disabled={!selectedBranchId}><option value="">Semua Service Area</option>{#each serviceAreaOptions as option (option.id)}<option value={option.id}>{option.name}</option>{/each}</select></label>
					{#if scopeOptionsError}<p class="scope-options-error" role="status">{scopeOptionsError}</p>{/if}
					{#if ticketTypeOptionsError}<p class="scope-options-error" role="status">Daftar jenis ticket belum dapat dimuat; pilihan tersimpan dari URL tetap bisa digunakan.</p>{/if}
					<button class="text-button" type="button" onclick={() => {
						search = ''; population = 'open'; kpiSeg = ''; validationOnly = false; closeOnly = false; bucket = ''; status = ''; jenisTiket1 = ''; jenisTiket2 = ''; reportedDateFrom = ''; reportedDateTo = ''; statusDateFrom = ''; statusDateTo = ''; hasBookingDate = false; compliance = ''; ownerGroup = ''; workzone = '';
						selectedAreaId = ''; selectedRegionId = ''; selectedBranchId = ''; selectedServiceAreaId = '';
						void applyFilters();
					}}>Hapus semua filter</button>
				</div>
			</details>
			{#if filterNotice}<p class="filter-validation" role="status">{filterNotice}</p>{/if}
		</section>

		<div class="view-tabs" role="group" aria-label="Segmen dan lifecycle ticket">
			{#each kpiSegmentOptions as option (option.value)}
				{@const tabView = option.value || 'all'}
				{@const tabCount = ticketManagementTabCount(tabView, tabOverview)}
				<button class:tab-active={!validationOnly && !closeOnly && kpiSeg === option.value} type="button" aria-pressed={!validationOnly && !closeOnly && kpiSeg === option.value} onclick={() => selectKpiSegment(option.value)}>
					<span>{option.label}</span>
					<strong>{tabCount?.toLocaleString('id-ID') ?? '…'}</strong>
				</button>
			{/each}
			<button class:tab-active={validationOnly} type="button" aria-pressed={validationOnly} onclick={selectValidation}>
				<span>Validasi</span>
				<strong>{tabOverview?.needsValidation.toLocaleString('id-ID') ?? '…'}</strong>
			</button>
			<button class:tab-active={closeOnly} type="button" aria-pressed={closeOnly} onclick={selectClose}>
				<span>Close</span>
				<strong>{ticketManagementTabCount('close', ticketOverview, closeTabCount)?.toLocaleString('id-ID') ?? '…'}</strong>
			</button>
		</div>

		<section class="overview-panel" aria-label="Ringkasan ticket sesuai cakupan dan filter aktif" aria-busy={overviewLoading}>
			{#if overviewError}
				<p class="overview-state" role="status">Ringkasan belum dapat dimuat.</p>
			{:else if ticketOverview}
				<div class="overview-topline">
					<div class="overview-total"><span>{validationOnly ? 'Perlu validasi' : kpiSeg ? `Jumlah ${kpiSeg.toUpperCase()}` : 'Total hasil filter'}</span><strong>{displayedOverviewTotal?.toLocaleString('id-ID') ?? '…'}</strong></div>
					{#if !validationOnly}<div class="overview-lifecycle" aria-label="Ringkasan lifecycle seluruh segmen">
						<span class="overview-lifecycle-label">Status semua segmen</span>
						<span>Open <strong>{ticketOverview.lifecycle.open.toLocaleString('id-ID')}</strong></span>
						<span>Closed <strong>{ticketOverview.lifecycle.closed.toLocaleString('id-ID')}</strong></span>
						<span>Unknown <strong>{ticketOverview.lifecycle.unknown.toLocaleString('id-ID')}</strong></span>
					</div>{/if}
				</div>
				{#if !routeBucket}<nav class="overview-buckets" aria-label="Buka halaman per bucket ticket">
					{#each bucketOptions as option (option.value)}
						<a href={bucketPageHref(option.value)}>
							<span>{option.label}</span><strong>{ticketOverview.buckets[option.value].toLocaleString('id-ID')}</strong>
						</a>
					{/each}
				</nav>{/if}
				<div class="overview-footnote">
					<span>Netral {ticketOverview.kpiSeg.netral.toLocaleString('id-ID')} · Belum dikenal {ticketOverview.kpiSeg.unknown.toLocaleString('id-ID')}</span>
					<span>Flag overlay: MANJA {ticketOverview.flagOverlays.manja.toLocaleString('id-ID')} · DATIN {ticketOverview.flagOverlays.datin.toLocaleString('id-ID')}</span>
				</div>
			{:else}
				<p class="overview-state">Memuat ringkasan cakupan…</p>
			{/if}
			<div class="sync-health" aria-live="polite" aria-busy={syncHealthLoading}>
				{#if syncHealthError}
					<span role="status">Status sinkronisasi tidak tersedia.</span>
				{:else if syncHealth}
					<span>NOSSA · {syncUpdatedLabel(syncHealth.resources.nossa)}</span>
					<span>NOSSA-closed · {syncUpdatedLabel(syncHealth.resources.nossa_closed)}</span>
				{:else}
					<span>Status sinkronisasi sedang dimuat.</span>
				{/if}
			</div>
		</section>

		{#if paginationNotice}
			<p class="pagination-notice" role="status">{paginationNotice}</p>
		{/if}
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
				<button class="text-button" type="button" onclick={() => { search = ''; population = 'open'; kpiSeg = ''; validationOnly = false; closeOnly = false; bucket = ''; status = ''; jenisTiket1 = ''; jenisTiket2 = ''; reportedDateFrom = ''; reportedDateTo = ''; statusDateFrom = ''; statusDateTo = ''; hasBookingDate = false; compliance = ''; ownerGroup = ''; workzone = ''; selectedAreaId = ''; selectedRegionId = ''; selectedBranchId = ''; selectedServiceAreaId = ''; void applyFilters(); }}>Reset filter</button>
			</section>
		{:else}
			<section class="table-panel" aria-label="Daftar ticket" aria-busy={loading}>
				<div class="table-scroll">
					<table>
						<thead><tr>
							<th scope="col">Incident</th><th scope="col">Service No</th><th scope="col">Status</th><th scope="col">Bucket</th>
							<th scope="col">Jenis ticket</th><th scope="col">Technician</th><th scope="col">Workzone</th><th scope="col">Reported Date</th>
							<th scope="col">Max TTR</th><th scope="col">Countdown</th><th scope="col">Compliance</th><th scope="col">Usia</th>
							{#if validationOnly}<th scope="col">Worklog terakhir</th>{:else if canManageSqmUpdate}<th scope="col">Aksi</th>{/if}
							{#if validationOnly}<th scope="col">Keterangan</th>{/if}
						</tr></thead>
						<tbody>
							{#each tickets as ticket (ticket.incident)}
								{@const countdownState = currentCountdownState(ticket)}
								<tr class:priority-row={isPriorityTicket(ticket)}>
									<td><button class="incident-link" type="button" onclick={() => void openTicket(ticket.incident)}>{ticket.incident}</button>{#if isPriorityTicket(ticket)}<span class="priority-tag">Prioritas</span>{/if}</td>
								<td>{ticket.serviceNo ?? '—'}</td>
									<td><span class="status-pill" class:status-open={ticket.lifecycle === 'open'} class:status-closed={ticket.lifecycle === 'closed'} class:status-unknown={ticket.lifecycle === 'unknown'}><i></i>{ticket.status || lifecycleLabel(ticket.lifecycle)}</span></td>
									<td><span class={`bucket-mark bucket-${ticket.operationalBucket}`}></span>{bucketLabel(ticket.operationalBucket)}{#if ticket.hasGamasRelation}<small class="gamas-relation">Terdampak GAMAS</small>{/if}</td>
									<td><span>{ticket.jenisTiket1 ?? '—'}</span>{#if ticket.jenisTiket2}<small class="cell-subtitle">{ticket.jenisTiket2}</small>{/if}</td>
									<td class="technician-cell" title={ticket.technicianName ?? ticket.assignTo ?? ''}>
										{#if ticket.assignTo}<span class="technician-id">{ticket.assignTo}</span>{#if ticket.technicianName}<small class="technician-name" title={ticket.technicianName}>{ticket.technicianName}</small>{/if}{:else}—{/if}
									</td>
										<td class="workzone-cell" title={`${ticket.workzone.code || '—'} · ${ticketWorkzoneServiceAreaLabel(ticket.workzone.serviceArea)}`}><span>{ticket.workzone.code || '—'}</span><small class="cell-subtitle">{ticketWorkzoneServiceAreaLabel(ticket.workzone.serviceArea)}</small></td>
									<td>{formatDate(ticket.reportedAt)}</td>
									<td>{formatDate(ticket.displayedMaxTtrAt)}<small class="cell-subtitle">{maxTtrSourceLabel(ticket.displayedMaxTtrSource)}</small></td>
									<td><span class:warning-text={countdownState === 'near'} class:danger-text={countdownState === 'over'}>{countdownLabel(countdownState, ticket.lifecycle === 'closed')}</span>{#if ticket.lifecycle !== 'closed' && ticket.priorityCountdownAt}<small class="cell-subtitle">{countdownRemainingLabel(ticket.priorityCountdownAt)}</small>{/if}</td>
									<td><span class:warning-text={ticket.compliance === 'not_comply'}>{ticketComplianceLabels[ticket.compliance] ?? 'Belum Dinilai'}</span></td>
										<td class="age-cell">{formatTicketAge(ticket.reportedAt, ticket.lifecycle, ticket.resolvedAt, currentTimeMilliseconds)}{#if ticket.qualityFlags.length}<small class="cell-subtitle warning-text">Perlu pemeriksaan</small>{/if}</td>
									{#if validationOnly}<td class="sqm-action-cell"><span class="validation-worklog" title={ticket.lastUpdatedWorkLog ?? undefined}>{ticket.lastUpdatedWorkLog?.trim() || 'Belum ada worklog dari NOSSA.'}</span></td>{:else if canManageSqmUpdate}<td class="sqm-action-cell">{#if ticket.lifecycle === 'open' && (ticket.operationalBucket === 'kpi_proactive' || ticket.operationalBucket === 'sqm_update')}<button class="sqm-action-button" class:sqm-clear-action={ticket.operationalBucket === 'sqm_update'} type="button" aria-label={`${ticket.operationalBucket === 'sqm_update' ? 'Batalkan' : 'Tandai'} SQM Update untuk ${ticket.incident}`} title={ticket.operationalBucket === 'sqm_update' ? 'Batalkan SQM Update' : 'Tandai SQM Update'} onclick={() => openSqmUpdateDialog(ticket)}>{#if ticket.operationalBucket === 'sqm_update'}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 8 8 8M16 8l-8 8" /></svg>{:else}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.6 13.4 11 3.8H4v7l9.6 9.6a2 2 0 0 0 2.8 0l4.2-4.2a2 2 0 0 0 0-2.8Z" /><circle cx="7.5" cy="7.5" r="1" /></svg>{/if}</button>{:else}<span>—</span>{/if}</td>{/if}
									{#if validationOnly}<td class="validation-note">Perlu pengecekan di Insera</td>{/if}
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
		{/if}
	</main>
</div>

{#if sqmUpdateDialog}
	<div class="drawer-backdrop sqm-dialog-backdrop" role="presentation">
		<dialog open class="sqm-dialog" aria-modal="true" aria-labelledby="sqm-dialog-title">
			<header class="drawer-header"><div><p class="eyebrow">PEMBARUAN BUCKET</p><h2 id="sqm-dialog-title">{sqmUpdateDialog.action === 'mark' ? 'Tandai SQM Update' : 'Batalkan SQM Update'}</h2></div></header>
			<p class="sqm-dialog-incident">Incident {sqmUpdateDialog.incident}</p>
			{#if sqmUpdateDialog.action === 'mark'}
				<p class="sqm-reason-label">Pilih alasan</p>
				<div class="sqm-reason-options" role="group" aria-label="Pilihan alasan SQM Update">
					{#each SQM_UPDATE_REASON_OPTIONS as option (option.code)}
						<button type="button" class:sqm-reason-selected={sqmUpdateReasonCode === option.code} aria-pressed={sqmUpdateReasonCode === option.code} onclick={() => { sqmUpdateReasonCode = option.code; sqmUpdateError = ''; }}>{option.label}</button>
					{/each}
				</div>
				<label class="sqm-reason-label" for="sqm-update-reason">Penjabaran</label>
				<textarea id="sqm-update-reason" bind:value={sqmUpdateReason} maxlength={SQM_UPDATE_NOTE_MAX_LENGTH} rows="4" placeholder={`Jelaskan alasan secara singkat (${SQM_UPDATE_NOTE_MIN_LENGTH}–${SQM_UPDATE_NOTE_MAX_LENGTH} karakter).`}></textarea>
				<small class="sqm-reason-count">{sqmUpdateReason.trim().length}/{SQM_UPDATE_NOTE_MAX_LENGTH} karakter</small>
			{:else}
				<p>Alasan SQM Update akan dihapus dan bucket tiket dihitung kembali dari klasifikasi NOSSA terbaru.</p>
			{/if}
			{#if sqmUpdateError}<p class="sqm-dialog-error" role="alert">{sqmUpdateError}</p>{/if}
			<footer class="sqm-dialog-actions">
				<button class="secondary-button" type="button" disabled={sqmUpdateSaving} onclick={() => { sqmUpdateDialog = null; sqmUpdateError = ''; }}>Kembali</button>
				<button class="primary-button" type="button" disabled={sqmUpdateSaving} onclick={() => void saveSqmUpdate()}>{sqmUpdateSaving ? 'Menyimpan…' : sqmUpdateDialog.action === 'mark' ? 'Simpan SQM Update' : 'Batalkan SQM Update'}</button>
			</footer>
		</dialog>
	</div>
{/if}

{#if loadingDetail || selectedTicket || detailError}
	<div class="drawer-backdrop" role="presentation" onclick={(event) => { if (event.target === event.currentTarget) closeTicket(); }}>
		<dialog open class="ticket-drawer" aria-modal="true" aria-labelledby="drawer-title" onkeydown={(event) => {
			if ((priorityOpener || serviceHistoryReturn || activeDetailTab === 'service-history') && event.key === 'Escape') { event.preventDefault(); closeTicket(); }
		}}>
			<header class="drawer-header"><div><p class="eyebrow">RINCIAN TICKET</p><h2 id="drawer-title">{selectedTicket?.incident ?? 'Ticket'}</h2>{#if selectedTicket}<p class="drawer-identity">{selectedTicket.customerType ?? 'Tipe pelanggan belum tersedia'} · {selectedTicket.workzone.name}</p><p class="drawer-identity-secondary">{selectedTicket.serviceNo ?? selectedTicket.serviceId ?? 'Nomor layanan belum tersedia'} <span>•</span> {selectedTicket.workzone.code}</p>{/if}</div><button bind:this={drawerCloseButton} class="icon-button" type="button" onclick={closeTicket} aria-label="Tutup rincian">×</button></header>
			{#if serviceHistoryReturn}<button class="service-history-back" type="button" disabled={loadingDetail} onclick={() => void returnToServiceHistory()}>← Riwayat {serviceHistoryReturn.incident}</button>{/if}
			{#if loadingDetail}<div class="drawer-loading" aria-live="polite">Memuat rincian ticket…</div>
			{:else if detailError}<p class="drawer-error" role="alert">{detailError}</p>
			{:else if selectedTicket}
				<div class="drawer-status"><span class="drawer-status-label">Status NOSSA</span><span class="status-pill status-source"><i></i>{selectedTicket.status}</span></div>
				{#if selectedTicket.qualityFlags.length}<div class="quality-notice"><strong>Catatan data tiket</strong><p>Beberapa informasi pada tiket belum lengkap atau tidak cocok.</p><ul>{#each selectedTicket.qualityFlags as qualityFlag (qualityFlag)}<li>{qualityFlagDescription(qualityFlag)}</li>{/each}</ul></div>{/if}
				<div class="detail-tabs" class:detail-tabs-with-history={selectedTicket.serviceHistoryEnabled} role="group" aria-label="Bagian rincian ticket">
					<button aria-pressed={activeDetailTab === 'overview'} aria-controls="ticket-panel-overview" class:active={activeDetailTab === 'overview'} onclick={() => activeDetailTab = 'overview'}>Umum</button>
					<button aria-pressed={activeDetailTab === 'customer'} aria-controls="ticket-panel-customer" class:active={activeDetailTab === 'customer'} onclick={() => activeDetailTab = 'customer'}>Customer</button>
					<button aria-pressed={activeDetailTab === 'technical'} aria-controls="ticket-panel-technical" class:active={activeDetailTab === 'technical'} onclick={() => activeDetailTab = 'technical'}>Teknis</button>
					<button aria-pressed={activeDetailTab === 'sla'} aria-controls="ticket-panel-sla" class:active={activeDetailTab === 'sla'} onclick={() => activeDetailTab = 'sla'}>SLA</button>
					<button aria-pressed={activeDetailTab === 'tracking'} aria-controls="ticket-panel-tracking" class:active={activeDetailTab === 'tracking'} onclick={() => activeDetailTab = 'tracking'}>Tracking</button>
					{#if selectedTicket.serviceHistoryEnabled}<button bind:this={serviceHistoryTab} type="button" aria-pressed={activeDetailTab === 'service-history'} aria-controls="ticket-panel-service-history" class:active={activeDetailTab === 'service-history'} onclick={() => activeDetailTab = 'service-history'}>Riwayat gangguan</button>{/if}
				</div>
				{#if activeDetailTab === 'overview'}
					<div id="ticket-panel-overview">
						{#if isGamasTicketType(selectedTicket.jenisTiket1, selectedTicket.jenisTiket2) || selectedTicket.hasGamasRelation}
							<a href={'/monitoring-gamas?incident=' + encodeURIComponent(selectedTicket.incident)}>Lihat di Monitoring GAMAS</a>
						{/if}
						<section class="detail-section"><h3>Informasi tiket</h3><dl>
							<div><dt>Ticket</dt><dd>{selectedTicket.incident}</dd></div>
							<div><dt>Reported Date</dt><dd>{formatDate(selectedTicket.reportedAt)}</dd></div>
							<div><dt>Source Ticket</dt><dd>{selectedTicket.sourceTicket ?? '—'}</dd></div>
							<div><dt>Classification</dt><dd>{selectedTicket.classificationId ?? selectedTicket.classificationFlag ?? '—'}</dd></div>
							<div><dt>Jenis ticket 1</dt><dd>{selectedTicket.jenisTiket1 ?? '—'}</dd></div>
							<div><dt>Jenis ticket 2</dt><dd>{selectedTicket.jenisTiket2 ?? '—'}</dd></div>
							<div><dt>Owner Group</dt><dd>{selectedTicket.ownerGroup ?? '—'}</dd></div>
							<div><dt>Booking Date</dt><dd>{formatDate(selectedTicket.bookingAt)}</dd></div>
							<div><dt>Realm</dt><dd>{selectedTicket.realm ?? '—'}</dd></div>
							<div><dt>Ticket ID GAMAS</dt><dd>{selectedTicket.hasGamasRelation ? selectedTicket.gamasIncident ?? '—' : '—'}</dd></div>
						</dl></section>
						<section class="detail-section"><h3>Status & hasil</h3><dl>
							<div><dt>Status NOSSA</dt><dd>{selectedTicket.status}</dd></div>
							<div><dt>Closed At</dt><dd>{formatDate(selectedTicket.closedAt)}</dd></div>
							<div><dt>Status Date</dt><dd>{formatDate(selectedTicket.statusAt)}</dd></div>
						</dl></section>
						{#if selectedTicket.summary}<section class="detail-section"><h3>Ringkasan tiket</h3><p class="worklog-content">{selectedTicket.summary}</p></section>{/if}
					</div>
				{:else if activeDetailTab === 'customer'}
					<div id="ticket-panel-customer"><section class="detail-section"><h3>Segmentasi pelanggan</h3><dl>
						<div><dt>Tipe pelanggan</dt><dd>{selectedTicket.customerType ?? '—'}</dd></div>
						<div><dt>Customer Segment</dt><dd>{selectedTicket.customerSegment ?? '—'}</dd></div>
						<div><dt>Service Type</dt><dd>{selectedTicket.serviceType ?? '—'}</dd></div>
						<div><dt>Service Number</dt><dd>{selectedTicket.serviceNo ?? '—'}</dd></div>
						<div><dt>Service ID</dt><dd>{selectedTicket.serviceId ?? '—'}</dd></div>
					</dl></section><section class="detail-section"><h3>Wilayah layanan</h3><dl>
						<div><dt>Workzone</dt><dd>{selectedTicket.workzone.name}</dd></div>
						<div><dt>Witel / Branch</dt><dd>{selectedTicket.workzone.branch}</dd></div>
						<div><dt>Region</dt><dd>{selectedTicket.workzone.region}</dd></div>
						<div><dt>Area</dt><dd>{selectedTicket.workzone.area}</dd></div>
					</dl></section></div>
				{:else if activeDetailTab === 'technical'}
					<div id="ticket-panel-technical"><section class="detail-section"><h3>Perangkat & gejala</h3><dl>
						<div><dt>Incident Domain</dt><dd>{selectedTicket.incidentDomain ?? selectedTicket.displayDetails?.incidentDomain ?? '—'}</dd></div>
						{#if selectedTicket.cnopEligibility}
							<div>
								<dt>Kelayakan TTR CNOP</dt>
								<dd>
									<span class="status-pill cnop-flag" class:cnop-excluded={selectedTicket.cnopEligibility.flag === 'exclude'}>
										{selectedTicket.cnopEligibility.flag === 'exclude' ? 'Exclude' : 'Include'}
									</span>
									{#if selectedTicket.cnopEligibility.reasons.length}
										<span>{selectedTicket.cnopEligibility.reasons.join(', ')}</span>
									{/if}
								</dd>
							</div>
						{/if}
						<div><dt>Device Name</dt><dd>{selectedTicket.displayDetails?.deviceName ?? '—'}</dd></div>
						<div><dt>Symptom</dt><dd>{selectedTicket.symptom ?? '—'}</dd></div>
						<div><dt>RK Information</dt><dd>{selectedTicket.displayDetails?.rkInformation ?? '—'}</dd></div>
						<div><dt>Node</dt><dd>{selectedTicket.displayDetails?.tknode ?? '—'}</dd></div>
						<div><dt>OLT Hostname</dt><dd>{selectedTicket.displayDetails?.oltHostname ?? '—'}</dd></div>
						<div><dt>Impacted Site</dt><dd>{selectedTicket.displayDetails?.impactedSite ?? '—'}</dd></div>
					</dl></section><section class="detail-section"><h3>Hasil pemeriksaan</h3><dl>
						<div><dt>TSC Result</dt><dd>{selectedTicket.displayDetails?.tscResultCategory ?? selectedTicket.displayDetails?.tscResult ?? '—'}</dd></div>
						<div><dt>SCC Result</dt><dd>{selectedTicket.displayDetails?.sccResult ?? '—'}</dd></div>
						<div><dt>RCA</dt><dd>{selectedTicket.displayDetails?.rca ?? '—'}</dd></div>
						<div><dt>Root Cause</dt><dd>{selectedTicket.displayDetails?.rootCause ?? selectedTicket.displayDetails?.ctsCause ?? '—'}</dd></div>
						<div><dt>Resolution</dt><dd>{selectedTicket.displayDetails?.ctsResolution ?? selectedTicket.displayDetails?.solutionDescription ?? selectedTicket.actualSolution ?? '—'}</dd></div>
						<div><dt>Actual Solution</dt><dd>{selectedTicket.actualSolution ?? '—'}</dd></div>
						<div><dt>Technician</dt><dd>{selectedTicket.assignTo ? `${selectedTicket.assignTo}${selectedTicket.technicianName ? ` · ${selectedTicket.technicianName}` : ''}` : '—'}</dd></div>
						<div><dt>GAUL</dt><dd>{selectedTicket.displayDetails?.gaul ?? '—'}</dd></div>
						<div><dt>LAPUL</dt><dd>—</dd></div>
					</dl></section></div>
				{:else if activeDetailTab === 'sla'}
					<div id="ticket-panel-sla">
						<div class="sla-summary"><span>Usia ticket</span><strong>{formatTicketAge(selectedTicket.reportedAt, selectedTicket.lifecycle, selectedTicket.resolvedAt, currentTimeMilliseconds)}</strong><small>{selectedTicket.lifecycle === 'closed' ? 'Berhenti pada waktu resolve' : 'Dihitung dari tanggal laporan'}</small></div>
						<section class="detail-section"><h3>Batas dan countdown</h3><dl>
							<div><dt>Max TTR</dt><dd>{formatDate(selectedTicket.displayedMaxTtrAt)}</dd></div>
							<div><dt>Acuan Max TTR</dt><dd>{maxTtrSourceLabel(selectedTicket.displayedMaxTtrSource)}</dd></div>
							<div><dt>{selectedTicket.lifecycle === 'closed' ? 'Hasil countdown' : 'Status countdown'}</dt><dd>{countdownLabel(currentCountdownState(selectedTicket), selectedTicket.lifecycle === 'closed')}</dd></div>
							{#if selectedTicket.lifecycle !== 'closed'}
								<div><dt>Sisa waktu</dt><dd>{countdownRemainingLabel(selectedTicket.priorityCountdownAt)}</dd></div>
								<div><dt>Batas countdown</dt><dd>{formatDate(selectedTicket.priorityCountdownAt)}</dd></div>
							{/if}
						</dl></section>
						<section class="detail-section"><h3>Compliance</h3><dl>
							<div><dt>Hasil utama</dt><dd>{ticketComplianceLabels[selectedTicket.compliance] ?? 'Belum Dinilai'}</dd></div>
							<div><dt>Compliance TTR</dt><dd><span class:warning-text={selectedTicket.ttrComplianceStatus === 'not_comply'}>{ticketComplianceLabel(selectedTicket.ttrComplianceStatus)}</span></dd></div>
							<div><dt>Compliance MANJA</dt><dd><span class:warning-text={selectedTicket.manjaTtrComplianceStatus === 'not_comply'}>{ticketComplianceLabel(selectedTicket.manjaTtrComplianceStatus)}</span></dd></div>
						</dl></section>
					</div>
				{:else if activeDetailTab === 'service-history' && selectedTicket.serviceHistoryEnabled}
					{#key selectedTicket.incident}
						<TicketServiceHistory incident={selectedTicket.incident} days={serviceHistoryDays} onDaysChange={(days) => serviceHistoryDays = days} onOpen={openServiceHistoryTicket} {formatDate} />
					{/key}
				{:else}
					<div id="ticket-panel-tracking"><section class="detail-section"><h3>Worklog Summary</h3>{#if selectedTicket.lastUpdatedWorkLog}<p class="worklog-content">{selectedTicket.lastUpdatedWorkLog}</p>{:else}<p class="worklog-empty">Belum ada worklog dari NOSSA.</p>{/if}</section><dl class="tracking-dates"><div><dt>Worklog terakhir</dt><dd>{formatDate(selectedTicket.lastWorkLogAt)}</dd></div><div><dt>Sinkronisasi sumber</dt><dd>{formatDate(selectedTicket.sourceUpdatedAt)}</dd></div><div><dt>Data masuk ke NOSSA</dt><dd>{formatDate(selectedTicket.sourceInsertedAt)}</dd></div></dl><div class="ticket-timeline">
						{#each ticketTimeline(selectedTicket) as event (event.label)}
							<div class="timeline-event"><span class="timeline-dot"></span><div><strong>{event.label}</strong><time datetime={event.value}>{formatDate(event.value)}</time></div></div>
						{:else}
							<p class="worklog-empty">Belum ada informasi waktu untuk ticket ini.</p>
						{/each}
						{#if selectedTicket.lifecycle === 'closed' && !selectedTicket.resolvedAt}<p class="timeline-note">Ticket berstatus closed, tetapi waktu resolve tidak tersedia. Usia ticket tidak dapat dihentikan pada tanggal yang belum tercatat.</p>{/if}
					</div></div>
				{/if}
			<p class="drawer-footnote">Informasi mengikuti data terakhir yang diterima dari NOSSA. Tanda — berarti data tidak tersedia.</p>
			{/if}
		</dialog>
	</div>
{/if}

<style>
	.priority-tabs { display: flex; flex-wrap: wrap; gap: 1rem; margin-bottom: .9rem; border-bottom: 1px solid var(--line); }
	.priority-tabs a { padding: .55rem .15rem; color: inherit; text-decoration: none; border-bottom: 2px solid transparent; }
	.priority-tabs a[aria-current="page"] { border-bottom-color: var(--primary); font-weight: 700; }
	:global(*) { box-sizing: border-box; }
	:global(html) { min-width: 320px; background: var(--canvas); }
	:global(body) { margin: 0; background: var(--canvas); color: var(--text); font: 14px/1.45 Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; -webkit-font-smoothing: antialiased; }
	:global(button), :global(input), :global(select) { font: inherit; }
	:global(button:focus-visible), :global(a:focus-visible), :global(input:focus-visible), :global(select:focus-visible), :global(summary:focus-visible) { outline: 2px solid var(--primary); outline-offset: 2px; }
	.skip-link { position: fixed; z-index: 20; top: 12px; left: 12px; transform: translateY(-150%); padding: 10px 14px; color: #fff; background: var(--primary-deep); border-radius: 6px; }
	.skip-link:focus { transform: translateY(0); }
	.workspace { min-height: 100vh; background: var(--canvas); }
	.main-content { min-width: 0; max-width: 1600px; margin: 0 auto; padding: 0 34px 34px; }
	.topbar { height: 58px; display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid var(--line); }
	.breadcrumb { display: flex; align-items: center; gap: 10px; color: var(--muted); font-size: 12px; }
	.breadcrumb strong { color: var(--text); font-weight: 600; }
	.topbar-actions { display: flex; align-items: center; gap: 17px; }
	.local-status { display: inline-flex; align-items: center; gap: 7px; color: var(--muted); font-size: 11px; }
	.local-status span { width: 7px; height: 7px; border-radius: 50%; background: #629779; }
	.page-heading { display: flex; align-items: end; justify-content: space-between; gap: 20px; padding: 29px 0 22px; }
	.eyebrow { margin: 0 0 7px; color: var(--muted); font-size: 10px; font-weight: 740; letter-spacing: .11em; }
	h1 { margin: 0; font-size: clamp(24px, 2.4vw, 30px); font-weight: 620; letter-spacing: -.035em; }
	.page-description { margin: 7px 0 0; color: var(--muted); font-size: 13px; }
	.page-summary { display: grid; gap: 2px; text-align: right; }
	.page-summary strong { font-size: 22px; font-variant-numeric: tabular-nums; font-weight: 620; }
	.page-summary span { color: var(--muted); font-size: 11px; }
	.filter-panel, .table-panel, .state-card { border: 1px solid var(--line); border-radius: var(--radius-surface); background: var(--surface); }
	.filter-panel { padding: 14px; }
	.filter-form { display: grid; grid-template-columns: minmax(250px, 1.6fr) minmax(160px, .8fr) minmax(170px, .9fr) auto; align-items: end; gap: 11px; }
	.filter-form.bucket-filter-form { grid-template-columns: minmax(250px, 1fr) minmax(160px, .8fr) auto; }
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
	.more-filter-grid .booking-date-filter { min-width: 0; display: grid; align-content: end; gap: 6px; }
	.booking-date-title { color: var(--muted); font-size: 11px; }
	.booking-date-filter label { min-height: 40px; display: flex; align-items: center; gap: 8px; padding: 0 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--canvas); cursor: pointer; }
	.booking-date-filter input { width: 16px; min-height: 16px; height: 16px; margin: 0; padding: 0; accent-color: var(--primary); }
	.booking-date-filter span { color: var(--text) !important; font-size: 12px !important; line-height: 1.35; }
	.filter-validation { margin: 9px 0 0; color: var(--danger-text); font-size: 12px; }
	.text-button { min-height: 36px; padding: 0 5px; border: 0; background: transparent; color: var(--primary); cursor: pointer; font-size: 11px; font-weight: 650; white-space: nowrap; }
	.text-button:hover { text-decoration: underline; }
	.view-tabs { display: flex; gap: 3px; overflow-x: auto; margin: 16px 0 11px; padding-bottom: 1px; border-bottom: 1px solid var(--line); }
	.view-tabs button { min-height: 37px; display: inline-flex; align-items: center; gap: 8px; padding: 0 12px; border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--muted); cursor: pointer; font-size: 11px; white-space: nowrap; }
	.view-tabs button strong { color: var(--muted); font-size: 10px; font-variant-numeric: tabular-nums; }
	.view-tabs button:hover { color: var(--text); }
	.view-tabs button.tab-active { border-bottom-color: var(--primary); color: var(--text); }
	.view-tabs button.tab-active strong { color: var(--text); }
	.overview-panel { margin-bottom: 13px; padding: 13px 14px 11px; border: 1px solid var(--line); border-radius: var(--radius-surface); background: var(--surface); }
	.overview-topline { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
	.overview-total, .overview-lifecycle { display: flex; align-items: baseline; gap: 11px; }
	.overview-total > span, .overview-lifecycle, .overview-footnote, .overview-state { color: var(--muted); font-size: 11px; }
	.overview-total strong { color: var(--text); font-size: 22px; font-variant-numeric: tabular-nums; }
	.overview-lifecycle span { white-space: nowrap; }
	.overview-lifecycle .overview-lifecycle-label { color: var(--muted); font-size: 10px; }
	.overview-lifecycle strong { color: var(--text); font-variant-numeric: tabular-nums; }
	.overview-buckets { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 11px; }
	.overview-buckets a { min-height: 34px; display: inline-flex; align-items: center; gap: 10px; padding: 0 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--canvas); color: var(--muted); cursor: pointer; font-size: 11px; text-decoration: none; }
	.overview-buckets a:hover { border-color: var(--primary); color: var(--text); }
	.overview-buckets strong { color: var(--text); font-variant-numeric: tabular-nums; }
	.overview-footnote { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 4px 14px; margin-top: 9px; font-size: 10px; }
	.overview-state { margin: 0; }
	.pagination-notice { margin: 0 0 12px; border: 1px solid var(--line); border-radius: var(--radius-surface-compact); padding: 10px 12px; color: var(--muted); background: var(--surface); font-size: 12px; }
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
	.incident-link { padding: 0; border: 0; background: transparent; color: var(--text); cursor: pointer; font-size: 12px; font-weight: 720; font-variant-numeric: tabular-nums; }
	.incident-link:hover { color: var(--accent-text); text-decoration: underline; }
	.priority-tag { display: block; width: fit-content; margin-top: 2px; color: #e96c7d; font-size: 9px; }
	.status-pill { width: fit-content; display: inline-flex; align-items: center; gap: 6px; padding: 4px 7px; border: 1px solid var(--line); border-radius: 999px; font-size: 10px; white-space: nowrap; }
	.status-pill i { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
	.cnop-flag { color: var(--lifecycle-open); margin-inline-end: 6px; }
	.cnop-flag.cnop-excluded { color: var(--danger-text); }
	.status-open { color: var(--lifecycle-open); }
	.status-closed { color: var(--lifecycle-close); }
	.status-unknown { color: var(--status-unknown); }
	.bucket-mark { display: inline-block; width: 6px; height: 6px; margin: 0 7px 1px 0; border-radius: 2px; background: #7381a5; }
	.gamas-relation { display: block; color: var(--muted); }
	.bucket-gamas { background: #389e99; }
	.bucket-kpi_customer { background: #6fb88a; }.bucket-kpi_proactive { background: #71a7d4; }.bucket-non_kpi_unspec { background: #c79c55; }.bucket-non_technical { background: #a28acb; }.bucket-sqm_update { background: #d1768a; }.bucket-obsolete { background: #858b9d; }.bucket-unknown { background: #e5b55c; }
	.cell-subtitle { display: block; margin-top: 2px; color: var(--muted); font-size: 10px; }
	.warning-text { color: var(--warning); }
	.danger-text { color: var(--danger-text); }
	.age-cell { font-variant-numeric: tabular-nums; white-space: nowrap; }
	.technician-cell { width: 138px; max-width: 138px; overflow: hidden; }
	.workzone-cell { width: 124px; max-width: 124px; overflow: hidden; }
	.workzone-cell > span,.workzone-cell > .cell-subtitle { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.technician-id { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-variant-numeric: tabular-nums; }
	.technician-name { display: block; max-width: 100%; margin-top: 2px; overflow: hidden; color: var(--muted); font-size: 10px; text-overflow: ellipsis; white-space: nowrap; }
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
	.sqm-dialog-backdrop { z-index: 12; justify-content: center; align-items: center; padding: 18px; }
	.sqm-dialog { position: relative; inset: auto; width: min(460px, 100%); max-height: calc(100vh - 36px); overflow-y: auto; margin: 0; padding: 20px; border: 1px solid var(--line); border-radius: var(--radius-dialog); background: var(--surface); color: var(--text); box-shadow: 0 20px 70px rgba(0,0,0,.38); }
	.sqm-dialog .drawer-header { margin-bottom: 12px; }
	.sqm-dialog-incident { color: var(--muted); font-size: 12px; }
	.sqm-reason-label { display: block; margin: 14px 0 6px; font-size: 12px; font-weight: 700; }
	.sqm-dialog textarea { width: 100%; resize: vertical; border: 1px solid var(--line); border-radius: 7px; padding: 10px; background: var(--surface-soft); color: var(--text); font: inherit; font-size: 12px; }
	.sqm-reason-options { display: grid; gap: 6px; }
	.sqm-reason-options button { min-height: 36px; border: 1px solid var(--line); border-radius: 7px; padding: 6px 10px; color: var(--text); background: var(--surface-soft); cursor: pointer; text-align: left; font: inherit; font-size: 12px; }
	.sqm-reason-options button:hover { border-color: var(--primary); }
	.sqm-reason-options button.sqm-reason-selected { border-color: var(--primary); color: var(--primary); background: color-mix(in srgb, var(--primary) 10%, var(--surface)); }
	.sqm-reason-count { display: block; margin-top: 4px; color: var(--muted); text-align: right; font-size: 10px; }
	.sqm-dialog-error { color: var(--danger-text); font-size: 12px; }
	.sqm-dialog-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 18px; }
	.sqm-action-cell { white-space: nowrap; }
	.validation-worklog { display: -webkit-box; max-width: 340px; overflow: hidden; white-space: pre-wrap; overflow-wrap: anywhere; -webkit-box-orient: vertical; -webkit-line-clamp: 3; line-clamp: 3; color: var(--text); }
	.sqm-action-button { width: 30px; height: 30px; display: inline-flex; align-items: center; justify-content: center; border: 1px solid var(--line); border-radius: 6px; color: var(--accent-text); background: var(--surface-soft); cursor: pointer; }
	.sqm-action-button:hover { border-color: var(--accent-text); background: color-mix(in srgb, var(--accent-text) 9%, var(--surface)); }
	.sqm-action-button:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
	.sqm-action-button svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
	.sqm-action-button svg circle { fill: none; }
	.sqm-action-button.sqm-clear-action { color: var(--danger-text); }
	.ticket-drawer { position: fixed; z-index: 11; inset: 0 0 0 auto; width: min(520px, 100%); max-width: none; max-height: none; height: 100%; margin: 0; overflow-y: auto; padding: 20px 22px 28px; border: 0; border-left: 1px solid var(--line); background: var(--canvas); color: var(--text); box-shadow: -18px 0 54px rgba(0, 0, 0, .25); }
	.drawer-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; padding-bottom: 17px; border-bottom: 1px solid var(--line); }
	.drawer-header h2 { margin: 0; font-size: 21px; font-weight: 660; letter-spacing: -.02em; }
	.drawer-identity { margin: 7px 0 0; color: var(--text); font-size: 13px; font-weight: 630; }
	.drawer-identity-secondary { margin: 3px 0 0; color: var(--muted); font-size: 11px; }
	.drawer-identity-secondary span { padding: 0 5px; color: var(--line-strong, var(--muted)); }
	.drawer-status { display: flex; align-items: center; gap: 10px; margin: 17px 0; color: var(--muted); font-size: 11px; }
	.drawer-status-label { color: var(--muted); font-size: 10px; font-weight: 650; letter-spacing: .04em; text-transform: uppercase; }
	.status-pill.status-source { border-color: color-mix(in srgb, var(--accent) 35%, var(--line)); color: var(--text); font-weight: 700; }
	.status-pill.status-source i { color: var(--accent); }
	.detail-section { padding: 15px 0; border-top: 1px solid var(--line); }
	.tracking-dates { padding-top: 8px; }
	.detail-section h3 { margin: 0 0 10px; font-size: 12px; font-weight: 700; }
	.detail-tabs { position: sticky; top: -20px; z-index: 2; display: flex; gap: 4px; margin: 0 -22px; padding: 8px 22px 0; border-bottom: 1px solid var(--line); background: var(--canvas); }
	.detail-tabs button { min-height: 40px; padding: 0 12px; border: 0; border-bottom: 2px solid transparent; color: var(--muted); background: transparent; font-size: 12px; font-weight: 650; cursor: pointer; }
	.detail-tabs button.active { border-bottom-color: var(--accent); color: var(--text); }
	.detail-tabs button:focus-visible { outline: 2px solid var(--primary); outline-offset: -2px; }
	.detail-tabs-with-history { flex-wrap: wrap; }
	.service-history-back { margin-top: 10px; padding: 5px 0; color: var(--primary); background: transparent; border: 0; text-align: left; cursor: pointer; }
	.service-history-back:disabled { opacity: .5; cursor: default; }
	.sla-summary { display: grid; gap: 4px; margin: 16px 0 4px; padding: 16px; border-left: 3px solid var(--accent); background: var(--surface-soft); }
	.sla-summary span, .sla-summary small { color: var(--muted); font-size: 11px; }
	.sla-summary strong { font-size: 21px; font-variant-numeric: tabular-nums; }
	.ticket-timeline { padding: 18px 2px 4px; }
	.timeline-event { position: relative; display: grid; grid-template-columns: 16px minmax(0, 1fr); gap: 10px; min-height: 66px; }
	.timeline-event:not(:last-of-type)::before { position: absolute; top: 11px; bottom: -1px; left: 5px; width: 1px; background: var(--line); content: ''; }
	.timeline-dot { z-index: 1; width: 11px; height: 11px; margin-top: 2px; border: 2px solid var(--accent); border-radius: 50%; background: var(--canvas); }
	.timeline-event strong, .timeline-event time { display: block; }
	.timeline-event strong { font-size: 12px; font-weight: 650; }
	.timeline-event time { margin-top: 4px; color: var(--muted); font-size: 11px; }
	.timeline-note { margin: 0 0 12px 26px; color: var(--warning); font-size: 11px; }
	.worklog-content { margin: 0; color: var(--text); white-space: pre-wrap; overflow-wrap: anywhere; }
	.worklog-empty { margin: 0; color: var(--muted); }
	dl { display: grid; gap: 0; margin: 0; }
	dl > div { display: grid; grid-template-columns: minmax(130px, .8fr) minmax(0, 1.2fr); gap: 12px; padding: 7px 0; }
	dt { color: var(--muted); font-size: 11px; }
	dd { margin: 0; overflow-wrap: anywhere; color: var(--text); font-size: 11px; text-align: right; }
	.quality-notice { margin-bottom: 14px; padding: 11px 12px; border: 1px solid rgba(229, 181, 92, .35); border-radius: var(--radius-surface-compact); color: var(--warning); font-size: 11px; }
	.quality-notice > p { margin: 4px 0 0; color: var(--muted); }
	.quality-notice ul { display: grid; gap: 5px; margin: 7px 0 0; padding-left: 17px; }
	.drawer-footnote, .drawer-loading, .drawer-error { margin: 12px 0; color: var(--muted); font-size: 11px; }
	.drawer-error { color: var(--danger-text); }
	@media (max-width: 1100px) { .main-content { padding: 0 22px 28px; }.filter-form { grid-template-columns: minmax(220px, 1.4fr) minmax(150px, .9fr) minmax(150px, .9fr); }.filter-form .primary-button { grid-column: 3; }.filter-form.bucket-filter-form { grid-template-columns: minmax(220px, 1fr) minmax(150px, .9fr) auto; }.more-filter-grid { grid-template-columns: repeat(3, minmax(130px, 1fr)); } }
	@media (max-width: 760px) { .main-content { padding: 0 14px 22px; }.topbar { height: 48px; }.local-status { display: none; }.page-heading { padding: 22px 0 16px; }.page-summary { display: none; }.filter-form { grid-template-columns: 1fr 1fr; }.filter-form .search-field { grid-column: 1 / -1; }.filter-form .primary-button { grid-column: 1 / -1; }.more-filter-grid { grid-template-columns: 1fr 1fr; }.view-tabs { margin-top: 12px; }.overview-topline { align-items: flex-start; flex-direction: column; gap: 4px; }.overview-lifecycle { width: 100%; justify-content: space-between; }.overview-footnote, .sync-health { display: grid; }.table-footer { align-items: flex-start; flex-direction: column; }.pagination { width: 100%; justify-content: space-between; }.state-card { align-items: flex-start; flex-wrap: wrap; }.state-card > div { min-width: calc(100% - 52px); }.state-card .secondary-button { margin-left: 48px; }.ticket-drawer { padding: 15px 16px 22px; }.detail-tabs { top: -15px; gap: 0; margin: 0 -16px; padding-right: 10px; padding-left: 10px; }.detail-tabs button { min-height: 38px; padding: 0 9px; font-size: 11px; } }
	@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; scroll-behavior: auto !important; } }
</style>
