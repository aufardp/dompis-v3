<script lang="ts">
	import './kpi-table.css';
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
					<tr><th class="unit" scope="row">{#if row.href}<a class="unit-link" href={row.href} title={row.scopeLabel} data-sveltekit-reset="false">{row.name}</a>{:else}{row.name}{/if}</th>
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
	.summary [data-metric="low"] { --metric-color: #23836b; }
	.summary [data-metric="minor"] { --metric-color: #b28128; }
	.summary [data-metric="major"] { --metric-color: #bb6537; }
	.summary [data-metric="critical"] { --metric-color: #b54862; }
	.summary [data-metric="premium"] { --metric-color: #5a6aba; }
	.summary .forecast { display: block; margin-top: 2px; font-size: 10px; color: var(--muted); }
	.summary .below-target .forecast { color: inherit; }
	.summary .count { max-width: 100%; padding: 2px 0; overflow-wrap: anywhere; }
	.count { color: inherit; background: transparent; border: 0; padding: 3px; text-decoration: underline dotted; text-underline-offset: 4px; cursor: pointer; }
</style>
