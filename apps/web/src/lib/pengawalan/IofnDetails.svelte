<script lang="ts">
	import { onMount } from 'svelte';
	import { iofnCatalog, mttrCnopMetrics, whfSegments, type IofnReport, type MttrCnopDetailResult, type WhfSegment } from '@dompis/contracts';
	import { pengawalanRequest } from './client.js';
	import { iofnPercent, iofnStatusLabels, iofnTargetLabel, iofnTimestamp } from './iofn-client';

	type Ticket = { id: string; incident: string; branch: string; ticketType: string; reportedAt: string; resolvedAt: string | null;
		duration: number | null; exclusionReasons: string[] | null };
	let { report, pi, initialResult, segment, close, reload }: {
		report: IofnReport; pi: number; initialResult?: MttrCnopDetailResult | undefined; segment?: WhfSegment | undefined;
		close: () => void; reload: () => void;
	} = $props();
	const indicator = $derived(iofnCatalog.find((item) => item.pi === pi));
	const measure = $derived(report.indicators.find((item) => item.pi === pi));
	const scores = $derived(segment ? measure?.segments?.find((entry) => entry.segment === segment) : measure);
	const tabs = $derived([
		{ id: 'comply' as const, label: 'Comply', count: scores?.comply ?? 0 },
		{ id: 'not_comply' as const, label: 'Not Comply', count: scores?.notComply ?? 0 },
		...(indicator?.metric ? [{ id: 'unassessable' as const, label: 'Belum dapat dinilai', count: measure?.unassessable ?? 0 }] : []),
		...(measure?.excluded === undefined ? [] : [{ id: 'excluded' as const, label: 'Dikecualikan', count: measure.excluded }])
	]);
	let dialog: HTMLDialogElement;
	let result = $state<MttrCnopDetailResult>('comply');
	let items = $state<Ticket[]>([]);
	let next = $state<string | null>(null);
	let error = $state('');
	let loading = $state(false);
	let request: AbortController | undefined;
	const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });

	async function load(key: MttrCnopDetailResult, after?: string) {
		request?.abort();
		result = key;
		error = '';
		if (!after) { items = []; next = null; }
		if (!tabs.find(({ id }) => id === key)?.count) { loading = false; return; }
		loading = true;
		const abort = new AbortController();
		request = abort;
		const params = new URLSearchParams({
			month: report.month, asOf: report.asOf, ruleRevision: String(report.ruleRevision), targetRevision: String(report.targetRevision),
			ticketRevision: String(report.ticketRevision), result: key
		});
		if (after) params.set('after', after);
		if (segment) params.set('segment', segment);
		if (report.location) { params.set('level', report.location.level); params.set('unitId', report.location.id); }
		try {
			const data = await pengawalanRequest<{ items: Ticket[]; nextCursor: string | null }>(
				`/api/pengawalan/iofn/metrics/${pi}/details?${params}`, { signal: abort.signal });
			if (!abort.signal.aborted) {
				items = after ? [...items, ...data.items] : data.items;
				next = data.nextCursor;
			}
		} catch (cause) {
			if (!abort.signal.aborted) error = cause instanceof Error ? cause.message : 'Daftar tiket belum dapat dimuat.';
		} finally {
			if (!abort.signal.aborted) loading = false;
		}
	}

	onMount(() => {
		dialog.showModal();
		void load(initialResult ?? tabs.find(({ count }) => count > 0)?.id ?? 'comply');
		return () => { request?.abort(); };
	});
</script>

