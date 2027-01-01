<script lang="ts">
	import { getContext } from 'svelte';
	import type { RolePageId } from '@dompis/contracts';
	import { page } from '$app/state';
	import MttrCnop from './MttrCnop.svelte';
	import PemenanganBalnus from './PemenanganBalnus.svelte';
	import '#lib/pengawalan/pengawalan.css';

	const reports = [
		{ id: 'mttr-b2c', label: 'TTR B2C', scope: 'Tiket Customer', href: '/pengawalan/pemenangan-balnus' },
		{ id: 'mttr-cnop', label: 'TTR CNOP', scope: 'Tiket TSEL', href: '/pengawalan/pemenangan-balnus?tab=mttr-cnop' }
	] as const;

	const canOpen = getContext<((id: RolePageId) => boolean) | undefined>('can-open-dompis-page');
	let visibleReports = $derived(reports.filter((report) => canOpen?.(report.id) ?? true));
	let cnop = $derived(page.url.searchParams.get('tab') === 'mttr-cnop');
	let activeReport = $derived(cnop ? reports[1] : reports[0]);
</script>

<svelte:head><title>{activeReport.label} | DOMPIS</title></svelte:head>

<main class="pengawalan report-page">
	<header class="report-navigation">
		{#if canOpen?.('pengawalan') ?? true}<a class="back-link" href="/pengawalan/event"><span aria-hidden="true">←</span> Event</a>{/if}
		<nav class="report-tabs" aria-label="Pilih laporan TTR">
			{#each visibleReports as report (report.id)}
				<a href={report.href} aria-current={report.id === activeReport.id ? 'page' : undefined}>
					<strong>{report.label}</strong>
					<span>{report.scope}</span>
				</a>
			{/each}
		</nav>
	</header>

	{#if cnop}
		<MttrCnop />
	{:else}
		<PemenanganBalnus />
	{/if}
</main>

<style>
	.report-page {
		display: grid;
		gap: clamp(18px, 3vw, 28px);
		width: 100%;
		padding-inline: clamp(8px, 1vw, 14px);
	}
	.report-navigation { display: grid; justify-items: start; gap: 12px; padding-bottom: 16px; border-bottom: 1px solid var(--line); }
	.back-link { display: inline-flex; align-items: center; gap: 8px; color: var(--muted); font-size: .875rem; text-decoration: none; }
	.back-link:hover { color: var(--text); text-decoration: underline; }
	.report-tabs {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		width: min(100%, 420px);
		gap: 4px;
		padding: 4px;
		border: 1px solid var(--line);
		border-radius: var(--radius-surface);
		background: var(--canvas);
	}
	.report-tabs a {
		display: grid;
		gap: 3px;
		border: 1px solid transparent;
		border-radius: 7px;
		padding: 9px clamp(9px, 2vw, 14px);
		color: var(--text);
		text-decoration: none;
	}
	.report-tabs a:hover { background: var(--raised); }
	.report-tabs a[aria-current="page"] { border-color: var(--primary); background: var(--surface); }
	.report-tabs strong { font-size: .9rem; }
	.report-tabs span { font-size: .75rem; color: var(--muted); }
</style>
