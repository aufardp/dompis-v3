<script lang="ts">
	import { iofnCatalog, iofnGroups, whfSegments, type IofnGroup, type IofnTarget } from '@dompis/contracts';
	import { iofnAchPercent, iofnPercent, iofnStatusLabels, iofnTargetLabel, type IofnGroupUnit } from './iofn-client';

	type Row = IofnGroupUnit & { href?: string };
	let { rows, targets, regionLabel, onDetail, table = $bindable() }: {
		rows: readonly Row[];
		targets: readonly IofnTarget[];
		regionLabel: string;
		onDetail: (id: string, pi: number) => void;
		table?: HTMLTableElement;
	} = $props();

	const groups = (Object.keys(iofnGroups) as IofnGroup[]).map((id) => ({
		id,
		indicators: iofnCatalog.filter(({ group }) => group === id)
	}));
</script>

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
							{@const segments = status === 'by_segment' ? measure?.segments : undefined}
							{@const below = status === 'below_target' || measure?.segments?.some((segment) => segment.status === 'below_target')}
							<td data-group={group.id} class:group-start={index === 0} class:below-target={below}>
								<button class="metric-cell" type="button" aria-haspopup="dialog"
									aria-label={`PI ${indicator.pi}, ${row.name}, ${segments?.length
										? segments.map((item) => `${whfSegments[item.segment].label}, Real ${iofnPercent(item.real)}, Ach ${iofnAchPercent(item.real, target)}`).join('. ')
										: `Real ${iofnPercent(real)}, Ach ${iofnAchPercent(real, target)}, ${iofnStatusLabels[status]}`}. Buka rincian`}
									onclick={() => onDetail(row.id, indicator.pi)}>
									{#if segments?.length}
										{#each segments as item (item.segment)}
											<span class="segment-result">
												<span class="segment-label">{whfSegments[item.segment].label}</span>
												<strong>{iofnPercent(item.real)}</strong>
												<small>Ach {iofnAchPercent(item.real, target)}</small>
											</span>
										{/each}
									{:else}
										<strong>{iofnPercent(real)}</strong>
										<small>Ach {iofnAchPercent(real, target)}</small>
									{/if}
								</button>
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
	.overview-table { min-width: 3040px; width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 0; }
	.region-width { width: 160px; }
	.pi-width { width: 120px; }
	th, td { padding: 7px 8px; vertical-align: top; border-bottom: 1px solid var(--line); overflow-wrap: anywhere; }
	thead th { text-align: center; background: color-mix(in srgb, var(--group-color, var(--primary)) 10%, var(--raised)); }
	thead th span, small { display: block; }
	thead th small, td small, .region small { font-size: .72rem; color: var(--muted); }
	thead th small { margin-top: 4px; }
	.group-heading { text-align: left; border-top: 3px solid var(--group-color); }
	.group-start { border-inline-start: 2px solid color-mix(in srgb, var(--group-color) 55%, var(--line)); }
	.pi { font-size: .72rem; margin-bottom: 3px; }
	.region { position: sticky; left: 0; z-index: 1; background: var(--raised); text-align: left; border-inline-end: 1px solid var(--line); }
	td { padding: 0; text-align: center; font-variant-numeric: tabular-nums; }
	td.below-target { background: color-mix(in srgb, var(--danger-text) 9%, var(--raised)); }
	.metric-cell { width: 100%; min-height: 48px; padding: 5px; border: 0; background: transparent; color: inherit; font: inherit; cursor: pointer; }
	.metric-cell:is(:hover, :focus-visible) { box-shadow: inset 0 0 0 1px var(--primary); }
	.metric-cell small { line-height: 1.3; }
	.segment-result { display: block; padding: 2px 0; }
	.segment-result + .segment-result { border-top: 1px solid var(--line); }
	.segment-label { font-size: .7rem; color: var(--muted); margin-inline-end: 2px; }
	[data-group="WHF"] { --group-color: #367ea5; }
	[data-group="ENT"] { --group-color: #23836b; }
	[data-group="WHM"] { --group-color: #7261b4; }
	[data-group="ONM"] { --group-color: #b28128; }
</style>
