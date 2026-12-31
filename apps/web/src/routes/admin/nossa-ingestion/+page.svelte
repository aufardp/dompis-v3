<script lang="ts">
	import IncidentCsv from './IncidentCsv.svelte';
	import IncidentPermanentDelete from './IncidentPermanentDelete.svelte';
	import { onDestroy, onMount, tick } from 'svelte';
	import { parseNossaIncidentBatchInput, type NossaIncidentBatchInputResult } from '@dompis/contracts';

	type BatchItem = { incident: string; status: 'queued' | 'processing' | 'succeeded' | 'not_found' | 'failed' | 'expired' | 'cancelled'; attempts: number; lookupEndpoint: 'nossa' | 'nossa_closed' | null; sourceEndpoint: string | null; outcome: string | null; errorCode: string | null; startedAt: string | null; finishedAt: string | null; retryAt?: string | null };
	type Batch = { id: string; requestId: string; status: string; totalItems: number; completedItems: number; succeededItems: number; notFoundItems: number; failedItems: number; expiredItems: number; cancelledItems: number; createdAt: string; startedAt: string | null; finishedAt: string | null; expiresAt: string; cancelRequestedAt: string | null; duplicateCount: number; items: BatchItem[] };
	type BatchSummary = { id: string; requestId: string; status: string; totalItems: number; completedItems: number; createdAt: string };
	type QueueSummary = { activeBatches: number; totalItems: number; completedItems: number; queuedItems: number; processingItems: number };
	type ApiError = { error?: string; invalid?: string[]; invalidCount?: number };
	type Session = { userId: string; globalScope: boolean; permissions: string[] };

	let activeTab = $state<'manual' | 'csv'>('manual');
	let csvOptions = $state<{ maxRows: number; purgeEnabled: boolean; jobs: { id: string; status: string; expectedRows: number; createdAt: string }[] } | null>(null);
	let input = $state('');
	let parsed = $derived<NossaIncidentBatchInputResult>(parseNossaIncidentBatchInput(input));
	let batch = $state<Batch | null>(null);
	let purgeEnabled = $state(false);
	let activeBatches = $state<BatchSummary[]>([]);
	let recentBatches = $state<BatchSummary[]>([]);
	let resultFilter = $state<'all' | 'failed' | 'not_found'>('all');
	let visibleItems = $derived(batch?.items.filter((item) => resultFilter === 'all' || item.status === resultFilter) ?? []);
	let queueSummary = $state<QueueSummary | null>(null);
	let requestId = $state('');
	let submitting = $state(false);
	let loading = $state(true);
	let loadingBatch = $state(false);
	let loadingQueue = $state(false);
	let allowed = $state(false);
	let notice = $state('');
	let noticeError = $state(false);
	let refreshTimer: ReturnType<typeof setInterval> | undefined;
	let queueRefreshTimer: ReturnType<typeof setInterval> | undefined;
	let cancellingRequestId = $state('');
	let storageKey = '';

	onMount(() => { void initialize(); });
	onDestroy(() => { if (refreshTimer) clearInterval(refreshTimer); if (queueRefreshTimer) clearInterval(queueRefreshTimer); });

	async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
		const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...init });
		if (!response.ok) {
			let code = `http_${response.status}`;
			try { const body = await response.json() as ApiError; if (body.error) code = body.error; } catch { /* HTTP status remains useful. */ }
			throw new Error(code);
		}
		return await response.json() as T;
	}

	async function initialize(): Promise<void> {
		try {
			const session = await requestJson<Session>('/auth/me');
			allowed = session.globalScope && session.permissions.includes('sync.manage');
			if (!allowed) return;
			void requestJson<NonNullable<typeof csvOptions>>('/api/admin/nossa/incident-imports')
				.then(result => { csvOptions = result; }).catch(() => { /* The CSV tab is shown when the feature is available. */ });
			storageKey = `dompis-nossa-incident-batch:${session.userId}`;
			try {
				const saved = sessionStorage.getItem(storageKey);
				if (saved) {
					const state = JSON.parse(saved) as { requestId?: string; incidents?: string[] };
					if (typeof state.requestId === 'string' && Array.isArray(state.incidents) && state.incidents.every((value) => typeof value === 'string')) {
						requestId = state.requestId;
						input = state.incidents.join('\n');
					}
				}
			} catch { /* Recovery is optional when browser storage is unavailable. */ }
			if (requestId) await loadBatch(false);
			await loadQueueSummary(false);
			refreshTimer = setInterval(() => {
				if (document.visibilityState === 'visible' && activeTab === 'manual' && batch && !isTerminal(batch.status)) void loadBatch(false);
			}, 5000);
			queueRefreshTimer = setInterval(() => {
				if (document.visibilityState === 'visible' && activeTab === 'manual') void loadQueueSummary(false);
			}, 10_000);
		} catch {
			notice = 'Sesi tidak aktif atau halaman belum dapat dimuat.';
			noticeError = true;
		} finally { loading = false; }
	}

	async function showCsv() {
		try { csvOptions = await requestJson<NonNullable<typeof csvOptions>>('/api/admin/nossa/incident-imports'); }
		catch { /* The last metadata remains useful while the API is recovering. */ }
		activeTab = 'csv';
	}

	function isTerminal(status: string): boolean { return ['succeeded', 'partial', 'failed', 'expired', 'cancelled'].includes(status); }

	async function csrfToken(): Promise<string> {
		const response = await requestJson<{ csrfToken: string }>('/auth/csrf');
		return response.csrfToken;
	}

	function rememberRequest(id: string, incidents: readonly string[]): void {
		requestId = id;
		try { sessionStorage.setItem(storageKey, JSON.stringify({ requestId: id, incidents })); } catch { /* Server-side idempotency remains available for this page session. */ }
	}

	async function submit(ids: readonly string[], id: string): Promise<void> {
		submitting = true;
		notice = '';
		rememberRequest(id, ids);
		try {
			const token = await csrfToken();
			const response = await requestJson<{ batch: Batch; replayed: boolean }>('/api/admin/nossa/incident-batches', {
				method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': token },
				body: JSON.stringify({ requestId: id, incidents: ids })
			});
			batch = response.batch;
			resultFilter = 'all';
			notice = response.replayed ? 'Permintaan yang sama ditemukan; status batch dipulihkan.' : 'Permintaan masuk antrean.';
			noticeError = false;
		} catch (cause) {
			notice = cause instanceof Error && cause.message === 'incident_batch_request_conflict'
				? 'ID permintaan ini sudah dipakai untuk daftar berbeda. Buat daftar baru.'
				: 'Permintaan belum mendapat konfirmasi. Gunakan “Lanjutkan pengiriman” untuk mengulang dengan ID yang sama.';
			noticeError = true;
		} finally { submitting = false; }
	}

	async function submitCurrent(): Promise<void> {
		if (!parsed.ok) return;
		await submit(parsed.incidents, crypto.randomUUID());
	}

	async function resumeRequest(): Promise<void> {
		if (parsed.ok && requestId) await submit(parsed.incidents, requestId);
	}

	async function loadBatch(showNotice = true, openRequestId?: string): Promise<void> {
		const previous = requestId;
		const requested = openRequestId ?? previous;
		if (!requested || loadingBatch) return;
		loadingBatch = true;
		try {
			const response = await requestJson<{ batch: Batch; purgeEnabled?: boolean }>(`/api/admin/nossa/incident-batches/${encodeURIComponent(requested)}`);
			if (previous !== requestId) return;
			if (openRequestId) {
				rememberRequest(requested, []);
				resultFilter = 'all';
			}
			batch = response.batch;
			purgeEnabled = response.purgeEnabled === true;
			if (openRequestId) {
				notice = '';
				await tick();
				document.getElementById('incident-batch-results')?.focus();
			} else if (showNotice) { notice = 'Status batch diperbarui.'; noticeError = false; }
		} catch (cause) {
			if (previous !== requestId) return;
			if (openRequestId && cause instanceof Error && cause.message === 'incident_batch_not_found') {
				notice = 'Batch ini sudah tidak tersedia.'; noticeError = true; return;
			}
			if (showNotice) { notice = cause instanceof Error && cause.message === 'incident_batch_not_found' ? 'Batch belum ditemukan. Anda dapat melanjutkan pengiriman dengan ID permintaan yang sama.' : 'Status batch belum dapat dimuat.'; noticeError = true; }
		} finally { loadingBatch = false; }
	}

	async function loadQueueSummary(showNotice = true): Promise<void> {
		if (loadingQueue) return;
		loadingQueue = true;
		try {
			const response = await requestJson<{ summary: QueueSummary; activeBatches: BatchSummary[]; recentBatches?: BatchSummary[] }>('/api/admin/nossa/incident-batches/queue-summary');
			queueSummary = response.summary;
			activeBatches = response.activeBatches;
			recentBatches = response.recentBatches ?? [];
		} catch {
			if (showNotice) { notice = 'Progres antrean belum dapat dimuat.'; noticeError = true; }
		} finally { loadingQueue = false; }
	}

	async function cancelBatch(targetRequestId: string): Promise<void> {
		if (!window.confirm('Batalkan sisa incident dalam batch ini? Request NOSSA yang sedang berjalan mungkin selesai lebih dahulu.')) return;
		cancellingRequestId = targetRequestId;
		try {
			const token = await csrfToken();
			const response = await requestJson<{ batch: Batch }>(`/api/admin/nossa/incident-batches/${encodeURIComponent(targetRequestId)}/cancel`, {
				method: 'POST', headers: { 'x-csrf-token': token }
			});
			if (requestId === targetRequestId) batch = response.batch;
			notice = response.batch.status === 'cancelled'
				? 'Sisa antrean batch dibatalkan.'
				: 'Pembatalan dicatat. Request yang sedang berjalan akan diselesaikan dahulu.';
			noticeError = false;
			await loadQueueSummary(false);
		} catch (cause) {
			notice = cause instanceof Error && cause.message === 'incident_batch_not_cancellable'
				? 'Batch ini sudah selesai dan tidak dapat dibatalkan.' : 'Pembatalan belum berhasil. Muat status lalu coba lagi.';
			noticeError = true;
		} finally { cancellingRequestId = ''; }
	}

	async function retryFailed(): Promise<void> {
		if (!batch) return;
		const failed = batch.items.filter((item) => item.status === 'failed').map((item) => item.incident);
		if (!failed.length) return;
		input = failed.join('\n');
		batch = null;
		requestId = '';
		await submit(failed, crypto.randomUUID());
	}

	function startNew(): void {
		input = '';
		batch = null;
		requestId = '';
		try { sessionStorage.removeItem(storageKey); } catch { /* Optional recovery storage. */ }
		notice = '';
	}

	async function preparePurgeVerification(incidents: readonly string[]) {
		if (submitting || !csvOptions?.purgeEnabled) return;
		const selection = parseNossaIncidentBatchInput(incidents);
		if (!selection.ok) return;
		if ((input.trim() || requestId) && !window.confirm('Ganti daftar saat ini di tab Input manual dengan incident pilihan dari CSV?')) return;
		startNew();
		input = selection.incidents.join('\n');
		activeTab = 'manual';
		noticeError = false;
		notice = 'Incident CSV siap diperiksa ulang. Pilih Tarik incident, lalu tinjau penghapusan setelah batch selesai.';
		await tick();
		document.getElementById('incident-list')?.focus();
		void loadQueueSummary(false);
	}

	function statusLabel(status: string): string {
		return ({ queued: 'Menunggu', processing: 'Diproses', partial: 'Selesai dengan hasil beragam', cancelling: 'Menghentikan antrean', succeeded: 'Berhasil', not_found: 'Tidak ditemukan', failed: 'Gagal', expired: 'Kedaluwarsa', cancelled: 'Dibatalkan' } as Record<string, string>)[status] ?? status;
	}

	function resultLabel(item: BatchItem): string {
		const labels: Record<string, string> = {
			inserted: 'Tiket ditambahkan', updated: 'Tiket diperbarui', unchanged: 'Data sama',
			stale_status_date: 'Status sumber lebih lama', stale_source_update: 'Pembaruan sumber lebih lama',
			stale_work_log: 'Worklog sumber lebih lama', conflicting_status_date: 'Konflik status pada waktu yang sama',
			missing_status_date: 'Tanggal status belum cukup untuk mengonfirmasi perubahan',
			gamas_children_only: 'Tiket anak ditemukan, induk belum terkonfirmasi',
			incident_decision_unavailable: 'Hasil penyimpanan belum terkonfirmasi',
			review_page_budget: 'Hasil sebagian · masih ada halaman lanjutan'
		};
		const value = item.errorCode ?? item.outcome;
		return value ? labels[value] ?? value : '—';
	}

	function lookupStage(item: BatchItem): string {
		if (item.status !== 'processing') return '—';
		const endpoint = item.lookupEndpoint === 'nossa_closed' ? 'NOSSA Closed' : 'NOSSA Open';
		const scheduled = item.retryAt ? ` · mulai ${formatTime(item.retryAt)}` : '';
		if (item.errorCode === 'waiting_for_poll_slot') return `Menunggu jeda polling · ${endpoint}${scheduled}`;
		return item.errorCode ? `Menunggu retry · ${endpoint}${scheduled}` : `Memeriksa ${endpoint}`;
	}

	function itemStatusLabel(item: BatchItem): string {
		if (item.status !== 'processing' || !item.errorCode) return statusLabel(item.status);
		return item.errorCode === 'waiting_for_poll_slot' ? 'Menunggu polling' : 'Menunggu retry';
	}

	function formatTime(value: string | null): string {
		if (!value) return '—';
		return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(new Date(value));
	}
