<script lang="ts">
	import { onMount } from 'svelte';
	import { replaceState } from '$app/navigation';
	import { ticketPriorityQueueRisks, type TicketPriorityQueuePage, type TicketPriorityQueueReason, type TicketPriorityQueueRisk } from '@dompis/contracts';
	import { ticketManagementBuckets } from '#lib/ticket-management-buckets.js';

	let { now, revision, freshness, onOpen }: {
		now: number; revision: number; freshness: 'fresh' | 'stale' | 'unknown';
		onOpen: (incident: string, trigger: HTMLButtonElement) => void;
	} = $props();
	type Workzone = { id: string; code: string; name: string };
	type Filters = { workzoneId: string; ownerGroup: string; bucket: string };
	const riskLabels: Record<TicketPriorityQueueRisk, string> = {
		overdue: 'Lewat batas TTR', near: 'Mendekati batas', inactive: 'Lama tanpa pembaruan'
	};
	const reasonLabels: Record<TicketPriorityQueueReason, string> = {
		deadline_passed: 'Tenggat terlewati', deadline_near: 'Tenggat mendekat',
		status_inactive: 'Status lama tanpa perubahan', worklog_inactive: 'Worklog lama tanpa pembaruan',
		no_update_recorded: 'Belum ada pembaruan tercatat'
	};
	const timestamp = new Intl.DateTimeFormat('id-ID', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Jakarta' });
	const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
	let workzoneId = $state('');
	let ownerGroup = $state('');
	let bucket = $state('');
	let zoneSearch = $state('');
	let workzones = $state<Workzone[]>([]);
	let hasMoreWorkzones = $state(false);
	let workzoneError = $state(false);
	let previous = $state<TicketPriorityQueuePage[]>([]);
	let current = $state<TicketPriorityQueuePage | null>(null);
	let applied = $state<Filters>({ workzoneId: '', ownerGroup: '', bucket: '' });
	let risk = $state<TicketPriorityQueueRisk | ''>('');
	let loading = $state(false);
	let workzoneLoading = $state(false);
	let error = $state('');
	let stale = $derived(current !== null && (revision > current.revision || now - Date.parse(current.asOf) > 300_000));
	let controller: AbortController | undefined;
	let zoneController: AbortController | undefined;

	onMount(() => {
		const params = new URLSearchParams(location.search);
		const requestedZone = params.get('workzoneId') ?? '';
		workzoneId = uuid.test(requestedZone) ? requestedZone : '';
		ownerGroup = (params.get('ownerGroup') ?? '').slice(0, 100);
		bucket = ticketManagementBuckets.find(item => item.value === params.get('bucket'))?.value ?? '';
		risk = ticketPriorityQueueRisks.find(value => value === params.get('risk')) ?? '';
		void initialize();
		return () => { controller?.abort(); zoneController?.abort(); };
	});

	async function initialize() {
		const loaded = await loadWorkzones();
		if (!loaded) return;
		if (!workzoneId && !hasMoreWorkzones && workzones.length === 1) workzoneId = workzones[0]!.id;
		if (workzoneId) await applyFilters();
	}

	async function loadWorkzones(): Promise<boolean> {
		zoneController?.abort();
		const request = zoneController = new AbortController();
		const params = new URLSearchParams();
		if (zoneSearch.trim()) params.set('search', zoneSearch.trim());
		if (workzoneId) params.set('selected', workzoneId);
		workzoneLoading = true;
		workzoneError = false;
		try {
			const response = await fetch('/tickets/priority-queue/options?' + params, { cache: 'no-store', signal: request.signal });
			if (!response.ok) throw new Error('workzone_options_unavailable');
			const data = await response.json() as { options: Workzone[]; hasMore: boolean };
			if (request.signal.aborted) return false;
			workzones = data.options;
			hasMoreWorkzones = data.hasMore;
			if (workzoneId && !workzones.some(zone => zone.id === workzoneId)) workzoneId = '';
			return true;
		} catch {
			if (!request.signal.aborted) workzoneError = true;
			return false;
		} finally {
			if (!request.signal.aborted) workzoneLoading = false;
		}
	}

	function appliedParameters() {
		const params = new URLSearchParams({ workzoneId: applied.workzoneId });
		if (applied.ownerGroup) params.set('ownerGroup', applied.ownerGroup);
		if (applied.bucket) params.set('bucket', applied.bucket);
		if (risk) params.set('risk', risk);
		return params;
	}

	async function loadPage(from?: TicketPriorityQueuePage) {
		controller?.abort();
		const request = controller = new AbortController();
		const params = appliedParameters();
		if (from?.nextCursor) {
			params.set('cursor', from.nextCursor);
			params.set('asOf', from.asOf);
			params.set('revision', String(from.revision));
		}
		error = '';
		loading = true;
		try {
			const response = await fetch('/tickets/priority-queue?' + params, { cache: 'no-store', signal: request.signal });
			if (!response.ok) {
				const body = await response.json().catch(() => null) as { error?: string } | null;
				if (request.signal.aborted) return;
				if (response.status === 401 || response.status === 403 || response.status === 404 || body?.error === 'invalid_cursor') {
					current = null;
					previous = [];
				}
				error = body?.error === 'priority_queue_scope_too_large' ? 'Tiket di Workzone ini terlalu banyak. Persempit dengan bucket atau Owner Group.'
					: response.status === 409 || body?.error === 'invalid_cursor' ? 'Antrean berubah. Muat ulang urutan untuk memulai dari halaman pertama.'
					: response.status === 404 ? 'Workzone tidak tersedia dalam cakupan akun ini.'
					: response.status === 403 || response.status === 401 ? 'Akses antrean perlu diperiksa. Buka kembali halaman setelah masuk.'
					: 'Antrean belum dapat dimuat. Coba muat ulang.';
				return;
			}
			const page = await response.json() as TicketPriorityQueuePage;
			if (request.signal.aborted) return;
			if (from) previous = [...previous, from];
			else previous = [];
			current = page;
		} catch {
			if (!request.signal.aborted) error = 'Antrean belum dapat dimuat. Coba muat ulang.';
		} finally {
			if (!request.signal.aborted) loading = false;
		}
	}

	async function restart() {
		if (!applied.workzoneId) return;
		replaceState(location.pathname + '?' + appliedParameters(), {});
		await loadPage();
	}

	async function applyFilters(event?: SubmitEvent) {
		event?.preventDefault();
		if (!workzoneId) return;
		applied = { workzoneId, ownerGroup: ownerGroup.trim(), bucket };
		current = null;
		previous = [];
		await restart();
	}

	function selectRisk(next: TicketPriorityQueueRisk | '') {
		risk = next;
		current = null;
		previous = [];
		void restart();
	}

	function timeRemaining(deadline: string | null) {
		if (!deadline) return '—';
		const remaining = Date.parse(deadline) - now;
		if (remaining === 0) return 'Tepat di batas';
		const minutes = Math.max(1, Math.ceil(Math.abs(remaining) / 60_000));
		const duration = minutes < 60 ? `${minutes} mnt` : `${Math.floor(minutes / 60)} jam ${minutes % 60} mnt`;
		return remaining <= 0 ? `Lewat ${duration}` : `Sisa ${duration}`;
	}
</script>

<section aria-label="Antrean tiket perlu ditangani" class="queue">
	<form class="query" onsubmit={applyFilters}>
		<div class="zone">
			<label for="queue-zone-search">Cari Workzone</label>
			<div class="search">
				<input id="queue-zone-search" bind:value={zoneSearch} maxlength="64" placeholder="Kode atau nama" onkeydown={(event) => {
					if (event.key === 'Enter') { event.preventDefault(); void loadWorkzones(); }
				}} />
				<button type="button" disabled={workzoneLoading} onclick={() => void loadWorkzones()}>Cari</button>
			</div>
		</div>
		<label>Workzone
			<select bind:value={workzoneId} required disabled={workzoneLoading}>
				<option value="">Pilih Workzone</option>
				{#each workzones as zone (zone.id)}<option value={zone.id}>{zone.code} · {zone.name}</option>{/each}
			</select>
		</label>
		<label>Owner Group<input bind:value={ownerGroup} maxlength="100" placeholder="Semua owner group" /></label>
		<label>Bucket
			<select bind:value={bucket}>
				<option value="">Semua bucket</option>
				{#each ticketManagementBuckets as option (option.value)}<option value={option.value}>{option.label}</option>{/each}
			</select>
		</label>
		<button class="primary" type="submit" disabled={!workzoneId || loading}>Terapkan</button>
	</form>
	{#if workzoneError}<p class="notice" role="alert">Pilihan Workzone belum dapat dimuat. Gunakan tombol Cari untuk mencoba lagi.</p>
	{:else if hasMoreWorkzones}<p class="notice">Cari kode atau nama Workzone untuk mempersempit pilihan.</p>
	{/if}

	{#if applied.workzoneId}
		<div class="controls">
			<div class="risks" role="group" aria-label="Kategori prioritas">
				<button type="button" aria-pressed={risk === ''} onclick={() => selectRisk('')}>Semua</button>
				{#each ticketPriorityQueueRisks as value (value)}
					<button type="button" aria-pressed={risk === value} onclick={() => selectRisk(value)}>{riskLabels[value]}
						{#if current}<strong>{current.counts[value].toLocaleString('id-ID')}</strong>{/if}
					</button>
				{/each}
			</div>
			<button type="button" onclick={() => void restart()} disabled={loading}>Muat ulang urutan</button>
		</div>
		<div class="metadata">
			{#if workzones.find(zone => zone.id === applied.workzoneId)}
				<span>Workzone {workzones.find(zone => zone.id === applied.workzoneId)?.code}</span>
			{/if}
			{#if current}<span>Urutan dihitung {timestamp.format(new Date(current.asOf))} WIB</span>{/if}
			{#if freshness !== 'fresh'}<span>{freshness === 'stale' ? 'Sinkronisasi Open tertunda' : 'Status sinkronisasi Open belum tersedia'}</span>{/if}
			{#if stale}<span role="status">Urutan mungkin sudah berubah. Muat ulang untuk memperbarui.</span>{/if}
		</div>
		{#if loading && !current}<p class="notice" role="status">Menghitung prioritas…</p>{/if}
		{#if error}<p class="notice" role="alert">{error}</p>{/if}
		{#if current}
			{#if current.items.length === 0}
				<p class="notice">Tidak ada tiket perlu ditangani untuk pilihan ini.</p>
			{:else}
				<div class="results">
					<table aria-label="Tiket perlu ditangani" aria-busy={loading}>
						<thead><tr><th>Incident</th><th>Workzone</th><th>Owner Group</th><th>Status</th><th>Waktu TTR</th><th>Alasan</th></tr></thead>
						<tbody>
							{#each current.items as item (item.incident)}
								<tr>
									<td data-label="Incident"><button class="incident" type="button" onclick={(event) => onOpen(item.incident, event.currentTarget)}>{item.incident}</button></td>
									<td data-label="Workzone">{item.workzone.code}</td>
									<td data-label="Owner Group">{item.ownerGroup ?? '—'}</td>
									<td data-label="Status">{item.status}</td>
									<td data-label="Waktu TTR">{timeRemaining(item.deadlineAt)}</td>
									<td data-label="Alasan"><strong>{riskLabels[item.risk]}</strong>
										{#each item.reasons as reason (reason)}<span>{reasonLabels[reason]}</span>{/each}
										{#if item.lastActivityAt && item.reasons.some(reason => reason !== 'deadline_passed' && reason !== 'deadline_near')}
											<span>{timestamp.format(new Date(item.lastActivityAt))} WIB</span>
										{/if}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				<div class="pager" aria-label="Halaman antrean">
					<button type="button" disabled={!previous.length || loading} onclick={() => {
						current = previous.at(-1) ?? current; previous = previous.slice(0, -1); error = '';
					}}>Sebelumnya</button>
					<span>Halaman {previous.length + 1}</span>
					<button type="button" disabled={!current.nextCursor || loading || stale} onclick={() => { if (current) void loadPage(current); }}>Berikutnya</button>
				</div>
			{/if}
		{/if}
	{:else}
		<p class="notice">Pilih Workzone untuk melihat prioritas tiket Open dari semua tanggal.</p>
	{/if}
</section>

<style>
	.queue { display: grid; gap: 1rem; }
	.query, .results, .notice { border: 1px solid var(--line); background: var(--surface); border-radius: .45rem; }
	.query { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)) auto; align-items: end; gap: .75rem; padding: 1rem; }
	label, .zone { display: grid; gap: .35rem; font-size: .85rem; font-weight: 600; min-width: 0; }
	.zone label { display: block; }
	.search { display: flex; gap: .35rem; }
	button, input, select { color: inherit; font: inherit; padding: .55rem .65rem; border: 1px solid var(--line); border-radius: .35rem; background: var(--surface); }
	input, select { width: 100%; min-width: 0; }
	button { cursor: pointer; }
	button:disabled { opacity: .55; cursor: default; }
	button:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
	.primary, button[aria-pressed="true"] { background: var(--primary); color: white; border-color: var(--primary); }
	.controls, .risks, .pager, .metadata { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
	.controls { justify-content: space-between; }
	.risks strong { margin-left: .4rem; }
	.metadata { font-size: .8rem; gap: 1rem; }
	.notice { margin: 0; padding: .8rem 1rem; }
	table { width: 100%; border-collapse: collapse; font-size: .86rem; }
	th, td { text-align: left; padding: .7rem; border-bottom: 1px solid var(--line); vertical-align: top; overflow-wrap: anywhere; }
	th { white-space: nowrap; }
	td strong, td span { display: block; }
	td span { font-size: .78rem; }
	.incident { padding: 0; border: none; font-weight: 650; color: var(--primary); text-decoration: underline; }
	.pager { justify-content: flex-end; }
	@media (max-width: 1000px) {
		.query { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	}
	@media (max-width: 700px) {
		table, tbody { display: block; }
		thead { position: absolute; inline-size: 1px; block-size: 1px; clip-path: inset(50%); overflow: hidden; }
		tr { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); border-bottom: 1px solid var(--line); padding: .6rem; }
		td { padding: .35rem; border: 0; }
		td::before { content: attr(data-label); display: block; font-size: .72rem; }
	}
	@media (max-width: 430px) { .query { grid-template-columns: minmax(0, 1fr); } }
</style>
