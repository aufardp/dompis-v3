<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { replaceState } from '$app/navigation';
	import { durationBuckets, type IncidentSpikeItem, type IncidentSpikeSummary, type StatusDurationItem, type StatusDurationIssue,
		type StatusDurationMode, type StatusDurationSummary, type TicketAnalyticsPage } from '@dompis/contracts';
	import { ticketManagementBuckets } from '#lib/ticket-management-buckets.js';

	let { kind }: { kind: 'duration' | 'spike' } = $props();
	const endpoint = $derived(kind === 'duration' ? '/reports/monitoring-durasi/status-duration' : '/tickets/incident-spikes');
	const datetime = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'short', timeStyle: 'short' });
	const dayMs = 86_400_000;
	const offsetMs = 25_200_000;
	const localDate = (daysAgo: number) => new Date(Date.now() + offsetMs - daysAgo * dayMs).toISOString().slice(0, 10);
	const issueLabels: Record<StatusDurationIssue, string> = {
		missing_start: 'Awal fase belum terekam', missing_timestamp: 'Waktu sumber belum valid', same_time: 'Dua status pada waktu yang sama',
		reversed_time: 'Urutan waktu tidak konsisten', broken_chain: 'Rantai status terputus', status_mismatch: 'Status saat ini berbeda dari event',
		history_limit: 'Riwayat melampaui batas pemeriksaan'
	};
	const signalLabels: Record<IncidentSpikeSummary['signal'], string> = {
		spike: 'Lonjakan terdeteksi', normal: 'Dalam kisaran pembanding', provisional: 'Data masih bertambah atau polling belum terkonfirmasi',
		insufficient_baseline: 'Pembanding belum cukup'
	};
	const buckets = ticketManagementBuckets.filter(bucket => durationBuckets.some(value => value === bucket.value));
	type Workzone = { id: string; code: string; name: string };
	type DetailSelection = { status?: string; reason?: StatusDurationIssue; title: string };
	type Detail = TicketAnalyticsPage<StatusDurationItem | IncidentSpikeItem>;
	let options = $state<Workzone[]>([]);
	let moreOptions = $state(false);
	let workzone = $state('');
	let search = $state('');
	let optionsLoading = $state(false);
	let optionsError = $state('');
	let dateFrom = $state(localDate(6));
	let dateTo = $state(localDate(0));
	let hour = $state('');
	let bucket = $state('');
	let mode = $state<StatusDurationMode>('completed');
	let selectedMode = $state<StatusDurationMode>('completed');
	let duration = $state<StatusDurationSummary | null>(null);
	let spike = $state<IncidentSpikeSummary | null>(null);
	let selection = $state<DetailSelection | null>(null);
	let details = $state<Detail | null>(null);
	let trail = $state<(string | null)[]>([null]);
	let loading = $state(false);
	let detailLoading = $state(false);
	let error = $state('');
	let detailError = $state('');
	let detailsHeading = $state<HTMLHeadingElement>();
	let detailTrigger: HTMLButtonElement | undefined;
	let optionsRequest: AbortController | undefined;
	let summaryRequest: AbortController | undefined;
	let detailRequest: AbortController | undefined;
	let applied: URLSearchParams | undefined;

	onMount(() => {
		const params = new URLSearchParams(location.search);
		const id = params.get('workzone') ?? '';
		if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) workzone = id;
		dateFrom = params.get('dateFrom') ?? dateFrom;
		dateTo = params.get('dateTo') ?? dateTo;
		hour = params.get('hour') ?? '';
		mode = params.get('mode') === 'waiting' ? 'waiting' : 'completed';
		bucket = buckets.find(item => item.value === params.get('bucket'))?.value ?? '';
		void loadOptions(true);
		return () => { optionsRequest?.abort(); summaryRequest?.abort(); detailRequest?.abort(); };
	});

	function describeError(status: number): string {
		if (status === 403 || status === 401) return 'Akses perlu diperiksa. Masuk kembali atau periksa cakupan akun Anda.';
		if (status === 404) return 'Fitur atau Workzone tidak tersedia dalam cakupan Anda.';
		if (status === 409) return 'Data berubah atau snapshot kedaluwarsa. Muat ulang ringkasan sebelum membuka rincian.';
		if (status === 422) return kind === 'duration' ? 'Batas pemeriksaan terlampaui. Persempit Workzone, bucket, atau periode.' : 'Jumlah tiket pada jam ini melebihi batas pilot. Pilih Workzone atau jam lain.';
		if (status === 400) return kind === 'duration' ? 'Gunakan rentang tanggal WIB yang valid, maksimal 31 hari.' : 'Pilih awal jam WIB yang telah selesai setidaknya 15 menit.';
		return 'Data belum dapat dimuat. Coba lagi.';
	}

	async function loadOptions(initialize = false): Promise<void> {
		optionsRequest?.abort();
		const request = optionsRequest = new AbortController();
		const params = new URLSearchParams();
		if (search.trim()) params.set('search', search.trim());
		if (workzone) params.set('selected', workzone);
		optionsLoading = true;
		optionsError = '';
		try {
			const response = await fetch(`${endpoint}/options?${params}`, { cache: 'no-store', signal: request.signal });
			if (!response.ok) { if (!request.signal.aborted) optionsError = describeError(response.status); return; }
			const data = await response.json() as { options: Workzone[]; hasMore: boolean };
			if (request.signal.aborted) return;
			options = data.options;
			moreOptions = data.hasMore;
			if (!options.some(option => option.id === workzone)) workzone = '';
			if (initialize && !workzone && options.length === 1 && !moreOptions) workzone = options[0]!.id;
			if (initialize && workzone) void loadSummary();
		} catch { if (!request.signal.aborted) optionsError = 'Pilihan Workzone belum dapat dimuat.'; }
		finally { if (!request.signal.aborted) optionsLoading = false; }
	}

	async function loadSummary(event?: SubmitEvent): Promise<void> {
		event?.preventDefault();
		if (!workzone) return;
		summaryRequest?.abort();
		const request = summaryRequest = new AbortController();
		closeDetail(false);
		const query = new URLSearchParams({ workzoneId: workzone });
		const state = new URLSearchParams({ workzone });
		if (kind === 'duration') {
			state.set('view', 'status-duration');
			for (const [key, value] of Object.entries({ dateFrom, dateTo, mode, bucket })) {
				if (value) { state.set(key, value); query.set(key, value); }
			}
			selectedMode = mode;
		} else if (hour) { state.set('hour', hour); query.set('hour', hour); }
		replaceState(location.pathname + '?' + state, {});
		loading = true;
		error = '';
		duration = null;
		spike = null;
		try {
			const response = await fetch(`${endpoint}?${query}`, { cache: 'no-store', signal: request.signal });
			if (!response.ok) { if (!request.signal.aborted) error = describeError(response.status); return; }
			const result = await response.json() as StatusDurationSummary | IncidentSpikeSummary;
			if (request.signal.aborted) return;
			applied = query;
			if ('rows' in result) duration = result;
			else spike = result;
		} catch { if (!request.signal.aborted) error = 'Ringkasan belum dapat dimuat.'; }
		finally { if (!request.signal.aborted) loading = false; }
	}

	function closeDetail(restoreFocus = true) {
		detailRequest?.abort();
		selection = null;
		details = null;
		if (restoreFocus && detailTrigger) {
			const button = detailTrigger;
			void tick().then(() => { if (button.isConnected) button.focus(); });
		}
		detailTrigger = undefined;
	}

	function openDetail(value: DetailSelection, event: MouseEvent) {
		detailTrigger = event.currentTarget as HTMLButtonElement;
		selection = value;
		void loadDetail([null]);
		void tick().then(() => detailsHeading?.focus());
	}

	async function loadDetail(cursors: (string | null)[]): Promise<void> {
		const snapshot = duration ?? spike;
		if (!snapshot || !applied || !selection) return;
		detailRequest?.abort();
		const request = detailRequest = new AbortController();
		const query = new URLSearchParams(applied);
		query.set('asOf', snapshot.asOf);
		query.set('revision', String(snapshot.revision));
		if (selection.reason) query.set('reason', selection.reason);
		if (selection.status) query.set('status', selection.status);
		const cursor = cursors.at(-1);
		if (cursor) query.set('after', cursor);
		detailLoading = true;
		detailError = '';
		details = null;
		try {
			const response = await fetch(`${endpoint}/tickets?${query}`, { cache: 'no-store', signal: request.signal });
			if (!response.ok) { if (!request.signal.aborted) detailError = describeError(response.status); return; }
			const result = await response.json() as Detail;
			if (request.signal.aborted) return;
			details = result;
			trail = cursors;
		} catch { if (!request.signal.aborted) detailError = 'Rincian tiket belum dapat dimuat.'; }
		finally { if (!request.signal.aborted) detailLoading = false; }
	}

	function dateLabel(value: string | null): string {
		if (!value || !Number.isFinite(Date.parse(value))) return '—';
		return datetime.format(new Date(value));
	}
	function durationLabel(seconds: number | null): string {
		if (seconds === null) return '—';
		if (seconds < 60) return '< 1 menit';
		const minutes = Math.floor(seconds / 60);
		return minutes < 60 ? `${minutes} mnt` : `${Math.floor(minutes / 60)} jam ${minutes % 60} mnt`;
	}
