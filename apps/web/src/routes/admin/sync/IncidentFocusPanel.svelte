<script lang="ts">
	import { nossaIncidentCsvFocusDurations } from '@dompis/contracts';
	import { untrack } from 'svelte';

	type CsvJob = { id: string; createdAt: string; uniqueRows: number };
	type FocusStatus = { active: boolean; endsAt: string | null; batchId?: string | null; mode?: 'manual' | 'csv'; csvJobId?: string | null;
		csvEnabled?: boolean; csvJob?: CsvJob | null };
	type QueueSummary = { activeBatches: number; totalItems: number; completedItems: number; queuedItems: number; processingItems: number };
	type ActiveBatch = { id: string; requestId: string; status: string; totalItems: number; completedItems: number; createdAt: string };
	type Props = { visible: boolean; pollingEnabled: boolean; workerConnected: boolean; authGatePaused: boolean | null; circuitUntil: string | null };

	let { visible, pollingEnabled, workerConnected, authGatePaused, circuitUntil }: Props = $props();
	let focus = $state<FocusStatus | null>(null);
	let queue = $state<QueueSummary | null>(null);
	let ownBatches = $state<ActiveBatch[]>([]);
	let selectedBatch = $state('');
	let focusMode = $state<'manual' | 'csv'>('manual');
	let csvEnabled = $state(false);
	let csvJob = $state<CsvJob | null>(null);
	let durationMinutes = $state('60');
	let password = $state('');
	let busy = $state(false);
	let loading = $state(true);
	let refreshing = false;
	let message = $state('');
	let messageError = $state(false);
	let now = $state(Date.now());

	const active = $derived(Boolean(focus?.active && focus.endsAt && Date.parse(focus.endsAt) > now));
	const activeMode = $derived(focus?.mode ?? 'manual');
	const otherActiveBatches = $derived(Math.max(0, (queue?.activeBatches ?? 0) - ownBatches.length));
	const remainingSeconds = $derived(active && focus?.endsAt ? Math.max(0, Math.ceil((Date.parse(focus.endsAt) - now) / 1000)) : 0);

	$effect(() => {
		if (!visible) return;
		now = Date.now();
		const refreshWhenVisible = () => { if (document.visibilityState === 'visible') void refresh(); };
		untrack(refreshWhenVisible);
		const pollTimer = setInterval(refreshWhenVisible, 10_000);
		const clockTimer = setInterval(() => { now = Date.now(); }, 1000);
		document.addEventListener('visibilitychange', refreshWhenVisible);
		return () => {
			clearInterval(pollTimer);
			clearInterval(clockTimer);
			document.removeEventListener('visibilitychange', refreshWhenVisible);
		};
	});

	async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
		const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...init });
		if (!response.ok) {
			let code = `http_${response.status}`;
			try { const body = await response.json() as { error?: string }; if (body.error) code = body.error; } catch { /* HTTP status remains useful. */ }
			throw new Error(code);
		}
		return await response.json() as T;
	}

	async function csrfToken(): Promise<string> {
		const result = await requestJson<{ csrfToken: string }>('/auth/csrf');
		return result.csrfToken;
	}

	async function refresh(): Promise<void> {
		if (refreshing || busy) return;
		refreshing = true;
		try {
			const [focusResult, queueResult] = await Promise.all([
				requestJson<FocusStatus>('/api/admin/nossa/incident-focus'),
				requestJson<{ summary: QueueSummary; activeBatches: ActiveBatch[] }>('/api/admin/nossa/incident-batches/queue-summary')
			]);
			if (busy) return;
			if (loading && focusResult.active && focusResult.mode === 'csv' && focusResult.csvJobId) selectMode('csv');
			focus = focusResult;
			csvEnabled = focusResult.csvEnabled ?? false;
			csvJob = focusResult.csvJob ?? null;
			if (!csvEnabled && focusMode === 'csv') selectMode('manual');
			queue = queueResult.summary;
			ownBatches = queueResult.activeBatches;
		} catch {
			message = 'Status fokus incident belum tersedia. Periksa koneksi atau versi API, lalu muat ulang.';
			messageError = true;
		} finally { loading = false; refreshing = false; }
	}

	function selectMode(mode: 'manual' | 'csv') {
		focusMode = mode;
		durationMinutes = mode === 'csv' ? '120' : '60';
	}

	async function changeFocus(action: 'activate' | 'stop'): Promise<void> {
		if (busy || !password || (action === 'activate' && focusMode === 'csv' && !csvJob)) return;
		busy = true;
		message = '';
		try {
			const token = await csrfToken();
			const body = action === 'activate' ? {
				durationMinutes: Number(durationMinutes), currentPassword: password,
				...(focusMode === 'csv' ? { csvJobId: csvJob?.id } : selectedBatch ? { batchId: selectedBatch } : {})
			} : { currentPassword: password };
			const response = await requestJson<FocusStatus>(`/api/admin/nossa/incident-focus/${action}`, {
				method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': token }, body: JSON.stringify(body)
			});
			focus = response;
			now = Date.now();
			message = action === 'activate' ? `Mode fokus aktif sampai ${formatTimestamp(response.endsAt)}.` : 'Mode fokus dihentikan. Antrean kembali mengikuti rotasi background.';
			messageError = false;
		} catch (cause) {
			const code = cause instanceof Error ? cause.message : '';
			message = code === 'reauthentication_required' ? 'Password superadmin tidak cocok.'
				: code === 'incident_focus_batch_unavailable' ? 'Batch yang dipilih sudah selesai atau tidak tersedia.'
				: code === 'incident_focus_csv_job_unavailable' ? 'Job CSV yang dipilih sudah selesai, dijeda, atau tidak tersedia.'
				: code === 'incident_focus_csv_disabled' ? 'Fitur Impor CSV sedang nonaktif.'
				: code === 'incident_focus_duration_invalid' ? 'Durasi fokus tidak valid.'
				: code === 'forbidden' || code === 'request_rejected' ? 'Akses atau verifikasi permintaan ditolak.'
				: 'Mode fokus belum berubah. Periksa koneksi dan coba lagi.';
			messageError = true;
		} finally { password = ''; busy = false; await refresh(); }
	}

	function formatTimestamp(value: string | null): string {
		if (!value) return '—';
		return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(new Date(value)) + ' WIB';
	}

	function formatRemaining(seconds: number): string {
		const hours = Math.floor(seconds / 3600);
		const minutes = Math.floor((seconds % 3600) / 60);
		const remainder = seconds % 60;
		return hours > 0 ? `${hours} jam ${minutes} mnt` : minutes > 0 ? `${minutes} mnt ${remainder} dtk` : `${remainder} dtk`;
	}

	const operationalMessage = $derived.by(() => {
		if (!active) return 'Mode fokus tidak aktif. Antrean incident mengikuti giliran background biasa.';
		if (!workerConnected) return 'Mode aktif, tetapi worker belum terhubung. Tidak ada request yang akan dikirim.';
		if (!pollingEnabled) return 'Mode aktif, tetapi polling dijeda. Antrean incident menunggu polling dilanjutkan.';
		if (authGatePaused === true) return 'Mode aktif, tetapi gate menahan request karena autentikasi NOSSA ditolak.';
		if (circuitUntil && Date.parse(circuitUntil) > now) return `Mode aktif, tetapi gate menunggu sampai ${formatTimestamp(circuitUntil)}.`;
		if (focus?.mode === 'csv') return 'Job CSV mendapat prioritas di slot background. Polling Open dan Closed tetap didahulukan.';
		if ((queue?.processingItems ?? 0) > 0) return `${queue?.processingItems} incident sedang diperiksa; polling Open dan Closed tetap didahulukan.`;
		if ((queue?.queuedItems ?? 0) > 0) return `${queue?.queuedItems} incident menunggu slot setelah polling rutin.`;
		return 'Mode aktif, tetapi antrean kosong. Pekerjaan background lain tetap memakai slot bila tersedia.';
	});
