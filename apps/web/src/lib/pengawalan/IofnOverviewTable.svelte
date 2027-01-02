<script lang="ts">
	import { emptyWhfSegment, iofnCatalog, iofnGroups, summarizeIofnPi3, whfSegments,
		type IofnGroup, type IofnTarget, type IofnTrend, type WhfSegment } from '@dompis/contracts';
	import { iofnAchPercent, iofnPercent, iofnStatusLabels, iofnTargetLabel, type IofnGroupUnit } from './iofn-client';

	type Region = IofnGroupUnit & { href?: string };
	let { rows, targets, regionLabel, onDetail, table = $bindable() }: {
		rows: readonly Region[];
		targets: readonly IofnTarget[];
		regionLabel: string;
		onDetail: (id: string, pi: number, segment?: WhfSegment) => void;
		table?: HTMLTableElement;
	} = $props();

	const groups = (Object.keys(iofnGroups) as IofnGroup[]).map((id) => ({
		id, indicators: iofnCatalog.filter(({ group }) => group === id)
	}));
	const trendLabels: Record<IofnTrend, { icon: string; label: string }> = {
		up: { icon: '↑', label: 'Real naik dari akhir hari kemarin' },
		down: { icon: '↓', label: 'Real turun dari akhir hari kemarin' },
		same: { icon: '=', label: 'Real sama dengan akhir hari kemarin' }
	};
	const columnsPerRegion = 3;
	const subcolumnWidth = 64;
	const measuresByRegion = $derived(new Map(rows.map((region) =>
		[region.id, new Map(region.indicators.map((measure) => [measure.pi, measure]))])));
	const activeSegments = $derived(new Set(rows.flatMap(({ indicators }) =>
		indicators.flatMap(({ segments }) => segments?.map(({ segment }) => segment) ?? []))));

	function cellsFor(pi: number): readonly (WhfSegment | null)[] {
		if (pi === 3) return [null];
		const segments = (Object.keys(whfSegments) as WhfSegment[])
			.filter((segment) => whfSegments[segment].pi === pi && activeSegments.has(segment));
		return segments.length ? segments : [null];
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard access to the horizontally scrolling table.) -->
<div class="overview-scroll" role="region" aria-label="Ringkasan 24 indikator IOFN per wilayah" tabindex="0"
	style:--subcolumn-width={`${subcolumnWidth}px`} style:--region-columns-width={`${rows.length * columnsPerRegion * subcolumnWidth}px`}>
	<table class="overview-table" bind:this={table}>
		<colgroup><col class="number-width" /></colgroup>
		<colgroup><col class="pi-width" /></colgroup>
		{#each rows as region (region.id)}
			<colgroup><col class="subcolumn" span={columnsPerRegion} /></colgroup>
		{/each}
		<thead>
			<tr>
				<th class="indicator-number" scope="col" rowspan="2">No.</th>
				<th class="indicator" scope="col" rowspan="2">Performance Indicator</th>
				{#each rows as region (region.id)}
					<th class="region-heading region-start" scope="colgroup" colspan={columnsPerRegion}
						title={region.scopeLabel}>
						{#if region.href}<a href={region.href} class="iofn-link" data-sveltekit-reset="false">{region.name}</a>
						{:else}{region.name}{/if}
						{#if region.scopeLabel}<small>{region.scopeLabel}</small>{/if}
					</th>
				{/each}
			</tr>
			<tr>
				{#each rows as region (region.id)}
					<th scope="col" class="region-start">Real</th>
					<th scope="col" class="subcolumn-start">Ach</th>
					<th scope="col" class="subcolumn-start" title="Perubahan Real dibanding akhir hari kemarin (WIB)">Tren</th>
				{/each}
			</tr>
		</thead>
		{#if rows.length}
			{#each groups as group (group.id)}
				<tbody data-group={group.id}>
					<tr class="group-heading">
						<th class="indicator group-label" scope="rowgroup" colspan="2">{group.id} · {iofnGroups[group.id]}</th>
						{#each rows as region (region.id)}
							<td class="region-start"></td><td class="subcolumn-start"></td><td class="subcolumn-start"></td>
						{/each}
					</tr>
					{#each group.indicators as indicator (indicator.pi)}
						{@const target = targets[indicator.pi - 1]}
						{#each cellsFor(indicator.pi) as segment, index (segment ?? 'all')}
							<tr class:segment-row={index > 0}>
								<td class="indicator-number">{index === 0 ? indicator.pi : ''}</td>
								<th class="indicator" scope="row">
									{#if index === 0}
										{indicator.label}
										<small>Target {iofnTargetLabel(target)}</small>
									{/if}
									{#if segment}<small class="segment-label">{whfSegments[segment].label}</small>{/if}
								</th>
								{#each rows as region (region.id)}
									{@const measure = measuresByRegion.get(region.id)?.get(indicator.pi)}
									{@const entry = segment ? measure?.segments?.find((item) => item.segment === segment) : undefined}
									{@const empty = segment !== null && emptyWhfSegment(measure, segment)}
									{@const result = segment ? entry : summarizeIofnPi3(measure, target?.lower ?? indicator.lower)}
									{@const resultStatus = empty ? 'achieved' : result?.status ?? measure?.status ?? 'unavailable'}
									{@const real = empty ? 100 : result?.real ?? null}
									{@const ach = iofnAchPercent(real, target)}
									{@const trend = region.trends?.[segment ? `${indicator.pi}:${segment}` : String(indicator.pi)]}
									{@const movement = trend ? trendLabels[trend] : null}
									{@const context = `PI ${indicator.pi}, ${region.name}${segment ? ', ' + whfSegments[segment].label : ''}`}
									<td class="region-start" class:below-target={resultStatus === 'below_target'}>
										<button class="metric-cell real" type="button" aria-haspopup="dialog"
											aria-label={`${context}, Real ${iofnPercent(real)}, ${iofnStatusLabels[resultStatus]}. Buka rincian`}
											onclick={() => onDetail(region.id, indicator.pi, entry?.segment)}>{iofnPercent(real)}</button>
									</td>
									<td class="subcolumn-start" class:below-target={resultStatus === 'below_target'}>
										<button class="metric-cell" type="button" aria-haspopup="dialog"
											aria-label={`${context}, Ach ${ach}. Buka rincian`}
											onclick={() => onDetail(region.id, indicator.pi, entry?.segment)}>{ach}</button>
									</td>
									<td class="trend subcolumn-start" data-trend={trend} title={movement?.label ?? 'Pembanding Real belum tersedia'}>
										<span role="img" aria-label={movement?.label ?? 'Pembanding Real belum tersedia'}>{movement?.icon ?? '—'}</span>
									</td>
								{/each}
							</tr>
						{/each}
					{/each}
				</tbody>
			{/each}
		{:else}
			<tbody><tr><td colspan="2">Tidak ada {regionLabel} dalam cakupan ini.</td></tr></tbody>
		{/if}
	</table>
</div>

<style>
	.overview-scroll { --number-width: 34px; --pi-width: 196px;
		--table-width: calc(var(--number-width) + var(--pi-width) + var(--region-columns-width));
		box-sizing: border-box; width: min(100%, calc(var(--table-width) + 2px)); min-width: 0;
		overflow-x: auto; border: 1px solid var(--line); border-radius: var(--radius-surface); }
	.overview-table { width: var(--table-width);
		table-layout: fixed; border-collapse: separate; border-spacing: 0; font-size: .8125rem; }
	.number-width { width: var(--number-width); }
	.pi-width { width: var(--pi-width); }
	.subcolumn { width: var(--subcolumn-width); }
	th, td { border-bottom: 1px solid var(--line); vertical-align: middle; }
	.overview-table thead th { padding: 4px 5px; text-align: center; background: var(--raised); }
	.overview-table .indicator-number { position: sticky; inset-inline-start: 0; z-index: 1;
		background: var(--raised); border-inline-end: 1px solid var(--line); }
	.overview-table .indicator { position: sticky; inset-inline-start: var(--number-width); z-index: 1; background: var(--raised); text-align: left;
		border-inline-end: 1px solid var(--line); padding: 4px 6px; overflow-wrap: anywhere; }
	.overview-table .group-label { inset-inline-start: 0; }
	.indicator small, .region-heading small { display: block; font-size: .72rem; color: var(--muted); font-weight: 450; }
	.region-heading { overflow-wrap: anywhere; }
	.region-start { border-inline-start: 2px solid var(--line); }
	.subcolumn-start { border-inline-start: 1px solid var(--line); }
	.group-heading :is(th, td) { background: color-mix(in srgb, var(--group-color) 11%, var(--raised)); border-top: 2px solid var(--group-color); }
	.segment-row .indicator { padding-block: 2px; }
	.indicator .segment-label { font-weight: 650; }
	.overview-table td { padding: 0; text-align: center; font-size: .75rem; font-variant-numeric: tabular-nums; }
	td.below-target { background: color-mix(in srgb, var(--danger-text) 9%, var(--raised)); }
	.metric-cell { display: grid; place-items: center; width: 100%; min-height: 32px; padding: 2px; border: 0;
		background: transparent; color: inherit; font: inherit; line-height: 1.2; white-space: nowrap; cursor: pointer; }
	.metric-cell.real { font-weight: 650; }
	.metric-cell:is(:hover, :focus-visible) { box-shadow: inset 0 0 0 1px var(--primary); }
	.trend { font-weight: 650; color: var(--muted); }
	.trend[data-trend="up"] { color: var(--success-text); }
	.trend[data-trend="down"] { color: var(--danger-text); }
	[data-group="WHF"] { --group-color: #367ea5; }
	[data-group="ENT"] { --group-color: #23836b; }
	[data-group="WHM"] { --group-color: #7261b4; }
	[data-group="ONM"] { --group-color: #b28128; }
	@media (max-width: 540px) {
		.overview-scroll { --pi-width: 132px; }
	}
</style>
