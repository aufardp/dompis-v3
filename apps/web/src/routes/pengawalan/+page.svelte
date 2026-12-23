<script lang="ts">
	import { onMount } from 'svelte';
	import type { PengawalanTopic, TopicPhase } from '@dompis/contracts';
	import TopicCard from '#lib/pengawalan/TopicCard.svelte';
	import { pengawalanRequest, phaseLabels } from '#lib/pengawalan/client.js';
	import '#lib/pengawalan/pengawalan.css';

	const phases: TopicPhase[] = ['active', 'upcoming', 'ended'];
	let items = $state<PengawalanTopic[]>([]);
	let next = $state<string | null>(null);
	let loading = $state(true);
	let error = $state('');
	let canManage = $state(false);
	async function load(after?: string) {
		loading = true;
		error = '';
		try {
			const result = await pengawalanRequest<{ items: PengawalanTopic[]; nextCursor: string | null }>(
				`/api/pengawalan/topics${after ? `?after=${encodeURIComponent(after)}` : ''}`
			);
			items = after ? [...items, ...result.items] : result.items;
			next = result.nextCursor;
		} catch (cause) { error = cause instanceof Error ? cause.message : 'Pengawalan belum dapat dimuat.'; }
		finally { loading = false; }
	}
	onMount(() => {
		void load();
		void pengawalanRequest<{ globalScope: boolean; permissions: string[] }>('/auth/me')
			.then((session) => { canManage = session.globalScope && session.permissions.includes('pengawalan.manage'); })
			.catch(() => { canManage = false; });
	});
</script>

<svelte:head><title>Pengawalan | DOMPIS</title></svelte:head>

<main class="pengawalan pg-stack">
	<header class="pg-head">
		<div><h1>Pengawalan</h1><p class="pg-muted">Pilih kegiatan untuk membuka dashboard pengawalan.</p></div>
		{#if canManage}<a class="pg-button pg-primary" href="/admin/pengawalan">Kelola topik</a>{/if}
	</header>
	{#if error}<p role="alert" class="pg-error">{error}</p><div><button class="pg-button" onclick={() => void load(next ?? undefined)}>Coba lagi</button></div>{/if}
	{#if loading && !items.length}<p role="status">Memuat kegiatan…</p>{/if}
	{#if !loading && !error && !items.length}<p class="pg-panel">Belum ada kegiatan yang diterbitkan untuk wilayah Anda.</p>{/if}
	{#each phases as phase (phase)}
		{@const group = items.filter((topic) => topic.phase === phase).sort((a, b) => phase === 'upcoming' ? a.startDate.localeCompare(b.startDate) : b.startDate.localeCompare(a.startDate))}
		{#if group.length}
			<section class="pg-stack" aria-labelledby={phase}>
				<h2 id={phase}>{phaseLabels[phase]}</h2>
				<div class="pg-grid">{#each group as topic (topic.id)}<TopicCard {topic} />{/each}</div>
			</section>
		{/if}
	{/each}
	{#if next && !error}<div><button class="pg-button" disabled={loading} onclick={() => void load(next ?? undefined)}>{loading ? 'Memuat…' : 'Muat kegiatan lainnya'}</button></div>{/if}
</main>
