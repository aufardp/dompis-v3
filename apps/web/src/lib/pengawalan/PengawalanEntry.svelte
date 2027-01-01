<script lang="ts">
	import { onMount } from 'svelte';
	import PengawalanEvents from './PengawalanEvents.svelte';
	import IofnDashboard from './IofnDashboard.svelte';
	import { pengawalanRequest } from './client.js';
	import './pengawalan.css';
	import './iofn.css';

	let { section = 'auto' }: { section?: 'auto' | 'iofn' | 'event' } = $props();
	let iofnEnabled = $state<boolean | null>(null);
	const showIofn = $derived(section !== 'event' && iofnEnabled === true);
	onMount(() => {
		const abort = new AbortController();
		void pengawalanRequest<{ enabled: boolean }>('/api/pengawalan/iofn/availability', { signal: abort.signal })
			.then(({ enabled }) => { iofnEnabled = enabled; })
			.catch(() => { if (!abort.signal.aborted) iofnEnabled = false; });
		return () => abort.abort();
	});
</script>

<svelte:head><title>{showIofn ? 'IOFN' : section === 'event' ? 'Event' : 'Pengawalan'} | DOMPIS</title></svelte:head>

<main class="pengawalan pg-stack iofn-shell">
	<header class="pg-head"><h1>Pengawalan</h1></header>
	{#if iofnEnabled}
		<nav class="iofn-nav" aria-label="Bagian Pengawalan">
			<a href="/pengawalan/iofn" aria-current={showIofn ? 'page' : undefined}>IOFN</a>
			<a href="/pengawalan/event" aria-current={!showIofn ? 'page' : undefined}>Event</a>
		</nav>
	{/if}
	{#if showIofn}
		<IofnDashboard />
	{:else if section === 'event' || (section === 'auto' && iofnEnabled === false)}
		<PengawalanEvents />
	{:else if iofnEnabled === false}
		<p class="pg-panel">IOFN belum tersedia untuk akun ini. <a href="/pengawalan/event">Lihat Event</a></p>
	{:else}
		<p role="status">Memuat Pengawalan…</p>
	{/if}
</main>