</script>

<section class="analytics" aria-label={kind === 'duration' ? 'Waktu per Status' : 'Lonjakan Gangguan'}>
	<form class="filters" onsubmit={loadSummary}>
		<label>Cari Workzone <span class="search"><input bind:value={search} maxlength="64" placeholder="Kode atau nama" onkeydown={(event) => {
			if (event.key === 'Enter') { event.preventDefault(); void loadOptions(); }
		}} /><button type="button" disabled={optionsLoading} onclick={() => void loadOptions()}>Cari</button></span></label>
		<label>Workzone <select required bind:value={workzone} disabled={optionsLoading}>
			<option value="">Pilih Workzone</option>{#each options as option (option.id)}<option value={option.id}>{option.code} · {option.name}</option>{/each}
		</select></label>
		{#if kind === 'duration'}
			<label>Dari (WIB) <input type="date" required bind:value={dateFrom} max={localDate(0)} /></label>
			<label>Sampai (WIB) <input type="date" required bind:value={dateTo} min={dateFrom} max={localDate(0)} /></label>
			<label>Basis waktu <select bind:value={mode}><option value="completed">Perpindahan selesai</option><option value="waiting">Masih tertahan</option></select></label>
			<label>Bucket <select bind:value={bucket}><option value="">Semua bucket</option>{#each buckets as item (item.value)}<option value={item.value}>{item.label}</option>{/each}</select></label>
		{:else}
			<label>Awal jam (WIB) <input type="datetime-local" step="3600" bind:value={hour} /></label>
		{/if}
		<button class="primary" type="submit" disabled={!workzone || loading}>Hitung</button>
	</form>
	{#if optionsError}<p class="error" role="alert">{optionsError}</p>{:else if moreOptions}<p class="note">Cari kode atau nama untuk mempersempit pilihan Workzone.</p>{/if}
	{#if kind === 'spike' && !hour}<p class="note">Jika jam kosong, sistem memilih jam terakhir yang selesai setidaknya 15 menit lalu.</p>{/if}
	{#if loading}<p role="status">Menghitung ringkasan…</p>{:else if error}<p role="alert" class="error">{error}</p>{/if}
	{#if duration}
		<header class="report-heading"><h2>{selectedMode === 'waiting' ? 'Masih tertahan' : 'Perpindahan selesai'}</h2>
			<p class="note">{selectedMode === 'waiting' ? 'Periode menyaring awal status tiket Open.' : 'Periode menyaring akhir fase. Tiket historis tanpa Reported Date dicakup jika masih Open atau memiliki Closed At yang tercatat.'} Wilayah mengikuti Workzone tiket saat ini.</p></header>
		{#if duration.rows.length}
			<div class="table-scroll"><table><thead><tr><th scope="col">Status</th><th scope="col">Tiket</th><th scope="col">Interval</th><th scope="col">Median</th><th scope="col">P90</th><th scope="col">Terpanjang</th></tr></thead>
				<tbody>{#each duration.rows as row (row.status)}<tr><th scope="row">{row.status}</th>
					<td>{row.tickets}</td><td><button class="link" type="button" onclick={(event) => openDetail({ status: row.status, title: row.status }, event)} aria-label={'Lihat interval ' + row.status}>{row.intervals}</button></td>
					<td>{durationLabel(row.medianSeconds)}</td><td>{durationLabel(row.p90Seconds)}</td><td>{durationLabel(row.longestSeconds)}</td></tr>{/each}</tbody></table></div>
			<p class="note">P90 tampil mulai 20 interval valid per status. Satu tiket dapat memiliki beberapa interval.</p>
		{:else}<p class="note">Belum ada interval yang dapat diukur untuk filter ini.</p>{/if}
		{#if duration.quality.length}<section class="quality"><h3>Data belum cukup untuk dihitung</h3>
			<ul>{#each duration.quality as row (row.reason)}<li><button type="button" class="link" onclick={(event) => openDetail({ reason: row.reason, title: issueLabels[row.reason] }, event)}>{issueLabels[row.reason]} · {row.tickets} tiket</button></li>{/each}</ul>
		</section>{/if}
	{:else if spike}
		<header class="report-heading"><h2>{signalLabels[spike.signal]}</h2><p class="note">{dateLabel(spike.hour)} – {dateLabel(new Date(Date.parse(spike.hour) + 3_600_000).toISOString())} WIB</p></header>
		<dl class="spike-metrics">
			<div><dt>Tiket dilaporkan</dt><dd><button class="link" type="button" onclick={(event) => openDetail({ title: 'Tiket pada jam pilihan' }, event)}>{spike.count}</button></dd></div>
			<div><dt>Median pembanding</dt><dd>{spike.median ?? '—'}</dd></div>
			<div><dt>Tiket masuk terlambat</dt><dd>{spike.late}</dd></div>
			<div><dt>Kelompok GAMAS</dt><dd>{spike.gamasGroups}</dd></div>
		</dl>
		<p class="note">{spike.samples} dari 6 jam pembanding pada hari dan jam yang sama memiliki bukti polling cukup. Hitungan berdasarkan tiket yang tersimpan di DOMPIS.</p>
		{#if spike.topTypes.length}<p class="note">Jenis terbanyak {spike.topTypes.map(item => `${item.type} (${item.count})`).join(', ')}</p>{/if}
		<details class="baseline"><summary>Jam pembanding</summary><div class="table-scroll"><table><thead><tr><th scope="col">Awal jam (WIB)</th><th scope="col">Tiket tercatat</th><th scope="col">Kualitas pembanding</th></tr></thead><tbody>
			{#each spike.history as slot (slot.hour)}<tr><th scope="row">{dateLabel(slot.hour)}</th><td>{slot.usable ? slot.count : '—'}</td><td>{slot.usable ? 'Dipakai' : 'Data belum cukup'}</td></tr>{/each}
		</tbody></table></div></details>
	{:else if !loading && !error}<p class="note">Pilih Workzone, lalu hitung ringkasan.</p>{/if}
	{#if selection}
		<section class="drilldown" aria-labelledby="analytics-detail" aria-busy={detailLoading}>
			<div class="detail-heading"><h3 id="analytics-detail" bind:this={detailsHeading} tabindex="-1">{selection.title}</h3><button type="button" onclick={() => closeDetail()}>Tutup rincian</button></div>
			{#if detailLoading}<p role="status">Memuat rincian…</p>{:else if detailError}<p class="error" role="alert">{detailError}</p>
			{:else if details?.items.length}
				<div class="table-scroll"><table><thead><tr><th scope="col">Incident</th><th scope="col">Status</th>
					{#if kind === 'duration'}<th scope="col">Awal (WIB)</th><th scope="col">Akhir (WIB)</th><th scope="col">Durasi</th>
					{:else}<th scope="col">Reported Date (WIB)</th><th scope="col">Jenis tiket</th><th scope="col">Keterangan</th>{/if}
				</tr></thead><tbody>{#each details.items as item}<tr><th scope="row"><a href={'/ticket-management?detail=' + encodeURIComponent(item.incident)}>{item.incident}</a></th><td>{item.status}</td>
					{#if 'durationSeconds' in item}<td>{dateLabel(item.from)}</td><td>{dateLabel(item.before)}</td><td>{durationLabel(item.durationSeconds)}</td>
					{:else}<td>{dateLabel(item.reportedAt)}</td><td>{item.ticketType}</td><td>{item.hasGamasRelation ? 'Terdampak GAMAS' : '—'}{item.late ? ' · Masuk terlambat' : ''}</td>{/if}
				</tr>{/each}</tbody></table></div>
				{#if details.nextCursor || trail.length > 1}<div class="pagination"><button type="button" disabled={trail.length <= 1} onclick={() => void loadDetail(trail.slice(0,-1))}>Sebelumnya</button><span>Halaman {trail.length}</span>
					<button type="button" disabled={!details.nextCursor} onclick={() => { if (details?.nextCursor) void loadDetail([...trail, details.nextCursor]); }}>Berikutnya</button></div>{/if}
			{:else}<p class="note">Tidak ada tiket untuk rincian ini.</p>{/if}
		</section>
	{/if}
</section>

<style>
	.analytics { display: grid; min-width: 0; gap: 14px; }
	.filters { display: flex; align-items: end; flex-wrap: wrap; gap: 10px; padding: 14px; border: 1px solid var(--line); border-radius: 6px; background: var(--surface); }
	label { min-width: 130px; max-width: 100%; display: grid; gap: 4px; font-size: 12px; font-weight: 650; }
	label:has(select[required]), .search { min-width: min(215px, 100%); }
	.search { display: flex; gap: 5px; }
	button, input, select { min-width: 0; min-height: 40px; padding: 6px 9px; color: var(--text); background: var(--canvas); border: 1px solid var(--line); border-radius: 4px; font: inherit; }
	button { cursor: pointer; } button:disabled { opacity: .55; cursor: default; }
	input, select { width: 100%; } select { max-width: 285px; }
	.primary { color: #fff; background: var(--primary-deep); border-color: var(--primary-deep); font-weight: 650; }
	.note { color: var(--muted); font-size: 12px; margin: 0; }
	.error { color: var(--danger-text); margin: 0; }
	.report-heading { display: grid; gap: 4px; }
	h2, h3 { margin: 0; font-weight: 700; } h2 { font-size: 18px; } h3 { font-size: 14px; }
	.table-scroll { width: 100%; overflow-x: auto; border: 1px solid var(--line); border-radius: 5px; background: var(--surface); }
	table { width: 100%; border-collapse: collapse; font-size: 13px; }
	th, td { padding: 10px 12px; text-align: start; border-bottom: 1px solid var(--line); white-space: nowrap; }
	thead th { background: var(--raised); font-weight: 650; } tbody tr:last-child > * { border-bottom: 0; }
	.link, a { color: var(--accent-text); font-weight: 650; text-decoration: underline; }
	.link { background: transparent; border: 0; padding: 0; min-height: 26px; text-align: start; }
	.quality, .drilldown, .baseline { padding: 12px 14px; border: 1px solid var(--line); border-radius: 5px; background: var(--surface); }
	.quality ul { margin: 4px 0 0; padding-inline-start: 16px; list-style: disc; }
	.drilldown { display: grid; gap: 10px; }
	.detail-heading, .pagination { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
	.pagination { justify-content: flex-end; }
	.baseline summary { cursor: pointer; font-weight: 650; }
	.baseline .table-scroll { margin-top: 10px; }
	.spike-metrics { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); margin: 0; border: 1px solid var(--line); border-radius: 5px; background: var(--surface); }
	.spike-metrics > div { padding: 10px 12px; border-inline-end: 1px solid var(--line); }
	.spike-metrics > div:last-child { border-inline-end: 0; }
	dt { color: var(--muted); font-size: 12px; } dd { margin: 3px 0 0; font-size: 20px; font-weight: 680; }
	@media (max-width: 640px) { .spike-metrics { grid-template-columns: repeat(2,minmax(0,1fr)); } .spike-metrics > div:nth-child(-n+2) { border-bottom: 1px solid var(--line); } .spike-metrics > div:nth-child(2n) { border-inline-end: 0; } }
	@media (max-width: 440px) { .filters > label { flex: 1 1 120px; } .filters > label:has(select[required]), .filters > label:has(.search) { flex-basis: 100%; } select { max-width: 100%; } th,td { padding-inline: 8px; } }
</style>
