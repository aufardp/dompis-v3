<script lang="ts">
	import { whfSegments, type IofnMeasure } from '@dompis/contracts';
	import { iofnPercent, iofnStatusLabels } from './iofn-client';
	let { measure }: { measure: IofnMeasure } = $props();
	const numbers = new Intl.NumberFormat('id-ID');
</script>

{#if measure.repeat}
	<div class="whf-counts">
		<span>{numbers.format(measure.repeat.gaulServices)} layanan GAUL · {numbers.format(measure.repeat.closedTickets)} tiket Closed</span>
		{#if measure.repeat.lapulServices}<small class="pg-muted">{numbers.format(measure.repeat.lapulServices)} layanan LAPUL teridentifikasi</small>{/if}
		{#if measure.repeat.missingServiceNo}<small class="pg-muted">{numbers.format(measure.repeat.missingServiceNo)} tiket Closed tanpa Service No</small>{/if}
		{#if measure.repeat.missingClosure}<small class="pg-muted">{numbers.format(measure.repeat.missingClosure)} tiket tanpa bukti waktu penutupan</small>{/if}
	</div>
{:else if measure.segments?.length}
	<ul class="whf-segments">
		{#each measure.segments as segment (segment.segment)}
			{@const rule = whfSegments[segment.segment]}
			<li>
				<strong>{rule.label} · {iofnPercent(segment.real)}</strong>
				<span class="iofn-status" data-state={segment.status}>{iofnStatusLabels[segment.status]}</span>
				<small class="pg-muted">{rule.hours} jam · {numbers.format(segment.comply)} Comply · {numbers.format(segment.notComply)} Not Comply</small>
				{#if segment.waiting}<small class="pg-muted">{numbers.format(segment.waiting)} menunggu dinilai</small>{/if}
				{#if segment.invalidDates}<small class="pg-muted">{numbers.format(segment.invalidDates)} belum memiliki tanggal penyelesaian yang valid</small>{/if}
			</li>
		{/each}
	</ul>
{:else if measure.segments}
	<span class="pg-muted">0 tiket</span>
{/if}

<style>
	.whf-counts, .whf-segments li { display: grid; gap: 2px; }
	.whf-segments { list-style: none; margin: 0; padding: 0; }
	.whf-segments li + li { margin-top: 6px; padding-top: 6px; border-top: 1px solid var(--line); }
</style>
