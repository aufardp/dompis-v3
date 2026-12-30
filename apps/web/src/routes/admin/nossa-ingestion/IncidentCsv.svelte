<script lang="ts">
	import { onMount } from 'svelte';
	import {
		maxNossaIncidentBatchSize, maxNossaIncidentCsvChunkItems, type NossaIncidentCsvAction, type NossaIncidentCsvItem, type NossaIncidentCsvPreview,
		type NossaIncidentCsvSummary
	} from '@dompis/contracts';

	type Job = NossaIncidentCsvSummary & { revision: number };
	type JobList = { id: string; status: string; expectedRows: number; createdAt: string };
	type JobResponse = { job: Job };
	type ItemPage = { items: NossaIncidentCsvItem[]; next: number | null };
	const path = '/api/admin/nossa/incident-imports';
	const number = new Intl.NumberFormat('id-ID');
	const statusLabel: Record<string, string> = {
		uploading: 'Unggahan belum selesai', ready: 'Siap dijalankan', queued: 'Mengantre', running: 'Berjalan', paused: 'Dijeda',
		cancelling: 'Sedang dibatalkan', cancelled: 'Dibatalkan', completed: 'Selesai',
		succeeded: 'Berhasil', not_found: 'Tidak ditemukan', failed: 'Gagal'
	};
	const reasons: Record<string, string> = {
		polling_paused: 'Polling sedang dijeda. Penarikan akan menunggu.',
		upstream_auth: 'Menunggu autentikasi NOSSA dipulihkan.',
		upstream_cooldown: 'Menunggu jeda pemulihan NOSSA.',
		request_gate: 'Menunggu izin request dari gate NOSSA.',
		incident_focus_active: 'Menunggu Mode Fokus untuk penarikan manual berakhir.',
		database_pressure: 'Penarikan dijeda sementara karena operasi penyimpanan sedang sibuk.',
		background_slot: 'Mengikuti slot background setelah polling rutin dan antrean prioritas.'
	};
	const errors: Record<string, string> = {
		csv_header: 'CSV harus memiliki tepat satu kolom bernama incident.',
		csv_row_limit: 'Jumlah incident melebihi batas unggahan.',
		csv_file_size: 'Pilih file CSV dengan ukuran maksimal 16 MiB.',
		csv_utf8: 'Simpan file dalam format CSV UTF-8.',
		csv_malformed: 'Format CSV tidak valid. Periksa tanda kutip pada file.',
		csv_field_limit: 'Ada kolom CSV yang melebihi batas ukuran.',
		csv_column_limit: 'CSV memuat lebih dari 100 kolom.',
		csv_upload_conflict: 'Ada unggahan lain yang belum selesai. Pilih unggahan tersebut untuk melanjutkan atau membatalkannya.',
		csv_other_job_active: 'Ada job CSV aktif. Selesaikan atau batalkan job tersebut sebelum memulai yang baru.',
		csv_job_changed: 'Status job sudah berubah. Muat ulang status dan coba lagi.',
		csv_rate_limited: 'Terlalu banyak permintaan. Tunggu sebentar sebelum mencoba lagi.',
		csv_wrong_file: 'Pilih file yang sama dengan unggahan yang sedang dilanjutkan.',
		csv_export_busy: 'Tunggu hingga unduhan hasil selesai sebelum mengulang penarikan.'
	};

	let { maxRows, initialJobs, purgeEnabled, onPreparePurge }: {
		maxRows: number;
		initialJobs: JobList[];
		purgeEnabled: boolean;
		onPreparePurge: (incidents: readonly string[]) => Promise<void>;
	} = $props();
	let jobs = $state<JobList[]>([]);
	let job = $state<Job | null>(null);
	let preview = $state<(NossaIncidentCsvPreview & { digest: string; name: string }) | null>(null);
	let previewWorker: Worker | undefined;
	let notice = $state('');
	let isError = $state(false);
	let parsing = $state(false);
	let busy = $state(false);
	let uploading = $state(false);
	let progress = $state(0);
	let selectedId = $state('');
	let loadVersion = 0;
	let refreshDelay = 8000;
	let refreshTimer: ReturnType<typeof setTimeout>;
	let fetching = $state(false);
	let page = $state<ItemPage | null>(null);
	let reviewIncidents = $state<string[]>([]);
	const canPreparePurge = $derived(purgeEnabled && job !== null && job.notFound > 0 &&
		(job.status === 'completed' || job.status === 'cancelled'));
	const reviewSelection = $derived(new Set(reviewIncidents));
	const unselectedOnPage = $derived(page?.items
		.filter(item => item.status === 'not_found' && !reviewSelection.has(item.incident)).map(item => item.incident) ?? []);
	let paging = $state(false);
	let filterStatus = $state('');
	let search = $state('');
	let pageOffset = $state(0);
	let previous = $state<number[]>([]);
	let uploadId = '';
	let uploadDigest = '';
	const lifetime = new AbortController();
	const completed = $derived(job ? job.succeeded + job.notFound + job.failed : 0);
	const duration = $derived.by(() => {
		if (!job?.startedAt || job.status !== 'running' || completed < 400 || completed >= job.uniqueRows) return null;
		const elapsed = Date.now() - new Date(job.startedAt).getTime();
		if (elapsed < 60 * 60_000) return null;
		const hours = Math.max(1, Math.round(elapsed * (job.uniqueRows - completed) / completed / 3_600_000));
		return hours < 48 ? `sekitar ${number.format(hours)} jam` : `sekitar ${number.format(Math.ceil(hours / 24))} hari`;
	});

	onMount(() => {
		jobs = initialJobs;
		const first = jobs.find(entry => ['uploading', 'ready', 'queued', 'running', 'paused', 'cancelling'].includes(entry.status)) ?? jobs[0];
		if (first) void selectJob(first.id);
		scheduleRefresh();
		return () => { lifetime.abort(); clearTimeout(refreshTimer); previewWorker?.terminate(); };
	});

	async function request<T>(url: string, init?: RequestInit): Promise<T> {
		const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', signal: lifetime.signal, ...init });
		if (!response.ok) {
			const body = await response.json().catch(() => null) as { error?: string } | null;
			throw new Error(body?.error ?? `http_${response.status}`);
		}
		return await response.json() as T;
	}
	function fail(error: unknown) {
		isError = true;
		notice = error instanceof Error && errors[error.message] ? errors[error.message] : 'Permintaan belum berhasil. Muat status sebelum mencoba lagi.';
	}
	function scheduleRefresh() {
		if (!lifetime.signal.aborted) refreshTimer = setTimeout(async () => {
			if (document.visibilityState === 'visible' && !busy && !paging && job && ['queued', 'running', 'cancelling'].includes(job.status)) await refresh();
			scheduleRefresh();
		}, refreshDelay);
	}
	async function refresh(showError = false) {
		if (!selectedId || fetching) return;
		const version = loadVersion;
		fetching = true;
		try {
			const result = await request<JobResponse>(`${path}/${selectedId}`);
			if (version !== loadVersion) return;
			const changed = job && (job.status !== result.job.status || job.requests !== result.job.requests ||
				job.succeeded !== result.job.succeeded || job.notFound !== result.job.notFound || job.failed !== result.job.failed);
			job = result.job;
			refreshDelay = 8000;
			rememberJob(job);
			if (changed && page) await loadItems(pageOffset);
		} catch (error) {
			refreshDelay = Math.min(refreshDelay * 2, 60_000);
			if (showError) fail(error);
		} finally { fetching = false; }
	}
	function rememberJob(current: Job) {
		const existing = jobs.find(entry => entry.id === current.id);
		jobs = [{ id: current.id, expectedRows: current.expectedRows, status: current.status,
			createdAt: existing?.createdAt ?? new Date().toISOString() }, ...jobs.filter(entry => entry.id !== current.id)].slice(0, 10);
	}
	async function selectJob(id: string) {
		loadVersion++;
		selectedId = id;
		job = null;
		page = null;
		reviewIncidents = [];
		preview = null;
		previous = [];
		pageOffset = 0;
		filterStatus = '';
		search = '';
		notice = '';
		if (id) {
			busy = true;
			try {
				job = (await request<JobResponse>(`${path}/${id}`)).job;
				if (job.status !== 'uploading' && job.status !== 'ready') await loadItems();
			} catch (error) { fail(error); }
			finally { busy = false; }
		}
	}
	function selectFile(file: File | undefined) {
		previewWorker?.terminate();
		preview = null;
		notice = '';
		parsing = Boolean(file);
		if (!file) return;
		const worker = new Worker(new URL('./incident-csv-preview.worker.ts', import.meta.url), { type: 'module' });
		previewWorker = worker;
		worker.onmessage = (event: MessageEvent<{ digest: string; preview: NossaIncidentCsvPreview } | { error: string }>) => {
			parsing = false;
			if ('error' in event.data) fail(new Error(event.data.error));
			else preview = { ...event.data.preview, digest: event.data.digest, name: file.name };
			worker.terminate();
		};
		worker.onerror = () => { parsing = false; fail(new Error('csv_malformed')); worker.terminate(); };
		worker.postMessage({ file, maxRows });
	}

	async function csrfHeaders() {
		const { csrfToken } = await request<{ csrfToken: string }>('/auth/csrf');
		return { 'x-csrf-token': csrfToken, 'content-type': 'application/json' };
	}
	async function upload() {
		if (!preview?.incidents.length || busy) return;
		const file = preview;
		if (job?.status === 'uploading' && job.fileDigest !== file.digest) { fail(new Error('csv_wrong_file')); return; }
		busy = uploading = true;
		loadVersion++;
		notice = '';
		progress = 0;
		try {
			const headers = await csrfHeaders();
			if (!job || job.status !== 'uploading') {
				if (uploadDigest !== file.digest) { uploadDigest = file.digest; uploadId = crypto.randomUUID(); }
				job = (await request<JobResponse>(path, {
					method: 'POST', headers, body: JSON.stringify({ id: uploadId, fileDigest: file.digest, expectedRows: file.incidents.length })
				})).job;
			} else {
				job = (await request<JobResponse>(`${path}/${job.id}`)).job;
			}
			selectedId = job.id;
			progress = job.uploadedRows;
			rememberJob(job);
			for (let index = job.nextChunk; index * maxNossaIncidentCsvChunkItems < file.incidents.length;) {
				const start = index * maxNossaIncidentCsvChunkItems;
				const body = JSON.stringify({ incidents: file.incidents.slice(start, start + maxNossaIncidentCsvChunkItems) });
				let next: number | undefined;
				for (let attempt = 0; attempt < 4 && next === undefined; attempt++) {
					try {
						next = (await request<{ nextChunk: number }>(`${path}/${job.id}/chunks/${index}`, { method: 'PUT', headers, body })).nextChunk;
					} catch (error) {
						if (attempt === 3 || !(error instanceof Error) || !['csv_rate_limited', 'csv_unavailable', 'http_429'].includes(error.message)) throw error;
						await new Promise(resolve => setTimeout(resolve, 1100 * (attempt + 1)));
					}
				}
				if (next === undefined || next <= index) throw new Error('csv_invalid_chunk');
				index = next;
				progress = Math.min(index * maxNossaIncidentCsvChunkItems, file.incidents.length);
			}
			job = (await request<JobResponse>(`${path}/${job.id}/complete`, { method: 'POST', headers, body: '{}' })).job;
			rememberJob(job);
			isError = false;
			notice = 'Daftar sudah tersimpan. Pilih Mulai untuk menjalankan penarikan.';
			preview = null;
			uploadId = uploadDigest = '';
		} catch (error) { fail(error); }
		finally { busy = uploading = false; }
	}
	async function act(action: NossaIncidentCsvAction) {
		if (busy || !job) return;
		if (action === 'cancel' && !window.confirm('Batalkan sisa impor? Pemeriksaan yang sudah dimulai mungkin masih menghasilkan pembaruan.')) return;
		const target = job;
		busy = true;
		loadVersion++;
		notice = '';
		try {
			const headers = await csrfHeaders();
			job = (await request<JobResponse>(`${path}/${target.id}/actions`, { method: 'POST', headers,
				body: JSON.stringify({ action, actionId: crypto.randomUUID(), revision: target.revision }) })).job;
			rememberJob(job);
			reviewIncidents = [];
			if (!['uploading', 'ready'].includes(job.status)) await loadItems();
		} catch (error) { fail(error); }
		finally { busy = false; }
	}
	function selectForPurge(incident: string, selected: boolean) {
		if (!canPreparePurge) return;
		if (!selected) reviewIncidents = reviewIncidents.filter(value => value !== incident);
		else if (!reviewSelection.has(incident) && reviewIncidents.length < maxNossaIncidentBatchSize)
			reviewIncidents = [...reviewIncidents, incident];
	}

	function selectPageForPurge() {
		if (canPreparePurge && reviewIncidents.length + unselectedOnPage.length <= maxNossaIncidentBatchSize)
			reviewIncidents = [...reviewIncidents, ...unselectedOnPage];
	}

	async function loadItems(after = 0) {
		if (!selectedId || paging) return;
		const version = loadVersion;
		paging = true;
		try {
			const query = new URLSearchParams({ after: String(after) });
			if (filterStatus) query.set('status', filterStatus);
			if (search.trim()) query.set('incident', search.trim().toUpperCase());
			const result = await request<ItemPage>(`${path}/${selectedId}/items?${query}`);
			if (version === loadVersion) { page = result; pageOffset = after; }
		} catch (error) { fail(error); }
		finally { paging = false; }
	}