</script>

<svelte:head>
	<title>Tarik incident NOSSA · DOMPIS</title>
	<meta name="description" content="Tarik ulang daftar incident secara terbatas melalui worker DOMPIS." />
</svelte:head>

<main class="ingestion-page">
	<header class="page-heading"><div><p class="eyebrow">ADMINISTRASI · NOSSA</p><h1>Tarik incident NOSSA</h1><p>Masukkan daftar incident untuk diperiksa ulang melalui antrean worker.</p></div>
		{#if activeTab === 'manual'}<button type="button" class="secondary" onclick={() => { void loadQueueSummary(); void loadBatch(); }} disabled={!allowed || loadingQueue || loadingBatch || submitting}>Muat status</button>{/if}
	</header>
	{#if loading}<section class="panel" aria-live="polite">Memeriksa akses…</section>
	{:else if !allowed}<section class="panel alert" role="alert"><strong>Akses tidak tersedia</strong><p>Halaman ini hanya tersedia untuk superadmin global dengan izin sinkronisasi.</p></section>
	{:else}
		{#if csvOptions}
			<nav class="ingestion-tabs" aria-label="Metode penarikan">
				<button type="button" class="secondary" aria-pressed={activeTab === 'manual'} onclick={() => { activeTab = 'manual'; void loadQueueSummary(false); }}>Input manual</button>
				<button type="button" class="secondary" aria-pressed={activeTab === 'csv'} onclick={() => void showCsv()}>Impor CSV</button>
			</nav>
		{/if}
		{#if activeTab === 'csv' && csvOptions}
			<IncidentCsv maxRows={csvOptions.maxRows} initialJobs={csvOptions.jobs}
				purgeEnabled={csvOptions.purgeEnabled === true} onPreparePurge={preparePurgeVerification} />
		{:else}
		{#if notice}<p class:alert-text={noticeError} class="notice" role={noticeError ? 'alert' : 'status'}>{notice}</p>{/if}
		<section class="panel queue-panel" aria-live="polite">
			<div class="result-heading"><div><h2>Progres antrean</h2><p class="hint">Polling rutin tetap didahulukan. Pembatalan menghentikan incident yang belum mulai.</p></div></div>
			{#if queueSummary}
				{#if queueSummary.activeBatches > 0}
					<p class="queue-status"><strong>{queueSummary.processingItems}</strong> sedang diperiksa dari <strong>{queueSummary.totalItems}</strong> incident aktif · <strong>{queueSummary.queuedItems}</strong> mengantre · <strong>{queueSummary.completedItems}</strong> selesai.</p>
				{:else}<p class="queue-status">Tidak ada penarikan incident yang sedang berjalan.</p>{/if}
				{#if activeBatches.length > 0}
					<h3>Batch aktif Anda</h3>
					{@render batchList(activeBatches, true)}
				{/if}
				{#if recentBatches.length > 0}
					<h3>Batch selesai terbaru</h3>
					{@render batchList(recentBatches, false)}
				{/if}
			{:else}<p class="queue-status">Memuat progres antrean…</p>{/if}
		</section>
		<section class="panel">
			<h2>Daftar incident</h2>
			<p class="hint">Maksimal 200 incident unik. Pisahkan dengan baris baru, spasi, koma, atau titik koma. ID mengikuti format NOSSA v3 (1–32 karakter A–Z, angka, garis bawah, atau strip).</p>
			<label for="incident-list">Incident</label>
			<textarea id="incident-list" bind:value={input} rows="8" maxlength="8000" placeholder="INC123456789\nINC987654321" disabled={submitting}></textarea>
			<div class="validation" aria-live="polite">
				{#if parsed.ok}<span class="valid">{parsed.incidents.length} incident siap · {parsed.duplicateCount} duplikat dihapus</span>
				{:else if parsed.reason === 'empty_input'}<span>Belum ada incident.</span>
				{:else}<span class="invalid">Daftar belum valid ({parsed.reason})</span>{#if parsed.invalid.length}<small>Contoh tidak valid: {parsed.invalid.join(', ')}{parsed.invalidCount > parsed.invalid.length ? ` dan ${parsed.invalidCount - parsed.invalid.length} lainnya` : ''}</small>{/if}{/if}
			</div>
			<div class="actions">
				<button type="button" class="primary" onclick={() => void submitCurrent()} disabled={!parsed.ok || submitting}>{submitting ? 'Mengirim…' : 'Tarik incident'}</button>
				{#if requestId && !batch && parsed.ok}<button type="button" class="secondary" onclick={() => void resumeRequest()} disabled={submitting}>Lanjutkan pengiriman</button>{/if}
				<button type="button" class="secondary" onclick={startNew} disabled={submitting}>Daftar baru</button>
			</div>
		</section>
		{#if batch}
			<section class="panel results">
				<div class="result-heading"><div><h2 id="incident-batch-results" tabindex="-1">Hasil batch</h2><p>Dibuat {formatTime(batch.createdAt)} · kedaluwarsa {formatTime(batch.expiresAt)}</p></div><span class="state">{statusLabel(batch.status)}</span></div>
				<div class="summary" aria-label="Ringkasan hasil">
					<div><strong>{batch.completedItems}/{batch.totalItems}</strong><span>Selesai</span></div>
					<div><strong>{batch.succeededItems}</strong><span>Berhasil</span></div>
					<div><strong>{batch.notFoundItems}</strong><span>Tidak ditemukan</span></div>
					<div><strong>{batch.failedItems}</strong><span>Gagal</span></div>
					<div><strong>{batch.expiredItems}</strong><span>Kedaluwarsa</span></div>
					<div><strong>{batch.cancelledItems}</strong><span>Dibatalkan</span></div>
				</div>
				<p class="hint">Polling rutin didahulukan. Incident yang belum ditemukan di NOSSA Open diteruskan ke NOSSA Closed. Jika request timeout, retry melanjutkan dari endpoint yang belum terkonfirmasi. Timeout tidak dihitung sebagai “tidak ditemukan”. Incident yang sedang dalam request saat pembatalan mungkin tetap selesai.</p>
				<div class="result-controls">
					<label for="incident-result-filter">Tampilkan hasil</label>
					<select id="incident-result-filter" bind:value={resultFilter}>
						<option value="all">Semua</option>
						<option value="failed">Gagal ({batch.failedItems})</option>
						<option value="not_found">Tidak ditemukan ({batch.notFoundItems})</option>
					</select>
					{#if batch.failedItems > 0}<button type="button" class="secondary" onclick={() => void retryFailed()} disabled={submitting}>Coba ulang yang gagal ({batch.failedItems})</button>{/if}
				</div>
				<div class="table-wrap"><table><thead><tr><th>Incident</th><th>Status</th><th>Tahap pemeriksaan</th><th>Sumber</th><th>Hasil</th><th>Percobaan</th></tr></thead>
					<tbody>{#each visibleItems as item (item.incident)}<tr><td>{item.incident}</td><td>{itemStatusLabel(item)}</td><td>{lookupStage(item)}</td><td>{item.sourceEndpoint ?? '—'}</td><td>{resultLabel(item)}</td><td>{item.attempts}</td></tr>
					{:else}<tr><td colspan="6">Tidak ada incident untuk hasil yang dipilih.</td></tr>{/each}</tbody>
				</table></div>
				{#if purgeEnabled && batch.notFoundItems > 0 && batch.finishedAt && !batch.cancelRequestedAt}
					{#key batch.requestId}
						<IncidentPermanentDelete requestId={batch.requestId} notFoundCount={batch.notFoundItems} {requestJson} {formatTime} />
					{/key}
				{/if}
			</section>
		{/if}
		{/if}
	{/if}
</main>

{#snippet batchList(batches: readonly BatchSummary[], canCancel: boolean)}
	<ul class="batch-list" class:recent-list={!canCancel}>
		{#each batches as item (item.requestId)}
			<li><div class="batch-info"><strong>{item.totalItems} incident</strong><span>{statusLabel(item.status)} · {item.completedItems}/{item.totalItems} selesai · dibuat {formatTime(item.createdAt)}</span></div>
				<div class="batch-actions">
					<button type="button" class="secondary" onclick={() => void loadBatch(true, item.requestId)} disabled={loadingBatch || submitting}>Lihat batch</button>
					{#if canCancel}
						<button type="button" class="secondary" onclick={() => void cancelBatch(item.requestId)} disabled={cancellingRequestId !== '' || item.status === 'cancelling'}>{cancellingRequestId === item.requestId ? 'Mengirim…' : item.status === 'cancelling' ? 'Menghentikan…' : 'Batalkan sisa'}</button>
					{/if}
				</div>
			</li>
		{/each}
	</ul>
{/snippet}

<style>
	.ingestion-page { width: min(1180px, calc(100% - 48px)); margin: 0 auto; padding: 42px 0 64px; color: var(--text); }
	.page-heading,.result-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; }
	.page-heading { margin-bottom: 25px; }
	.ingestion-tabs { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 16px; }
	.ingestion-tabs button[aria-pressed="true"] { border-color: var(--primary); color: var(--accent-text); font-weight: 750; }
	.eyebrow { margin: 0 0 7px; color: var(--accent-text); font-size: 11px; font-weight: 750; letter-spacing: .1em; }
	h1 { margin: 0; font-size: clamp(27px, 4vw, 36px); letter-spacing: -.035em; }
	.page-heading p:last-child,.result-heading p { margin: 8px 0 0; color: var(--muted); }
	.panel { margin: 0 0 18px; padding: 23px; border: 1px solid var(--line); border-radius: var(--radius-surface-large); background: var(--surface); box-shadow: var(--shadow); }
	h2 { margin: 0 0 9px; font-size: 18px; }
	.hint { margin: 0 0 16px; color: var(--muted); font-size: 13px; line-height: 1.55; }
	label { display: block; margin-bottom: 7px; font-size: 13px; font-weight: 650; }
	textarea { box-sizing: border-box; width: 100%; resize: vertical; padding: 12px 13px; border: 1px solid var(--line); border-radius: 8px; color: var(--text); background: var(--canvas); font: 13px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; }
	textarea::placeholder { color: var(--muted); opacity: .75; }
	textarea:focus { outline: 3px solid color-mix(in srgb, var(--primary) 18%, transparent); border-color: var(--primary); }
	.validation { display: grid; gap: 4px; min-height: 39px; padding-top: 9px; color: var(--muted); font-size: 12px; }
	.valid { color: var(--status-open); }.invalid,.alert-text { color: var(--danger-text); }.validation small { overflow-wrap: anywhere; }
	.actions { display: flex; flex-wrap: wrap; gap: 9px; margin-top: 12px; }
	button { min-height: 39px; padding: 0 14px; border-radius: 7px; font: inherit; font-size: 13px; font-weight: 650; cursor: pointer; }
	button:disabled { opacity: .5; cursor: not-allowed; }
	.primary { border: 1px solid var(--primary-deep); color: #fff; background: var(--primary); }.secondary { border: 1px solid var(--line); color: var(--text); background: var(--surface); }
	.notice { margin: 0 0 14px; padding: 12px 14px; border: 1px solid var(--line); border-radius: var(--radius-surface); color: var(--status-open); background: var(--surface); font-size: 13px; }.alert,.alert-text { color: var(--danger-text); }.alert p { margin-bottom: 0; }
	.queue-panel h2 { margin-bottom: 5px; }.queue-panel .hint { margin-bottom: 0; }.queue-status { margin: 14px 0 0; color: var(--text); font-size: 13px; line-height: 1.55; }.queue-status strong { font-variant-numeric: tabular-nums; }
	.queue-panel h3 { margin: 18px 0 8px; font-size: 13px; }
	.batch-list { display: grid; gap: 7px; margin: 0; padding: 0; list-style: none; }
	.recent-list { max-height: 16rem; overflow-y: auto; }
	.batch-list li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 12px; border: 1px solid var(--line); border-radius: var(--radius-surface); }
	.batch-info { display: grid; gap: 3px; min-width: 0; font-size: 12px; }
	.batch-info span { color: var(--muted); font-size: 11px; }
	.batch-actions, .result-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
	.result-controls label { margin: 0; }
	.result-controls select { min-height: 39px; padding: 4px 8px; border: 1px solid var(--line); border-radius: 7px; background: var(--surface); color: var(--text); font: inherit; font-size: 13px; }
	.state { padding: 6px 10px; border: 1px solid color-mix(in srgb, var(--warning) 35%, var(--line)); border-radius: 99px; color: var(--warning); background: color-mix(in srgb, var(--warning) 12%, var(--surface)); font-size: 12px; font-weight: 700; }
	.summary { display: grid; grid-template-columns: repeat(6, minmax(90px, 1fr)); gap: 9px; margin: 20px 0 16px; }
	.summary div { display: grid; gap: 4px; padding: 12px; border: 1px solid var(--line); border-radius: var(--radius-surface); background: var(--raised); }.summary strong { font-size: 18px; }.summary span { color: var(--muted); font-size: 11px; }
	.table-wrap { max-height: 520px; margin-top: 16px; overflow: auto; border: 1px solid var(--line); border-radius: var(--radius-surface); }
	table { width: 100%; border-collapse: collapse; font-size: 12px; text-align: left; }th,td { padding: 10px 12px; border-bottom: 1px solid var(--line); white-space: nowrap; }th { position: sticky; top: 0; color: var(--muted); background: var(--surface-soft); font-weight: 650; }tbody tr:last-child td { border-bottom: 0; }
	@media (max-width: 650px) { .ingestion-page { width: min(100% - 28px, 1180px); padding-top: 26px; }.page-heading { align-items: flex-start; flex-direction: column; }.panel { padding: 17px; }.summary { grid-template-columns: repeat(2, 1fr); }.result-heading { align-items: flex-start; }.table-wrap { max-height: 60vh; } }
</style>
