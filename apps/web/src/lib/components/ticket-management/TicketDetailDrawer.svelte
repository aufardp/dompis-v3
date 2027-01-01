<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { isGamasTicketType, ticketComplianceLabels, type TicketServiceHistoryDays } from '@dompis/contracts';
	import TicketServiceHistory from './TicketServiceHistory.svelte';
	import { formatTicketAge } from './ticket-age';
	import { ticketComplianceLabel } from './ticket-compliance-label';
	import type { CountdownState, TicketDetail, TicketDetailTab } from './ticket-detail-model';

	let { incident, ticket, loading, error, timing, now, activeTab = $bindable('overview'),
		historyDays = $bindable(30), historyCursors = $bindable([null]), historyFrom, formatDate, bucketLabel,
		onClose, onRetry, onOpenRelated, onReturnToHistory }: {
		incident: string;
		ticket: TicketDetail | null;
		loading: boolean;
		error: string;
		timing: { state: CountdownState; label: string; remaining: string; source: string };
		now: number;
		activeTab?: TicketDetailTab;
		historyDays?: TicketServiceHistoryDays;
		historyCursors?: (string | null)[];
		historyFrom?: string;
		formatDate: (value: string | null) => string;
		bucketLabel: (value: string) => string;
		onClose: () => void;
		onRetry?: () => void;
		onOpenRelated: (incident: string) => void;
		onReturnToHistory: () => void;
	} = $props();

	const allTabs: readonly { id: TicketDetailTab; label: string }[] = [
		{ id: 'overview', label: 'Ringkasan' },
		{ id: 'sla', label: 'SLA & TTR' },
		{ id: 'activity', label: 'Aktivitas' },
		{ id: 'service-history', label: 'Riwayat gangguan' },
		{ id: 'customer', label: 'Pelanggan & layanan' },
		{ id: 'technical', label: 'Teknis' }
	];
	const tabs = $derived(allTabs.filter(tab => tab.id !== 'service-history' || ticket?.serviceHistoryEnabled));
	const visibleTab = $derived(tabs.some(tab => tab.id === activeTab) ? activeTab : 'overview');
	const lifecycle = $derived(ticket?.lifecycle === 'open' ? 'Open' : ticket?.lifecycle === 'closed' ? 'Close' : 'Belum diketahui');
	const closed = $derived(ticket?.lifecycle === 'closed');
	let dialog: HTMLDialogElement;
	let closeButton: HTMLButtonElement;
	let focusedTab = $state<TicketDetailTab | null>(null);
	let pressOnBackdrop = false;

	onMount(() => {
		dialog.showModal();
		focusClose();
	});

	export function focusClose(): void {
		closeButton?.focus();
	}

	export function focusActiveTab(): void {
		dialog.querySelector<HTMLButtonElement>(`#ticket-tab-${visibleTab}`)?.focus();
	}

	function selectTab(tab: TicketDetailTab): void {
		activeTab = tab;
		void tick().then(() => { dialog.querySelector(`#ticket-panel-${tab}`)?.scrollTo(0, 0); });
	}

	function navigateTabs(event: KeyboardEvent, index: number): void {
		let next: number;
		switch (event.key) {
			case 'Enter':
			case ' ': {
				event.preventDefault();
				const tab = tabs[index];
				if (tab) selectTab(tab.id);
				return;
			}
			case 'ArrowLeft': next = (index + tabs.length - 1) % tabs.length; break;
			case 'ArrowRight': next = (index + 1) % tabs.length; break;
			case 'Home': next = 0; break;
			case 'End': next = tabs.length - 1; break;
			default: return;
		}
		event.preventDefault();
		const target = tabs[next];
		if (target) dialog.querySelector<HTMLButtonElement>(`#ticket-tab-${target.id}`)?.focus();
	}

	function qualityDescription(flag: string): string {
		const descriptions: Readonly<Record<string, string>> = {
			unknown_status: 'Status NOSSA belum dikenali. Lifecycle tiket belum bisa dipastikan.',
			missing_reported_at: 'Reported Date belum tersedia untuk menghitung usia dan SLA.',
			invalid_reported_at: 'Reported Date tidak valid untuk menghitung usia dan SLA.',
			invalid_resolved_at: 'Resolve Date tidak valid untuk menghitung lama penanganan.',
			invalid_closed_at: 'Closed At tidak valid.',
			open_with_legacy_closed_at: 'Closed At historis tercatat pada tiket Open.',
			closed_without_closed_at: 'Closed At belum tercatat pada tiket Close.',
			resolved_before_reported: 'Resolve Date tercatat sebelum Reported Date.',
			closed_before_reported: 'Closed At tercatat sebelum Reported Date.',
			missing_workzone: 'Workzone belum tercatat.',
			unmapped_workzone: 'Workzone belum cocok dengan master wilayah DOMPIS.',
			invalid_booking_date: 'Booking Date tidak valid.',
			invalid_status_date: 'Status Date tidak valid.'
		};
		return descriptions[flag] ?? 'Ada data tiket yang perlu diperiksa oleh administrator.';
	}

	function lifecycleTimeline(item: TicketDetail) {
		return [
			{ label: 'Tiket diselesaikan', date: item.resolvedAt },
			{ label: 'Status terakhir diperbarui', date: item.statusAt },
			{ label: 'Jadwal booking', date: item.bookingAt },
			{ label: 'Tiket dilaporkan', date: item.reportedAt }
		].filter((event): event is { label: string; date: string } => Boolean(event.date && Number.isFinite(Date.parse(event.date))))
			.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
	}
