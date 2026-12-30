<script lang="ts">
	import { onMount } from 'svelte';
	import SemestaChart from '#lib/components/SemestaChart.svelte';
	import type { EChartsOption } from 'echarts';

	type HourCount = { hour: number; count: number };
	let host: HTMLElement;
	let rows = $state<HourCount[] | null>(null);
	let error = $state(false);
	let loading = $state(false);

	async function load(): Promise<void> {
		if (loading) return;
		loading = true;
		error = false;
		try {
			const response = await fetch('/reports/rekap-workorder/hourly-close', { credentials: 'same-origin', cache: 'no-store' });
			if (!response.ok) throw new Error('hourly_close_request_failed');
			const result = await response.json() as { hourlyClosed: HourCount[] };
			rows = result.hourlyClosed;
		} catch {
			error = true;
		} finally {
			loading = false;
		}
	}

	const option = $derived.by((): EChartsOption => {
		const counts = new Map((rows ?? []).map((row) => [row.hour, row.count]));
		const hours = Array.from({ length: 24 }, (_, hour) => hour);
		return {
			aria: { enabled: true },
			tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
			grid: { left: 44, right: 18, top: 14, bottom: 32, outerBoundsMode: 'same', outerBoundsContain: 'axisLabel' },
			xAxis: { type: 'category', data: hours.map((hour) => `${String(hour).padStart(2, '0')}:00`), axisLabel: { color: 'var(--muted)', interval: 2 } },
			yAxis: { type: 'value', minInterval: 1, axisLabel: { color: 'var(--muted)' }, splitLine: { lineStyle: { color: 'var(--line)' } } },
			series: [{ name: 'Tiket ditutup', type: 'bar', data: hours.map((hour) => counts.get(hour) ?? 0), barMaxWidth: 24,
				itemStyle: { color: '#4776d0', borderRadius: [4, 4, 0, 0] },
				label: { show: true, position: 'top', color: 'var(--muted)', fontSize: 10, formatter: (params: { value: unknown }) => Number(params.value) > 0 ? Number(params.value).toLocaleString('id-ID') : '' }
			}]
		};
	});

	onMount(() => {
		const observer = new IntersectionObserver((entries) => {
			if (entries.some((entry) => entry.isIntersecting)) {
				observer.disconnect();
				void load();
			}
		}, { rootMargin: '180px' });
		observer.observe(host);
		return () => observer.disconnect();
	});
</script>

<section class="panel" bind:this={host} aria-labelledby="hourly-close-title">
	<h2 id="hourly-close-title">Closing tiket per jam (WIB)</h2>
	{#if loading && !rows}<p class="state">Memuat grafik saat bagian ini dibuka…</p>
	{:else if error}<div class="error-state" role="alert"><span>Grafik belum dapat dimuat.</span><button class="retry" onclick={() => void load()}>Coba lagi</button></div>
	{:else if rows}<SemestaChart option={option} height={300} label="Jumlah tiket yang selesai per jam berdasarkan waktu penyelesaian WIB" />
	{:else}<p class="state">Grafik akan dimuat saat bagian ini dibuka.</p>{/if}
</section>

<style>
	.panel { border: 1px solid var(--line); border-radius: var(--radius-surface); background: var(--surface); padding: 17px 19px; margin-bottom: 12px; overflow: hidden; }
	.panel h2 { margin: 0 0 14px; color: var(--text); font-size: 15px; letter-spacing: -.015em; }
	.state { color: var(--muted); font-size: 12px; }
	.error-state { display: flex; align-items: center; gap: 12px; color: var(--muted); font-size: 12px; }
	.retry { border: 1px solid var(--line); border-radius: 5px; padding: 5px 9px; color: var(--text); font: inherit; cursor: pointer; }
</style>
