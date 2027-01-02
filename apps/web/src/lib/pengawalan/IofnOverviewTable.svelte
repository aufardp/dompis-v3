<script lang="ts">
	import { iofnCatalog, iofnGroups, whfSegments, type IofnGroup, type IofnTarget, type WhfSegment } from '@dompis/contracts';
	import { iofnAchPercent, iofnPercent, iofnStatusLabels, iofnTargetLabel, type IofnGroupUnit } from './iofn-client';
	import IofnCount from './IofnCount.svelte';

	type Row = IofnGroupUnit & { href?: string };
	let { rows, targets, regionLabel, onDetail, table = $bindable() }: {
		rows: readonly Row[];
		targets: readonly IofnTarget[];
		regionLabel: string;
		onDetail: (id: string, pi: number, result?: 'comply' | 'not_comply', segment?: WhfSegment) => void;
		table?: HTMLTableElement;
	} = $props();

	const groups = (Object.keys(iofnGroups) as IofnGroup[]).map((id) => ({
		id,
		indicators: iofnCatalog.filter(({ group }) => group === id)
	}));
</script>

{#snippet counts(row: Row, pi: number, label: string, values: { comply?: number; notComply?: number }, segment?: WhfSegment)}
	<small>
		<IofnCount count={values.comply} result="comply" context={`${row.name}, ${label}`}
			open={() => onDetail(row.id, pi, 'comply', segment)} /> Comply ·
		<IofnCount count={values.notComply} result="not_comply" context={`${row.name}, ${label}`}
			open={() => onDetail(row.id, pi, 'not_comply', segment)} /> Not Comply
	</small>
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard access to the horizontally scrolling table.) -->
<div class="overview-scroll" role="region" aria-label="Ringkasan 24 indikator IOFN" tabindex="0">
	<table class="overview-table" bind:this={table}>
		<colgroup><col class="region-width" /></colgroup>
		{#each groups as group (group.id)}
			<colgroup><col span={group.indicators.length} class="pi-width" /></colgroup>
		{/each}
		<thead>
			<tr>
				<th class="region" scope="col" rowspan="2">{regionLabel}</th>
				{#each groups as group (group.id)}
					<th scope="colgroup" class="group-heading group-start" data-group={group.id} colspan={group.indicators.length}>
						{group.id} · {iofnGroups[group.id]}
					</th>
				{/each}
			</tr>
			<tr>
				{#each groups as group (group.id)}
					{#each group.indicators as indicator, index (indicator.pi)}
						<th scope="col" data-group={group.id} class:group-start={index === 0}>
							<span class="pi">PI {indicator.pi}</span>
							<span>{indicator.label}</span>
							<small>Target {iofnTargetLabel(targets[indicator.pi - 1])}</small>
						</th>
					{/each}
				{/each}
			</tr>
		</thead>
		<tbody>
			{#each rows as row (row.id)}
				<tr>
					<th class="region" scope="row">
						{#if row.href}<a href={row.href} class="iofn-link" data-sveltekit-reset="false">{row.name}</a>{:else}{row.name}{/if}
						{#if row.scopeLabel}<small>{row.scopeLabel}</small>{/if}
					</th>
					{#each groups as group (group.id)}
						{#each group.indicators as indicator, index (indicator.pi)}
							{@const measure = row.indicators.find(({ pi }) => pi === indicator.pi)}
							{@const status = measure?.status ?? 'unavailable'}
							{@const real = measure?.real ?? null}
							{@const target = targets[indicator.pi - 1]}
							<td data-group={group.id} class:group-start={index === 0} class:below-target={status === 'below_target'}>
								{#if measure?.segments?.length}
									{#each measure.segments as segment (segment.segment)}
										<div class="segment">
											<strong>{whfSegments[segment.segment].label} · {iofnPercent(segment.real)}</strong>
											<small class="iofn-status" data-state={segment.status}>
												{segment.real === null ? iofnStatusLabels[segment.status] : `Ach ${iofnAchPercent(segment.real, target)}`}
											</small>
											{@render counts(row, indicator.pi, whfSegments[segment.segment].label, segment, segment.segment)}
										</div>
									{/each}
								{:else}
									<strong>{iofnPercent(real)}</strong>
									{#if real !== null}<small>Ach {iofnAchPercent(real, target)}</small>{/if}
									<small class="iofn-status" data-state={status}>{iofnStatusLabels[status]}</small>
									{#if measure?.comply !== undefined}{@render counts(row, indicator.pi, indicator.label, measure)}{/if}
								{/if}
								{#if indicator.metric && measure?.comply !== undefined}
									<button class="detail-link" type="button" aria-label={`Rincian ${indicator.label}, ${row.name}`}
										onclick={() => onDetail(row.id, indicator.pi)}>Rincian</button>
								{/if}
							</td>
						{/each}
					{/each}
				</tr>
			{:else}
				<tr><td colspan="25">Tidak ada wilayah dalam cakupan ini.</td></tr>
			{/each}
		</tbody>
	</table>
</div>

<style>
	.overview-scroll { max-width: 100%; overflow-x: auto; border: 1px solid var(--line); border-radius: var(--radius-surface); }
	.overview-table { min-width: 3280px; width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 0; }
	.region-width { width: 160px; }
	.pi-width { width: 130px; }
	th, td { padding: 7px 8px; vertical-align: top; border-bottom: 1px solid var(--line); overflow-wrap: anywhere; }
	thead th { text-align: center; background: color-mix(in srgb, var(--group-color, var(--primary)) 10%, var(--raised)); }
	thead th span, small { display: block; }
	thead th small, td small, .region small { font-size: .72rem; color: var(--muted); }
	thead th small { margin-top: 4px; }
	.group-heading { text-align: left; border-top: 3px solid var(--group-color); }
	.group-start { border-inline-start: 2px solid color-mix(in srgb, var(--group-color) 55%, var(--line)); }
	.pi { font-size: .72rem; margin-bottom: 3px; }
	.region { position: sticky; left: 0; z-index: 1; background: var(--raised); text-align: left; border-inline-end: 1px solid var(--line); }
	td { text-align: center; font-variant-numeric: tabular-nums; }
	td.below-target { background: color-mix(in srgb, var(--danger-text) 9%, var(--raised)); }
	.iofn-status { white-space: normal; }
	.segment + .segment { margin-top: 5px; padding-top: 5px; border-top: 1px solid var(--line); }
	.detail-link { border: 0; background: none; color: var(--text); padding: 3px 0 0; font: inherit; font-size: .72rem; text-decoration: underline; cursor: pointer; }
	[data-group="WHF"] { --group-color: #367ea5; }
	[data-group="ENT"] { --group-color: #23836b; }
	[data-group="WHM"] { --group-color: #7261b4; }
	[data-group="ONM"] { --group-color: #b28128; }
</style>
