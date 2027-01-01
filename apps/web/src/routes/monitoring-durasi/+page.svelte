<script lang="ts">
	import { ticketAgeMilliseconds } from '#lib/ticket-age.js';
	import { isTodayInJakarta } from '#lib/jakarta-day.js';
	import { onMount } from 'svelte';
	import { replaceState } from '$app/navigation';
	import TicketAnalyticsPanel from '#lib/components/ticket-management/TicketAnalyticsPanel.svelte';
	import { durationBands, durationBuckets, type DurationBucket, type DurationRow, type DurationScopeLevel, type DurationTicket } from '@dompis/contracts';
	import { SvelteSet } from 'svelte/reactivity';

	type Counts = { regular: number; gamas: number };
	type Group = { id: string; name: string; level?: DurationScopeLevel; counts: Counts[]; children: Map<string, Group> };
	type Snapshot = { asOf: string; rows: DurationRow[]; statusDurationEnabled?: boolean };
	type Cell = { name: string; level?: DurationScopeLevel; id: string; count: number; band?: number; relation?: 'regular' | 'gamas' };
	const labels: Record<DurationBucket, string> = { kpi_customer: 'Customer', kpi_proactive: 'Proactive', non_kpi_unspec: 'Unspec', gamas: 'Gamas' };
	const scopeLabels: Record<DurationScopeLevel, string> = {
		region: 'Region', branch: 'Branch', service_area: 'Service Area', workzone: 'Workzone'
	};
	const number = new Intl.NumberFormat('id-ID');
	const date = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });
	const expanded = new SvelteSet<string>();
	let bucket = $state<DurationBucket>('kpi_customer');
	let view = $state<'age' | 'status-duration'>('age');
	let snapshot = $state<Snapshot | null>(null);
	let loading = $state(false);
	let error = $state('');
	let selected = $state<Cell | null>(null);
	let dialog: HTMLDialogElement;
	let tickets = $state<DurationTicket[]>([]);
	let next = $state<string | null>(null);
	let detailLoading = $state(false);
	let detailError = $state('');
	let request: AbortController | undefined;
	let detailRequest: AbortController | undefined;

	function group(id: string, name: string, level?: DurationScopeLevel): Group {
		return { id, name, level, counts: durationBands.map(() => ({ regular: 0, gamas: 0 })), children: new Map() };
	}

	function child(parent: Group, id: string, name: string, level: DurationScopeLevel) {
		const existing = parent.children.get(id);
		if (existing) return existing;
		const entry = group(id, name, level);
		parent.children.set(id, entry);
		return entry;
	}

	const totals = $derived.by(() => {
		const root = group('total', 'Total');
		for (const row of snapshot?.rows ?? []) {
			const region = child(root, row.regionId, row.region, 'region');
			const branch = child(region, row.branchId, row.branch, 'branch');
			const serviceArea = child(branch, row.serviceAreaId, row.serviceArea, 'service_area');
			const workzone = child(serviceArea, row.workzoneId, row.workzone, 'workzone');
			for (const entry of [root, region, branch, serviceArea, workzone]) {
				const tally = entry.counts[row.band];
				if (tally) tally[row.gamas ? 'gamas' : 'regular'] += row.count;
			}
		}
		return root;
	});

	function sum(entry: Group, relation: 'regular' | 'gamas') {
		return entry.counts.reduce((total, tally) => total + tally[relation], 0);
	}
	const bands = $derived(durationBands.map((band, index) => ({ ...band, index })).filter(({ index }) =>
		index !== 6 || (totals.counts[index]?.regular ?? 0) + (totals.counts[index]?.gamas ?? 0) > 0));
	const visibleGroups = $derived.by(() => {
		const rows: { entry: Group; depth: number }[] = [];
		function append(parent: Group, depth: number) {
			for (const entry of parent.children.values()) {
				rows.push({ entry, depth });
				if (expanded.has(entry.id)) append(entry, depth + 1);
			}
		}
		append(totals, 0);
		return rows;
	});

	async function read<T>(path: string, signal: AbortSignal): Promise<T> {
		const response = await fetch(path, { credentials: 'same-origin', cache: 'no-store', signal });
		if (!response.ok) throw new Error(String(response.status));
		return response.json();
	}

	async function load(newBucket = bucket) {
		request?.abort();
		const controller = new AbortController();
		request = controller;
		if (bucket !== newBucket) { snapshot = null; expanded.clear(); }
		bucket = newBucket;
		loading = true;
		error = '';
		try {
			const data = await read<Snapshot>('/reports/monitoring-durasi?bucket=' + bucket, controller.signal);
			if (!controller.signal.aborted) snapshot = data;
		} catch (cause) {
			if (!controller.signal.aborted) error = cause instanceof Error && cause.message === '403'
				? 'Anda tidak memiliki akses ke Monitoring Durasi.' : 'Monitoring Durasi belum dapat dimuat.';
		} finally {
			if (!controller.signal.aborted) loading = false;
		}
	}

	function relationLabel(relation?: Cell['relation']): string {
		if (relation === 'gamas') return 'Terdampak GAMAS';
		if (relation === 'regular') return bucket === 'gamas' ? 'Tanpa referensi induk' : 'Reguler';
		return 'Semua tiket';
	}

	function dateLabel(value: string | null | undefined): string {
		if (!value) return '—';
		const parsed = new Date(value);
		return Number.isFinite(parsed.getTime()) ? date.format(parsed) : '—';
	}

	function ageLabel(reportedAt: string | null): string {
		const age = ticketAgeMilliseconds(reportedAt, 'open', null, Date.parse(snapshot?.asOf ?? ''));
		if (age === null) return '—';
		const minutes = Math.floor(age / 60_000);
		const hours = Math.floor(minutes / 60);
		return hours >= 24 ? `${Math.floor(hours / 24)} hari ${hours % 24} jam` : `${hours} jam ${minutes % 60} mnt`;
	}

	function closeDetail() {
		detailRequest?.abort();
		selected = null;
		detailLoading = false;
	}

	function openDetail(entry: Group, count: number, band?: number, relation?: Cell['relation']) {
		selected = { id: entry.id, name: entry.name, level: entry.level, count, band, relation };
		tickets = [];
		next = null;
		dialog.showModal();
		void loadDetail();
	}

	async function loadDetail(after?: string) {
		const cell = selected;
		if (!snapshot || !cell || detailLoading) return;
		if ((bucket === 'kpi_customer' || bucket === 'gamas') && !isTodayInJakarta(snapshot.asOf)) {
			dialog.close();
			await load();
			return;
		}
		const controller = new AbortController();
		detailRequest = controller;
		detailLoading = true;
		detailError = '';
		const params = new URLSearchParams({ bucket, asOf: snapshot.asOf });
		if (cell.level) { params.set('scopeLevel', cell.level); params.set('scopeId', cell.id); }
		if (cell.band !== undefined) params.set('band', String(cell.band));
		if (cell.relation) params.set('relation', cell.relation);
		if (after) params.set('after', after);
		try {
			const data = await read<{ items: DurationTicket[]; next: string | null }>('/reports/monitoring-durasi/tickets?' + params, controller.signal);
			if (controller.signal.aborted) return;
			tickets = after ? [...tickets, ...data.items] : data.items;
			next = data.next;
		} catch {
			if (!controller.signal.aborted) detailError = 'Daftar tiket belum dapat dimuat.';
		} finally {
			if (!controller.signal.aborted) detailLoading = false;
		}
	}

	onMount(() => {
		if (new URLSearchParams(location.search).get('view') === 'status-duration') view = 'status-duration';
		void load();
		return () => { request?.abort(); detailRequest?.abort(); };
	});
	function selectView(next: typeof view) {
		view = next;
		replaceState(next === 'age' ? '/monitoring-durasi' : '/monitoring-durasi?view=status-duration', {});
	}