</script>

<section class="csv-panel">
	<header class="row">
		<div><h2>Impor daftar incident</h2><p>Unggah CSV UTF-8 dengan kolom <code>incident</code>. Maksimal {number.format(maxRows)} incident dan 16 MiB.</p></div>
		<a class="secondary" href="data:text/csv;charset=utf-8,incident%0AINC00000000%0A" download="contoh-incident-nossa.csv">Unduh contoh</a>
	</header>
	{#if jobs.length}
		<label for="csv-job">Unggahan</label>
		<select id="csv-job" value={selectedId} disabled={busy || parsing} onchange={event => void selectJob(event.currentTarget.value)}>
			<option value="">Unggahan baru</option>
			{#each jobs as entry (entry.id)}
				<option value={entry.id}>{new Date(entry.createdAt).toLocaleString('id-ID')} · {number.format(entry.expectedRows)} incident · {statusLabel[entry.status]}</option>
			{/each}
		</select>
	{/if}
	{#if !job || job.status === 'uploading'}
		<label for="incident-csv-file">{job ? 'Pilih kembali file yang sama' : 'File CSV'}</label>
		<input type="file" id="incident-csv-file" accept=".csv,text/csv" disabled={busy}
			onchange={event => selectFile(event.currentTarget.files?.[0])} />
		{#if parsing}<p role="status">Membaca file…</p>{/if}
		{#if preview}
			<p><strong>{preview.name}</strong> · {number.format(preview.incidents.length)} valid · {number.format(preview.duplicateCount)} duplikat · {number.format(preview.invalidCount)} tidak valid</p>
			{#if preview.invalidRows.length}<p>Baris invalid {preview.invalidRows.join(', ')}{preview.invalidCount > preview.invalidRows.length ? ', dan lainnya' : ''}. Unggahan hanya memuat ID valid.</p>{/if}
			<button type="button" class="primary" disabled={busy || !preview.incidents.length} onclick={() => void upload()}>
				{uploading ? 'Mengunggah…' : job ? 'Lanjutkan unggahan' : 'Unggah daftar valid'}
			</button>
		{/if}
		{#if uploading && preview}<progress max={preview.incidents.length} value={progress} aria-label="Progres unggahan"></progress>{/if}
	{/if}
	{#if notice}<p class:alert={isError} role={isError ? 'alert' : 'status'}>{notice}</p>{/if}

	{#if job}
		<div class="job">
			<div class="row">
				<div><h3>{job.status === 'completed' && job.failed ? 'Selesai dengan kegagalan' : job.status === 'running' && job.retrying ? 'Mengulang incident yang gagal' : statusLabel[job.status]}</h3>
					{#if job.waitingReason}<p>{reasons[job.waitingReason]}</p>{/if}
				</div>
				<button type="button" class="secondary" disabled={busy || fetching} onclick={() => void refresh(true)}>Muat status</button>
			</div>
			{#if job.status === 'uploading'}
				<p>{number.format(job.uploadedRows)} / {number.format(job.expectedRows)} ID tersimpan.</p>
			{:else}
				<p><strong>{number.format(completed)} / {number.format(job.uniqueRows)}</strong> incident dengan hasil tersimpan</p>
				{#if !job.retrying}<progress max={Math.max(1, job.uniqueRows)} value={completed} aria-label="Progres penarikan"></progress>{/if}
				<dl>
					<div><dt>Berhasil</dt><dd>{number.format(job.succeeded)}</dd></div>
					<div><dt>Tidak ditemukan</dt><dd>{number.format(job.notFound)}</dd></div>
					<div><dt>Gagal</dt><dd>{number.format(job.failed)}</dd></div>
					<div><dt>Request tercatat</dt><dd>{number.format(job.requests)}</dd></div>
				</dl>
				{#if job.activeBatchTotal !== null}<p>Batch aktif {number.format(job.activeBatchCompleted ?? 0)} / {number.format(job.activeBatchTotal)} selesai.</p>{/if}
				{#if duration}<p>Sisa waktu berdasarkan laju saat ini {duration}.</p>{/if}
			{/if}
			{#if job.status === 'ready'}<p>Penarikan memakai kuota background yang dibagi dengan polling dan pekerjaan lain. Daftar besar dapat berjalan berhari-hari.</p>{/if}
			<div class="actions">
				{#if job.status === 'ready'}<button type="button" class="primary" disabled={busy} onclick={() => void act('start')}>Mulai</button>{/if}
				{#if ['queued', 'running'].includes(job.status)}<button type="button" class="secondary" disabled={busy} onclick={() => void act('pause')}>Jeda</button>{/if}
				{#if job.status === 'paused'}<button type="button" class="primary" disabled={busy} onclick={() => void act('resume')}>Lanjutkan</button>{/if}
				{#if ['uploading', 'ready', 'queued', 'running', 'paused'].includes(job.status)}<button type="button" class="secondary" disabled={busy} onclick={() => void act('cancel')}>Batalkan</button>{/if}
				{#if job.status === 'completed' && job.failed}<button type="button" class="secondary" disabled={busy} onclick={() => void act('retry-failed')}>Ulangi yang gagal</button>{/if}
				{#if ['completed', 'cancelled'].includes(job.status)}<a class="secondary" href={`${path}/${job.id}/results.csv`}>Unduh hasil</a>{/if}
			</div>
		</div>
		{#if !['uploading', 'ready'].includes(job.status)}
			<div class="results">
				<h3>Hasil per incident</h3>
				<form class="filters" onsubmit={event => { event.preventDefault(); previous = []; void loadItems(); }}>
					<label>Cari incident<input maxlength="32" pattern="[A-Za-z0-9_-]*" placeholder="Nomor incident" bind:value={search} /></label>
					<label>Hasil<select bind:value={filterStatus}><option value="">Semua</option><option value="queued">Belum tersimpan</option><option value="succeeded">Berhasil</option><option value="not_found">Tidak ditemukan</option><option value="failed">Gagal</option></select></label>
					<button type="submit" class="secondary" disabled={busy || paging}>Terapkan</button>
				</form>
				{#if canPreparePurge}
					<div class="review-selection">
						<p>Pilih incident berstatus Tidak ditemukan untuk diverifikasi ulang di NOSSA Open dan Closed sebelum penghapusan.</p>
						<div class="actions">
							<button type="button" class="secondary"
								disabled={busy || paging || !unselectedOnPage.length || reviewIncidents.length + unselectedOnPage.length > maxNossaIncidentBatchSize}
								onclick={selectPageForPurge}>Pilih halaman ini</button>
							{#if reviewIncidents.length}
								<button type="button" class="secondary" disabled={busy || paging} onclick={() => { reviewIncidents = []; }}>Kosongkan pilihan</button>
							{/if}
							<button type="button" class="primary" disabled={busy || paging || !reviewIncidents.length}
								onclick={() => void onPreparePurge(reviewIncidents)}>Siapkan verifikasi hapus</button>
							<p aria-live="polite">{number.format(reviewIncidents.length)} / {maxNossaIncidentBatchSize} dipilih</p>
						</div>
					</div>
				{/if}
				{#if page?.items.length}
					<div class="table-scroll">
						<table><thead><tr>{#if canPreparePurge}<th scope="col">Pilih</th>{/if}<th>Incident</th><th>Status</th><th>Sumber</th><th>Hasil</th><th>Request</th></tr></thead>
							<tbody>{#each page.items as item (item.position)}<tr>
								{#if canPreparePurge}<td>{#if item.status === 'not_found'}
									<input type="checkbox" aria-label={`Pilih ${item.incident}`} checked={reviewSelection.has(item.incident)}
										disabled={busy || paging || (reviewIncidents.length >= maxNossaIncidentBatchSize && !reviewSelection.has(item.incident))}
										onchange={event => selectForPurge(item.incident, event.currentTarget.checked)} />
								{/if}</td>{/if}
								<th scope="row">{item.incident}</th>
								<td>{item.status === 'queued' ? (job.status === 'cancelled' ? 'Tidak diperiksa' : 'Belum tersimpan') : statusLabel[item.status]}</td>
								<td>{item.sourceEndpoint === 'nossa_closed' ? 'NOSSA Closed' : item.sourceEndpoint === 'nossa' ? 'NOSSA Open' : '—'}</td>
								<td>{item.errorCode ?? ({ inserted: 'Tiket ditambahkan', updated: 'Tiket diperbarui', unchanged: 'Data sama' }[item.outcome ?? ''] ?? '—')}</td><td>{item.attempts}</td>
							</tr>{/each}</tbody>
						</table>
					</div>
					<div class="actions">
						<button type="button" class="secondary" disabled={paging || !previous.length}
							onclick={() => { const after = previous.at(-1) ?? 0; previous = previous.slice(0, -1); void loadItems(after); }}>Sebelumnya</button>
						<button type="button" class="secondary" disabled={paging || page.next === null}
							onclick={() => { if (page?.next != null) { previous = [...previous, pageOffset]; void loadItems(page.next); } }}>Berikutnya</button>
					</div>
				{:else if paging}<p>Memuat hasil…</p>{:else}<p>Tidak ada hasil untuk pilihan ini.</p>{/if}
			</div>
		{/if}
	{/if}
</section>

<style>
	.csv-panel { padding: 1.25rem; border: 1px solid var(--line); border-radius: var(--radius-surface-large); background: var(--surface); color: var(--text); }
	.row, .actions, .filters { display: flex; flex-wrap: wrap; align-items: center; gap: .65rem; }
	.row { justify-content: space-between; }
	h2, h3, p { margin: 0; }
	h2 { font-size: 1.125rem; }
	h3 { font-size: 1rem; }
	p { margin-block: .4rem; color: var(--muted); font-size: .875rem; }
	label { display: block; margin-top: .7rem; font-weight: 600; font-size: .875rem; }
	input, select { display: block; margin-top: .3rem; max-width: 100%; padding: .45rem; border: 1px solid var(--line); border-radius: .4rem; color: var(--text); background: var(--canvas); }
	button, a { display: inline-flex; align-items: center; padding: .45rem .7rem; border-radius: .4rem; font-size: .875rem; font-weight: 600; cursor: pointer; text-decoration: none; }
	button:disabled { opacity: .55; cursor: default; }
	.secondary { border: 1px solid var(--line); color: var(--text); background: var(--canvas); }
	.primary { border: 1px solid transparent; background: var(--primary); color: var(--surface); }
	.job, .results { margin-top: 1rem; padding-top: 1rem; border-top: 1px solid var(--line); }
	progress { display: block; width: 100%; height: .55rem; margin: .65rem 0; accent-color: var(--primary); }
	dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: .5rem; margin-block: .7rem; }
	dt { font-size: .75rem; color: var(--muted); }
	dd { margin: 0; font-weight: 600; font-variant-numeric: tabular-nums; }
	.filters { align-items: end; }
	.review-selection { margin: .8rem 0; }
	input[type=checkbox] { margin: 0; accent-color: var(--primary); }
	.table-scroll { overflow-x: auto; margin: .65rem 0; }
	table { width: 100%; border-collapse: collapse; font-size: .875rem; white-space: nowrap; }
	th, td { text-align: left; padding: .45rem; border-bottom: 1px solid var(--line); }
	.alert { color: var(--danger-text); }
</style>
