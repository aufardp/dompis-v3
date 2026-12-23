<script lang="ts">
	import { page } from '$app/state';
	import MttrCnop from './MttrCnop.svelte';
	import PemenanganBalnus from './PemenanganBalnus.svelte';
	import '#lib/pengawalan/pengawalan.css';

	let cnop = $derived(page.url.searchParams.get('tab') === 'mttr-cnop');
</script>

<svelte:head><title>{cnop ? 'MTTR CNOP' : 'Pemenangan Balnus'} | DOMPIS</title></svelte:head>

<main class="pengawalan pg-stack">
	<nav aria-label="Laporan Pengawalan">
		<a href="/pengawalan/pemenangan-balnus" aria-current={!cnop ? 'page' : undefined}>Pemenangan Balnus</a>
		<a href="/pengawalan/pemenangan-balnus?tab=mttr-cnop" aria-current={cnop ? 'page' : undefined}>MTTR CNOP</a>
	</nav>
	{#if cnop}<MttrCnop />{:else}<PemenanganBalnus />{/if}
</main>

<style>
	nav { display: flex; flex-wrap: wrap; gap: .5rem; border-bottom: 1px solid var(--border); }
	a { color: inherit; padding: .65rem .85rem; text-decoration: none; border-bottom: 2px solid transparent; }
	a[aria-current] { border-color: var(--primary); font-weight: 650; }
</style>
