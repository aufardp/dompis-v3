<script lang="ts">
	import { fullOpenRecoveryFloor, type FullOpenRecoveryAction, type FullOpenRecoveryCounters,
		type FullOpenRecoveryProfile, type FullOpenRecoveryResource, type FullOpenRecoveryStatus } from '@dompis/contracts';

	type Window = { id: string; startAt: string; endAt: string; reason: string | null; issueSamples?: { incident: string; reason: string }[] };
	type Job = {
		id: string; revision: number; resource: FullOpenRecoveryResource; status: FullOpenRecoveryStatus; startAt: string; endAt: string; cutoffAt: string;
		frontierAt: string; lastCommitAt: string | null; nextRequestAt: string | null; waitReason: string | null;
		currentWindow: { startAt: string; endAt: string; offset: number } | null; counters: FullOpenRecoveryCounters;
	};
	type Snapshot = { enabled: boolean; profiles: FullOpenRecoveryProfile[]; job: Job | null; pollingEnabled?: boolean; workerConnected?: boolean };
	let { active }: { active: boolean } = $props();
	const endpoint = '/api/admin/sync-control/full-open-recovery/jobs';
	const date = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });
	const statusText = { queued: 'Mengantre', running: 'Berjalan', paused: 'Dijeda', cancelled: 'Dibatalkan', finished: 'Pemindaian selesai', partial: 'Selesai sebagian' };
	const speedText = { safe: 'Aman · 1 request/menit', balanced: 'Seimbang · hingga 2 request/menit', accelerated: 'Cepat · hingga 4 request/menit' };
	const reasons: Record<string, string> = {
		waiting_for_poll_slot: 'Menunggu slot setelah polling rutin', polling_paused: 'Polling sedang dijeda',
		worker_disconnected: 'Worker belum terhubung', unauthorized: 'Gate autentikasi NOSSA dijeda',
		circuit_open: 'Menunggu jeda gate NOSSA', incident_focus: 'Antrean incident sedang diprioritaskan',
		rate_limited: 'Menunggu batas request provider', database_write_failed: 'Penyimpanan tertunda karena database',
		observations_need_review: 'Ada observasi yang perlu diperiksa',
		conflicting_status_date: 'Status berbeda pada waktu yang sama', missing_local_status_date: 'Waktu status lokal belum tersedia',
		missing_status_date: 'Waktu status sumber tidak valid', conflicting_source_update: 'Versi data sumber belum dapat dipastikan',
		invalid_source_field: 'Kolom sumber tidak valid', invalid_incident: 'Nomor incident tidak valid', invalid_alias: 'Kolom sumber bertentangan', window_cannot_split: 'Rentang tidak dapat dipersempit lagi',
		upstream_rejected: 'Provider menolak rentang atau parameter', invalid_filters: 'Filter respons tidak cocok dengan permintaan',
		response_too_large: 'Respons melampaui batas ukuran', status_date_outside_window: 'Tanggal status berada di luar rentang',
		transport_timeout: 'Respons provider melewati tenggat', transport_exhausted: 'Provider belum merespons dengan berhasil',
		repeated_incident: 'Incident berulang pada halaman provider', status_date_order_regression: 'Urutan Status Date berubah'
	};
	const metrics: { id: keyof FullOpenRecoveryCounters; label: string }[] = [
		{ id: 'fetched', label: 'Observasi dibaca' }, { id: 'inserted', label: 'Tiket baru' }, { id: 'updated', label: 'Tiket diperbarui' },
		{ id: 'unchanged', label: 'Tanpa perubahan' }, { id: 'rejected', label: 'Ditolak' }, { id: 'stale', label: 'Observasi lebih lama' },
		{ id: 'conflicts', label: 'Konflik' }, { id: 'requests', label: 'Request' }, { id: 'retries', label: 'Percobaan ulang' }
	];
	const number = new Intl.NumberFormat('id-ID');

	let fromDate = $state(fullOpenRecoveryFloor);
	let toDate = $state('');
	let resource = $state<FullOpenRecoveryResource>('nossa');
	let profile = $state<FullOpenRecoveryProfile>('safe');
	let mode = $state<'recovery' | 'audit'>('recovery');
	let password = $state('');
	let snapshot = $state<Snapshot | null>(null);
	let pending = $state(false);
	let error = $state('');
	let notice = $state('');
	let unresolved = $state<Window[]>([]);
	let unresolvedFor = $state('');
	let nextCursor = $state<string | null>(null);
	let loadingWindows = $state(false);
	let read: AbortController | undefined;
	let requestId = '';
	let requestKey = '';
	let job = $derived(snapshot?.job);
	let terminal = $derived(!job || ['partial','finished','cancelled'].includes(job.status));
	let totalSeconds = $derived(job ? (Date.parse(job.endAt) - Date.parse(job.startAt)) / 1000 : 0);
	let progress = $derived(job && totalSeconds > 0 ? Math.min(100, Math.floor(job.counters.secondsObserved / totalSeconds * 100)) : 0);

	function when(value: string) { return date.format(new Date(value)); }
	function describe(reason: string) { return reasons[reason] ?? `Perlu ditinjau (${reason})`; }

	async function request<T>(url: string, init?: RequestInit): Promise<T> {
		const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...init });
		if (!response.ok) {
			const body = await response.json().catch(() => ({})) as { error?: string; requestId?: string };
			throw new Error(body.error === 'reauthentication_required' ? 'Password superadmin tidak cocok.'
				: body.error === 'invalid_recovery_range' ? 'Periksa rentang tanggal. Audit ulang dibatasi tujuh hari.'
				: response.status === 409 ? 'Posisi job berubah atau sudah ada pekerjaan aktif. Muat status terbaru.'
				: response.status === 429 ? 'Terlalu banyak perubahan. Coba lagi dalam satu menit.'
				: body.error === 'recovery_write_unavailable' ? 'Aksi gagal disimpan. Kirim ID referensi kepada administrator.'
					+ (body.requestId ? ` Referensi: ${body.requestId}.` : '')
				: 'Status recovery belum dapat dimuat atau perubahan belum tersimpan.');
		}
		return response.json() as Promise<T>;
	}

	async function refresh() {
		if (!active || document.visibilityState !== 'visible' || read || pending) return;
		const controller = new AbortController();
		read = controller;
		try {
			const result = await request<Snapshot>(endpoint + '/current', { signal: controller.signal });
			if (!controller.signal.aborted) {
				snapshot = result;
				if (unresolvedFor !== result.job?.id) { unresolved = []; nextCursor = null; unresolvedFor = ''; }
			}
		} catch (cause) {
			if (!controller.signal.aborted) error = (cause as Error).message;
		} finally {
			if (read === controller) read = undefined;
		}
	}

	$effect(() => {
		if (!active) return;
		const schedule = () => { void refresh(); };
		schedule();
		const timer = setInterval(schedule, 15_000);
		document.addEventListener('visibilitychange', schedule);
		return () => {
			clearInterval(timer);
			document.removeEventListener('visibilitychange', schedule);
			read?.abort();
		};
	});

	async function readWindows(after?: string) {
		if (!job || loadingWindows) return;
		const id = job.id;
		loadingWindows = true;
		try {
			const response = await request<{ windows: Window[]; nextCursor: string | null }>(
				`${endpoint}/${id}/windows${after ? '?after=' + encodeURIComponent(after) : ''}`);
			if (job?.id !== id) return;
			unresolvedFor = id;
			unresolved = after ? [...unresolved, ...response.windows] : response.windows;
			nextCursor = response.nextCursor;
		} catch (cause) { error = (cause as Error).message; }
		finally { loadingWindows = false; }
	}

	async function mutate(action: 'start' | FullOpenRecoveryAction, windowId?: string) {
		if (pending || !password) return;
		const current = job;
		if (action !== 'start' && !current) return;
		pending = true;
		error = '';
		notice = '';
		read?.abort();
		read = undefined;
		let retriedWindow = false;
		try {
			const { csrfToken } = await request<{ csrfToken: string }>('/auth/csrf');
			const configuration = JSON.stringify({ fromDate, ...(toDate ? { toDate } : {}), profile, mode, resource });
			if (action === 'start' && (requestKey !== configuration || !requestId)) { requestId = crypto.randomUUID(); requestKey = configuration; }
			const body = action === 'start' ? { ...JSON.parse(configuration), requestId, currentPassword: password }
				: { action, revision: current?.revision, windowId, currentPassword: password };
			await request(action === 'start' ? endpoint : `${endpoint}/${current?.id}`, {
				method: action === 'start' ? 'POST' : 'PATCH',
				headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfToken }, body: JSON.stringify(body)
			});
			if (action === 'start') requestId = '';
			retriedWindow = action === 'retry';
			notice = 'Pengaturan recovery tersimpan.';
		} catch (cause) { error = (cause as Error).message; }
		finally {
			password = '';
			pending = false;
			await refresh();
			if (retriedWindow && unresolvedFor) await readWindows();
		}
	}
