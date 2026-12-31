<script lang="ts">
	import { effectiveNossaRequestLimit, nossaBackgroundRequestLimit, nossaManagedRequestLimit } from '@dompis/contracts';
	import type { HistoricalScanSnapshot, RolePageId } from '@dompis/contracts';
	import FullOpenInventoryRecoveryPanel from './FullOpenInventoryRecoveryPanel.svelte';
	import HistoricalScanPanel from './HistoricalScanPanel.svelte';
	import IncidentFocusPanel from './IncidentFocusPanel.svelte';
	import { getContext, onDestroy, onMount } from 'svelte';
	import { page } from '$app/state';

	type LatestRun = {
		id: string;
		origin: string | null;
		status: 'running' | 'succeeded' | 'partial' | 'failed';
		startedAt: string;
		finishedAt: string | null;
		pages: number;
		fetched: string;
		inserted: string;
		updated: string;
		unchanged: string;
		rejected: string;
		durationMs: number;
		upstreamAttempts: number;
		httpSuccesses: number;
		httpRedirects: number;
		httpClientErrors: number;
		httpServerErrors: number;
		httpNetworkErrors: number;
		http429: number;
		gateWaitMs: string;
		gateWaitMaxMs: number;
		gateDatabaseMs: string;
		gateDatabaseMaxMs: number;
		httpResponseMs: string;
		httpResponseMaxMs: number;
		retryAfterCount: number;
		circuitOpenCount: number;
		authPauseCount: number;
		errorCode: string | null;
		lastSuccessfulAt: string | null;
		freshness: 'fresh' | 'stale';
	};
	type SyncControlResponse = {
		control: { pollingEnabled: boolean; requestsPerMinute: number; updatedAt: string; revision: number; updatedBy: string | null };
		worker: { connected: boolean; heartbeatAt: string | null; heartbeatAgeSeconds: number | null; appliedControlRevision: number | null; workerRssMb: number | null; workerHeapUsedMb: number | null; workerExternalMb: number | null; workerUptimeSeconds: number | null };
		pollingStatus: 'disconnected' | 'running' | 'paused';
		cadenceMinutes: { open: 2; closed: 5 };
		asOf: string;
		latestRuns: { open: LatestRun | null; closed: LatestRun | null };
		recentRuns: (LatestRun & { stream: string })[];
		summary24h: { pollingAttempts?: number; backgroundAttempts?: number; runs: number; partialRuns: number; failedRuns: number; longRunning?: number; inserted: string; updated: string; rejected: string; upstreamAttempts: number; http429: number; httpNetworkErrors: number; httpServerErrors: number; gateWaitMs: string; gateDatabaseMs: string; httpResponseMs: string };
		inventory: { startSeconds: number | null; endSeconds: number | null; widthSeconds: number | null; cycleStartedAt: number | null; windowsCompleted: number | null; unresolvedWindows: number | null; lastCycleUnresolvedWindows: number | null; lastCycleWindowsCompleted: number | null; nextCycleAt: number | null; retryAfter: number | null } | null;
	};
	type ApiError = { error?: string };
	type AlertState = { alertKey: string; active: boolean; firstDetectedAt: string | null; lastNotifiedAt: string | null; lastAttemptAt: string | null; lastDeliveryErrorCode: string | null };
	type AlertSettings = { enabled: boolean; telegramChatId: string; openStaleMinutes: number; closedStaleMinutes: number; workerStaleSeconds: number; repeatMinutes: number; updatedAt: string };
	type AuthRecovery = { openedAt: string; open: string | null; closed: string | null };
	type AlertResponse = { settings: AlertSettings; telegramConfigured: boolean; tokenStatus?: 'missing' | 'invalid' | 'configured'; authGatePaused: boolean | null; circuitUntil: string | null; authRecovery: AuthRecovery | null; states: AlertState[] };

	type Reconciliation = {
		enabled: boolean; seedComplete: boolean; due: number; unverified: number; completed: number;
		oldestVerifiedAt: string | null; verifiedLastHour: number; reconciledLastHour: number; completedLastHour: number; completedLastDay: number; oldestDueAt: string | null;
		deferred: { reason: string; count: number; oldestDueAt?: string | null }[];
		gaps: { stream: string; startAt: string; endAt: string; cursorAt: string; unresolved: number; state: string; lastRunId: string | null }[];
		recoveryRetries?: { active: number; needsReview: number; legacyUnresolved: number; overdue: number; oldestAt: string | null; retryEnabled: boolean };
	};
	type RecoveryRetry = { id: string; stream: string; startAt: string; endAt: string; reason: string; attempts: number; revision: string };
	type RecoveryRetryPage = { items: RecoveryRetry[]; nextAfter: string | null };
	let reconciliation = $state<Reconciliation | null>(null);
	let reconciliationMessage = $state('');
	let reconciliationPassword = $state('');
	let reconciliationBusy = $state(false);
	let recoveryRetryPage = $state<RecoveryRetryPage | null>(null);
	let recoveryRetryLoading = $state(false);
	let recoveryRetrySelection = $state<RecoveryRetry | null>(null);
	let recoveryRetryPassword = $state('');
	let recoveryRetryMessage = $state('');

	async function loadRecoveryRetries(after?: string) {
		if (recoveryRetryLoading) return;
		recoveryRetryLoading = true;
		try {
			const path = '/api/admin/nossa-reconciliation/retries';
			recoveryRetryPage = await requestJson<RecoveryRetryPage>(after ? path + '?' + new URLSearchParams({ after }) : path);
		} catch {
			recoveryRetryMessage = 'Daftar subrentang perlu tindakan belum dapat dimuat.';
		} finally {
			recoveryRetryLoading = false;
		}
	}

	async function queueRecoveryRetry(event: SubmitEvent) {
		event.preventDefault();
		const task = recoveryRetrySelection;
		if (!task || !recoveryRetryPassword || recoveryRetryLoading) return;
		recoveryRetryLoading = true;
		recoveryRetryMessage = '';
		try {
			const token = await csrfToken();
			await requestJson('/api/admin/nossa-reconciliation/retries/' + task.id, {
				method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': token },
				body: JSON.stringify({ revision: task.revision, currentPassword: recoveryRetryPassword })
			});
			recoveryRetrySelection = null;
			recoveryRetryMessage = 'Subrentang kembali masuk antrean pemulihan.';
			await loadReconciliation();
		} catch (error) {
			recoveryRetryMessage = error instanceof Error && error.message === 'reauthentication_required'
				? 'Password superadmin tidak cocok.' : 'Retry belum dapat diantrekan. Muat ulang daftar untuk melihat status terbaru.';
		} finally {
			recoveryRetryPassword = '';
			recoveryRetryLoading = false;
		}
		if (!recoveryRetrySelection) await loadRecoveryRetries();
	}

	function recoveryRetryReason(reason: string) {
		if (reason === 'rejected_observations') return 'Observasi ditolak';
		if (reason === 'window_split_required') return 'Rentang tidak dapat dipindai utuh';
		return 'Pemeriksaan rentang gagal';
	}

	async function loadReconciliation(): Promise<void> {
		try {
			reconciliation = await requestJson<Reconciliation>('/api/admin/nossa-reconciliation');
		} catch {
			reconciliation = null;
			reconciliationMessage = 'Status rekonsiliasi belum tersedia.';
		}
	}

	async function toggleReconciliation(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		if (!reconciliation || reconciliationBusy || !reconciliationPassword) return;
		reconciliationBusy = true;
		reconciliationMessage = '';
		try {
			const token = await csrfToken();
			await requestJson('/api/admin/nossa-reconciliation', {
				method: 'PATCH', headers: { 'content-type': 'application/json', 'x-csrf-token': token },
				body: JSON.stringify({ enabled: !reconciliation.enabled, currentPassword: reconciliationPassword })
			});
			await loadReconciliation();
		} catch (error) {
			reconciliationMessage = error instanceof Error && error.message === 'reauthentication_required'
				? 'Password superadmin tidak cocok.' : 'Pengaturan gagal disimpan.';
		} finally {
			reconciliationPassword = '';
			reconciliationBusy = false;
		}
	}

	function formatReconciliationEstimate(hours: number): string {
		if (hours >= 24) return `${Math.ceil(hours / 24)} hari`;
		if (hours >= 1) return `${Math.ceil(hours)} jam`;
		return `${Math.ceil(hours * 60)} menit`;
	}

	function reconciliationReason(reason: string): string {
		const labels: Record<string, string> = {
			not_found: 'Belum ditemukan di kedua endpoint', unconfirmed_observation: 'Observasi perlu verifikasi ulang',
			circuit_open: 'Circuit terbuka', unauthorized: 'Autentikasi ditolak', rate_limited: 'Dibatasi upstream',
			transport_timeout: 'Request melewati batas waktu', transport_exhausted: 'Gangguan upstream',
			sync_run_failed: 'Pemeriksaan gagal',
			closed_lookup_pending: 'Menunggu giliran lookup NOSSA Closed',
			closed_lookup_timeout: 'Lookup NOSSA Closed melewati batas waktu',
			closed_no_confirmation: 'NOSSA Closed belum mengonfirmasi tiket',
			waiting_for_poll_slot: 'Menunggu jeda polling rutin',
			stale_status_date: 'Status sumber lebih lama dari data lokal',
			conflicting_status_date: 'Status berbeda pada waktu sumber yang sama',
			missing_status_date: 'Status sumber berubah tanpa Status_Date',
			stale_source_update: 'Pembaruan sumber lebih lama dari data lokal',
			observation_conflict: 'Observasi konflik, menunggu pemeriksaan ulang'
		};
		return labels[reason] ?? reason;
	}

	function recoveryState(gap: Reconciliation['gaps'][number]): string {
		if (Date.parse(gap.cursorAt) >= Date.parse(gap.endAt)) {
			return gap.unresolved > 0 || gap.state === 'incomplete' ? 'Perlu tindak lanjut' : 'Selesai dipindai';
		}
		const { state } = gap;
		return ({ pending: 'Menunggu', running: 'Berjalan', retryable: 'Menunggu retry', observed: 'Selesai dipindai', incomplete: 'Perlu tindak lanjut' } as Record<string, string>)[state] ?? state;
	}

	function hasMonitoringContract(payload: unknown): payload is SyncControlResponse {
		if (payload === null || typeof payload !== 'object') return false;
		const response = payload as Record<string, unknown>;
		if (!('summary24h' in response) || !('recentRuns' in response) || !('inventory' in response)) return false;
		if (response.summary24h === null || typeof response.summary24h !== 'object') return false;
		const summary = response.summary24h as Record<string, unknown>;
		return typeof summary.inserted === 'string' && Array.isArray(response.recentRuns);
	}

	const canOpen = getContext<((id: RolePageId) => boolean) | undefined>('can-open-dompis-page');
	const pollingStreams = ['open', 'closed'] as const;
	let isLoading = $state(true);
	let isSaving = $state(false);
	let hasPermission = $state(false);
	const tabs = [
		{ id: 'ringkasan', label: 'Ringkasan' },
		{ id: 'polling', label: 'Polling' },
		{ id: 'incident', label: 'Tarik Incident' },
		{ id: 'pemeriksaan', label: 'Pemeriksaan Tiket' },
		{ id: 'notifikasi', label: 'Notifikasi' },
		{ id: 'riwayat', label: 'Riwayat' }
	] as const;

	let activeTab = $derived(tabs.find((tab) => tab.id === page.url.searchParams.get('tab'))?.id ?? 'ringkasan');
	let status = $state<SyncControlResponse | null>(null);
	let inventory = $derived(status?.inventory);
	let nextInventoryCycleAt = $derived(inventory?.nextCycleAt ?? null);
	const activityPageSize = 10;
	let activityPage = $state(1);
	let activityPageCount = $derived(Math.max(1, Math.ceil((status?.recentRuns.length ?? 0) / activityPageSize)));
	let visibleActivityPage = $derived(Math.min(activityPage, activityPageCount));
	let activityStart = $derived((visibleActivityPage - 1) * activityPageSize);
	let visibleRuns = $derived(status?.recentRuns.slice(activityStart, activityStart + activityPageSize) ?? []);
	let pageMessage = $state('');
	let messageTone = $state<'success' | 'error' | 'neutral'>('neutral');
	let requestedRate = $state('20');
	let resumeConfirmation = $state(false);
	let currentPassword = $state('');
	let alertSettings = $state<AlertSettings>({ enabled: false, telegramChatId: '', openStaleMinutes: 10, closedStaleMinutes: 15, workerStaleSeconds: 90, repeatMinutes: 30, updatedAt: '' });
	let alertStates = $state<AlertState[]>([]);
	let authGatePaused = $state<boolean | null>(null);
	let authRecovery = $state<AuthRecovery | null>(null);
	let circuitUntil = $state<string | null>(null);
	let circuitCoolingDown = $derived(circuitUntil !== null && Date.parse(circuitUntil) > Date.parse(status?.asOf ?? ''));
	let recoveryMessage = $state('');
	let confirmGateRecovery = $state(false);
	let telegramConfigured = $state(false);
	let tokenLabel = $state('Menunggu respons API');
	let editingAlerts = $state(false);
	let alertPassword = $state('');
	let recoverPassword = $state('');
	let alertBusy = $state(false);
	let alertMessage = $state('');
	let alertTone = $state<'success' | 'error' | 'neutral'>('neutral');
	const historicalPath = '/api/admin/sync-control/historical-scans';
	let historicalSnapshot = $state<HistoricalScanSnapshot | null>(null);
	let historicalUnavailable = $state(false);
	let historicalSaving = false;
	let historicalRead = 0;

	async function loadHistorical() {
		if (historicalSaving) return;
		const read = ++historicalRead;
		try {
			const snapshot = await requestJson<HistoricalScanSnapshot>(historicalPath);
			if (historicalSaving || read !== historicalRead) return;
			historicalSnapshot = snapshot;
			historicalUnavailable = false;
		} catch {
			if (!historicalSaving && read === historicalRead) historicalUnavailable = true;
		}
	}

	async function submitHistorical(action: 'start' | 'pause' | 'resume', form: {
		id?: string; fromMonth?: string; toMonth?: string; currentPassword?: string;
	}) {
		historicalSaving = true;
		historicalRead++;
		try {
			const token = await csrfToken();
			await requestJson(action === 'start' ? historicalPath : historicalPath + '/' + encodeURIComponent(form.id ?? ''), {
				method: action === 'start' ? 'POST' : 'PATCH',
				headers: { 'content-type': 'application/json', 'x-csrf-token': token },
				body: JSON.stringify(action === 'start'
					? { fromMonth: form.fromMonth, toMonth: form.toMonth, currentPassword: form.currentPassword }
					: { action, ...(action === 'resume' ? { currentPassword: form.currentPassword } : {}) })
			});
		} finally {
			historicalSaving = false;
			await loadHistorical();
		}
	}

	let refreshTimer: ReturnType<typeof setInterval> | undefined;
	let refreshingPanels = false;

	async function refreshVisiblePanels() {
		if (document.visibilityState !== 'visible' || !hasPermission || refreshingPanels) return;
		refreshingPanels = true;
		try {
			const requests: Promise<unknown>[] = [];
			if (!isSaving && ['ringkasan','polling','incident','riwayat','pemeriksaan'].includes(activeTab)) requests.push(loadControl());
			if (!alertBusy && activeTab === 'notifikasi') requests.push(loadAlerts());
			if (activeTab === 'pemeriksaan') {
				if (!reconciliationBusy) requests.push(loadReconciliation());
				requests.push(loadHistorical());
			}
			await Promise.allSettled(requests);
		} finally { refreshingPanels = false; }
	}

	onMount(() => {
		void initializePage();
		refreshTimer = setInterval(() => { void refreshVisiblePanels(); }, 15_000);
		document.addEventListener('visibilitychange', refreshVisiblePanels);
	});

	onDestroy(() => {
		if (refreshTimer) clearInterval(refreshTimer);
		if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', refreshVisiblePanels);
	});

	async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
		const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...init });
		if (!response.ok) {
			let code = `http_${response.status}`;
			try {
				const body = await response.json() as ApiError;
				if (body.error) code = body.error;
			} catch { /* Use the response status when the server body is unavailable. */ }
			throw new Error(code);
		}
		return await response.json() as T;
	}

	async function initializePage(): Promise<void> {
		isLoading = true;
		pageMessage = '';
		try {
			const session = await requestJson<{ globalScope: boolean; permissions: string[] }>('/auth/me');
			hasPermission = session.globalScope && session.permissions.includes('sync.manage');
			if (!hasPermission) {
				pageMessage = 'Halaman ini hanya tersedia untuk superadmin dengan cakupan global.';
				return;
			}
			await loadControl();
			await Promise.all([loadAlerts(), loadReconciliation(), loadHistorical()]);
		} catch {
			pageMessage = 'Sesi tidak aktif atau status worker belum tersedia. Masuk kembali atau coba muat ulang.';
			messageTone = 'error';
		} finally {
			isLoading = false;
		}
	}

	async function loadControl(): Promise<void> {
		try {
			const response = await requestJson<unknown>('/api/admin/sync-control');
			if (!hasMonitoringContract(response)) throw new Error('sync_api_version_mismatch');
			status = response;
			requestedRate = String(effectiveNossaRequestLimit(status.control.requestsPerMinute));
		} catch (cause) {
			if (cause instanceof Error && cause.message === 'forbidden') {
				hasPermission = false;
				pageMessage = 'Hak akses berubah. Masuk kembali atau hubungi superadmin.';
			} else if (cause instanceof Error && cause.message === 'sync_api_version_mismatch') {
				status = null;
				pageMessage = 'Versi halaman dan API sinkronisasi belum cocok. Deploy atau restart API dengan versi terbaru, lalu muat ulang halaman.';
			} else {
				pageMessage = 'Status sinkronisasi belum tersedia. Periksa koneksi database atau muat ulang halaman.';
			}
			messageTone = 'error';
		}
	}

	async function loadAlerts(): Promise<void> {
		try {
			const response = await requestJson<AlertResponse>('/api/admin/sync-alerts');
			if (!editingAlerts) alertSettings = response.settings;
			tokenLabel = response.telegramConfigured ? 'Tersedia di environment API' : response.tokenStatus === 'invalid' ? 'Token terbaca, tetapi formatnya tidak valid' : response.tokenStatus === 'missing' ? 'Proses API belum membaca token' : 'Token belum terdeteksi atau formatnya tidak valid';
			alertStates = response.states;
			authGatePaused = response.authGatePaused ?? null;
			authRecovery = response.authRecovery ?? null;
			circuitUntil = response.circuitUntil ?? null;
			telegramConfigured = response.telegramConfigured;
		} catch {
			authGatePaused = null;
			authRecovery = null;
			circuitUntil = null;
			tokenLabel = 'Status token belum dapat diperiksa';
			alertMessage = 'Status alert belum tersedia. Pastikan migrasi monitoring sudah diterapkan lalu muat ulang.';
			alertTone = 'error';
		}
	}

	async function saveAlertSettings(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		if (alertBusy || !alertPassword) return;
		alertBusy = true;
		alertMessage = '';
		try {
			const token = await csrfToken();
			await requestJson('/api/admin/sync-alerts', { method: 'PATCH', headers: { 'content-type': 'application/json', 'x-csrf-token': token }, body: JSON.stringify({ enabled: alertSettings.enabled, telegramChatId: alertSettings.telegramChatId, openStaleMinutes: Number(alertSettings.openStaleMinutes), closedStaleMinutes: Number(alertSettings.closedStaleMinutes), workerStaleSeconds: Number(alertSettings.workerStaleSeconds), repeatMinutes: Number(alertSettings.repeatMinutes), currentPassword: alertPassword }) });
			editingAlerts = false;
			alertMessage = 'Pengaturan monitoring tersimpan.';
			alertTone = 'success';
			alertPassword = '';
			await loadAlerts();
		} catch (cause) {
			alertTone = 'error';
			alertMessage = cause instanceof Error && cause.message === 'telegram_configuration_required'
				? 'Atur TELEGRAM_BOT_TOKEN di environment API dan isi chat ID sebelum mengaktifkan alert.'
				: cause instanceof Error && cause.message === 'reauthentication_required' ? 'Password superadmin tidak cocok.' : 'Pengaturan belum tersimpan. Periksa koneksi dan coba lagi.';
		} finally { alertBusy = false; }
	}

	async function sendTestAlert(): Promise<void> {
		if (alertBusy) return;
		alertBusy = true;
		try {
			const token = await csrfToken();
			await requestJson('/api/admin/sync-alerts/test', { method: 'POST', headers: { 'x-csrf-token': token } });
			alertTone = 'success'; alertMessage = 'Pesan uji berhasil dikirim ke Telegram.';
		} catch { alertTone = 'error'; alertMessage = 'Pesan uji gagal. Cek token API, chat ID, dan izin bot di Telegram.'; }
		finally { alertBusy = false; await loadAlerts(); }
	}

	async function recoverAuthGate(): Promise<void> {
		if (alertBusy || !recoverPassword || !confirmGateRecovery || authGatePaused !== true) return;
		alertBusy = true;
		recoveryMessage = '';
		try {
			const token = await csrfToken();
			await requestJson('/api/admin/sync-alerts/recover-auth', { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': token }, body: JSON.stringify({ currentPassword: recoverPassword }) });
			recoveryMessage = 'Gate autentikasi dibuka. Hasil pemulihan diperiksa melalui polling rutin.';
			confirmGateRecovery = false;
			recoverPassword = '';
			await loadControl(); await loadAlerts();
		} catch (cause) {
			recoveryMessage = cause instanceof Error && cause.message === 'reauthentication_required'
				? 'Password superadmin tidak cocok.'
				: cause instanceof Error && cause.message === 'auth_gate_not_recoverable'
					? 'Gate sudah terbuka atau masih menunggu request aktif selesai. Muat ulang status sebelum mencoba lagi.'
					: 'Gate belum berhasil dibuka. Muat ulang halaman lalu coba lagi.';
		} finally { alertBusy = false; }
	}

	function alertLabel(key: string): string {
		return ({ worker_missing: 'Worker berhenti mengirim heartbeat', auth_paused: 'Autentikasi NOSSA ditolak', open_stale: 'Polling tiket open terlambat', closed_stale: 'Polling tiket closed terlambat', reconciliation_stale: 'Verifikasi tiket terlambat lebih dari 24 jam' } as Record<string, string>)[key] ?? 'Kondisi monitoring';
	}

	function alertState(key: string): AlertState | undefined { return alertStates.find((item) => item.alertKey === key); }

	async function csrfToken(): Promise<string> {
		const payload = await requestJson<{ csrfToken: string }>('/auth/csrf');
		return payload.csrfToken;
	}

	async function saveControl(patch: { pollingEnabled?: boolean; requestsPerMinute?: number; currentPassword?: string }): Promise<void> {
		if (isSaving) return;
		isSaving = true;
		pageMessage = '';
		try {
			const token = await csrfToken();
			await requestJson<{ control: SyncControlResponse['control'] }>('/api/admin/sync-control', {
				method: 'PATCH',
				headers: { 'content-type': 'application/json', 'x-csrf-token': token },
				body: JSON.stringify(patch)
			});
			messageTone = 'success';
			pageMessage = patch.pollingEnabled === true ? 'Polling dilanjutkan.' : patch.pollingEnabled === false ? 'Polling dijeda.' : 'Batas request diperbarui.';
			resumeConfirmation = false;
			currentPassword = '';
			await loadControl();
		} catch (cause) {
			messageTone = 'error';
			pageMessage = cause instanceof Error && cause.message === 'reauthentication_required'
				? 'Password superadmin tidak cocok. Coba lagi.'
				: cause instanceof Error && cause.message === 'worker_not_connected'
					? 'Worker belum terhubung. Polling tidak bisa dilanjutkan sampai worker aktif.'
				: cause instanceof Error && cause.message === 'csrf_rejected'
					? 'Sesi keamanan kedaluwarsa. Muat ulang halaman lalu coba lagi.'
					: 'Perubahan belum tersimpan. Periksa koneksi dan coba lagi.';
		} finally {
			isSaving = false;
		}
	}

	function beginResume(): void {
		resumeConfirmation = true;
		pageMessage = '';
	}

	async function confirmResume(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		if (!currentPassword) return;
		await saveControl({ pollingEnabled: true, currentPassword });
	}

	async function pausePolling(): Promise<void> {
		await saveControl({ pollingEnabled: false });
	}

	async function saveRate(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		const parsedRate = Number(requestedRate);
		if (!Number.isInteger(parsedRate) || parsedRate < 1 || parsedRate > nossaManagedRequestLimit) {
			messageTone = 'error';
			pageMessage = 'Masukkan batas antara 1 dan 40 request per menit.';
			return;
		}
		await saveControl({ requestsPerMinute: parsedRate });
	}

	function formatTimestamp(timestamp: string | null): string {
		if (!timestamp) return '—';
		return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(new Date(timestamp));
	}

	function formatCount(value: string): string {
		try { return new Intl.NumberFormat('id-ID').format(BigInt(value)); }
		catch { return '—'; }
	}

	function formatDuration(ms: number): string {
		if (!Number.isFinite(ms) || ms < 0) return '—';
		if (ms < 1000) return `${Math.round(ms)} ms`;
		if (ms < 60_000) return `${(ms / 1000).toFixed(1)} dtk`;
		return `${Math.floor(ms / 60_000)} mnt ${Math.floor(ms % 60_000 / 1000)} dtk`;
	}

	function formatMsTotal(value: string): string { return formatDuration(Number(value)); }
	function formatBytesMb(value: number | null): string { return value === null ? '—' : `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(value)} MB`; }
	function originLabel(origin: string | null): string {
		if (origin === 'open_inventory') return 'Inventory open';
		if (origin === 'weekly_review') return 'Review mingguan';
		if (origin === 'full_open_recovery') return 'Full Open Inventory Recovery';
		if (origin === 'historical_review') return 'Pemeriksaan tiket lama';
		if (origin === 'incident_review') return 'Review tiket';
		if (origin === 'reconciliation') return 'Rekonsiliasi targeted';
		if (origin === 'scheduled_poll') return 'Polling rutin';
		return origin ?? '—';
	}
	function streamLabel(stream: string): string { return stream === 'open' ? 'Open' : stream === 'closed' ? 'Closed' : stream; }


	function runLabel(value: LatestRun['status']): string {
		if (value === 'succeeded') return 'Sukses';
		if (value === 'partial') return 'Parsial';
		if (value === 'failed') return 'Gagal';
		return 'Berjalan';
	}
</script>

<svelte:head>
	<title>Sinkronisasi · DOMPIS</title>
	<meta name="description" content="Status dan pengaturan polling sinkronisasi NOSSA." />
	<meta name="theme-color" content="#111820" />
</svelte:head>

<main class="sync-page">
	<section class="page-heading">
		<div><h1>Sinkronisasi NOSSA</h1><p>Kelola polling, pemeriksaan tiket, dan notifikasi NOSSA.</p></div>
		<button class="refresh-button" type="button" onclick={() => void Promise.all([loadControl(), loadAlerts(), loadReconciliation(), loadHistorical()])} disabled={isLoading || isSaving} aria-label="Muat ulang status">Muat ulang</button>
	</section>

	{#if isLoading}
		<section class="notice" aria-live="polite">Memuat status worker…</section>
	{:else if !hasPermission}
		<section class="notice access-denied" role="alert"><strong>Akses tidak tersedia</strong><p>{pageMessage || 'Halaman ini hanya tersedia untuk superadmin global.'}</p><a href="/">Kembali ke beranda</a></section>
	{:else if status}
		{#if pageMessage}<p class:message-error={messageTone === 'error'} class:message-success={messageTone === 'success'} class="message" role={messageTone === 'error' ? 'alert' : 'status'}>{pageMessage}</p>{/if}
		<section class="status-strip" aria-label="Status worker">
			<div class="status-primary"><span class:state-running={status.pollingStatus === 'running'} class:state-paused={status.pollingStatus === 'paused'} class:state-offline={status.pollingStatus === 'disconnected'} class="status-dot"></span>
				<div><strong>{status.worker.connected ? 'Worker terhubung' : 'Worker tidak terhubung'}</strong><p>{#if status.worker.connected}Heartbeat {status.worker.heartbeatAgeSeconds ?? 0} detik lalu{:else}Tidak ada heartbeat dalam 45 detik terakhir{/if}</p></div>
			</div>
			<div class="status-meta"><strong>{status.control.pollingEnabled ? 'Polling aktif' : 'Polling dijeda'}</strong><span>Revisi konfigurasi <strong>{status.control.revision}</strong></span><span>Diubah {formatTimestamp(status.control.updatedAt)}</span></div>
		</section>
		<nav class="sync-tabs" aria-label="Bagian sinkronisasi">
			{#each tabs as tab (tab.id)}
				<a href={tab.id === 'ringkasan' ? '/admin/sync' : `?tab=${tab.id}`}
					aria-current={activeTab === tab.id ? 'page' : undefined}>{tab.label}</a>
			{/each}
		</nav>

		<div hidden={activeTab !== 'ringkasan'}>
			<section class="panel alert-panel" aria-labelledby="gate-heading">
				<div class="panel-heading">
					<div>
						<h2 id="gate-heading">{authGatePaused === true ? 'Autentikasi NOSSA ditolak' : circuitCoolingDown ? 'Menunggu jeda request NOSSA' : authGatePaused === false ? 'Gate NOSSA terbuka' : 'Status gate belum dapat dipastikan'}</h2>
						{#if authGatePaused === true}
							<p>Worker menahan request setelah NOSSA membalas 401. Periksa kredensial pada server worker sebelum membuka gate.</p>
						{:else if circuitCoolingDown}
							<p>Worker menunggu hingga {formatTimestamp(circuitUntil)} sebelum mencoba lagi.</p>
						{:else if authGatePaused === false && authRecovery}
							<p>Gate dibuka {formatTimestamp(authRecovery.openedAt)}. {authRecovery.open && authRecovery.closed ? 'Polling open dan closed telah berhasil.' : status.control.pollingEnabled ? 'Menunggu hasil polling baru.' : 'Polling dijeda.'}</p>
						{/if}
					</div>
				</div>
				{#if recoveryMessage}<p class="message" role="status">{recoveryMessage}</p>{/if}
				{#if authGatePaused === true}
					<form class="recover-form" onsubmit={(event) => { event.preventDefault(); void recoverAuthGate(); }}>
						<label class="toggle-row"><input type="checkbox" bind:checked={confirmGateRecovery} /><span>Kredensial NOSSA pada worker sudah diperiksa.</span></label>
						<label for="recover-password">Password superadmin<input id="recover-password" bind:value={recoverPassword} type="password" autocomplete="current-password" required maxlength="1024" /></label>
						<button class="danger-button" type="submit" disabled={alertBusy || !recoverPassword || !confirmGateRecovery}>{alertBusy ? 'Memulihkan…' : 'Buka kembali gate NOSSA'}</button>
					</form>
				{:else if authGatePaused === false && !status.control.pollingEnabled && status.worker.connected}
					<a class="quiet-button" href="?tab=polling#polling-heading" onclick={beginResume}>Lanjutkan polling</a>
				{/if}
				<div class="runtime-grid">
					{#each pollingStreams as stream (stream)}
						<div class="runtime-stat">
							<span>Tiket {stream}</span>
							<strong>{formatTimestamp(status.latestRuns[stream]?.lastSuccessfulAt ?? null)}</strong>
							<small>Siklus valid terakhir</small>
							{#if authGatePaused === false && authRecovery}
								<small>{authRecovery[stream] ? 'Berhasil setelah gate dibuka' : 'Menunggu verifikasi setelah gate dibuka'}</small>
							{/if}
						</div>
					{/each}
				</div>
			</section>

			<section class="panel runtime-panel" aria-labelledby="runtime-heading">
				<div class="panel-heading"><div><h2 id="runtime-heading">Kondisi runtime · 24 jam</h2><p>Agregat aktivitas worker dan waktu yang digunakan. Data diperbarui otomatis tiap 15 detik.</p></div><span class="runtime-updated">Snapshot {formatTimestamp(status.asOf)}</span></div>
				<div class="runtime-grid">
					<div class="runtime-stat"><span>Run</span><strong>{status.summary24h.runs}</strong><small>{status.summary24h.partialRuns} parsial · {status.summary24h.failedRuns} gagal</small>
						{#if status.summary24h.longRunning}<small>{status.summary24h.longRunning} berjalan lebih dari 30 menit</small>{/if}
					</div>
					<div class="runtime-stat"><span>Ticket berubah</span><strong>+{formatCount(status.summary24h.inserted)} / ~{formatCount(status.summary24h.updated)}</strong><small>baru / diperbarui</small></div>
					<div class="runtime-stat"><span>Request upstream</span><strong>{status.summary24h.upstreamAttempts}</strong><small>{status.summary24h.http429} rate limit · {status.summary24h.httpNetworkErrors + status.summary24h.httpServerErrors} gangguan</small></div>
					<div class="runtime-stat"><span>Waktu kumulatif</span><strong>{formatMsTotal(status.summary24h.httpResponseMs)}</strong><small>respons provider · gate DB {formatMsTotal(status.summary24h.gateDatabaseMs)}</small></div>
				</div>
				<div class="worker-runtime"><span>Worker</span><strong>RSS {formatBytesMb(status.worker.workerRssMb)}</strong><span>Heap {formatBytesMb(status.worker.workerHeapUsedMb)}</span><span>External {formatBytesMb(status.worker.workerExternalMb)}</span><span>Uptime {formatDuration((status.worker.workerUptimeSeconds ?? 0) * 1000)}</span></div>
			</section>
		</div>

		<div hidden={activeTab !== 'polling'}>
			<div class="control-grid">
				<section class="panel polling-panel" aria-labelledby="polling-heading">
					<div class="panel-heading"><div><h2 id="polling-heading">Polling</h2><p>Jadwal sinkronisasi yang berjalan saat worker terhubung.</p></div></div>
					<dl class="cadence-list"><div><dt>Ticket open</dt><dd>Setiap {status.cadenceMinutes.open} menit</dd></div><div><dt>Ticket closed</dt><dd>Setiap {status.cadenceMinutes.closed} menit</dd></div></dl>
					{#if status.control.pollingEnabled}
						<button class="danger-button" type="button" onclick={pausePolling} disabled={isSaving}>{isSaving ? 'Menyimpan…' : 'Jeda polling'}</button>
					{:else if resumeConfirmation}
						<form class="resume-form" onsubmit={confirmResume}>
							<label for="resume-password">Konfirmasi password superadmin</label>
							<input id="resume-password" bind:value={currentPassword} type="password" autocomplete="current-password" required maxlength="1024" />
							<div class="form-actions"><button class="primary-button" type="submit" disabled={isSaving || !currentPassword}>{isSaving ? 'Menyimpan…' : 'Konfirmasi lanjutkan'}</button><button class="quiet-button" type="button" onclick={() => { resumeConfirmation = false; currentPassword = ''; }}>Batal</button></div>
						</form>
					{:else}
						<button class="primary-button" type="button" onclick={beginResume} disabled={!status.worker.connected || authGatePaused === true}>Lanjutkan polling</button>
						{#if !status.worker.connected}<p class="fine-print">Worker harus terhubung sebelum polling dapat dilanjutkan.</p>{/if}
					{/if}
					{#if authGatePaused === true}<p class="fine-print">Pulihkan gate NOSSA di <a href="?tab=ringkasan#gate-heading">Ringkasan</a> untuk mengirim request baru.</p>{/if}
					<p class="fine-print">Pause menghentikan request berikutnya setelah request yang sedang berjalan selesai. Systemd tetap mengelola proses worker.</p>
				</section>

				<section class="panel rate-panel" aria-labelledby="rate-heading">
					<div class="panel-heading"><div><h2 id="rate-heading">Batas request</h2><p>Batas bersama untuk request ke provider NOSSA.</p></div></div>
					<form class="rate-form" onsubmit={saveRate}>
						<label for="request-rate">Request per menit</label>
						<div class="rate-input-row"><input id="request-rate" bind:value={requestedRate} type="number" min="1" max={nossaManagedRequestLimit} step="1" inputmode="numeric" required /><span>request/menit</span><button class="secondary-button" type="submit" disabled={isSaving || Number(requestedRate) === status.control.requestsPerMinute}>{isSaving ? 'Menyimpan…' : 'Simpan'}</button></div>
						<p class="fine-print">Batas efektif {effectiveNossaRequestLimit(status.control.requestsPerMinute)} request/menit. Polling Open dan Closed didahulukan. Pekerjaan latar memakai slot tersisa, maksimal {nossaBackgroundRequestLimit} request/menit.</p>
						{#if status.summary24h.pollingAttempts !== undefined && status.summary24h.backgroundAttempts !== undefined}
							<p class="fine-print">24 jam terakhir · {formatCount(String(status.summary24h.pollingAttempts))} request polling · {formatCount(String(status.summary24h.backgroundAttempts))} request latar.</p>
						{/if}
						{#if authGatePaused === true}
							<p class="fine-print">Request ditahan sampai gate autentikasi dibuka.</p>
						{:else if !status.control.pollingEnabled}
							<p class="fine-print">Polling dan request latar sedang dijeda.</p>
						{:else if status.latestRuns.open?.status === 'running' || status.latestRuns.closed?.status === 'running'}
							<p class="fine-print">Pekerjaan latar menunggu polling yang sedang berjalan.</p>
						{:else if [status.latestRuns.open, status.latestRuns.closed].some((run) => run?.errorCode === 'rate_limited' || run?.errorCode === 'circuit_open')}
							<p class="fine-print">Polling terakhir tertahan oleh pembatas provider atau circuit breaker. Pekerjaan latar menunggu polling sehat kembali.</p>
						{/if}
					</form>
				</section>
			</div>

			<section class="panel runs-panel" aria-labelledby="runs-heading">
				<div class="panel-heading runs-heading"><div><h2 id="runs-heading">Siklus terbaru</h2><p>Ringkasan per stream; data ticket dan payload provider tidak ditampilkan.</p></div><span class="best-effort">Sinkronisasi best-effort</span></div>
				<div class="run-grid">
					{#each [{ key: 'open', label: 'Ticket open', run: status.latestRuns.open }, { key: 'closed', label: 'Ticket closed', run: status.latestRuns.closed }] as item (item.key)}
						<article class="run-section">
							<div class="run-title"><h3>{item.label}</h3>{#if item.run}<span class:run-success={item.run.status === 'succeeded'} class:run-warning={item.run.status === 'partial' || item.run.status === 'running'} class:run-error={item.run.status === 'failed'} class="run-state">{runLabel(item.run.status)}</span>{/if}</div>
							{#if item.run}
								<p class="run-time">Mulai {formatTimestamp(item.run.startedAt)}{#if item.run.finishedAt} · selesai {formatTimestamp(item.run.finishedAt)}{/if}</p>
								<p class="run-freshness" class:run-stale={item.run.freshness === 'stale'}>{item.run.freshness === 'stale' ? 'Siklus terlambat' : 'Siklus terkini'} · terakhir sukses {formatTimestamp(item.run.lastSuccessfulAt)}</p>
								<dl class="run-metrics"><div><dt>Halaman</dt><dd>{item.run.pages}</dd></div><div><dt>Diambil</dt><dd>{formatCount(item.run.fetched)}</dd></div><div><dt>Ditambahkan</dt><dd>{formatCount(item.run.inserted)}</dd></div><div><dt>Diubah</dt><dd>{formatCount(item.run.updated)}</dd></div><div><dt>Tetap</dt><dd>{formatCount(item.run.unchanged)}</dd></div><div><dt>Ditolak</dt><dd>{formatCount(item.run.rejected)}</dd></div></dl>
								{#if item.run.errorCode}<p class="run-error-code">Kode: {item.run.errorCode}</p>{/if}
							{:else}<p class="empty-run">Belum ada siklus tersimpan.</p>{/if}
						</article>
					{/each}
				</div>
				<p class="coverage-note">Status sukses menunjukkan siklus selesai, bukan jaminan bahwa seluruh data provider telah tercakup.</p>
			</section>
		</div>

		<div hidden={activeTab !== 'incident'}>
			<IncidentFocusPanel visible={activeTab === 'incident'} pollingEnabled={status.control.pollingEnabled} workerConnected={status.worker.connected}
				authGatePaused={authGatePaused} circuitUntil={circuitUntil} />
		</div>

		<div hidden={activeTab !== 'pemeriksaan'}>
			<section class="check-group" aria-labelledby="routine-checks-heading">
				<header class="check-group-heading"><h2 id="routine-checks-heading">Pemeriksaan rutin</h2></header>

				<section class="panel reconciliation-panel" aria-labelledby="reconciliation-heading">
					<div class="panel-heading">
						<div><h3 id="reconciliation-heading">Rekonsiliasi tiket NOSSA</h3>
							<p>Worker memeriksa ulang tiket yang dipantau sampai sumber mengonfirmasi status CLOSED.</p></div>
						{#if reconciliation}<span class="run-state" class:run-success={reconciliation.enabled} class:run-warning={!reconciliation.enabled}>{reconciliation.enabled ? 'Aktif' : 'Dijeda'}</span>{/if}
					</div>
					{#if reconciliation}
						<dl class="reconciliation-metrics">
							<div>
								<dt>Jatuh tempo</dt>
								<dd>{formatCount(String(reconciliation.due))} tiket</dd>
								<dd class="metric-note">Tertua {formatTimestamp(reconciliation.oldestDueAt)}</dd>
							</div>
							<div>
								<dt>Belum pernah diverifikasi</dt>
								<dd>{formatCount(String(reconciliation.unverified))} tiket</dd>
							</div>
							<div>
								<dt>Rekonsiliasi terarah</dt>
								<dd>{formatCount(String(reconciliation.reconciledLastHour))} tiket/jam</dd>
								<dd class="metric-note">{formatCount(String(reconciliation.verifiedLastHour))} tiket aktif diperiksa lewat polling atau rekonsiliasi dalam 1 jam</dd>
								<dd class="metric-note">Verifikasi tertua {formatTimestamp(reconciliation.oldestVerifiedAt)}</dd>
							</div>
							<div>
								<dt>Terkonfirmasi CLOSED</dt>
								<dd>{formatCount(String(reconciliation.completedLastDay))} tiket dalam 24 jam</dd>
								<dd class="metric-note">{formatCount(String(reconciliation.completedLastHour))} dalam 1 jam · {formatCount(String(reconciliation.completed))} selesai total</dd>
							</div>
						</dl>
						{#if reconciliation.enabled && reconciliation.seedComplete && reconciliation.due > 0 && reconciliation.reconciledLastHour > 0}
							<p class="fine-print">Proyeksi antrean {formatReconciliationEstimate(reconciliation.due / reconciliation.reconciledLastHour)} berdasarkan pencarian nomor incident dalam satu jam terakhir. Polling rutin juga dapat mengurangi antrean.</p>
						{/if}
						{#if reconciliation.enabled && !reconciliation.seedComplete}<p class="fine-print">Worker sedang mendaftarkan tiket yang sudah ada.</p>{/if}
						{#if reconciliation.deferred.length}
							<details class="check-details">
								<summary>Alasan penundaan</summary>
								<ul>
									{#each reconciliation.deferred as item (item.reason)}
										<li><strong>{reconciliationReason(item.reason)}</strong><span>{formatCount(String(item.count))} tiket menunggu pemeriksaan ulang{item.oldestDueAt ? ' · jatuh tempo tertua ' + formatTimestamp(item.oldestDueAt) : ''}</span></li>
									{/each}
								</ul>
							</details>
						{/if}
						{#if reconciliation.recoveryRetries}
							{@const recovery = reconciliation.recoveryRetries}
							<details class="check-details" ontoggle={(event) => { if (event.currentTarget.open && !recoveryRetryPage) void loadRecoveryRetries(); }}>
								<summary>Antrean tindak lanjut recovery</summary>
								<p>{recovery.active} otomatis · {recovery.overdue} terlambat · {recovery.needsReview} perlu tindakan · {recovery.legacyUnresolved} catatan lama</p>
								{#if recovery.oldestAt}<p>Rentang tertua {formatTimestamp(recovery.oldestAt)}</p>{/if}
								{#if !recovery.retryEnabled}<p>Retry subrentang belum aktif.</p>{/if}
								{#if recoveryRetryPage}
									<ul>
										{#each recoveryRetryPage.items as task (task.id)}
											<li>
												<strong>{task.stream === 'open' ? 'Open' : 'Closed'} · {formatTimestamp(task.startAt)} – {formatTimestamp(task.endAt)}</strong>
												<span>{recoveryRetryReason(task.reason)} · {task.attempts} percobaan</span>
												{#if recovery.retryEnabled}
													<button type="button" class="refresh-button" disabled={recoveryRetryLoading} onclick={() => {
														recoveryRetrySelection = task;
														recoveryRetryPassword = '';
													}}>Pilih untuk retry</button>
												{/if}
											</li>
											{:else}
												<li>Tidak ada subrentang siap ditindaklanjuti secara manual.</li>
											{/each}
									</ul>
									<button type="button" class="refresh-button" disabled={recoveryRetryLoading} onclick={() => void loadRecoveryRetries()}>Muat ulang daftar</button>
									{#if recoveryRetryPage.nextAfter}
										<button type="button" class="refresh-button" disabled={recoveryRetryLoading} onclick={() => {
											const next = recoveryRetryPage?.nextAfter;
											if (next) void loadRecoveryRetries(next);
										}}>Subrentang berikutnya</button>
									{/if}
								{/if}
								{#if recoveryRetrySelection}
									<form class="alert-settings-form reconciliation-form" onsubmit={queueRecoveryRetry}>
										<p>Retry {formatTimestamp(recoveryRetrySelection.startAt)} – {formatTimestamp(recoveryRetrySelection.endAt)}</p>
										<label>Konfirmasi password superadmin<input type="password" autocomplete="current-password" bind:value={recoveryRetryPassword} required maxlength="1024" /></label>
										<button class="primary-button" type="submit" disabled={recoveryRetryLoading || !recoveryRetryPassword}>Antrekan retry</button>
									</form>
								{/if}
								{#if recoveryRetryMessage}<p role="status">{recoveryRetryMessage}</p>{/if}
							</details>
						{/if}
						{#if reconciliation.gaps.length}
							<details class="check-details">
								<summary>Pemulihan rentang perubahan</summary>
								<ul>
									{#each reconciliation.gaps as gap (gap.stream + ':' + gap.endAt)}
										{@const scanPosition = Date.parse(gap.cursorAt) < Date.parse(gap.endAt) ? ' · Posisi pindai ' + formatTimestamp(gap.cursorAt) : ''}
										<li>
											<strong>{gap.stream === 'open' ? 'Open' : 'Closed'} · {formatTimestamp(gap.startAt)} – {formatTimestamp(gap.endAt)}</strong>
											<span>{recoveryState(gap)}{scanPosition} · {gap.unresolved} subrentang perlu verifikasi{gap.lastRunId ? ' · run ' + gap.lastRunId : ''}</span>
										</li>
									{/each}
								</ul>
							</details>
						{/if}
						<form class="alert-settings-form reconciliation-form" onsubmit={toggleReconciliation}>
							<label>Konfirmasi password superadmin<input type="password" autocomplete="current-password" bind:value={reconciliationPassword} required maxlength="1024" /></label>
							<button class="primary-button" type="submit" disabled={reconciliationBusy || !reconciliationPassword}>{reconciliation.enabled ? 'Jeda rekonsiliasi' : 'Aktifkan rekonsiliasi'}</button>
						</form>
					{/if}
					{#if reconciliationMessage}<p role="status">{reconciliationMessage}</p>{/if}
				</section>

				<section class="panel inventory-panel" aria-labelledby="inventory-heading">
					<div class="panel-heading">
						<div><h3 id="inventory-heading">Inventory Open 90 hari</h3><p>Pemeriksaan bertahap tiket open berdasarkan Status Date (WIB).</p></div>
						{#if !inventory}
							<span class="inventory-state">Belum dimulai</span>
						{:else if nextInventoryCycleAt !== null}
							<span class="inventory-state">{nextInventoryCycleAt * 1000 > Date.parse(status.asOf) ? 'Menunggu jadwal berikutnya' : 'Menunggu slot berikutnya'}</span>
						{:else if inventory.retryAfter && inventory.retryAfter * 1000 > Date.parse(status.asOf)}
							<span class="inventory-state">Menunggu retry</span>
						{:else}
							<span class="inventory-state">Siklus berjalan</span>
						{/if}
					</div>
					{#if inventory}
						<div class="inventory-grid">
							<div><span>Hasil siklus terakhir</span><strong>{inventory.lastCycleWindowsCompleted ?? '—'} jendela selesai</strong><small>{inventory.lastCycleUnresolvedWindows ?? 0} jendela perlu dicoba ulang</small></div>
							{#if nextInventoryCycleAt !== null}
								<div><span>Siklus berikutnya</span><strong>Belum dimulai</strong></div>
							{:else}
								<div><span>Posisi siklus aktif</span><strong>{inventory.windowsCompleted ?? 0} jendela selesai</strong><small>Mulai {inventory.cycleStartedAt ? formatTimestamp(new Date(inventory.cycleStartedAt * 1000).toISOString()) : '—'}</small></div>
							{/if}
							<div>
								<span>Jadwal / jeda retry</span>
								<strong>{inventory.nextCycleAt ? formatTimestamp(new Date(inventory.nextCycleAt * 1000).toISOString()) : 'Belum dijadwalkan'}</strong>
								<small>{#if inventory.retryAfter}Retry setelah {formatTimestamp(new Date(inventory.retryAfter * 1000).toISOString())}{:else}Tidak ada retry tertunda{/if}</small>
							</div>
						</div>
					{:else}
						<p class="empty-run">Belum ada checkpoint inventory. Data akan tampil setelah worker menjalankan siklus inventory.</p>
					{/if}
				</section>
			</section>

			<section class="check-group" aria-labelledby="historical-checks-heading">
				<header class="check-group-heading">
					<h2 id="historical-checks-heading">Pemulihan historis</h2>
					{#if canOpen?.('incident')}<a class="secondary-button incident-shortcut" href="/admin/nossa-ingestion">Tarik Incident NOSSA</a>{/if}
				</header>
				<FullOpenInventoryRecoveryPanel active={activeTab === 'pemeriksaan'} />
				<HistoricalScanPanel snapshot={historicalSnapshot} unavailable={historicalUnavailable} submit={submitHistorical} />
			</section>
		</div>

		<div hidden={activeTab !== 'notifikasi'}>
			<section class="panel alert-panel" aria-labelledby="alert-heading">
				<div class="panel-heading"><div><h2 id="alert-heading">Monitoring dan alert Telegram</h2><p>Watchdog pada proses API tetap memeriksa worker saat proses worker berhenti. Pemeriksaan berjalan setiap 30 detik.</p></div><span class:run-success={alertSettings.enabled && telegramConfigured} class:run-warning={!alertSettings.enabled || !telegramConfigured} class="run-state">{alertSettings.enabled && telegramConfigured ? 'Alert aktif' : 'Belum aktif'}</span></div>
				{#if alertMessage}<p class:message-error={alertTone === 'error'} class:message-success={alertTone === 'success'} class="message" role={alertTone === 'error' ? 'alert' : 'status'}>{alertMessage}</p>{/if}
				<div class="alert-config-state"><span>Token bot</span><strong>{tokenLabel}</strong><small>Token tidak disimpan di database dan tidak ditampilkan di browser. Gunakan bot DOMPIS yang sama dengan V2.</small></div>
				<form class="alert-settings-form" oninput={() => { editingAlerts = true; }} onsubmit={saveAlertSettings}>
					<label class="toggle-row"><input type="checkbox" bind:checked={alertSettings.enabled} /><span><strong>Aktifkan notifikasi Telegram</strong><small>Alert baru, pengingat berkala, dan notifikasi saat kondisi pulih.</small></span></label>
					<div class="alert-fields">
						<label for="alert-chat">Chat ID Telegram<input id="alert-chat" bind:value={alertSettings.telegramChatId} maxlength="128" autocomplete="off" placeholder="Contoh: -100… atau ID pengguna" /></label>
						<label for="open-stale">Open dianggap terlambat (menit)<input id="open-stale" bind:value={alertSettings.openStaleMinutes} type="number" min="4" max="1440" step="1" /></label>
						<label for="closed-stale">Closed dianggap terlambat (menit)<input id="closed-stale" bind:value={alertSettings.closedStaleMinutes} type="number" min="5" max="1440" step="1" /></label>
						<label for="worker-stale">Heartbeat worker terlambat (detik)<input id="worker-stale" bind:value={alertSettings.workerStaleSeconds} type="number" min="45" max="3600" step="1" /></label>
						<label for="repeat-alert">Pengingat ulang (menit)<input id="repeat-alert" bind:value={alertSettings.repeatMinutes} type="number" min="5" max="1440" step="1" /></label>
					</div>
					<label for="alert-password">Konfirmasi password superadmin<input id="alert-password" bind:value={alertPassword} type="password" autocomplete="current-password" required maxlength="1024" /></label>
					<div class="form-actions"><button class="primary-button" type="submit" disabled={alertBusy || !alertPassword}>{alertBusy ? 'Menyimpan…' : 'Simpan pengaturan alert'}</button><button class="secondary-button" type="button" onclick={sendTestAlert} disabled={alertBusy || !telegramConfigured || !alertSettings.telegramChatId}>Kirim pesan uji</button></div>
				</form>
				<div class="alert-history"><h3>Status setiap kondisi</h3><ul>{#each ['worker_missing', 'auth_paused', 'open_stale', 'closed_stale', 'reconciliation_stale'] as key (key)}{@const item = alertState(key)}<li><strong>{alertLabel(key)} · {item?.active ? 'Aktif' : 'Normal'}</strong><span>{item?.active ? `Sejak ${formatTimestamp(item.firstDetectedAt)}` : 'Tidak ada kondisi alarm aktif'} · delivery terakhir {formatTimestamp(item?.lastNotifiedAt ?? null)}</span>{#if item?.lastDeliveryErrorCode}<small>Delivery terakhir gagal: {item.lastDeliveryErrorCode}</small>{/if}</li>{/each}</ul></div>
				<p class="fine-print">Alert keterlambatan polling hanya berlaku ketika polling aktif. Alert gate dan heartbeat tetap diperiksa saat polling dijeda. Jika API/server ikut mati, diperlukan monitor eksternal.</p>
			</section>

			<section class="panel alert-panel" aria-labelledby="monitor-heading">
				<div class="panel-heading"><div><h2 id="monitor-heading">Server dan pemantauan eksternal</h2>
				<p>Heartbeat worker {status.worker.connected ? 'diterima' : 'tidak terdeteksi'}. Kepemilikan proses diperiksa saat deploy.</p></div></div>
				<details><summary>Panduan pemeriksaan server</summary>
					<p>Operator server memeriksa unit API, unit worker, dan listener API dengan skrip <code>ops/check-sync-host.sh</code>.</p>
				</details>
				<details><summary>Panduan monitor eksternal</summary>
					<p>Jalankan <code>ops/check-public-health.sh</code> dari server pemantau terpisah. Atur notifikasi gagal dan pulih pada layanan monitor.</p>
				</details>
			</section>
		</div>

		<div hidden={activeTab !== 'riwayat'}>
			<section class="panel activity-panel" aria-labelledby="activity-heading">
				<div class="panel-heading"><div><h2 id="activity-heading">Aktivitas sinkronisasi</h2><p>Hingga 50 siklus terbaru dari polling dan pekerjaan latar.</p></div><span class="runtime-updated">{status.recentRuns.length} aktivitas</span></div>
				<div class="activity-table-wrap"><table class="activity-table"><thead><tr><th>Mulai</th><th>Jenis</th><th>Status</th><th>Durasi</th><th>Diambil</th><th>Baru / diubah</th><th>Request</th><th>Respons avg / max</th><th>Gate avg / max</th></tr></thead><tbody>
					{#each visibleRuns as run (run.id)}
						<tr><td>{formatTimestamp(run.startedAt)}</td><td>{streamLabel(run.stream)}<small>{originLabel(run.origin)}</small></td><td><span class:run-success={run.status === 'succeeded'} class:run-warning={run.status === 'partial' || run.status === 'running'} class:run-error={run.status === 'failed'} class="run-state">{runLabel(run.status)}</span></td><td>{formatDuration(run.durationMs)}</td><td>{formatCount(run.fetched)}</td><td>+{formatCount(run.inserted)} / ~{formatCount(run.updated)}</td><td>{run.upstreamAttempts}<small>{run.http429}× 429 · {run.httpNetworkErrors + run.httpServerErrors} error</small></td><td>{run.upstreamAttempts ? formatDuration(Number(run.httpResponseMs) / run.upstreamAttempts) : '—'} / {formatDuration(run.httpResponseMaxMs)}</td><td>{run.upstreamAttempts ? formatDuration(Number(run.gateWaitMs) / run.upstreamAttempts) : '—'} / {formatDuration(run.gateWaitMaxMs)}</td></tr>
					{:else}<tr><td colspan="9" class="empty-cell">Belum ada aktivitas sinkronisasi.</td></tr>{/each}
				</tbody></table></div>
				{#if activityPageCount > 1}
					<nav class="activity-pager" aria-label="Halaman riwayat">
						<span aria-live="polite">{activityStart + 1}–{activityStart + visibleRuns.length} dari {status.recentRuns.length}</span>
						<div class="form-actions">
							<button class="quiet-button" type="button" disabled={visibleActivityPage === 1} onclick={() => { activityPage = visibleActivityPage - 1; }}>Sebelumnya</button>
							<button class="quiet-button" type="button" disabled={visibleActivityPage === activityPageCount} onclick={() => { activityPage = visibleActivityPage + 1; }}>Berikutnya</button>
						</div>
					</nav>
				{/if}
			</section>
		</div>
	{:else}
		<section class="notice" role="alert">{pageMessage || 'Status sinkronisasi belum tersedia.'}</section>
	{/if}
</main>

<style>
	.sync-page{max-width:1440px;margin:0 auto;padding:30px 48px 56px;color:var(--text)}
	.page-heading{display:flex;align-items:flex-end;justify-content:space-between;gap:24px;margin-bottom:24px}
	.page-heading h1{font-size:clamp(28px,3vw,38px);line-height:1.12;letter-spacing:-.035em;margin:0 0 8px}
	.page-heading p,.panel-heading p{color:var(--muted);font-size:13px;margin:0}
	.refresh-button,.quiet-button{border:1px solid var(--line);background:var(--surface);color:var(--text);border-radius:8px;padding:9px 13px;font-size:12px;font-weight:650;cursor:pointer}
	.refresh-button:disabled,.quiet-button:disabled{opacity:.5;cursor:wait}
	.sync-tabs { display: flex; flex-wrap: wrap; gap: 4px 12px; border-bottom: 1px solid var(--line); margin-bottom: 20px; }
	.sync-tabs a { padding: 12px 10px; color: var(--muted); border-bottom: 2px solid transparent; text-decoration: none; font-size: 13px; font-weight: 650; }
	.sync-tabs a:hover { color: var(--text); background: var(--raised); }
	.sync-tabs a[aria-current="page"] { color: var(--text); border-bottom-color: var(--primary); }
	.sync-tabs a:focus-visible, .activity-pager button:focus-visible { outline: 2px solid var(--primary); outline-offset: -2px; }
	.activity-pager { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; margin-top: 14px; font-size: 12px; color: var(--muted); }
	.activity-pager button:disabled { cursor: default; }
	#gate-heading, #polling-heading { scroll-margin-top: 80px; }
	.check-group + .check-group { margin-top: 28px; }
	.check-group-heading { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; margin-bottom: 12px; }
	.check-group-heading h2 { margin: 0; font-size: 18px; letter-spacing: -.02em; }
	.check-group .panel-heading h3 { margin: 0 0 5px; font-size: 17px; letter-spacing: -.02em; }
	.incident-shortcut { text-decoration: none; }
	.reconciliation-panel { margin-bottom: 17px; }
	.reconciliation-metrics { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin: 0; }
	.reconciliation-metrics > div { padding: 11px 12px; border: 1px solid var(--line); border-radius: var(--radius-surface); background: var(--canvas); }
	.reconciliation-metrics dt, .reconciliation-metrics .metric-note { color: var(--muted); font-size: 11px; }
	.reconciliation-metrics dd { margin: 4px 0 0; font-size: 15px; font-weight: 650; font-variant-numeric: tabular-nums; }
	.reconciliation-metrics .metric-note { font-weight: 400; line-height: 1.45; }
	.check-details { border-top: 1px solid var(--line); margin-top: 12px; padding-top: 12px; }
	.check-details summary { cursor: pointer; font-size: 12px; font-weight: 650; }
	.check-details ul { list-style: none; margin: 8px 0 0; padding: 0; }
	.check-details li { display: grid; gap: 3px; padding: 8px 0; font-size: 12px; overflow-wrap: anywhere; }
	.check-details li + li { border-top: 1px solid var(--line); }
	.check-details li span { color: var(--muted); font-size: 11px; }
	.reconciliation-form { grid-template-columns: minmax(0, 320px) auto; align-items: end; justify-content: start; margin-top: 16px; }
	@media (max-width: 850px) {
		.reconciliation-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	}
	@media (max-width: 600px) {
		.sync-tabs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; }
		.sync-tabs a { display: flex; align-items: center; justify-content: center; text-align: center; }
		.reconciliation-form { grid-template-columns: minmax(0, 1fr); justify-content: stretch; }
	}
	.status-strip{display:flex;align-items:center;justify-content:space-between;gap:20px;padding:17px 20px;background:var(--surface);border:1px solid var(--line);border-radius: var(--radius-surface-large);margin-bottom:17px}
	.runtime-panel,.inventory-panel,.activity-panel{margin-bottom:17px}.runtime-updated,.inventory-state{font-size:10px;color:var(--muted);border:1px solid var(--line);border-radius:20px;padding:5px 9px;white-space:nowrap}.inventory-state{color:var(--accent-text)}
	.runtime-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}.runtime-stat,.inventory-grid>div{display:grid;gap:5px;min-width:0;padding:13px;background:var(--canvas);border:1px solid var(--line);border-radius: var(--radius-surface)}.runtime-stat span,.inventory-grid span,.worker-runtime>span:first-child{font-size:10px;color:var(--muted);text-transform:uppercase;letter-spacing:.05em}.runtime-stat strong,.inventory-grid strong{font-size:17px;letter-spacing:-.02em;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}.runtime-stat small,.inventory-grid small{font-size:10px;color:var(--muted);line-height:1.45}.worker-runtime{display:flex;align-items:center;gap:20px;flex-wrap:wrap;border-top:1px solid var(--line);padding-top:13px;margin-top:14px;font-size:11px;color:var(--muted)}.worker-runtime strong{color:var(--text)}
	.inventory-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.activity-table-wrap{overflow:auto;border:1px solid var(--line);border-radius: var(--radius-surface)}.activity-table{width:100%;border-collapse:collapse;font-size:11px;white-space:nowrap}.activity-table th{text-align:left;color:var(--muted);font-size:9px;text-transform:uppercase;letter-spacing:.05em;background:var(--canvas);padding:10px 11px}.activity-table td{padding:10px 11px;border-top:1px solid var(--line);font-variant-numeric:tabular-nums}.activity-table td small{display:block;font-size:9px;color:var(--muted);margin-top:3px}.empty-cell{text-align:center;color:var(--muted);padding:24px!important}
	.status-primary{display:flex;align-items:center;gap:13px}.status-primary strong{font-size:15px}.status-primary p{margin:3px 0 0;color:var(--muted);font-size:12px}
	.status-dot{width:11px;height:11px;border-radius:50%;background:var(--muted);box-shadow:0 0 0 4px color-mix(in srgb,var(--muted) 16%,transparent)}
	.status-dot.state-running{background:var(--status-open);box-shadow:0 0 0 4px color-mix(in srgb,var(--status-open) 18%,transparent)}
	.status-dot.state-paused{background:var(--warning);box-shadow:0 0 0 4px color-mix(in srgb,var(--warning) 18%,transparent)}
	.status-dot.state-offline{background:var(--danger-text);box-shadow:0 0 0 4px color-mix(in srgb,var(--danger-text) 18%,transparent)}
	.status-meta{display:flex;flex-direction:column;align-items:flex-end;gap:3px;color:var(--muted);font-size:11px}.status-meta strong{color:var(--text);font-variant-numeric:tabular-nums}
	.control-grid{display:grid;grid-template-columns:1fr 1fr;gap:17px;margin-bottom:17px}
	.panel{background:var(--surface);border:1px solid var(--line);border-radius: var(--radius-surface-large);padding:21px}
	.alert-panel{margin-bottom:17px}.alert-config-state{display:grid;gap:4px;padding:13px 15px;background:var(--canvas);border:1px solid var(--line);border-radius: var(--radius-surface);margin-bottom:17px}.alert-config-state span,.alert-config-state small,.alert-history li span,.alert-history li small{font-size:11px;color:var(--muted)}.alert-config-state strong{font-size:13px}.alert-settings-form{display:grid;gap:15px}.toggle-row{display:flex;align-items:flex-start;gap:11px;padding-bottom:14px;border-bottom:1px solid var(--line);cursor:pointer}.toggle-row input{margin-top:3px;accent-color:var(--primary)}.toggle-row span{display:grid;gap:4px}.toggle-row strong{font-size:12px}.toggle-row small{font-size:11px;color:var(--muted)}.alert-fields{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.alert-fields label,.alert-settings-form>label:not(.toggle-row),.recover-form>label:not(.toggle-row){display:grid;gap:6px;font-size:11px;font-weight:650}.alert-fields input,.alert-settings-form>label:not(.toggle-row) input,.recover-form input[type="password"]{width:100%;min-width:0;background:var(--canvas);border:1px solid var(--line);border-radius:8px;padding:9px 10px;color:var(--text)}.alert-history{margin-top:20px;border-top:1px solid var(--line);padding-top:14px}.alert-history h3{font-size:13px;margin:0 0 10px}.alert-history ul{list-style:none;padding:0;margin:0;display:grid;gap:8px}.alert-history li{display:grid;gap:4px;padding:10px 12px;border:1px solid color-mix(in srgb,var(--danger-text) 35%,var(--line));border-radius: var(--radius-surface);background:color-mix(in srgb,var(--danger-text) 6%,var(--surface))}.alert-history li strong{font-size:12px}.recover-form{display:grid;gap:10px;margin-top:17px;padding:14px;background:color-mix(in srgb,var(--warning) 7%,var(--surface));border:1px solid color-mix(in srgb,var(--warning) 35%,var(--line));border-radius: var(--radius-surface)}
	.panel-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin-bottom:19px}.panel-heading h2{font-size:17px;letter-spacing:-.02em;margin:0 0 5px}
	.cadence-list{display:flex;gap:32px;margin:0 0 20px}.cadence-list div{display:grid;gap:3px}.cadence-list dt,.run-metrics dt{font-size:10px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}.cadence-list dd{font-weight:650;font-size:13px;margin:0;font-variant-numeric:tabular-nums}
	.primary-button,.secondary-button,.danger-button{border:0;border-radius:8px;padding:10px 14px;font-size:12px;font-weight:700;cursor:pointer;transition:filter .15s ease,transform .15s ease}
	.primary-button{background:var(--primary);color:#fff}.secondary-button{background:var(--raised);color:var(--text);border:1px solid var(--line)}.danger-button{background:color-mix(in srgb,var(--danger-text) 18%,var(--surface));color:var(--danger-text);border:1px solid color-mix(in srgb,var(--danger-text) 44%,var(--line))}
	.primary-button:hover,.secondary-button:hover,.danger-button:hover{filter:brightness(1.08);transform:translateY(-1px)}.primary-button:disabled,.secondary-button:disabled,.danger-button:disabled{opacity:.5;cursor:wait;transform:none}
	.resume-form,.rate-form{display:grid;gap:9px}.resume-form label,.rate-form label{font-size:12px;font-weight:650}
	.resume-form input,.rate-input-row input{width:100%;min-width:0;background:var(--canvas);border:1px solid var(--line);border-radius:8px;padding:10px 11px;color:var(--text)}
	.form-actions{display:flex;gap:8px;align-items:center;margin-top:2px}.rate-input-row{display:flex;align-items:center;gap:9px}.rate-input-row input{max-width:110px;font-variant-numeric:tabular-nums}.rate-input-row span{font-size:11px;color:var(--muted);white-space:nowrap;margin-right:auto}
	.fine-print{font-size:11px;color:var(--muted);line-height:1.55;margin:14px 0 0;max-width:62ch}
	.runs-panel{padding-bottom:16px}.runs-heading{align-items:center}.best-effort{font-size:10px;font-weight:700;letter-spacing:.04em;color:var(--warning);border:1px solid color-mix(in srgb,var(--warning) 40%,var(--line));border-radius:20px;padding:5px 9px;white-space:nowrap}
	.run-grid{display:grid;grid-template-columns:1fr 1fr;gap:0 28px}.run-section{padding:17px 0 19px;border-top:1px solid var(--line);min-width:0}.run-title{display:flex;align-items:center;justify-content:space-between;gap:12px}.run-title h3{font-size:13px;margin:0}.run-state{font-size:10px;font-weight:700;border-radius:20px;padding:4px 8px;background:var(--raised);color:var(--muted)}.run-state.run-success{color:var(--status-open);background:color-mix(in srgb,var(--status-open) 12%,var(--surface))}.run-state.run-warning{color:var(--warning);background:color-mix(in srgb,var(--warning) 12%,var(--surface))}.run-state.run-error{color:var(--danger-text);background:color-mix(in srgb,var(--danger-text) 12%,var(--surface))}
	.run-time,.run-freshness,.empty-run{font-size:11px;color:var(--muted);margin:8px 0 12px}.run-freshness{margin-top:-7px}.run-stale{color:var(--warning)}.run-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:13px 15px;margin:0}.run-metrics div{min-width:0}.run-metrics dd{font-size:13px;font-weight:650;font-variant-numeric:tabular-nums;margin:4px 0 0;overflow-wrap:anywhere}.run-error-code{font-size:10px;color:var(--danger-text);margin:13px 0 0;overflow-wrap:anywhere}.coverage-note{border-top:1px solid var(--line);padding-top:13px;margin:0;color:var(--muted);font-size:11px;line-height:1.55}
	.notice,.message{padding:14px 16px;border-radius: var(--radius-surface);background:var(--surface);border:1px solid var(--line);font-size:12px;margin:0 0 16px}.access-denied p{color:var(--muted)}.access-denied a{color:var(--accent-text)}.message-success{color:var(--status-open)}.message-error{color:var(--danger-text)}
	@media(max-width:850px){.sync-page{padding:24px 24px 42px}.control-grid{grid-template-columns:1fr}.run-grid{grid-template-columns:1fr 1fr}.alert-fields{grid-template-columns:repeat(2,minmax(0,1fr))}}
	@media(max-width:850px){.runtime-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.inventory-grid{grid-template-columns:1fr 1fr}}
	@media(max-width:600px){.sync-page{padding:20px 15px 34px}.page-heading{align-items:flex-start;flex-direction:column}.refresh-button{align-self:flex-end}.status-strip{align-items:flex-start;flex-direction:column}.status-meta{align-items:flex-start}.cadence-list{gap:20px}.rate-input-row{flex-wrap:wrap}.rate-input-row input{flex:1;max-width:none}.rate-input-row span{margin-right:0}.rate-input-row button{width:100%}.run-grid{grid-template-columns:1fr}.run-section{padding:15px 0}.runs-heading{align-items:flex-start;flex-direction:column}.runtime-grid,.inventory-grid,.alert-fields{grid-template-columns:1fr}.panel{padding:16px}.runtime-panel .panel-heading,.inventory-panel .panel-heading,.activity-panel .panel-heading,.alert-panel .panel-heading{align-items:flex-start;flex-direction:column}}
	@media(prefers-reduced-motion:reduce){.primary-button,.secondary-button,.danger-button{transition:none}.primary-button:hover,.secondary-button:hover,.danger-button:hover{transform:none}}
</style>