<dialog bind:this={dialog} class="iofn-dialog" aria-labelledby="iofn-detail-title" onclose={close}>
	<div class="pg-stack">
		<header class="pg-head">
			<div>
				<h2 id="iofn-detail-title">{indicator?.label ?? 'Rincian IOFN'}{#if segment} · {whfSegments[segment].label}{/if}</h2>
				<p class="pg-muted">{#if report.location}{report.location.name} · {/if}{report.month}</p>
			</div>
			<button class="pg-button" onclick={() => dialog.close()}>Tutup</button>
		</header>
		{#if indicator?.metric && measure}
			<dl class="detail-stats">
				<div><dt>Real</dt><dd>{iofnPercent(measure.real)}</dd></div>
				<div><dt>Target</dt><dd>{iofnTargetLabel(report.targets[pi - 1])}</dd></div>
				<div><dt>Status</dt><dd class="iofn-status" data-state={measure.status}>{iofnStatusLabels[measure.status]}</dd></div>
				<div><dt>Tiket dinilai</dt><dd>{number.format((measure.comply ?? 0) + (measure.notComply ?? 0))}</dd></div>
			</dl>
			<p class="pg-muted">Sumber tiket NOSSA. Batas {mttrCnopMetrics[indicator.metric].hours} jam dihitung dari Reported Date hingga Resolved Date. Jika jumlah tiket yang dapat dinilai nol, Real tampil 100%.</p>
		{/if}
		<div class="detail-options" role="group" aria-label="Hasil penilaian">
			{#each tabs as option (option.id)}
				<button class="pg-button" aria-pressed={result === option.id} onclick={() => void load(option.id)}>{option.label} ({number.format(option.count)})</button>
			{/each}
		</div>
		{#if error}
			<div class="pg-head"><p role="alert" class="pg-error">{error}</p><button class="pg-button" onclick={reload}>Muat ulang laporan</button></div>
		{:else if loading && !items.length}
			<p role="status">Memuat tiket…</p>
		{:else if !items.length}
			<p class="pg-muted">Tidak ada tiket pada hasil penilaian ini.</p>
		{:else}
			<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard access to the horizontally scrolling table.) -->
			<div class="pg-scroll" role="region" aria-label="Daftar tiket IOFN" tabindex="0">
				<table class="iofn-table detail-table">
						<thead><tr><th scope="col">Incident</th><th scope="col">Branch</th><th scope="col">Jenis tiket</th><th scope="col">Reported Date</th><th scope="col">Resolved Date</th><th scope="col">Durasi</th>{#if result === 'excluded'}<th scope="col">Penanda</th>{/if}</tr></thead>
					<tbody>
						{#each items as item (item.id)}
							<tr><th scope="row">{item.incident}</th><td>{item.branch}</td><td>{item.ticketType}</td>
								<td>{iofnTimestamp.format(new Date(item.reportedAt))}</td>
								<td>{item.resolvedAt ? iofnTimestamp.format(new Date(item.resolvedAt)) : '—'}</td>
								<td>{item.duration === null ? '—' : `${number.format(item.duration)} jam`}</td>
								{#if result === 'excluded'}<td>{item.exclusionReasons?.join(', ') ?? '—'}</td>{/if}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			{#if next}<div><button class="pg-button" disabled={loading} onclick={() => { if (next) void load(result, next); }}>Muat tiket lainnya</button></div>{/if}
		{/if}
	</div>
</dialog>

<style>
	.iofn-dialog { position: fixed; inset: 0; margin: auto; width: min(100% - 28px, 1024px); max-height: 88dvh;
		padding: clamp(14px, 3vw, 24px); overflow: auto; color: var(--text); background: var(--surface);
		border: 1px solid var(--line); border-radius: var(--radius-surface); overscroll-behavior: contain; }
	.iofn-dialog::backdrop { background: rgb(0 0 0 / .5); }
	.detail-stats { display: flex; flex-wrap: wrap; gap: 12px 28px; margin: 0; padding: 10px 0; border-block: 1px solid var(--line); }
	.detail-stats dt { font-size: .8rem; color: var(--muted); }
	.detail-stats dd { margin: 3px 0 0; font-weight: 650; }
	.detail-options { display: flex; gap: 6px; flex-wrap: wrap; }
	.detail-options [aria-pressed="true"] { border-color: var(--primary); }
	.detail-table :is(td, th) { white-space: nowrap; }
</style>
