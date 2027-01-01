<script lang="ts">
	import { page } from '$app/state';
	import { cnopIndicators } from '@dompis/contracts';
	import { pengawalanRequest } from '#lib/pengawalan/client.js';
	import '#lib/pengawalan/pengawalan.css';

	type AreaRow = { regionId: string; region: string; branchId: string; branch: string };
	type Dashboard = {
		topic: { title: string; areaName: string; startDate: string; endDate: string };
		month: string; currentMonth: string; hierarchy: AreaRow[];
		indicators: Array<(typeof cnopIndicators)[number] & { status: 'unavailable' }>;
	};
	let data = $state<Dashboard | null>(null);
	let month = $state('');
	let indicator = $state<(typeof cnopIndicators)[number]['id']>('low');
	let region = $state('');
	let branch = $state('');
	let loading = $state(true);
	let error = $state('');
	let requestNumber = 0;
	let selected = $derived(data?.indicators.find((item) => item.id === indicator));
	let regions = $derived(Array.from(new Map(data?.hierarchy.map((row) => [row.regionId, row.region]))));
	let branches = $derived(data?.hierarchy.filter((row) => (!region || row.regionId === region)) ?? []);
	let visible = $derived(branches.filter((row) => !branch || row.branchId === branch));

	async function load(slug: string, requested?: string) {
		const sequence = ++requestNumber;
		loading = true;
		error = '';
		try {
			const result = await pengawalanRequest<Dashboard>(
				`/api/pengawalan/topics/${encodeURIComponent(slug)}/cnop${requested ? `?month=${encodeURIComponent(requested)}` : ''}`
			);
			if (sequence !== requestNumber) return;
			data = result;
			month = result.month;
			if (!result.hierarchy.some((row) => row.regionId === region)) region = '';
			if (!result.hierarchy.some((row) => row.branchId === branch)) branch = '';
		} catch (cause) {
			if (sequence !== requestNumber) return;
			if (data) month = data.month;
			error = cause instanceof Error ? cause.message : 'Dashboard belum dapat dimuat.';
		} finally {
			if (sequence === requestNumber) loading = false;
		}
	}
	$effect(() => {
		const slug = page.params.slug;
		data = null;
		if (slug) void load(slug);
	});
</script>

<svelte:head><title>KPI CNOP 3.0 | DOMPIS</title></svelte:head>

<main class="pengawalan pg-stack">
	<div><a href="/pengawalan/event">Kembali ke Event</a></div>
	<header><h1>KPI CNOP 3.0</h1>{#if data}<p class="pg-muted">{data.topic.title} · {data.topic.areaName}</p>{/if}</header>
	{#if error}<p role="alert" class="pg-error">{error}</p><div><button class="pg-button" onclick={() => void load(page.params.slug ?? '', month || undefined)}>Coba lagi</button></div>{/if}
	{#if loading}<p role="status">Memuat dashboard…</p>{/if}
	{#if data}
		<div class="pg-panel filters">
			<label>Bulan laporan (WIB)
				<input type="month" bind:value={month} min={data.topic.startDate.slice(0, 7)} max={data.topic.endDate.slice(0, 7)}
					onchange={() => { if (month) void load(page.params.slug ?? '', month); }} />
			</label>
			<label>Region <select bind:value={region} onchange={() => branch = ''}><option value="">Semua region</option>{#each regions as [id, name] (id)}<option value={id}>{name}</option>{/each}</select></label>
			<label>Branch <select bind:value={branch}><option value="">Semua branch</option>{#each branches as row (row.branchId)}<option value={row.branchId}>{row.branch}</option>{/each}</select></label>
			<label>Indikator <select bind:value={indicator}>{#each data.indicators as item (item.id)}<option value={item.id}>{item.name}</option>{/each}</select></label>
		</div>
		<section class="pg-panel pg-stack" aria-labelledby="cnop-indicator">
			<header class="pg-head"><h2 id="cnop-indicator">{selected?.name}</h2>{#if selected}<span class="pg-muted">Target acuan {selected.target.toLocaleString('id-ID')}%</span>{/if}</header>
			<p class="pg-muted">Data KPI belum tersedia. Aturan hitung dan sumber pengukuran sedang disiapkan.</p>
			<!-- svelte-ignore a11y_no_noninteractive_tabindex (Allow keyboard scrolling of the wide table.) -->
			<div class="pg-scroll" tabindex="0" role="region" aria-label="Tabel KPI per wilayah">
				<table>
					<thead><tr><th scope="col">Wilayah</th><th scope="col">Memenuhi</th><th scope="col">Tidak memenuhi</th><th scope="col">Real</th><th scope="col">Ach</th></tr></thead>
					<tbody>
						<tr class="total"><th scope="row">Total wilayah terpilih</th><td>—</td><td>—</td><td>—</td><td>—</td></tr>
						{#each visible as row (row.branchId)}
							<tr><th scope="row">{row.branch}<small>{row.region}</small></th><td>—</td><td>—</td><td>—</td><td>—</td></tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>
	{/if}
</main>

<style>
	.filters { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(165px, 100%), 1fr)); gap: 12px; }
	table { min-width: 530px; }
	th:first-child { position: sticky; left: 0; background: var(--surface); }
	th small { display: block; font-weight: 400; color: var(--muted, var(--text)); }
	.total { font-weight: 700; }
</style>
