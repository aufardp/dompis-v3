<script lang="ts">
	import { onMount } from 'svelte';
	import type { ECharts, EChartsOption } from 'echarts';

	let { option, height = 300, label, onSelect }: { option: EChartsOption; height?: number; label: string; onSelect?: (index: number) => void } = $props();
	let host: HTMLDivElement;
	let chart: ECharts | undefined;

	onMount(() => {
		let disposed = false;
		let resizeObserver: ResizeObserver | undefined;
		void Promise.all([
			import('echarts/core'), import('echarts/charts'), import('echarts/components'), import('echarts/renderers')
		]).then(([core, charts, components, renderers]) => {
			if (disposed) return;
			core.use([
				charts.BarChart, charts.LineChart,
				components.GridComponent, components.LegendComponent, components.TooltipComponent,
				components.AriaComponent, renderers.SVGRenderer
			]);
			chart = core.init(host, undefined, { renderer: 'svg' });
			chart.setOption(option);
			if (onSelect) chart.on('click', (params) => {
				if ('dataIndex' in params && typeof params.dataIndex === 'number') onSelect(params.dataIndex);
			});
			resizeObserver = new ResizeObserver(() => chart?.resize());
			resizeObserver.observe(host);
		});
		return () => {
			disposed = true;
			resizeObserver?.disconnect();
			chart?.dispose();
			chart = undefined;
		};
	});

	$effect(() => {
		if (chart) chart.setOption(option, true);
	});
</script>

<div bind:this={host} class="chart" class:selectable={onSelect !== undefined} style={`height:${height}px`} role="img" aria-label={label}></div>

<style>
	.chart { width: 100%; min-width: 0; }
	.chart.selectable { cursor: pointer; }
</style>