</script>

<section class="focus-panel" aria-labelledby="incident-focus-heading">
	<div class="panel-heading">
		<div>
			<h2 id="incident-focus-heading">Fokus tarik incident</h2>
			<p>Prioritaskan penarikan incident pada slot yang tersedia setelah polling rutin Open dan Closed.</p>
		</div>
		<span class:focus-active={active} class="focus-state">{loading ? 'Memuat status' : active ? focus?.mode === 'csv' ? 'Fokus CSV aktif' : 'Fokus manual aktif' : 'Tidak aktif'}</span>
	</div>

	{#if active && focus?.endsAt}
		<div class="focus-countdown"><strong>{formatRemaining(remainingSeconds)}</strong><span>tersisa · berakhir {formatTimestamp(focus.endsAt)}</span></div>
	{/if}

	<p class="focus-operational">{operationalMessage}</p>
	{#if active && focus?.batchId}
		{@const selected = ownBatches.find(batch => batch.id === focus?.batchId)}
		<p class="focus-note">{selected ? `Batch fokus ${selected.completedItems}/${selected.totalItems} incident selesai.` : 'Batch fokus sudah selesai atau tidak lagi tersedia.'}</p>
	{/if}
	{#if queue}
		<div class="focus-queue" aria-label="Ringkasan antrean incident">
			<div><strong>{queue.totalItems}</strong><span>incident aktif</span></div>
			<div><strong>{queue.processingItems}</strong><span>sedang diperiksa</span></div>
			<div><strong>{queue.queuedItems}</strong><span>menunggu</span></div>
			<div><strong>{queue.completedItems}</strong><span>selesai</span></div>
		</div>
	{/if}
	{#if otherActiveBatches > 0}
		<p class="focus-note">Ada {otherActiveBatches} batch aktif lain yang mungkin lebih dahulu dalam antrean. Detail batch hanya terlihat oleh pembuatnya.</p>
	{/if}
	{#if message}<p class="focus-message" class:message-error={messageError} role={messageError ? 'alert' : 'status'}>{message}</p>{/if}
	<div class="focus-actions">
		{#if csvEnabled}
			<label for="incident-focus-mode">Mode fokus
				<select id="incident-focus-mode" value={focusMode} disabled={busy} onchange={(event) => selectMode(event.currentTarget.value === 'csv' ? 'csv' : 'manual')}>
					<option value="manual">Tarik incident manual</option>
					<option value="csv">Impor CSV</option>
				</select>
			</label>
		{/if}
		{#if focusMode === 'csv'}
			<div class="focus-target">
				<strong>Job CSV yang diprioritaskan</strong>
				<span>{csvJob ? formatTimestamp(csvJob.createdAt) + ' · ' + new Intl.NumberFormat('id-ID').format(csvJob.uniqueRows) + ' incident' : 'Mulai job Impor CSV dari halaman antrean untuk mengaktifkan fokus.'}</span>
			</div>
		{:else}
		<label for="incident-focus-batch">Batch yang diprioritaskan
			<select id="incident-focus-batch" bind:value={selectedBatch} disabled={busy}>
				<option value="">Antrean manual</option>
				{#each ownBatches as batch (batch.id)}
					<option value={batch.id}>{formatTimestamp(batch.createdAt)} · {batch.completedItems}/{batch.totalItems}</option>
				{/each}
			</select>
		</label>
		{/if}
		<label for="incident-focus-duration">Durasi fokus
			<select id="incident-focus-duration" bind:value={durationMinutes} disabled={busy}>
				{#if focusMode === 'csv'}
					{#each nossaIncidentCsvFocusDurations as duration (duration)}
						<option value={String(duration)}>{duration / 60} jam</option>
					{/each}
				{:else}
					<option value="15">15 menit</option><option value="30">30 menit</option><option value="60">60 menit</option><option value="120">120 menit</option>
				{/if}
			</select>
		</label>
		<label for="incident-focus-password">Konfirmasi password superadmin
			<input id="incident-focus-password" type="password" autocomplete="current-password" maxlength="1024" bind:value={password} disabled={busy} />
		</label>
		<div class="focus-buttons">
			<button type="button" class="primary-button" onclick={() => void changeFocus('activate')} disabled={busy || loading || !password || !workerConnected || !pollingEnabled || (focusMode === 'csv' && !csvJob)}>
				{busy ? 'Menyimpan…' : active ? activeMode === focusMode ? 'Perbarui durasi fokus' : 'Ganti mode fokus' : 'Aktifkan fokus'}
			</button>
			{#if active}<button type="button" class="secondary-button" onclick={() => void changeFocus('stop')} disabled={busy || !password}>{busy ? 'Menyimpan…' : 'Hentikan fokus'}</button>{/if}
			<a class="quiet-button" href="/admin/nossa-ingestion">Kelola antrean incident</a>
		</div>
		{#if focusMode === 'csv'}<p class="focus-note">Fokus berakhir saat job selesai, dijeda, dibatalkan, atau durasi habis. Impor CSV tetap memakai batas request background reguler.</p>{/if}
	</div>
</section>

<style>
	.focus-target { display: grid; gap: 5px; font-size: 12px; }
	.focus-target span { color: var(--muted); }
	.focus-panel { display:grid; gap:16px; padding:22px; border:1px solid var(--line); border-radius: var(--radius-surface-large); background:var(--surface); }
	.panel-heading { display:flex; align-items:flex-start; justify-content:space-between; gap:16px; }
	.panel-heading h2 { margin:0; color:var(--text); font-size:20px; }
	.panel-heading p:not(.eyebrow) { margin:7px 0 0; color:var(--muted); font-size:14px; line-height:1.5; }
	.focus-state { flex:0 0 auto; padding:6px 10px; border:1px solid var(--line); border-radius:999px; color:var(--muted); font-size:12px; font-weight:700; }
	.focus-state.focus-active { border-color:color-mix(in srgb, var(--status-open) 36%, var(--line)); background:color-mix(in srgb, var(--status-open) 10%, var(--surface)); color:var(--status-open); }
	.focus-countdown { display:flex; align-items:baseline; gap:10px; padding:12px 14px; background:var(--surface-soft); }
	.focus-countdown strong { color:var(--text); font-size:20px; font-variant-numeric:tabular-nums; }
	.focus-countdown span,.focus-operational,.focus-note { color:var(--muted); font-size:13px; line-height:1.5; }
	.focus-operational { margin:0; color:var(--text); }
	.focus-queue { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:10px; }
	.focus-queue div { display:grid; gap:3px; padding:10px 4px; }
	.focus-queue strong { color:var(--text); font-size:18px; font-variant-numeric:tabular-nums; }
	.focus-queue span { color:var(--muted); font-size:12px; }
	.focus-note { margin:0; }
	.focus-actions { display:grid; grid-template-columns:minmax(130px,.7fr) minmax(220px,1.3fr); gap:12px; align-items:end; }
	.focus-actions label { display:grid; gap:6px; color:var(--text); font-size:13px; font-weight:600; }
	.focus-actions input,.focus-actions select { min-height:40px; width:100%; box-sizing:border-box; padding:8px 10px; border:1px solid var(--line); border-radius:7px; background:var(--raised); color:var(--text); font:inherit; }
	.focus-actions input:focus-visible,.focus-actions select:focus-visible,.focus-buttons button:focus-visible,.focus-buttons a:focus-visible { outline:2px solid var(--primary); outline-offset:2px; }
	.focus-buttons { grid-column:1/-1; display:flex; flex-wrap:wrap; gap:10px; align-items:center; }
	.primary-button,.secondary-button,.quiet-button { display:inline-flex; min-height:38px; align-items:center; justify-content:center; padding:8px 13px; border-radius:7px; font:inherit; font-size:13px; font-weight:650; text-decoration:none; cursor:pointer; }
	.primary-button { border:1px solid var(--primary); background:var(--primary); color:white; }
	.secondary-button { border:1px solid var(--line); background:var(--surface); color:var(--text); }
	.quiet-button { color:var(--primary); }
	.primary-button:disabled,.secondary-button:disabled { cursor:not-allowed; opacity:.55; }
	.focus-message { margin:0; color:var(--success, #16834a); font-size:13px; }
	.message-error { color:var(--danger-text); }
	@media (max-width:650px) {
		.focus-panel { padding:16px; }
		.panel-heading { align-items:flex-start; }
		.focus-queue { grid-template-columns:repeat(2,minmax(0,1fr)); }
		.focus-actions { grid-template-columns:1fr; }
		.focus-buttons { grid-column:auto; align-items:stretch; flex-direction:column; }
		.focus-buttons>* { width:100%; box-sizing:border-box; }
	}
</style>
