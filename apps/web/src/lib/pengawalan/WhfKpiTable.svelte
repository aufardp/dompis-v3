<script lang="ts">
	import { emptyWhfSegment, iofnCatalog, iofnWhfViews, whfSegments, type IofnMeasure, type IofnTarget, type IofnWhfView, type WhfSegment } from '@dompis/contracts';
	import { iofnAchPercent, iofnPercent, iofnStatusLabels, iofnTargetLabel } from './iofn-client';
	import IofnCount from './IofnCount.svelte';
	import './kpi-table.css';

	type Row = { id: string; name: string; indicators: readonly IofnMeasure[]; href?: string; scopeLabel?: string };
	type Column = { id: string; pi: number; label: string; repeat?: boolean; segment?: WhfSegment; hours?: number };
	let { rows, summary, targets, view, pi, onCount, table = $bindable(), mobileMetric = $bindable() }: {
		rows: readonly Row[];
		summary: readonly IofnMeasure[];
		targets: readonly IofnTarget[];
		view: Exclude<IofnWhfView, 'availability'> | 'ent';
		pi?: number | undefined;
		onCount: (id: string, pi: number, result: 'comply' | 'not_comply', segment?: WhfSegment) => void;
		table?: HTMLTableElement;
		mobileMetric?: string;
	} = $props();

	const number = new Intl.NumberFormat('id-ID');
	const counts = (value: number | undefined) => value === undefined ? '—' : number.format(value);
	const ttrPis: readonly number[] = iofnWhfViews.ttr.pis;
	const measures = $derived([...summary, ...rows.flatMap(({ indicators }) => indicators)]);
	const activeSegments = $derived(new Set(measures.flatMap(({ segments }) => segments?.map(({ segment }) => segment) ?? [])));
	const ttrLimited = $derived(measures.some((entry) => ttrPis.includes(entry.pi) && entry.status === 'calculation_limited'));
	const ttrEmpty = $derived(ttrPis.every((pi) => summary.find((entry) => entry.pi === pi)?.segments?.length === 0));
	const columns = $derived.by<Column[]>(() => {
		if (view === 'ent') return iofnCatalog
			.filter((indicator) => indicator.group === 'ENT' && (pi === undefined || indicator.pi === pi))
			.map(({ pi, label }) => ({ id: `ent-${pi}`, pi, label, repeat: pi === 6 }));
		if (view === 'assurance') return [{ id: 'assurance', pi: 1, label: iofnWhfViews.assurance.label, repeat: true }];
		if (!activeSegments.size && ttrEmpty && !ttrLimited) return iofnCatalog
			.filter(({ pi }) => ttrPis.includes(pi))
			.map(({ pi, label }) => ({ id: `pi-${pi}`, pi, label }));
		const result: Column[] = [];
		for (const id of Object.keys(whfSegments) as WhfSegment[]) {
			const rule = whfSegments[id];
			if (activeSegments.has(id)) result.push({
				id, segment: id, pi: rule.pi, label: `TTR ${rule.label}`, hours: rule.hours
			});
		}
		return result;
	});
	const visibleMetric = $derived(columns.some(({ id }) => id === mobileMetric) ? mobileMetric : columns[0]?.id);
</script>