</script>

<svelte:head><title>Monitoring Durasi · DOMPIS</title></svelte:head>

{#snippet countCell(entry: Group, value: number, band?: number, relation?: Cell['relation'])}
	<td data-band={band ?? 'total'} class:group-start={relation === 'regular'} class:gamas={relation === 'gamas'}>
		{#if value > 0}
			<button class="count" onclick={() => openDetail(entry, value, band, relation)}
				aria-label={entry.name + ' · ' + (band === undefined ? 'total' : durationBands[band]?.label) + ' · ' + relationLabel(relation) + ' · ' + number.format(value) + ' tiket'}>{number.format(value)}</button>
		{:else}<span class="zero">0</span>{/if}
	</td>
{/snippet}

{#snippet cells(entry: Group)}
	{#each bands as band (band.index)}
		{@render countCell(entry, entry.counts[band.index]?.regular ?? 0, band.index, 'regular')}
		{@render countCell(entry, entry.counts[band.index]?.gamas ?? 0, band.index, 'gamas')}
	{/each}
	{@render countCell(entry, sum(entry, 'regular'), undefined, 'regular')}
	{@render countCell(entry, sum(entry, 'gamas'), undefined, 'gamas')}
	{@render countCell(entry, sum(entry, 'regular') + sum(entry, 'gamas'))}
{/snippet}

<main class="duration-page">
	<header>
		<div><h1>Monitoring Durasi</h1><p>{view === 'age' ? 'Tiket aktif berdasarkan usia sejak Reported Date.' : 'Durasi yang tercatat pada tiap status tiket.'}</p></div>
		{#if view === 'age'}<button class="secondary" onclick={() => void load()} disabled={loading}>Muat ulang</button>{/if}
	</header>
	{#if snapshot?.statusDurationEnabled || view === 'status-duration'}
		<nav class="tabs" aria-label="Tampilan Monitoring Durasi">
			<button class:active={view === 'age'} aria-pressed={view === 'age'} onclick={() => selectView('age')}>Usia tiket</button>
			<button class:active={view === 'status-duration'} aria-pressed={view === 'status-duration'} onclick={() => selectView('status-duration')}>Waktu per Status</button>
		</nav>
	{/if}
	{#if view === 'status-duration'}
		<div class="status-view">
			{#if snapshot?.statusDurationEnabled}<TicketAnalyticsPanel kind="duration" />
			{:else if loading}<p role="status">Memeriksa akses laporan…</p>
			{:else if error}<p class="error" role="alert">{error}</p>
			{:else}<p role="status">Waktu per Status belum aktif.</p>{/if}
		</div>
	{:else}
	<nav class="tabs" aria-label="Bucket tiket">
		{#each durationBuckets as key (key)}
			<button class:active={bucket === key} aria-pressed={bucket === key} onclick={() => void load(key)}>{labels[key]}</button>
		{/each}
	</nav>
	{#if error}<p class="error" role="alert">{error}</p>{/if}
	{#if snapshot}
		<p class="snapshot">Snapshot {date.format(new Date(snapshot.asOf))} WIB</p>
		<section class="panel" aria-label={'Durasi tiket ' + labels[bucket]} aria-busy={loading}>
			<div class="table-scroll">
				<table class="duration-matrix" style:--numeric-columns={bands.length * 2 + 3}>
					<colgroup><col class="location-column" /></colgroup>
					{#each bands as band (band.index)}<colgroup span="2"></colgroup>{/each}
					<colgroup span="3"></colgroup>
					<thead>
						<tr><th class="location" scope="col" rowspan="2">Wilayah</th>
							{#each bands as band (band.index)}<th scope="colgroup" colspan="2" class="band-title group-start" data-band={band.index}>{band.label}</th>{/each}
							<th scope="colgroup" colspan="3" class="band-title group-start" data-band="total">Total</th>
						</tr>
						<tr>
							{#each bands as band (band.index)}
								<th scope="col" class="group-start" data-band={band.index}>{bucket === 'gamas' ? 'I' : 'R'}</th><th scope="col" class="gamas" data-band={band.index}>G</th>
							{/each}
							<th scope="col" class="group-start" data-band="total">{bucket === 'gamas' ? 'I' : 'R'}</th><th scope="col" class="gamas" data-band="total">G</th><th scope="col" data-band="total">Σ</th>
						</tr>
					</thead>
					<tbody>
						{#each visibleGroups as { entry, depth } (entry.id)}
							<tr class:region={depth === 0}>
								<th class="location" scope="row" style:--depth={depth}>
									{#if entry.children.size}
										<button class="expand" aria-expanded={expanded.has(entry.id)} onclick={() => expanded.has(entry.id) ? expanded.delete(entry.id) : expanded.add(entry.id)}>
											<span aria-hidden="true">{expanded.has(entry.id) ? '▾' : '▸'}</span><span class="location-name">{entry.name}</span>
										</button>
									{:else}
										<span class="leaf">{entry.name}</span>
									{/if}
								</th>
								{@render cells(entry)}
							</tr>
						{:else}<tr><td class="empty" colspan={bands.length * 2 + 4}>Tidak ada tiket aktif dalam cakupan Anda.</td></tr>{/each}
					</tbody>
					<tfoot><tr><th class="location" scope="row">Total</th>{@render cells(totals)}</tr></tfoot>
				</table>
			</div>
		</section>
		<p class="legend">{bucket === 'gamas' ? 'I = tanpa referensi induk yang valid' : 'R = reguler'} · G = terdampak GAMAS berdasarkan referensi induk yang valid · Σ = total tiket</p>
	{:else if loading}<p role="status">Memuat data Monitoring Durasi…</p>{/if}
	{/if}

	<dialog bind:this={dialog} onclose={closeDetail} aria-labelledby="duration-detail-heading">
		{#if selected}
			<div class="detail-layout">
				<header class="detail-header">
					<div>
						<h2 id="duration-detail-heading">Daftar tiket · {selected.level ? selected.name : 'Semua wilayah'}</h2>
						<p>{selected.level ? scopeLabels[selected.level] : 'Wilayah dalam cakupan Anda'} · {number.format(selected.count)} tiket pada ringkasan</p>
					</div>
					<button class="secondary" type="button" onclick={() => dialog.close()}>Tutup</button>
				</header>
				<dl class="detail-context">
					<div><dt>Bucket</dt><dd>{labels[bucket]}</dd></div>
					<div><dt>Rentang usia</dt><dd>{selected.band === undefined ? 'Semua durasi' : durationBands[selected.band]?.label}</dd></div>
					<div><dt>Kelompok tiket</dt><dd>{relationLabel(selected.relation)}</dd></div>
					<div><dt>Usia dihitung pada</dt><dd>{dateLabel(snapshot?.asOf)} WIB</dd></div>
				</dl>
				{#if detailError}<p class="detail-state error" role="alert">{detailError}</p>{/if}
				{#if tickets.length}
					<div class="table-scroll detail-table" role="region" aria-label="Daftar tiket pada sel yang dipilih">
						<table>
							<thead><tr>
								<th scope="col">Incident</th><th scope="col">Status / Jenis</th><th scope="col">Workzone</th>
								<th scope="col">Owner Group</th><th scope="col">Reported Date</th><th scope="col">Status Date</th><th scope="col">Usia</th>
							</tr></thead>
							<tbody>
								{#each tickets as ticket (ticket.id)}
									<tr>
										<td><a href={`/ticket-management?detail=${encodeURIComponent(ticket.incident)}`}>{ticket.incident}</a>
											{#if ticket.gamas}<small>Terdampak GAMAS</small>{/if}</td>
										<td><strong>{ticket.status}</strong><small>{[ticket.jenisTiket1, ticket.jenisTiket2 === ticket.jenisTiket1 ? null : ticket.jenisTiket2].filter(Boolean).join(' · ') || '—'}</small></td>
										<td>{ticket.workzone}<small>{[ticket.serviceArea, ticket.branch].filter(Boolean).join(' · ')}</small></td>
										<td class="owner-group">{ticket.ownerGroup || '—'}</td>
										<td>{dateLabel(ticket.reportedAt)}</td><td>{dateLabel(ticket.statusAt)}</td>
										<td class="ticket-age">{ageLabel(ticket.reportedAt)}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{:else if !detailLoading && !detailError}
					<p class="detail-state">Tiket pada sel ini sudah berubah. Muat ulang ringkasan untuk melihat angka terbaru.</p>
				{/if}
				<footer class="detail-footer">
					<p role="status">{detailLoading ? 'Memuat tiket…' : `${number.format(tickets.length)} tiket ditampilkan`}</p>
					{#if !detailLoading && (next || detailError)}
						<button class="secondary" type="button" onclick={() => void loadDetail(next ?? undefined)}>{detailError ? 'Coba lagi' : 'Muat berikutnya'}</button>
					{/if}
				</footer>
			</div>
		{/if}
	</dialog>
</main>

<style>
	.duration-page { max-width: 1500px; margin: 0 auto; padding: clamp(16px, 3vw, 40px); }
	.status-view { margin-top: 16px; }
	header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
	h1 { margin: 0; font-size: clamp(24px, 3vw, 34px); }
	h2 { margin: 0; font-size: 18px; }
	p { margin: 6px 0 0; color: var(--muted); font-size: 13px; }
	button { color: inherit; cursor: pointer; }
	button:disabled { opacity: .55; cursor: wait; }
	button:focus-visible, .table-scroll:focus-visible { outline: 2px solid var(--primary); outline-offset: -2px; }
	.secondary { background: var(--raised); border: 1px solid var(--line); border-radius: 8px; padding: 8px 12px; min-height: 40px; white-space: nowrap; }
	.tabs { display: flex; gap: 8px; border-bottom: 1px solid var(--line); margin-top: 18px; }
	.tabs button { padding: 10px 12px; border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--muted); }
	.tabs .active { border-bottom-color: var(--primary); color: var(--text); font-weight: 650; }
	.snapshot { margin: 12px 0; }
	.panel { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius-surface); overflow: hidden; }
	.table-scroll { max-width: 100%; overflow: auto; }
	table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 13px; }
	.duration-matrix {
		--location-width: clamp(10rem, 18vw, 15rem);
		table-layout: fixed;
		min-width: calc(var(--location-width) + var(--numeric-columns) * 3.75rem);
	}
	.location-column { width: var(--location-width); }
	.duration-matrix [data-band] { padding-inline: 5px; }
	th, td { padding: 7px 8px; text-align: center; white-space: nowrap; border-bottom: 1px solid var(--line); }
	thead th, tfoot th, tfoot td { background: var(--raised); font-weight: 700; }
	.location { position: sticky; left: 0; min-width: 155px; z-index: 1; text-align: left; padding-left: calc(10px + var(--depth, 0) * 12px); }
	tbody .location { background: var(--surface); }
	.region td, tbody .region .location { background: var(--raised); font-weight: 700; }
	[data-band="0"] { --band-color: #187348; }
	[data-band="1"] { --band-color: #edaa39; --band-heading-text: #251702; }
	[data-band="2"] { --band-color: #bb3c37; }
	[data-band="3"] { --band-color: #496c6b; }
	[data-band="4"] { --band-color: #385475; }
	[data-band="5"] { --band-color: #4a3868; }
	[data-band="6"] { --band-color: #58636d; }
	[data-band="total"] { --band-color: #55657d; }
	.panel [data-band] {
		--band-base: var(--surface);
		--band-weight: 9%;
		background: color-mix(in srgb, var(--band-color) var(--band-weight), var(--band-base));
		border-inline-start: 1px solid var(--line);
	}
	.panel thead [data-band], .panel tfoot [data-band], .panel .region [data-band] { --band-base: var(--raised); }
	.panel .gamas { --band-weight: 19%; }
	.panel .group-start { border-inline-start: 2px solid color-mix(in srgb, var(--line) 75%, var(--muted)); }
	.panel thead .band-title { background: var(--band-color); color: var(--band-heading-text, #fff); white-space: normal; }
	.expand, .count { background: transparent; border: 0; font: inherit; min-height: 32px; }
	.expand { display: inline-flex; gap: 6px; max-width: 100%; text-align: left; }
	.location-name, .leaf { white-space: normal; overflow-wrap: anywhere; }
	.location-name { min-width: 0; }
	.leaf { display: block; padding-left: 17px; font-weight: 500; }
	.count { min-width: 35px; padding-inline: 2px; font-variant-numeric: tabular-nums; text-decoration: underline dotted; text-underline-offset: 3px; }
	.zero { color: var(--muted); }
	.empty { text-align: left; }
	.legend { margin-top: 12px; }
	.error { color: var(--danger-text); }
	dialog {
		position: fixed;
		inset: 50% auto auto 50%;
		transform: translate(-50%, -50%);
		margin: 0;
		width: min(1120px, calc(100vw - 24px));
		max-height: min(86dvh, 840px);
		overflow: hidden;
		padding: 0;
		border: 1px solid var(--line);
		border-radius: var(--radius-dialog);
		background: var(--surface);
		color: var(--text);
	}
	dialog::backdrop { background: #0009; }
	.detail-layout { display: flex; flex-direction: column; max-height: min(86dvh, 840px); }
	.detail-header, .detail-context, .detail-footer, .detail-state { padding: 14px 18px; }
	.detail-header { background: var(--raised); }
	.detail-context { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin: 0; border-bottom: 1px solid var(--line); }
	.detail-context dt { color: var(--muted); font-size: 12px; }
	.detail-context dd { margin: 4px 0 0; font-size: 13px; font-weight: 650; overflow-wrap: anywhere; }
	.detail-table { min-height: 0; }
	.detail-table table { min-width: 880px; }
	.detail-table :is(th, td) { padding: 9px 12px; text-align: left; vertical-align: middle; }
	.detail-table thead th { position: sticky; top: 0; }
	.detail-table a { color: var(--primary); font-weight: 700; text-underline-offset: 3px; }
	.detail-table small { display: block; margin-top: 2px; color: var(--muted); }
	.detail-table .owner-group { max-width: 160px; white-space: normal; overflow-wrap: anywhere; }
	.ticket-age { font-weight: 700; font-variant-numeric: tabular-nums; }
	.detail-footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; border-top: 1px solid var(--line); }
	.detail-footer p, .detail-state { margin: 0; }
	@media (max-width: 620px) {
		.detail-context { grid-template-columns: repeat(2, minmax(0, 1fr)); }
		.detail-header, .detail-context, .detail-footer, .detail-state { padding: 12px; }
	}

</style>
