<script lang="ts">
	import { createTable, functionalUpdate, getCoreRowModel, getExpandedRowModel } from '@tanstack/table-core';
	import type { ColumnDef, ExpandedState, TableState, Updater } from '@tanstack/table-core';

	type Lifecycle = 'open' | 'closed' | 'unknown';
	type Segment = 'b2b' | 'b2c' | 'netral' | 'unknown';
	type Bucket = 'kpi_customer' | 'kpi_proactive' | 'non_kpi_unspec' | 'non_technical' | 'sqm_update' | 'obsolete' | 'unknown';
	type MatrixRow = {
		workzoneId: string; workzoneName: string;
		regionId: string; region: string; branchId: string; branch: string;
		serviceAreaId: string; serviceArea: string; bucket: string; lifecycle: string; kpiSeg: string; count: number;
	};
	export type RekapCellSelection = {
		workzoneId: string; workzoneName: string; bucket?: Bucket; lifecycle?: Lifecycle; kpiSeg?: Segment; label: string;
	};
	type Pair = Record<Lifecycle, number>;
	type BucketSummary = Record<Bucket, Pair & { total: number }>;
	type Metrics = { total: Pair; segments: Record<Segment, Pair>; buckets: Record<Bucket, Pair> };
	type RowKind = 'region' | 'branch' | 'service_area' | 'workzone';
	type TableRow = { id: string; kind: RowKind; label: string; metrics: Metrics; children: TableRow[]; workzoneId?: string; workzoneName?: string };
	type Props = { rows: MatrixRow[]; onCellClick: (selection: RekapCellSelection) => void };
	let { rows, onCellClick }: Props = $props();

	const lifecycleKeys: Lifecycle[] = ['open', 'closed', 'unknown'];
	const segments: Array<{ key: Segment; label: string }> = [
		{ key: 'b2b', label: 'B2B' }, { key: 'b2c', label: 'B2C' },
		{ key: 'netral', label: 'Netral' }, { key: 'unknown', label: 'Belum dipetakan' }
	];
	const buckets: Array<{ key: Bucket; label: string }> = [
		{ key: 'kpi_customer', label: 'Customer' }, { key: 'kpi_proactive', label: 'Proactive' },
		{ key: 'non_kpi_unspec', label: 'Unspec' }, { key: 'non_technical', label: 'Non Technical' },
		{ key: 'sqm_update', label: 'SQM Update' }, { key: 'obsolete', label: 'Obsolete' }, { key: 'unknown', label: 'Belum dikenal' }
	];
	const lifeLabels: Record<Lifecycle, string> = { open: 'Open', closed: 'Close', unknown: 'Belum dikenal' };
	const bucketLabels = new Map(buckets.map((item) => [item.key, item.label]));
	function zeroPair(): Pair { return { open: 0, closed: 0, unknown: 0 }; }
	function emptyMetrics(): Metrics {
		return { total: zeroPair(), segments: { b2b: zeroPair(), b2c: zeroPair(), netral: zeroPair(), unknown: zeroPair() },
			buckets: { kpi_customer: zeroPair(), kpi_proactive: zeroPair(), non_kpi_unspec: zeroPair(), non_technical: zeroPair(), sqm_update: zeroPair(), obsolete: zeroPair(), unknown: zeroPair() } };
	}
	function emptyBucketSummary(): BucketSummary {
		return {
			kpi_customer: { ...zeroPair(), total: 0 }, kpi_proactive: { ...zeroPair(), total: 0 },
			non_kpi_unspec: { ...zeroPair(), total: 0 }, non_technical: { ...zeroPair(), total: 0 },
			sqm_update: { ...zeroPair(), total: 0 }, obsolete: { ...zeroPair(), total: 0 }, unknown: { ...zeroPair(), total: 0 }
		};
	}
	function increment(metrics: Metrics, row: MatrixRow): void {
		const lifecycle: Lifecycle = lifecycleKeys.includes(row.lifecycle as Lifecycle) ? row.lifecycle as Lifecycle : 'unknown';
		const segment: Segment = segments.some((item) => item.key === row.kpiSeg) ? row.kpiSeg as Segment : 'unknown';
		const bucket: Bucket = buckets.some((item) => item.key === row.bucket) ? row.bucket as Bucket : 'unknown';
		metrics.total[lifecycle] += row.count;
		metrics.segments[segment][lifecycle] += row.count;
		metrics.buckets[bucket][lifecycle] += row.count;
	}
	function makeNode(id: string, kind: RowKind, label: string): TableRow {
		return { id, kind, label, metrics: emptyMetrics(), children: [] };
	}
	let activeBucket = $state<Bucket>('kpi_customer');
	let bucketSummary = $derived.by(() => {
		const summary = emptyBucketSummary();
		for (const row of rows) {
			const bucket = buckets.some((item) => item.key === row.bucket) ? row.bucket as Bucket : 'unknown';
			const lifecycle: Lifecycle = lifecycleKeys.includes(row.lifecycle as Lifecycle) ? row.lifecycle as Lifecycle : 'unknown';
			summary[bucket][lifecycle] += row.count;
			summary[bucket].total += row.count;
		}
		return summary;
	});
	let tree = $derived.by(() => {
		const regions = new Map<string, TableRow>();
		const branches = new Map<string, TableRow>();
		const serviceAreas = new Map<string, TableRow>();
		const workzones = new Map<string, TableRow>();
		for (const source of rows) {
			const sourceBucket: Bucket = buckets.some((item) => item.key === source.bucket) ? source.bucket as Bucket : 'unknown';
			if (sourceBucket !== activeBucket) continue;
			let region = regions.get(source.regionId);
			if (!region) { region = makeNode(`region:${source.regionId}`, 'region', source.region); regions.set(source.regionId, region); }
			let branch = branches.get(source.branchId);
			if (!branch) { branch = makeNode(`branch:${source.branchId}`, 'branch', source.branch); branches.set(source.branchId, branch); region.children.push(branch); }
			const serviceKey = source.serviceAreaId;
			let serviceArea = serviceAreas.get(serviceKey);
			if (!serviceArea) {
				serviceArea = makeNode(`service:${serviceKey}`, 'service_area', source.serviceArea);
				serviceAreas.set(serviceKey, serviceArea); branch.children.push(serviceArea);
			}
			let workzone = workzones.get(source.workzoneId);
			if (!workzone) {
				workzone = makeNode(`workzone:${source.workzoneId}`, 'workzone', source.workzoneName);
				workzone.workzoneId = source.workzoneId; workzone.workzoneName = source.workzoneName;
				workzones.set(source.workzoneId, workzone); serviceArea.children.push(workzone);
			}
			increment(region.metrics, source); increment(branch.metrics, source); increment(serviceArea.metrics, source); increment(workzone.metrics, source);
		}
		return [...regions.values()].sort((a, b) => a.label.localeCompare(b.label, 'id'));
	});

	const columns: ColumnDef<TableRow>[] = [
		{ id: 'hierarchy', accessorFn: (row) => row.label, header: 'Region / Branch / Service Area / Workzone' },
		{ id: 'open_summary', header: 'Open', columns: segments.map(({ key, label }) => ({
			id: `summary_open_${key}`, header: label, accessorFn: (row: TableRow) => row.metrics.segments[key].open
		})) },
		{ id: 'close_summary', header: 'Close', columns: segments.map(({ key, label }) => ({
			id: `summary_close_${key}`, header: label, accessorFn: (row: TableRow) => row.metrics.segments[key].closed
		})) },
		{ id: 'total', header: 'Total', columns: [
			{ id: 'total_open', header: 'Open', accessorFn: (row: TableRow) => row.metrics.total.open },
			{ id: 'total_closed', header: 'Close', accessorFn: (row: TableRow) => row.metrics.total.closed },
			{ id: 'total_unknown', header: 'Belum dikenal', accessorFn: (row: TableRow) => row.metrics.total.unknown },
			{ id: 'total_all', header: 'Total WO', accessorFn: (row: TableRow) => row.metrics.total.open + row.metrics.total.closed + row.metrics.total.unknown }
		] }
	];
	let expanded = $state<ExpandedState>(true);
	const table = createTable<TableRow>({
		data: [], columns,
		getCoreRowModel: getCoreRowModel(), getExpandedRowModel: getExpandedRowModel(),
		getSubRows: (row) => row.children,
		getRowId: (row) => row.id,
		renderFallbackValue: null,
		state: { expanded: true, columnPinning: { left: [], right: [] } },
		onStateChange: (updater: Updater<TableState>) => {
			const next = functionalUpdate(updater, table.getState());
			expanded = next.expanded;
		}
	});
	$effect(() => {
		const currentTree = tree;
		const currentExpanded = expanded;
		table.setOptions((previous) => ({ ...previous, data: currentTree, state: { ...previous.state, expanded: currentExpanded } }));
	});
	let visibleRows = $derived.by(() => {
		void expanded;
		void tree;
		return table.getRowModel().rows;
	});

	function valueFor(row: TableRow, columnId: string): number {
		const parts = columnId.split('_');
		if (parts[0] === 'summary') return row.metrics.segments[parts[2] as Segment][parts[1] === 'open' ? 'open' : 'closed'];
		if (columnId === 'total_all') return row.metrics.total.open + row.metrics.total.closed + row.metrics.total.unknown;
		if (columnId === 'total_unknown') return row.metrics.total.unknown;
		return row.metrics.total[parts.at(-1) === 'open' ? 'open' : 'closed'];
	}
	function selectionFor(row: TableRow, columnId: string): RekapCellSelection | null {
		if (row.kind !== 'workzone' || !row.workzoneId || !row.workzoneName) return null;
		const parts = columnId.split('_');
		const rawLifecycle = parts[0] === 'summary' ? parts[1] : parts.at(-1);
		const selectedLifecycle: Lifecycle | undefined = rawLifecycle === 'open' ? 'open' : rawLifecycle === 'close' || rawLifecycle === 'closed' ? 'closed' : rawLifecycle === 'unknown' || columnId === 'total_unknown' ? 'unknown' : undefined;
		const bucket = activeBucket;
		if (parts[0] === 'summary') {
			const kpiSeg = parts[2] as Segment;
			return { workzoneId: row.workzoneId, workzoneName: row.workzoneName, bucket, kpiSeg, lifecycle: selectedLifecycle, label: `${bucketLabels.get(bucket)} · ${segments.find((item) => item.key === kpiSeg)?.label} · ${selectedLifecycle ? lifeLabels[selectedLifecycle] : 'Semua status'}` };
		}
		if (columnId === 'total_all') return { workzoneId: row.workzoneId, workzoneName: row.workzoneName, bucket, label: bucketLabels.get(bucket) ?? 'Semua tiket' };
		return { workzoneId: row.workzoneId, workzoneName: row.workzoneName, bucket, lifecycle: selectedLifecycle, label: `${bucketLabels.get(bucket)} · ${selectedLifecycle ? lifeLabels[selectedLifecycle] : 'Semua tiket'}` };
	}
	function number(value: number): string { return value.toLocaleString('id-ID'); }