{#if !columns.length}
	{#if ttrLimited}
		<p class="pg-muted">Perhitungan dibatasi. Pilih wilayah yang lebih kecil atau muat ulang.</p>
	{:else}
		<p class="pg-muted">Hasil TTR belum tersedia untuk periode yang dipilih.</p>
	{/if}
{:else}
	<div class="pg-stack kpi-table whf-table">
		{#if columns.length > 1}
			<label class="mobile-picker">Indikator <select value={visibleMetric} onchange={(event) => {
				const selected = event.currentTarget.value;
				mobileMetric = columns.find(({ id }) => id === selected)?.id;
			}}>{#each columns as column (column.id)}<option value={column.id}>{column.label}</option>{/each}</select></label>
		{/if}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard access to the horizontally scrolling table.) -->
		<div class="summary" style:--metric-columns={columns.length * 4} style:--kpi-min-width={`${128 + columns.length * 218}px`}
			role="region" aria-label={view === 'ent' ? 'Tabel KPI ENT' : `Tabel ${iofnWhfViews[view].label} WHF`} tabindex="0">
			<table bind:this={table}>
				<colgroup><col class="unit-column" /></colgroup>
				{#each columns as column (column.id)}
					<colgroup class:hidden-mobile={column.id !== visibleMetric}><col span="4" class="metric-column" /></colgroup>
				{/each}
				<thead>
					<tr><th rowspan="2" class="unit" scope="col">Wilayah</th>
						{#each columns as column (column.id)}
							<th class="metric-heading metric-start" data-metric={column.id} class:hidden-mobile={column.id !== visibleMetric} colspan="4" scope="colgroup">
								{column.hours ? `${column.label} · ${column.hours} jam` : column.label}
								<small class="target">Target {iofnTargetLabel(targets[column.pi - 1])}</small>
							</th>
						{/each}
					</tr>
					<tr>
						{#each columns as column (column.id)}
							{#each (column.repeat ? ['GAUL', 'Closed', 'Real', 'Ach (%)'] : ['Comply', 'Not Comply', 'Real', 'Ach (%)']) as label, index (label)}
								<th class="metric-label" data-metric={column.id} class:metric-start={index === 0} class:hidden-mobile={column.id !== visibleMetric} scope="col">{label}</th>
							{/each}
						{/each}
					</tr>
				</thead>
				<tbody>
					{#each rows as row (row.id)}
						<tr><th class="unit" scope="row">{#if row.href}<a class="unit-link" href={row.href} title={row.scopeLabel} data-sveltekit-reset="false">{row.name}</a>{:else}{row.name}{/if}</th>
							{#each columns as column (column.id)}
								{@const measure = row.indicators.find((entry) => entry.pi === column.pi)}
								{@const repeat = column.repeat ? measure?.repeat : undefined}
								{@const segment = column.segment ? measure?.segments?.find((entry) => entry.segment === column.segment) : undefined}
								{@const result = view === 'ent' || column.repeat ? measure : segment}
								{@const empty = column.segment ? emptyWhfSegment(measure, column.segment) : measure?.segments?.length === 0}
								{@const real = empty ? 100 : result?.real ?? null}
								{@const resultStatus = empty ? 'achieved' : result?.status ??
									(measure?.status === 'calculation_limited' ? measure.status : undefined)}
								<td data-metric={column.id} class="metric-start" class:hidden-mobile={column.id !== visibleMetric}>
									{#if column.repeat}{counts(repeat?.gaulServices)}
									{:else}
										<IofnCount count={empty ? 0 : segment?.comply ?? (view === 'ent' ? measure?.comply : undefined)}
											result="comply" context={`${row.name}, ${column.label}`}
											open={() => onCount(row.id, column.pi, 'comply', column.segment)} />
									{/if}
									{#if repeat?.lapulServices}<small>{number.format(repeat.lapulServices)} LAPUL</small>{/if}
								</td>
								<td data-metric={column.id} class:hidden-mobile={column.id !== visibleMetric}>
									{#if column.repeat}{counts(repeat?.closedTickets)}
									{:else}
										<IofnCount count={empty ? 0 : segment?.notComply ?? (view === 'ent' ? measure?.notComply : undefined)}
											result="not_comply" context={`${row.name}, ${column.label}`}
											open={() => onCount(row.id, column.pi, 'not_comply', column.segment)} />
									{/if}
									{#if repeat?.missingServiceNo}<small>{number.format(repeat.missingServiceNo)} tanpa Service No</small>{/if}
									{#if repeat?.missingClosure}<small>{number.format(repeat.missingClosure)} tanpa bukti tutup</small>{/if}
								</td>
								<td data-metric={column.id} class="rate" class:hidden-mobile={column.id !== visibleMetric}><span>{iofnPercent(real)}</span></td>
								<td data-metric={column.id} class="status-cell" class:below-target={resultStatus === 'below_target'} class:hidden-mobile={column.id !== visibleMetric}>
									<span class="ach-value">{iofnAchPercent(real, targets[column.pi - 1])}</span>
									{#if resultStatus}<small class="iofn-status" data-state={resultStatus}>{iofnStatusLabels[resultStatus]}</small>{/if}
									{#if segment?.waiting}<small>{number.format(segment.waiting)} {resultStatus === 'waiting_assessment' ? 'tiket' : 'menunggu'}</small>{/if}
									{#if segment?.invalidDates}<small>{number.format(segment.invalidDates)} tanggal tidak valid</small>{/if}
								</td>
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</div>
{/if}

<style>
	[data-metric="assurance"] { --metric-color: #367ea5; }
	[data-metric="regular"], [data-metric="pi-3"] { --metric-color: #23836b; }
	[data-metric="silver"] { --metric-color: #687889; }
	[data-metric="gold"] { --metric-color: #b28128; }
	[data-metric="diamond"], [data-metric="pi-4"] { --metric-color: #5a6aba; }
	[data-metric="vvip"] { --metric-color: #b54862; }
	[data-metric="platinum"], [data-metric="pi-5"] { --metric-color: #bb6537; }
	[data-metric="ent-6"] { --metric-color: #367ea5; }
	[data-metric="ent-7"] { --metric-color: #23836b; }
	[data-metric="ent-8"] { --metric-color: #5a6aba; }
	[data-metric="ent-9"] { --metric-color: #b28128; }
	[data-metric="ent-10"] { --metric-color: #b54862; }
	[data-metric="ent-11"] { --metric-color: #bb6537; }
	.target { display: block; font-weight: 500; margin-top: 2px; }
	td small { display: block; font-size: 10px; color: var(--muted); margin-top: 2px; }
	.status-cell .iofn-status { white-space: normal; font-size: 10px; }
	.ach-value { white-space: nowrap; font-weight: 650; }
	@media (max-width: 420px) {
		.whf-table .summary table { min-width: 320px; }
	}
</style>
