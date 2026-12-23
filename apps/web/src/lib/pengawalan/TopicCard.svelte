<script lang="ts">
	import { pengawalanDashboardHref, type PengawalanTopic } from '@dompis/contracts';
	import { phaseLabels, topicDate } from './client';

	let { topic, preview = false }: { topic: PengawalanTopic; preview?: boolean } = $props();
	let href = $derived(pengawalanDashboardHref(topic));
	let domain = $derived.by(() => {
		if (topic.destination !== 'external' || !topic.externalUrl) return '';
		try { return new URL(topic.externalUrl).hostname; } catch { return ''; }
	});
</script>

<article class="pg-panel card">
	<div class="card-top"><span class="phase" class:active={topic.phase === 'active'}>{phaseLabels[topic.phase]}</span>{#if topic.destination === 'cnop'}<span class="kind">Operasional</span>{/if}</div>
	<div class="card-copy">
		<h2>{topic.title}</h2>
		<p class="pg-muted">{topic.areaName}</p>
		<p class="period">{topicDate(topic.startDate)}{#if topic.startDate !== topic.endDate} – {topicDate(topic.endDate)}{/if}</p>
		{#if topic.summary}<p class="pg-muted description">{topic.summary}</p>{/if}
	</div>
	{#if !preview}
		{#if href}
			<a class="pg-button" {href} aria-label={`Buka dashboard ${topic.title}`} rel={domain ? 'noreferrer' : undefined}>
				{domain ? `Buka dashboard · ${domain}` : 'Buka dashboard'}
			</a>
		{:else}<p class="pg-muted">Tautan dashboard tidak tersedia.</p>{/if}
	{/if}
</article>

<style>
	.card { position: relative; display: grid; align-content: start; gap: 14px; min-width: 0; }
	.card-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; border-bottom: 1px solid var(--line); padding-bottom: 12px; }
	.phase,.kind { font-size: .75rem; line-height: 1.3; font-weight: 700; }
	.phase { border: 1px solid var(--line); border-radius: 5px; padding: 4px 7px; }
	.phase.active { color: var(--status-open, var(--text)); }
	.kind { color: var(--muted, var(--text)); }
	.card-copy { display: grid; gap: 6px; overflow-wrap: anywhere; }
	.period { font-size: .875rem; font-variant-numeric: tabular-nums; }
	.description { white-space: pre-line; }
	.card a { justify-self: start; overflow-wrap: anywhere; }
	.card a::after { content: ''; position: absolute; inset: 0; border-radius: inherit; }
	.card:focus-within { outline: 2px solid var(--primary); outline-offset: 3px; }
</style>
