<script lang="ts">
	import { mttrCnopMetrics, type MttrCnopMetric, type ttrRatesAtTarget } from '@dompis/contracts';

	type Counts = { comply: number; not_comply: number };
	type Row = { unitId: string; name: string; metrics: Partial<Record<MttrCnopMetric, Counts>>; href?: string; scopeLabel?: string };
	let { columns, rows, ratesFor, onCount, table = $bindable(), mobileMetric = $bindable() }: {
		columns: readonly MttrCnopMetric[];
		rows: readonly Row[];
		ratesFor: (comply: number, notComply: number, metric: MttrCnopMetric) => ReturnType<typeof ttrRatesAtTarget>;
		onCount: (unitId: string, metric: MttrCnopMetric, result: keyof Counts) => void;
		table?: HTMLTableElement;
		mobileMetric?: MttrCnopMetric;
	} = $props();
	const visibleMetric = $derived(mobileMetric && columns.includes(mobileMetric) ? mobileMetric : columns[0]);
	const emptyCounts = { comply: 0, not_comply: 0 };
	const counts = ['comply', 'not_comply'] as const;
	const resultNames = { comply: 'Comply', not_comply: 'Not Comply' };
	const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
</script>

<div class="pg-stack kpi-table">
	<label class="mobile-picker">Kelas TTR <select value={visibleMetric} onchange={(event) => {
		const selected = event.currentTarget.value;
		mobileMetric = columns.find((metric) => metric === selected);
	}}>{#each columns as metric}<option value={metric}>{mttrCnopMetrics[metric].label}</option>{/each}</select></label>
	<div class="summary" style:--metric-columns={columns.length * 4} role="region" aria-label="Tabel KPI TTR">
		<table bind:this={table}>
			<colgroup><col class="unit-column" /></colgroup>
			{#each columns as metric (metric)}
				<colgroup class:hidden-mobile={metric !== visibleMetric}><col span="4" class="metric-column" /></colgroup>
			{/each}
			<thead><tr><th rowspan="2" class="unit" scope="col">Wilayah</th>
				{#each columns as metric}<th class="metric-heading metric-start" data-metric={metric} class:hidden-mobile={metric !== visibleMetric} colspan="4" scope="colgroup">{mttrCnopMetrics[metric].label}</th>{/each}
			</tr><tr>
				{#each columns as metric}
					{#each ['Comply', 'Not Comply', 'Real', 'Ach (%)'] as label, index}
						<th class="metric-label" data-metric={metric} class:metric-start={index === 0} class:hidden-mobile={metric !== visibleMetric} scope="col">{label}</th>
					{/each}
				{/each}
			</tr></thead>
			<tbody>
				{#each rows as row (row.unitId)}
					<tr><th class="unit" scope="row">{#if row.href}<a class="unit-link" href={row.href} title={row.scopeLabel} data-sveltekit-noscroll>{row.name}</a>{:else}{row.name}{/if}</th>
						{#each columns as metric}
							{@const group = row.metrics[metric] ?? emptyCounts}
							{@const rates = ratesFor(group.comply, group.not_comply, metric)}
							{@const additionalComply = rates.additionalComply}
							{@const belowTarget = rates.target !== null && rates.real < rates.target}
							{#each counts as result}
								<td data-metric={metric} class:metric-start={result === 'comply'} class:hidden-mobile={metric !== visibleMetric}>
									{#if group[result]}<button class="count" onclick={() => onCount(row.unitId, metric, result)} aria-label={`${row.name}, ${mttrCnopMetrics[metric].label}, ${resultNames[result]}, ${group[result]} tiket`}>{number.format(group[result])}</button>
									{:else}0{/if}
								</td>
							{/each}
							<td class="rate" data-metric={metric} class:hidden-mobile={metric !== visibleMetric}><span>{number.format(rates.real)}%</span></td>
							<td class="rate" data-metric={metric} class:hidden-mobile={metric !== visibleMetric} class:below-target={belowTarget}
								title={belowTarget && additionalComply !== null ? `Perlu ${number.format(additionalComply)} tiket Comply tambahan` : undefined}>
								<span>{rates.ach === null ? '—' : `${number.format(Math.min(rates.ach, 100))}%`}</span>
								{#if rates.target !== null}
									<small class="forecast">{belowTarget ? additionalComply === null ? 'Belum tercapai' : `+${number.format(additionalComply)} Comply` : 'Tercapai'}</small>
								{/if}
							</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</div>

<style>
	.kpi-table { container: cnop-kpi / inline-size; min-width: 0; }
	.summary {
		--unit-width: 128px;
		min-width: 0;
		overflow-x: auto;
		border: 1px solid var(--line);
		border-radius: var(--radius-surface);
	}
	.summary table {
		width: 100%;
		min-width: 1040px;
		table-layout: fixed;
		font-size: 12px;
		line-height: 1.3;
		border-collapse: separate;
		border-spacing: 0;
	}
	.summary .unit-column { width: var(--unit-width); }
	.summary .metric-column { width: calc((100% - var(--unit-width)) / var(--metric-columns)); }
	.summary th, .summary td { overflow-wrap: anywhere; padding: 5px 4px; text-align: center; vertical-align: middle; }
	.summary .unit {
		text-align: left;
		padding-inline: 8px;
		white-space: normal;
		overflow-wrap: anywhere;
		position: sticky;
		inset-inline-start: 0;
		background: var(--surface);
		border-inline-end: 1px solid var(--line);
		z-index: 1;
	}
	.unit-link { color: inherit; text-decoration: none; }
	.unit-link:hover { text-decoration: underline; }
	.summary thead .unit { background: var(--raised); }
	.summary [data-metric="low"] { --metric-color: #23836b; }
	.summary [data-metric="minor"] { --metric-color: #b28128; }
	.summary [data-metric="major"] { --metric-color: #bb6537; }
	.summary [data-metric="critical"] { --metric-color: #b54862; }
	.summary [data-metric="premium"] { --metric-color: #5a6aba; }
	.summary [data-metric] {
		--metric-tint: 8%;
		background: color-mix(in srgb, var(--metric-color) var(--metric-tint), var(--surface));
		border-inline-start: 1px solid var(--line);
		font-variant-numeric: tabular-nums;
	}
	.summary thead [data-metric] {
		--metric-tint: 15%;
		text-align: center;
		white-space: normal;
		font-size: 11px;
	}
	.summary thead .metric-heading { --metric-tint: 27%; }
	.summary thead .metric-label { overflow-wrap: normal; padding-inline: 2px; }
	.summary .metric-start { border-inline-start: 2px solid color-mix(in srgb, var(--metric-color) 65%, var(--line)); }
	.summary tbody tr:hover [data-metric] { --metric-tint: 15%; }
	.summary tbody tr:hover .unit { background: var(--raised); }
	.summary tbody tr:last-child > * { border-block-end: 0; }
	.summary td.rate { padding-inline: 3px; font-size: 11px; }
	.summary td.below-target { background: color-mix(in srgb, var(--danger-text) 15%, var(--surface)); color: var(--danger-text); }
	.summary .forecast { display: block; margin-top: 2px; font-size: 10px; color: var(--muted); }
	.summary .below-target .forecast { color: inherit; }
	.summary .rate span { white-space: nowrap; }
	.summary .count { max-width: 100%; padding: 2px 0; overflow-wrap: anywhere; }
	.count { color: inherit; background: transparent; border: 0; padding: 3px; text-decoration: underline dotted; text-underline-offset: 4px; cursor: pointer; }
	.mobile-picker { display: none; }
	@container cnop-kpi (width < 1320px) {
		.summary [data-metric] { padding-inline: 3px; }
		.summary thead .metric-label { font-size: 10px; }
		.summary td.rate { padding-inline: 2px; font-size: 9.5px; }
	}
	@container cnop-kpi (1320px <= width < 1440px) {
		.summary td.rate { font-size: 10px; }
	}
	@media (max-width: 760px) {
		.mobile-picker { display: grid; max-width: 18rem; }
		.summary { --unit-width: min(128px, 32%); }
		.summary table { min-width: 0; }
		.summary .metric-column { width: calc((100% - var(--unit-width)) / 4); }
		.hidden-mobile { display: none; }
	}
</style>