</script>

{#snippet facts(rows: readonly { label: string; value: string | null | undefined; late?: boolean }[])}
	<dl class="facts">
		{#each rows as row (row.label)}
			<div><dt>{row.label}</dt><dd class:late={row.late}>{row.value?.trim() ? row.value : '—'}</dd></div>
		{/each}
	</dl>
{/snippet}

<!-- svelte-ignore a11y_click_events_have_key_events (Native dialog handles Escape through cancel.) -->
<dialog bind:this={dialog} class="ticket-drawer" aria-labelledby="drawer-title"
	oncancel={(event) => { event.preventDefault(); onClose(); }}
	onpointerdown={(event) => { pressOnBackdrop = event.target === dialog; }}
	onclick={(event) => { if (pressOnBackdrop && event.target === dialog) onClose(); pressOnBackdrop = false; }}>
	<div class="drawer-layout">
		<header class="ticket-header">
			{#if historyFrom}
				<button class="history-back" type="button" onclick={onReturnToHistory} disabled={loading}>
					<span aria-hidden="true">←</span><span>Riwayat {historyFrom}</span>
				</button>
			{/if}
			<div class="title-row">
				<h2 id="drawer-title">{ticket?.incident ?? incident}</h2>
				<button bind:this={closeButton} type="button" class="close" aria-label="Tutup rincian" onclick={onClose}><span aria-hidden="true">×</span></button>
			</div>
			{#if ticket}
				<div class="ticket-context">
					<span class="lifecycle" class:open={ticket.lifecycle === 'open'} class:closed>{lifecycle}</span>
					<span class="source-status">Status NOSSA <strong>{ticket.status || '—'}</strong></span>
					<span class="ticket-bucket">{bucketLabel(ticket.operationalBucket)}</span>
				</div>
			{/if}
		</header>

		{#if ticket && !loading && !error}
			<div class="detail-tabs" role="tablist" aria-label="Bagian detail tiket" style:--tab-count={tabs.length}
				onfocusout={(event) => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) focusedTab = null; }}>
				{#each tabs as tab, index (tab.id)}
					<button type="button" role="tab" id={'ticket-tab-' + tab.id} aria-selected={visibleTab === tab.id}
						aria-controls={'ticket-panel-' + tab.id} tabindex={(focusedTab ?? visibleTab) === tab.id ? 0 : -1}
						onfocus={() => focusedTab = tab.id} onkeydown={(event) => navigateTabs(event, index)} onclick={() => selectTab(tab.id)}>{tab.label}</button>
				{/each}
			</div>
			{#each tabs as tab (tab.id)}
				<div class="drawer-panel" role="tabpanel" hidden={visibleTab !== tab.id} id={'ticket-panel-' + tab.id} aria-labelledby={'ticket-tab-' + tab.id} tabindex="0">
					{#if visibleTab === tab.id}
						{#if tab.id === 'overview'}
							<dl class="key-facts">
								<div><dt>Reported Date (WIB)</dt><dd>{formatDate(ticket.reportedAt)}</dd></div>
								<div><dt>{closed ? 'Hasil countdown' : 'Countdown TTR'}</dt><dd class:late={timing.state === 'over'} class:near={timing.state === 'near'}>
									{closed ? timing.label : timing.remaining === '—' ? 'Belum ada batas' : timing.remaining}
								</dd></div>
								<div><dt>Workzone</dt><dd>{ticket.workzone.name || ticket.workzone.code || '—'}</dd></div>
								<div><dt>Owner Group</dt><dd>{ticket.ownerGroup || '—'}</dd></div>
							</dl>
							<section class="detail-section">
								<h3>Ringkasan gangguan</h3>
								{#if ticket.summary}<p class="source-text">{ticket.summary}</p>{:else}<p class="empty">Ringkasan belum tersedia dari NOSSA.</p>{/if}
							</section>
							{#if ticket.qualityFlags.length}
								<details class="data-notice">
									<summary>Data perlu diperiksa ({ticket.qualityFlags.length})</summary>
									<ul>{#each ticket.qualityFlags as flag (flag)}<li>{qualityDescription(flag)}</li>{/each}</ul>
								</details>
							{/if}
							<section class="detail-section">
								<h3>Klasifikasi tiket</h3>
								{@render facts([
									{ label: 'Jenis tiket 1', value: ticket.jenisTiket1 }, { label: 'Jenis tiket 2', value: ticket.jenisTiket2 },
									{ label: 'Sumber tiket', value: ticket.sourceTicket },
									{ label: 'Klasifikasi', value: ticket.classificationId ?? ticket.classificationFlag },
									{ label: 'Status Date (WIB)', value: formatDate(ticket.statusAt) },
									{ label: 'Closed At (WIB)', value: formatDate(ticket.closedAt) }
								])}
							</section>
							{#if isGamasTicketType(ticket.jenisTiket1, ticket.jenisTiket2) || ticket.hasGamasRelation}
								<section class="detail-section">
									<h3>Relasi GAMAS</h3>
									{#if ticket.hasGamasRelation}{@render facts([{ label: 'Incident induk', value: ticket.gamasIncident }])}{/if}
									<a class="detail-link" href={'/monitoring-gamas?incident=' + encodeURIComponent(ticket.incident)}>Lihat di Monitoring GAMAS</a>
								</section>
							{/if}
						{:else if tab.id === 'sla'}
							<section class="detail-section">
								<h3>Waktu penanganan</h3>
								{@render facts([
									{ label: 'Usia tiket', value: formatTicketAge(ticket.reportedAt, ticket.lifecycle, ticket.resolvedAt, now) },
									{ label: 'Booking Date (WIB)', value: formatDate(ticket.bookingAt) },
									{ label: 'Resolve Date (WIB)', value: formatDate(ticket.resolvedAt) }
								])}
								{#if closed}<p class="detail-note">Usia tiket Close dihitung sampai Resolve Date.</p>{/if}
							</section>
							<section class="detail-section">
								<h3>Tenggat TTR</h3>
								{@render facts([
									{ label: 'Max TTR (WIB)', value: formatDate(ticket.displayedMaxTtrAt) },
									{ label: 'Acuan Max TTR', value: timing.source },
									{ label: closed ? 'Hasil countdown' : 'Status countdown', value: timing.label },
									...(!closed ? [{ label: 'Waktu tersisa', value: timing.remaining }, { label: 'Batas countdown (WIB)', value: formatDate(ticket.priorityCountdownAt) }] : [])
								])}
							</section>
							<section class="detail-section">
								<h3>Kepatuhan SLA</h3>
								{@render facts([
									{ label: 'Hasil utama', value: ticketComplianceLabels[ticket.compliance] ?? 'Belum dinilai' },
									{ label: 'Compliance TTR', value: ticketComplianceLabel(ticket.ttrComplianceStatus), late: ticket.ttrComplianceStatus === 'not_comply' },
									{ label: 'Compliance MANJA', value: ticketComplianceLabel(ticket.manjaTtrComplianceStatus), late: ticket.manjaTtrComplianceStatus === 'not_comply' }
								])}
							</section>
						{:else if tab.id === 'activity'}
							<section class="detail-section">
								<h3>Worklog terakhir</h3>
								{#if ticket.lastWorkLogAt}<p class="detail-note">{formatDate(ticket.lastWorkLogAt)} WIB</p>{/if}
								{#if ticket.lastUpdatedWorkLog}<p class="source-text">{ticket.lastUpdatedWorkLog}</p>{:else}<p class="empty">Belum ada worklog dari NOSSA.</p>{/if}
							</section>
							<section class="detail-section">
								<h3>Linimasa tiket</h3>
								<ol class="timeline">
									{#each lifecycleTimeline(ticket) as event (event.label)}
										<li><strong>{event.label}</strong><time datetime={event.date}>{formatDate(event.date)} WIB</time></li>
									{:else}
										<li class="empty">Belum ada waktu kejadian yang tercatat.</li>
									{/each}
								</ol>
							</section>
							<section class="detail-section">
								<h3>Waktu data sumber</h3>
								{@render facts([{ label: 'Data masuk ke NOSSA (WIB)', value: formatDate(ticket.sourceInsertedAt) }, { label: 'Pembaruan di NOSSA (WIB)', value: formatDate(ticket.sourceUpdatedAt) }])}
							</section>
						{:else if tab.id === 'service-history'}
							{#key ticket.incident}
								<TicketServiceHistory incident={ticket.incident} days={historyDays} initialCursors={historyCursors}
									onDaysChange={(days) => { historyDays = days; historyCursors = [null]; }}
									onCursorsChange={(cursors) => historyCursors = cursors} onOpen={onOpenRelated} {formatDate} />
							{/key}
						{:else if tab.id === 'customer'}
							<section class="detail-section">
								<h3>Identitas dan jenis layanan</h3>
								{@render facts([
									{ label: 'Nomor layanan', value: ticket.serviceNo }, { label: 'Service ID', value: ticket.serviceId },
									{ label: 'Jenis layanan', value: ticket.serviceType }, { label: 'Realm', value: ticket.realm },
									{ label: 'Tipe pelanggan', value: ticket.customerType }, { label: 'Segmen pelanggan', value: ticket.customerSegment }
								])}
							</section>
							<section class="detail-section">
								<h3>Wilayah layanan</h3>
								{@render facts([
									{ label: 'Kode Workzone', value: ticket.workzone.code }, { label: 'Workzone', value: ticket.workzone.name },
									{ label: 'Service Area', value: ticket.workzone.serviceArea }, { label: 'Witel / Branch', value: ticket.workzone.branch },
									{ label: 'Region', value: ticket.workzone.region }, { label: 'Area', value: ticket.workzone.area }
								])}
							</section>
						{:else}
							{@const details = ticket.displayDetails}
							{@const solution = details?.ctsResolution ?? details?.solutionDescription}
							<section class="detail-section">
								<h3>Gejala dan perangkat</h3>
								{@render facts([
									{ label: 'Gejala', value: ticket.symptom }, { label: 'Incident Domain', value: ticket.incidentDomain ?? details?.incidentDomain },
									{ label: 'Perangkat', value: details?.deviceName }, { label: 'Informasi RK', value: details?.rkInformation },
									{ label: 'Node', value: details?.tknode }, { label: 'Hostname OLT', value: details?.oltHostname },
									{ label: 'Site terdampak', value: details?.impactedSite }
								])}
								{#if ticket.cnopEligibility}
									<div class="cnop-note">
										<p>TTR CNOP <strong class:late={ticket.cnopEligibility.flag === 'exclude'}>{ticket.cnopEligibility.flag === 'exclude' ? 'Exclude' : 'Include'}</strong></p>
										{#if ticket.cnopEligibility.reasons.length}<p class="detail-note">Penanda Incident Domain {ticket.cnopEligibility.reasons.join(', ')}</p>{/if}
									</div>
								{/if}
							</section>
							<section class="detail-section">
								<h3>Diagnosis dan perbaikan</h3>
								{@render facts([
									{ label: 'Hasil TSC', value: details?.tscResultCategory ?? details?.tscResult }, { label: 'Hasil SCC', value: details?.sccResult },
									{ label: 'RCA', value: details?.rca }, { label: 'Akar masalah', value: details?.rootCause ?? details?.ctsCause },
									{ label: 'Teknisi', value: [ticket.assignTo, ticket.assignTo && ticket.technicianName].filter(Boolean).join(' · ') },
									...(details?.gaul ? [{ label: 'GAUL', value: details.gaul }] : [])
								])}
								{#if solution && solution !== ticket.actualSolution}<h4>Resolution</h4><p class="source-text">{solution}</p>{/if}
								<h4>Actual Solution</h4>
								{#if ticket.actualSolution}<p class="source-text">{ticket.actualSolution}</p>{:else}<p class="empty">Actual Solution belum tersedia.</p>{/if}
							</section>
						{/if}
					{/if}
				</div>
			{/each}
		{:else}
			<div class="drawer-panel state-panel">
				{#if loading}<p role="status">Memuat detail tiket…</p>
				{:else if error}
					<p class="late" role="alert">{error}</p>
					{#if onRetry}<button type="button" class="retry" onclick={onRetry}>Coba lagi</button>{/if}
				{/if}
			</div>
		{/if}
	</div>
</dialog>

<style>
	:global(html:has(dialog.ticket-drawer[open])) { overflow: hidden; }
	.ticket-drawer { position: fixed; inset: 0 0 0 auto; width: min(680px, 100%); height: 100dvh; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; border-inline-start: 1px solid var(--line); background: var(--surface); color: var(--text); box-shadow: var(--shadow); overflow: hidden; }
	.ticket-drawer::backdrop { background: rgb(6 7 13 / 62%); }
	.drawer-layout { display: flex; flex-direction: column; height: 100%; }
	.ticket-header { padding: 16px 24px 12px; }
	.title-row { display: flex; align-items: center; gap: 12px; justify-content: space-between; }
	.title-row h2 { min-width: 0; margin: 0; font-size: clamp(20px, 4vw, 24px); letter-spacing: -.015em; font-weight: 700; overflow-wrap: anywhere; }
	.close, .retry { color: var(--text); background: var(--canvas); border: 1px solid var(--line); border-radius: var(--radius-surface-compact); cursor: pointer; }
	.close { flex: none; width: 44px; height: 44px; display: grid; place-items: center; font-size: 24px; line-height: 1; }
	.close:hover, .retry:hover { background: var(--raised); }
	.history-back { min-height: 44px; margin: -5px 0 2px; padding: 0; display: inline-flex; align-items: center; gap: 6px; border: 0; background: transparent; color: var(--accent-text); text-align: start; font-weight: 650; cursor: pointer; }
	.history-back span:last-child { min-width: 0; overflow-wrap: anywhere; }
	.history-back:disabled { opacity: .55; cursor: default; }
	.ticket-context { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; margin-top: 5px; font-size: 12px; }
	.lifecycle { display: inline-flex; padding: 2px 7px; border: 1px solid var(--line); border-radius: var(--radius-surface-compact); color: var(--muted); font-weight: 650; }
	.lifecycle.open { color: var(--lifecycle-open); }
	.lifecycle.closed { color: var(--lifecycle-close); }
	.source-status, .ticket-bucket { color: var(--muted); }
	.source-status strong { margin-inline-start: 3px; color: var(--text); overflow-wrap: anywhere; }
	.detail-tabs { display: grid; grid-template-columns: repeat(var(--tab-count), minmax(0, 1fr)); gap: 0 6px; padding-inline: 24px; border-block-end: 1px solid var(--line); }
	.detail-tabs button { min-width: 0; min-height: 44px; padding: 6px 4px; border: 0; border-block-end: 2px solid transparent; background: transparent; color: var(--muted); line-height: 1.2; font-size: 12px; font-weight: 630; cursor: pointer; }
	.detail-tabs button[aria-selected='true'] { color: var(--text); border-block-end-color: var(--primary); background: color-mix(in srgb, var(--primary) 8%, var(--surface)); }
	.drawer-panel { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior-y: contain; scroll-padding: 12px; padding: 18px 24px 28px; }
	.drawer-panel[hidden] { display: none; }
	.drawer-panel:focus-visible { outline: 2px solid var(--primary); outline-offset: -2px; }
	.key-facts { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); margin: 0 0 15px; border: 1px solid var(--line); border-radius: var(--radius-surface); background: var(--canvas); }
	.key-facts > div { min-width: 0; padding: 10px 12px; }
	.key-facts > div:nth-child(even) { border-inline-start: 1px solid var(--line); }
	.key-facts > div:nth-child(n+3) { border-block-start: 1px solid var(--line); }
	.key-facts dd { font-size: 14px; font-weight: 660; font-variant-numeric: tabular-nums; }
	.detail-section { padding: 16px 0; border-block-end: 1px solid var(--line); }
	.detail-section:first-child { padding-top: 2px; }
	.detail-section:last-child { border-block-end: 0; }
	.detail-section h3 { margin: 0 0 9px; font-size: 15px; font-weight: 680; }
	.detail-section h4 { margin: 14px 0 4px; font-size: 13px; font-weight: 680; }
	.facts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 20px; margin: 0; }
	dt { margin-bottom: 3px; color: var(--muted); font-size: 12px; }
	dd { margin: 0; color: var(--text); font-size: 13px; overflow-wrap: anywhere; white-space: pre-wrap; }
	.source-text { max-width: 75ch; margin: 0; font-size: 14px; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
	.empty, .detail-note { margin: 0; color: var(--muted); font-size: 12px; }
	.facts + .detail-note { margin-top: 9px; }
	.detail-note + .source-text { margin-top: 5px; }
	.detail-link { display: inline-flex; align-items: center; min-height: 44px; color: var(--accent-text); font-weight: 650; text-decoration: underline; }
	.data-notice { margin-top: 12px; padding-inline: 10px; border-inline-start: 2px solid var(--warning); font-size: 13px; }
	.data-notice summary { display: list-item; min-height: 44px; padding-block: 12px; color: var(--warning); font-weight: 650; cursor: pointer; }
	.data-notice ul { margin: 0 0 12px; padding-inline-start: 20px; list-style: disc; color: var(--muted); }
	.data-notice li + li { margin-top: 4px; }
	.timeline { margin: 0; padding: 0; list-style: none; }
	.timeline li { position: relative; display: grid; gap: 2px; min-height: 50px; padding: 2px 0 12px 15px; margin-inline-start: 4px; border-inline-start: 1px solid var(--line); font-size: 13px; }
	.timeline li:not(.empty)::before { content: ''; position: absolute; left: -4px; top: 7px; width: 7px; height: 7px; border-radius: 50%; background: var(--primary); }
	.timeline li:last-child { border-inline-start-color: transparent; padding-bottom: 0; min-height: 0; }
	.timeline time { font-size: 12px; color: var(--muted); }
	.cnop-note { margin-top: 10px; }
	.cnop-note p { margin-block: 2px 0; }
	.late, .key-facts dd.late { color: var(--danger-text); }
	.near, .key-facts dd.near { color: var(--warning); }
	.state-panel p { margin: 0 0 10px; }
	.retry { min-height: 44px; padding: 0 12px; }
	@media (max-width: 629px) {
		.ticket-header { padding: 10px 16px; }
		.detail-tabs { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0 4px; padding-inline: 12px; }
		.drawer-panel { padding: 14px 16px 22px; }
	}
</style>