</script>

{#if snapshot?.enabled !== false}
	<section class="recovery-panel" aria-labelledby="full-open-heading">
		<header>
			<div><h2 id="full-open-heading">Full Open Inventory Recovery</h2>
				<p>Perbarui tiket berdasarkan Status Date (WIB). Jika nomor tiket sudah diketahui, gunakan <a href="/admin/nossa-ingestion">Tarik Incident NOSSA</a> untuk mencarinya langsung.</p></div>
			{#if job}<strong class="state">{statusText[job.status]}</strong>{/if}
		</header>
		{#if !snapshot && !error}<p role="status">Memuat status recovery…</p>{/if}
		{#if error}<p class="error" role="alert">{error}</p>{/if}
		{#if notice}<p role="status">{notice}</p>{/if}
		{#if snapshot?.enabled}
			<p class="runtime">Polling {snapshot.pollingEnabled ? 'aktif' : 'dijeda'} · Worker {snapshot.workerConnected ? 'terhubung' : 'belum terhubung'}</p>
		{/if}
		{#if job}
			<p><strong>{job.resource === 'nossa_closed' ? 'NOSSA Closed' : 'NOSSA Open'}</strong> · {when(job.startAt)} – {when(job.endAt)} WIB <small>· Cutoff {when(job.cutoffAt)} WIB</small></p>
			<div class="progress-layout">
				<div><strong>{progress}% rentang terbaca tanpa masalah</strong><p>Cakupan upstream belum terverifikasi</p></div>
				<progress aria-label="Persentase rentang terbaca" max="100" value={progress}></progress>
			</div>
			<div class="stats">
				{#each metrics as metric (metric.id)}<div><small>{metric.label}</small><strong>{number.format(job.counters[metric.id])}</strong></div>{/each}
				{#if job.resource === 'nossa_closed'}<div><small>Di luar target pemulihan</small><strong>{number.format(job.counters.outsideTarget)}</strong></div>{/if}
			</div>
			{#if terminal && job.status !== 'cancelled' && job.counters.inserted + job.counters.updated === 0}
				<p>Tidak ada perubahan tiket yang tersimpan dari pemeriksaan ini.</p>
			{/if}
			<div class="context">
				<p>{job.counters.windowsObserved} jendela terbaca · {job.counters.windowsPending} menunggu · {job.counters.windowsUnresolved} perlu ditinjau</p>
				<p>Commit terakhir: {job.lastCommitAt ? when(job.lastCommitAt) + ' WIB' : 'Belum ada'}</p>
				{#if job.currentWindow}<p>Jendela aktif: {when(job.currentWindow.startAt)} – {when(job.currentWindow.endAt)} WIB · offset {job.currentWindow.offset}</p>
				{:else if Date.parse(job.frontierAt) < Date.parse(job.endAt)}<p>Rentang yang belum dibuka mulai {when(job.frontierAt)} WIB. Slot fisik berikutnya mengikuti gate dan jadwal polling.</p>{/if}
				{#if job.waitReason}<p>{describe(job.waitReason)}</p>{/if}
				{#if !terminal && job.nextRequestAt && Date.parse(job.nextRequestAt) > Date.now()}<p>Request berikutnya paling cepat {when(job.nextRequestAt)} WIB.</p>{/if}
			</div>
			{#if job.counters.windowsUnresolved}
				<button type="button" onclick={() => void readWindows()} disabled={loadingWindows}>Lihat rentang yang perlu ditinjau</button>
				{#each unresolved as window (window.id)}
					<div class="unresolved"><span>{when(window.startAt)} – {when(window.endAt)} WIB · {window.reason ? describe(window.reason) : 'Perlu ditinjau'}</span>
						{#if job.status === 'partial'}<button type="button" onclick={() => void mutate('retry', window.id)} disabled={pending || !password}>Coba lagi rentang ini</button>{/if}
					</div>
					{#if window.issueSamples?.length}
						<details>
							<summary>Contoh incident yang perlu ditinjau ({window.issueSamples.length})</summary>
							<ul>{#each window.issueSamples as issue (issue.incident)}
								<li>{issue.incident} · {describe(issue.reason)}</li>
							{/each}</ul>
						</details>
					{/if}
				{/each}
				{#if nextCursor}<button type="button" onclick={() => void readWindows(nextCursor ?? undefined)} disabled={loadingWindows}>Muat rentang berikutnya</button>{/if}
			{/if}
		{/if}
		{#if !terminal || (job?.status === 'partial' && unresolved.length)}
			<label>Konfirmasi password superadmin<input type="password" autocomplete="current-password" maxlength="1024" bind:value={password} disabled={pending} /></label>
			{#if !terminal && job}
				<div class="actions">
					{#if job.status === 'paused'}<button type="button" onclick={() => void mutate('resume')} disabled={pending || !password}>Lanjutkan</button>
					{:else}<button type="button" onclick={() => void mutate('pause')} disabled={pending || !password}>Jeda</button>{/if}
					<button type="button" onclick={() => void mutate('cancel')} disabled={pending || !password}>Batalkan job</button>
				</div>
			{/if}
		{/if}
		{#if snapshot?.enabled && terminal}
			<form onsubmit={(event) => { event.preventDefault(); void mutate('start'); }}>
				<div class="fields">
					<label>Tanggal awal<input type="date" min={fullOpenRecoveryFloor} bind:value={fromDate} required /></label>
					<label>Tanggal akhir (opsional)<input type="date" min={fromDate} bind:value={toDate} /></label>
					<label>Sumber<select bind:value={resource}><option value="nossa">NOSSA Open</option><option value="nossa_closed">NOSSA Closed</option></select></label>
					<label>Tujuan<select bind:value={mode}><option value="recovery">Pemulihan historis</option><option value="audit">Audit ulang rentang (maks. 7 hari)</option></select></label>
					<label>Profil<select bind:value={profile}>{#each snapshot.profiles as item}<option value={item}>{speedText[item]}</option>{/each}</select></label>
				</div>
				<p>{resource === 'nossa_closed'
					? 'Memperbarui tiket yang masih terbuka di DOMPIS jika NOSSA mengonfirmasi CLOSED. Pilih rentang tanggal perubahan status.'
					: 'Menambahkan tiket yang ditemukan dan memperbarui data yang lebih baru dari NOSSA Open.'}</p>
				{#if !(job?.status === 'partial' && unresolved.length)}
					<label>Konfirmasi password superadmin<input type="password" autocomplete="current-password" maxlength="1024" bind:value={password} required /></label>
				{/if}
				<div class="actions"><button class="primary" type="submit" disabled={pending || !password}>{pending ? 'Menyimpan…' : 'Mulai pemeriksaan'}</button></div>
			</form>
		{/if}
	</section>
{/if}

<style>
	.recovery-panel { display: grid; gap: 14px; min-width: 0; padding: 20px; margin-bottom: 17px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); color: var(--text); }
	header, .actions, .unresolved { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; justify-content: space-between; }
	h2 { margin: 0 0 4px; font-size: 18px; }
	p { margin: 0; font-size: 13px; color: var(--muted); }
	small { color: var(--muted); }
	.state { font-size: 12px; padding: 5px 9px; border-radius: 6px; background: var(--raised); }
	.stats, .fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 140px), 1fr)); gap: 8px; }
	.stats > div { display: grid; gap: 3px; border: 1px solid var(--line); border-radius: 8px; padding: 10px; background: var(--canvas); }
	.context, .progress-layout, form { display: grid; gap: 8px; }
	progress { width: min(100%, 480px); accent-color: var(--primary); }
	label { display: grid; gap: 5px; font-size: 12px; font-weight: 650; }
	input, select, button { padding: 8px 10px; border: 1px solid var(--line); border-radius: 7px; background: var(--canvas); color: var(--text); min-width: 0; }
	input[type='password'] { width: min(100%, 360px); }
	button { justify-self: start; cursor: pointer; }
	button:disabled { opacity: .55; cursor: default; }
	button.primary { background: var(--primary); color: #fff; }
	.actions { justify-content: flex-start; }
	.unresolved { font-size: 12px; padding-top: 6px; border-top: 1px solid var(--line); }
	.error { color: var(--danger-text); }
</style>
