<script lang="ts">
	import { onMount } from 'svelte';
	import type { TicketServiceHistory, TicketServiceHistoryDays } from '@dompis/contracts';
	let { incident, days, initialCursors, onDaysChange, onCursorsChange, onOpen, formatDate }: {
		incident: string;
		days: TicketServiceHistoryDays;
		initialCursors: (string | null)[];
		onDaysChange: (value: TicketServiceHistoryDays) => void;
		onCursorsChange: (value: (string | null)[]) => void;
		onOpen: (value: string) => void;
		formatDate: (value: string) => string;
	} = $props();
	const periods = [7, 30] as const;

	let data = $state<TicketServiceHistory | null>(null);
	let loading = $state(true);
	let error = $state('');
	let cursorStack = $state<(string | null)[]>([null]);
	let controller: AbortController | undefined;

	onMount(() => {
		void load(days, initialCursors);
		return () => controller?.abort();
	});

	async function load(period: TicketServiceHistoryDays, cursors: (string | null)[] = [null]) {
		controller?.abort();
		const request = controller = new AbortController();
		const params = new URLSearchParams({ days: String(period) });
		const after = cursors.at(-1);
		if (after) params.set('after', after);
		loading = true;
		error = '';
		data = null;
		try {
			const response = await fetch(`/tickets/${encodeURIComponent(incident)}/related-incidents?${params}`, {
				cache: 'no-store', credentials: 'same-origin', signal: request.signal
			});
			if (request.signal.aborted) return;
			if (!response.ok) {
				error = response.status === 401 || response.status === 403
					? 'Akses ke riwayat tiket perlu diperiksa.'
					: response.status === 404 ? 'Riwayat tidak tersedia untuk tiket ini.'
					: response.status === 400 ? 'Riwayat berubah. Muat ulang dari halaman pertama.'
					: 'Riwayat belum dapat dimuat.';
				return;
			}
			const result = await response.json() as TicketServiceHistory;
			if (request.signal.aborted) return;
			data = result;
			cursorStack = cursors;
			onCursorsChange(cursors);
		} catch {
			if (!request.signal.aborted) error = 'Riwayat belum dapat dimuat.';
		} finally {
			if (!request.signal.aborted) loading = false;
		}
	}
</script>

<section aria-label="Gangguan sebelumnya pada layanan ini" aria-busy={loading}>
	<div class="history-toolbar">
		<div>
			<h3>Riwayat gangguan</h3>
			<p>Sebelum Reported Date tiket {incident}</p>
		</div>
		<div class="period" role="group" aria-label="Periode riwayat">
			{#each periods as period (period)}
				<button type="button" aria-pressed={period === days} onclick={() => {
					if (period !== days) { onDaysChange(period); void load(period); }
				}}>{period} hari</button>
			{/each}
		</div>
	</div>
	{#if loading}
		<p class="history-message" role="status">Memuat riwayat gangguan…</p>
	{:else if error}
		<div class="history-message" role="alert"><span>{error}</span><button type="button" onclick={() => void load(days)}>Muat ulang</button></div>
	{:else if data?.status === 'unavailable'}
		<p class="history-message">{data.reason === 'reported_at' ? 'Reported Date tidak tersedia atau belum valid.' : 'Identitas layanan belum dapat dicocokkan.'}</p>
	{:else if data}
		<p class="range">{formatDate(data.from)} – sebelum {formatDate(data.before)} WIB</p>
		{#if data.status === 'too_many'}
			<p class="history-message">Jumlah tiket melebihi batas pemeriksaan. {days === 30 ? 'Pilih periode 7 hari.' : 'Riwayat pada periode ini belum dapat ditampilkan.'}</p>
		{:else if data.incidentCount === 0}
			<p class="history-message">Tidak ada riwayat gangguan dalam cakupan akun Anda.</p>
		{:else}
			<p class="summary"><strong>{data.incidentCount.toLocaleString('id-ID')} insiden</strong><span>{data.episodeCount.toLocaleString('id-ID')} episode gangguan</span></p>
			{#if data.episodeCount < data.incidentCount}
				<p class="episode-note">Beberapa tiket dengan referensi induk GAMAS yang sama dihitung sebagai satu episode.</p>
			{/if}
			{#if data.items.length === 0}
				<p class="history-message">Tidak ada tiket pada halaman ini. Muat ulang untuk melihat riwayat terbaru.</p>
			{:else}
				<ul class="history-list">
					{#each data.items as item (item.incident)}
						<li>
							<div><button type="button" class="incident-link" onclick={() => onOpen(item.incident)}>{item.incident}</button><span class="status-label">{item.lifecycle === 'open' ? 'Open' : 'Close'}</span></div>
							<div class="item-facts"><time datetime={item.reportedAt}>{formatDate(item.reportedAt)} WIB</time><span>{item.workzone}</span>{#if item.ticketType}<span>{item.ticketType}</span>{/if}{#if item.hasGamasRelation}<span>Terdampak GAMAS</span>{/if}</div>
						</li>
					{/each}
				</ul>
			{/if}
			{#if cursorStack.length > 1 || data.nextCursor}
				<div class="pagination" aria-label="Halaman riwayat gangguan">
					<button type="button" disabled={cursorStack.length === 1} onclick={() => void load(days, cursorStack.slice(0, -1))}>Sebelumnya</button>
					<span>Halaman {cursorStack.length}</span>
					<button type="button" disabled={!data.nextCursor} onclick={() => {
						if (data?.status === 'available' && data.nextCursor) void load(days, [...cursorStack, data.nextCursor]);
					}}>Berikutnya</button>
				</div>
			{/if}
		{/if}
	{/if}
</section>

<style>
	section { padding: 16px 0 4px; }
	.history-toolbar, .period, .history-message, .history-list li > div, .summary, .pagination { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 12px; }
	.history-toolbar, .history-list li > div:first-child { justify-content: space-between; }
	h3, p { margin: 0; }
	h3 { font-size: 15px; font-weight: 680; }
	.history-toolbar p, .range, .item-facts, .episode-note { color: var(--muted); font-size: 12px; }
	.range { margin: 12px 0; }
	.summary strong { font-size: 17px; }
	.episode-note { margin-top: 4px; }
	.history-message { justify-content: space-between; padding: 12px; margin: 12px 0; border: 1px solid var(--line); border-radius: 6px; }
	button { color: var(--text); background: var(--surface); padding: 6px 9px; border: 1px solid var(--line); border-radius: 5px; cursor: pointer; }
	.period button, .pagination button, .history-message button { min-height: 44px; }
	button[aria-pressed="true"] { border-color: var(--accent); font-weight: 700; }
	button:disabled { opacity: .5; cursor: default; }
	.history-list { list-style: none; padding: 0; margin: 10px 0 0; border-top: 1px solid var(--line); }
	.history-list li { padding: 9px 0; display: grid; gap: 4px; border-bottom: 1px solid var(--line); overflow-wrap: anywhere; }
	button.incident-link { padding: 0; border: 0; background: transparent; font-weight: 680; color: var(--primary); text-align: left; text-decoration: underline; min-width: 0; overflow-wrap: anywhere; }
	.status-label { color: var(--muted); font-size: 12px; }
	.pagination { justify-content: flex-end; margin-top: 10px; font-size: 12px; }
</style>