</script>

<div class="table-card">
	<div class="table-toolbar">
		<div><p class="eyebrow">Tabel bucket</p><strong>{bucketLabels.get(activeBucket)}</strong></div>
		<div class="table-badges"><span>Region → Branch → Service Area → Workzone</span><span>Open vs Close</span><span>{number(bucketSummary[activeBucket].total)} WO</span></div>
	</div>
	<div class="bucket-picker" role="group" aria-label="Pilih bucket tiket">
		{#each buckets as item (item.key)}
			{@const summary = bucketSummary[item.key]}
			<button type="button" aria-pressed={activeBucket === item.key} class:active={activeBucket === item.key} onclick={() => activeBucket = item.key}>
				<span class="bucket-name">{item.label}</span>
				<strong>{number(summary.total)}</strong>
				<span class="bucket-counts"><span>{number(summary.open)} Open</span><span>{number(summary.closed)} Close</span>{#if summary.unknown > 0}<span>{number(summary.unknown)} Tidak dikenal</span>{/if}</span>
			</button>
		{/each}
	</div>
	<div class="table-scroll" aria-label="Rekap workorder per region, branch, service area, dan workzone">
	<table>
		<thead>
			{#each table.getHeaderGroups() as group}
				<tr>
					{#each group.headers as header}
						<th colspan={header.colSpan} rowspan={header.rowSpan} class:hierarchy-header={header.column.id === 'hierarchy'} class:total-header={header.column.id === 'total' || header.column.id === 'total_all'} class:open-header={header.column.id === 'open_summary'} class:close-header={header.column.id === 'close_summary'}>
							{#if !header.isPlaceholder}{header.column.columnDef.header as string}{/if}
						</th>
					{/each}
				</tr>
			{/each}
		</thead>
		<tbody>
			{#each visibleRows as row (row.id)}
				<tr class:region-row={row.original.kind === 'region'} class:branch-row={row.original.kind === 'branch'} class:service-row={row.original.kind === 'service_area'} class:workzone-row={row.original.kind === 'workzone'}>
					{#each row.getVisibleCells() as cell (cell.id)}
						{#if cell.column.id === 'hierarchy'}
							<td class="hierarchy-cell" style={`--depth:${row.depth}`}>
								{#if row.getCanExpand()}<button class="expand" aria-label={`${row.getIsExpanded() ? 'Tutup' : 'Buka'} ${row.original.label}`} onclick={row.getToggleExpandedHandler()}>{row.getIsExpanded() ? '−' : '+'}</button>{:else}<span class="leaf-mark">↳</span>{/if}
								<span class="row-label">{row.original.label}</span>
							</td>
						{:else}
							{@const value = valueFor(row.original, cell.column.id)}
							{@const selection = selectionFor(row.original, cell.column.id)}
							<td class:open-count={cell.column.id.endsWith('_open') || cell.column.id.startsWith('summary_open_')} class:close-count={cell.column.id.includes('_close') || cell.column.id.startsWith('summary_close_')} class:unknown-count={cell.column.id.endsWith('_unknown')}>
								{#if selection && value > 0}<button class="count-button" aria-label={`Buka ${number(value)} tiket: ${selection.label} · ${row.original.label}`} onclick={() => onCellClick(selection)}>{number(value)}</button>{:else}{number(value)}{/if}
							</td>
						{/if}
					{/each}
				</tr>
			{:else}
				<tr><td class="empty" colspan={table.getVisibleLeafColumns().length}>Tidak ada tiket pada bucket {bucketLabels.get(activeBucket)}.</td></tr>
			{/each}
		</tbody>
	</table>
	</div>
</div>

<style>
	.table-card { overflow: hidden; border: 1px solid var(--line); border-radius: 5px; background: var(--surface); }
	.table-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 12px; border-bottom: 1px solid var(--line); background: var(--raised); }
	.table-toolbar strong { color: var(--text); font-size: 13px; }
	.eyebrow { margin: 0 0 3px; color: var(--muted); font-size: 9px; font-weight: 750; letter-spacing: .16em; text-transform: uppercase; }
	.table-badges { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
	.table-badges span { padding: 4px 8px; border: 1px solid var(--line); border-radius: 3px; background: var(--surface); color: var(--muted); font-size: 10px; font-weight: 650; }
	.bucket-picker { display: grid; grid-template-columns: repeat(auto-fit, minmax(145px, 1fr)); gap: 6px; padding: 9px; border-bottom: 1px solid var(--line); background: var(--surface); }
	.bucket-picker button { display: grid; gap: 5px; min-height: 70px; padding: 8px 10px; border: 1px solid var(--line); border-radius: 4px; background: var(--surface); color: var(--text); text-align: left; cursor: pointer; }
	.bucket-picker button:hover { border-color: var(--primary); }
	.bucket-picker button.active { border-color: var(--primary); background: color-mix(in srgb, var(--primary) 7%, var(--surface)); }
	.bucket-name { color: var(--muted); font-size: 10px; font-weight: 700; }
	.bucket-picker strong { color: var(--text); font-size: 17px; line-height: 1; }
	.bucket-counts { display: flex; flex-wrap: wrap; gap: 7px; color: var(--muted); font-size: 9px; }
	.table-scroll { width: 100%; max-height: min(70vh, 780px); overflow: auto; }
	table { width: max-content; min-width: 100%; border-collapse: separate; border-spacing: 0; text-align: center; font-size: 11px; white-space: nowrap; }
	thead { position: sticky; top: 0; z-index: 5; }
	th { border-right: 1px solid color-mix(in srgb, var(--line) 65%, transparent); border-bottom: 1px solid var(--line); padding: 8px 7px; background: var(--raised); color: var(--muted); font-size: 9px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; }
	th:first-child { min-width: 245px; text-align: left; }
	th.hierarchy-header { position: sticky; left: 0; z-index: 8; }
	th.total-header { background: var(--surface-soft); color: var(--text); }
	th.open-header { background: color-mix(in srgb, #c94a53 9%, var(--raised)); color: #c94a53; }
	th.close-header { background: color-mix(in srgb, #25836d 9%, var(--raised)); color: #25836d; }
	td { border-right: 1px solid color-mix(in srgb, var(--line) 45%, transparent); border-bottom: 1px solid var(--line); padding: 6px 7px; background: var(--surface); color: var(--text); font-variant-numeric: tabular-nums; }
	td.hierarchy-cell { position: sticky; left: 0; z-index: 2; min-width: 190px; max-width: 300px; text-align: left; border-right-color: var(--line); }
	.hierarchy-cell { padding-left: calc(9px + var(--depth) * 22px); }
	.region-row td { background: color-mix(in srgb, var(--raised) 75%, var(--surface)); font-weight: 700; }
	.branch-row td { background: color-mix(in srgb, var(--surface-soft) 60%, var(--surface)); font-weight: 650; }
	.service-row td { background: color-mix(in srgb, var(--surface-soft) 38%, var(--surface)); }
	.region-row td.hierarchy-cell { background: var(--surface-soft); }
	.branch-row td.hierarchy-cell { background: color-mix(in srgb, var(--surface-soft) 78%, var(--surface)); }
	.service-row td.hierarchy-cell { background: color-mix(in srgb, var(--surface-soft) 45%, var(--surface)); }
	.workzone-row td.hierarchy-cell { color: var(--muted); }
	.row-label { overflow: hidden; text-overflow: ellipsis; }
	.expand { width: 23px; height: 23px; flex: 0 0 23px; border: 1px solid var(--line); border-radius: 4px; background: transparent; color: var(--text); font: inherit; cursor: pointer; }
	.hierarchy-cell { display: flex; align-items: center; gap: 8px; }
	.leaf-mark { width: 23px; flex: 0 0 23px; text-align: center; color: var(--primary); }
	.open-count { color: #c94a53; }
	.close-count { color: #25836d; }
	.unknown-count { color: var(--muted); }
	.count-button { border: 0; border-radius: 4px; padding: 4px 6px; background: transparent; color: inherit; font: inherit; font-weight: 700; cursor: pointer; }
	.count-button:hover { background: var(--surface-soft); text-decoration: underline; }
	.empty { padding: 25px; color: var(--muted); text-align: center; }
	@media (max-width: 640px) { .table-scroll { max-height: 65vh; } .table-toolbar { align-items: flex-start; flex-direction: column; } .table-badges { justify-content: flex-start; } .bucket-picker { grid-template-columns: repeat(2, minmax(0, 1fr)); } th:first-child, td.hierarchy-cell { min-width: 175px; } }
</style>
