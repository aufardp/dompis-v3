<script lang="ts">
	import { getContext } from 'svelte';
	import { page } from '$app/state';
	import PengawalanEvents from './PengawalanEvents.svelte';
	import IofnDashboard from './IofnDashboard.svelte';
	import './pengawalan.css';
	import './iofn.css';

	let { section = 'auto' }: { section?: 'auto' | 'iofn' | 'event' } = $props();
	const canShowIofn = getContext<(() => boolean) | undefined>('show-pengawalan-iofn');
	const showIofn = $derived(section !== 'event' && (canShowIofn?.() ?? false));
	const group = $derived(page.url.searchParams.get('group'));
</script>

<svelte:head><title>{showIofn ? 'IOFN' : section === 'event' ? 'Event' : 'Pengawalan'} | DOMPIS</title></svelte:head>

<main class="pengawalan pg-stack iofn-shell" class:wide-iofn-shell={showIofn && (!group || group === 'WHM' || group === 'WHF' || group === 'ENT')}>
	<header class="pg-head"><h1>Pengawalan</h1></header>
	{#if showIofn}
		<IofnDashboard />
	{:else if section !== 'iofn'}
		<PengawalanEvents />
	{:else}
		<p class="pg-panel">IOFN belum tersedia untuk akun ini. <a href="/pengawalan/event">Lihat Event</a></p>
	{/if}
</main>
