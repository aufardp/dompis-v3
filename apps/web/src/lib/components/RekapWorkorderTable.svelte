<script lang="ts">
	import { createTable, functionalUpdate, getCoreRowModel, getExpandedRowModel } from '@tanstack/table-core';
	import type { ColumnDef, ExpandedState, TableState, Updater } from '@tanstack/table-core';

	type Lifecycle = 'open' | 'closed' | 'unknown';
	type Segment = 'b2b' | 'b2c' | 'netral' | 'unknown';
	type Bucket = 'kpi_customer' | 'kpi_proactive' | 'non_kpi_unspec' | 'non_technical' | 'sqm_update' | 'obsolete' | 'unknown' | 'gamas';
	type MatrixRow = {
		workzoneId: string; workzoneName: string;
		regionId: string; region: string; branchId: string; branch: string;
		serviceAreaId: string; serviceArea: string; bucket: string; lifecycle: string; kpiSeg: string; count: number;
	};
	type DetailRow = { workzoneId: string; bucket: string; lifecycle: string; kpiSeg: string; detailType: string; count: number };
	export type RekapCellSelection = {
		scopeLevel: RowKind; scopeId: string; scopeName: string; count: number;
		bucket?: Bucket; lifecycle?: Lifecycle; kpiSeg?: Segment; detailType?: string; label: string;
	};
	type Pair = Record<Lifecycle, number>;
	type HeaderCell = { id: string; label: string; colSpan: number; rowSpan: number };
	type BucketSegments = Record<Bucket, Record<Segment, Pair>>;
	type Metrics = { total: Pair; segments: Record<Segment, Pair>; buckets: Record<Bucket, Pair>; bucketSegments: BucketSegments; detailTypes: Record<string, Pair> };
	type RowKind = 'region' | 'branch' | 'service_area' | 'workzone';
	type TableRow = { id: string; kind: RowKind; label: string; metrics: Metrics; children: TableRow[]; scopeId?: string };
	type Props = { rows: MatrixRow[]; details: DetailRow[]; onCellClick: (selection: RekapCellSelection) => void };
	let { rows, details, onCellClick }: Props = $props();

	const lifecycleKeys: Lifecycle[] = ['open', 'closed', 'unknown'];
	const segments: Array<{ key: Segment; label: string }> = [
		{ key: 'b2b', label: 'B2B' }, { key: 'b2c', label: 'B2C' },
		{ key: 'netral', label: 'Netral' }, { key: 'unknown', label: 'Belum dipetakan' }
	];
	const buckets: Array<{ key: Bucket; label: string }> = [
		{ key: 'kpi_customer', label: 'Customer' }, { key: 'kpi_proactive', label: 'Proactive' },
		{ key: 'gamas', label: 'GAMAS' }, { key: 'non_kpi_unspec', label: 'Unspec' }, { key: 'non_technical', label: 'Non Technical' },
		{ key: 'sqm_update', label: 'SQM Update' }, { key: 'obsolete', label: 'Obsolete' }, { key: 'unknown', label: 'Belum dikenal' }
	];
	const lifeLabels: Record<Lifecycle, string> = { open: 'Open', closed: 'Close', unknown: 'Belum dikenal' };
	const bucketLabels = new Map(buckets.map((item) => [item.key, item.label]));
	function zeroPair(): Pair { return { open: 0, closed: 0, unknown: 0 }; }
	function emptyMetrics(): Metrics {
		return { total: zeroPair(), segments: { b2b: zeroPair(), b2c: zeroPair(), netral: zeroPair(), unknown: zeroPair() },
			buckets: { gamas: zeroPair(), kpi_customer: zeroPair(), kpi_proactive: zeroPair(), non_kpi_unspec: zeroPair(), non_technical: zeroPair(), sqm_update: zeroPair(), obsolete: zeroPair(), unknown: zeroPair() },
			bucketSegments: { gamas: { b2b: zeroPair(), b2c: zeroPair(), netral: zeroPair(), unknown: zeroPair() }, kpi_customer: { b2b: zeroPair(), b2c: zeroPair(), netral: zeroPair(), unknown: zeroPair() },
				kpi_proactive: { b2b: zeroPair(), b2c: zeroPair(), netral: zeroPair(), unknown: zeroPair() },
				non_kpi_unspec: { b2b: zeroPair(), b2c: zeroPair(), netral: zeroPair(), unknown: zeroPair() },
				non_technical: { b2b: zeroPair(), b2c: zeroPair(), netral: zeroPair(), unknown: zeroPair() },
				sqm_update: { b2b: zeroPair(), b2c: zeroPair(), netral: zeroPair(), unknown: zeroPair() },
				obsolete: { b2b: zeroPair(), b2c: zeroPair(), netral: zeroPair(), unknown: zeroPair() },
				unknown: { b2b: zeroPair(), b2c: zeroPair(), netral: zeroPair(), unknown: zeroPair() } }, detailTypes: {} };
	}
	function increment(metrics: Metrics, row: MatrixRow): void {
		const lifecycle: Lifecycle = lifecycleKeys.includes(row.lifecycle as Lifecycle) ? row.lifecycle as Lifecycle : 'unknown';
		const segment: Segment = segments.some((item) => item.key === row.kpiSeg) ? row.kpiSeg as Segment : 'unknown';
		const bucket: Bucket = buckets.some((item) => item.key === row.bucket) ? row.bucket as Bucket : 'unknown';
		metrics.total[lifecycle] += row.count;
		metrics.segments[segment][lifecycle] += row.count;
		metrics.buckets[bucket][lifecycle] += row.count;
		metrics.bucketSegments[bucket][segment][lifecycle] += row.count;
	}
	function emptyBucketSummary(): Record<Bucket, Pair & { total: number }> {
		return { gamas: { ...zeroPair(), total: 0 }, kpi_customer: { ...zeroPair(), total: 0 }, kpi_proactive: { ...zeroPair(), total: 0 },
			non_kpi_unspec: { ...zeroPair(), total: 0 }, non_technical: { ...zeroPair(), total: 0 },
			sqm_update: { ...zeroPair(), total: 0 }, obsolete: { ...zeroPair(), total: 0 }, unknown: { ...zeroPair(), total: 0 } };
	}
	function makeNode(id: string, kind: RowKind, label: string): TableRow {
		return { id, kind, label, metrics: emptyMetrics(), children: [] };
	}
	let activeBucket = $state<Bucket>('kpi_customer');
	let bucketSummary = $derived.by(() => {
		const summary = emptyBucketSummary();
		for (const row of rows) {
			const bucket: Bucket = buckets.some((item) => item.key === row.bucket) ? row.bucket as Bucket : 'unknown';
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
		const ancestors = new Map<string, TableRow[]>();
		for (const source of rows) {
			const sourceBucket: Bucket = buckets.some((item) => item.key === source.bucket) ? source.bucket as Bucket : 'unknown';
			if (sourceBucket !== activeBucket) continue;
			let region = regions.get(source.regionId);
			if (!region) { region = makeNode(`region:${source.regionId}`, 'region', source.region); region.scopeId = source.regionId; regions.set(source.regionId, region); }
			let branch = branches.get(source.branchId);
			if (!branch) { branch = makeNode(`branch:${source.branchId}`, 'branch', source.branch); branch.scopeId = source.branchId; branches.set(source.branchId, branch); region.children.push(branch); }
			const serviceKey = source.serviceAreaId;
			let serviceArea = serviceAreas.get(serviceKey);
			if (!serviceArea) {
				serviceArea = makeNode(`service:${serviceKey}`, 'service_area', source.serviceArea);
				serviceArea.scopeId = source.serviceAreaId;
				serviceAreas.set(serviceKey, serviceArea); branch.children.push(serviceArea);
			}
			let workzone = workzones.get(source.workzoneId);
			if (!workzone) {
				workzone = makeNode(`workzone:${source.workzoneId}`, 'workzone', source.workzoneName);
				workzone.scopeId = source.workzoneId;
				workzones.set(source.workzoneId, workzone); serviceArea.children.push(workzone);
				ancestors.set(source.workzoneId, [region, branch, serviceArea, workzone]);
			}
			increment(region.metrics, source); increment(branch.metrics, source); increment(serviceArea.metrics, source); increment(workzone.metrics, source);
		}
		for (const detail of details) {
			const lifecycle: Lifecycle = lifecycleKeys.includes(detail.lifecycle as Lifecycle) ? detail.lifecycle as Lifecycle : 'unknown';
			const segment: Segment = segments.some((item) => item.key === detail.kpiSeg) ? detail.kpiSeg as Segment : 'unknown';
			const bucket: Bucket = buckets.some((item) => item.key === detail.bucket) ? detail.bucket as Bucket : 'unknown';
			const key = `${bucket}|${segment}|${detail.detailType}`;
			for (const node of ancestors.get(detail.workzoneId) ?? []) {
				const pair = node.metrics.detailTypes[key] ?? (node.metrics.detailTypes[key] = zeroPair());
				pair[lifecycle] += detail.count;
			}
		}
		return [...regions.values()].sort((a, b) => a.label.localeCompare(b.label, 'id'));
	});
	let overallTotal = $derived(bucketSummary[activeBucket].total);

	const customerB2cTypes = ['DIAMOND', 'PLATINUM', 'GOLD', 'REGULER'];
	const customerB2bTypes = ['DATIN', 'NON DATIN', 'TSEL', 'TOP OLO'];
	function typeKeys(segment: Segment): string[] {
		const present = new Set(details.filter((item) => item.bucket === activeBucket && item.kpiSeg === segment).map((item) => item.detailType));
		if (activeBucket === 'kpi_customer' && segment === 'b2c') return [...customerB2cTypes, ...[...present].filter((key) => !customerB2cTypes.includes(key)).sort()];
		if (activeBucket === 'kpi_customer' && segment === 'b2b') return [...customerB2bTypes, ...[...present].filter((key) => !customerB2bTypes.includes(key)).sort()];
		if (activeBucket === 'non_kpi_unspec' && segment === 'b2c') return ['UNSPEC'];
		if (activeBucket === 'non_kpi_unspec' && segment === 'b2b') return ['UNSPEC B2B'];
		if (activeBucket === 'obsolete') return ['OBSOLETE'];
		return [...present].sort();
	}
	function detailColumn(segment: Segment, type: string, lifecycle: 'open' | 'closed'): ColumnDef<TableRow> {
		const typeKey = encodeURIComponent(type);
		return { id: `type:${segment}:${typeKey}:${lifecycle}`, header: lifecycle === 'open' ? 'Open' : 'Close',
			accessorFn: (row) => row.metrics.detailTypes[`${activeBucket}|${segment}|${type}`]?.[lifecycle] ?? 0 };
	}
	function detailGroup(segment: Segment): ColumnDef<TableRow> {
		return { id: `detail:${segment}`, header: segments.find((item) => item.key === segment)?.label ?? segment,
			columns: typeKeys(segment).map((type) => ({ id: `type-group:${segment}:${encodeURIComponent(type)}`, header: type,
				columns: (['open', 'closed'] as const).map((lifecycle) => detailColumn(segment, type, lifecycle)) })) };
	}
	function buildColumns(): ColumnDef<TableRow>[] {
		const lifeTotal = (lifecycle: Lifecycle, label: string): ColumnDef<TableRow> => ({ id: `total_${lifecycle}`, header: label, accessorFn: (row) => row.metrics.total[lifecycle] });
		const categoryGroups: ColumnDef<TableRow>[] = activeBucket === 'obsolete'
			? [{ id: 'obsolete_detail', header: 'OBSOLETE', columns: (['open', 'closed'] as const).map((lifecycle) => ({
				id: `type:unknown:OBSOLETE:${lifecycle}`, header: lifecycle === 'open' ? 'Open' : 'Close',
				accessorFn: (row: TableRow) => row.metrics.detailTypes[`obsolete|unknown|OBSOLETE`]?.[lifecycle] ??
					(['b2b', 'b2c', 'netral', 'unknown'] as Segment[]).reduce((sum, segment) => sum + (row.metrics.detailTypes[`obsolete|${segment}|OBSOLETE`]?.[lifecycle] ?? 0), 0)
			})) }]
			: (['b2c', 'b2b', 'netral', 'unknown'] as Segment[]).filter((segment) => segment === 'b2c' || segment === 'b2b' || typeKeys(segment).length > 0).map(detailGroup);
		return [
			{ id: 'hierarchy', accessorFn: (row) => row.label, header: 'Wilayah' },
			{ id: 'open_summary', header: 'Open', columns: ['b2b', 'b2c'].map((key) => ({ id: `summary_open_${key}`, header: key.toUpperCase(), accessorFn: (row: TableRow) => row.metrics.segments[key as 'b2b' | 'b2c'].open })) },
			{ id: 'close_summary', header: 'Close', columns: ['b2b', 'b2c'].map((key) => ({ id: `summary_close_${key}`, header: key.toUpperCase(), accessorFn: (row: TableRow) => row.metrics.segments[key as 'b2b' | 'b2c'].closed })) },
			{ id: 'total', header: 'Total', columns: [lifeTotal('open', 'Total Open'), lifeTotal('closed', 'Total Close'), { id: 'total_all', header: 'Total WO', accessorFn: (row) => row.metrics.total.open + row.metrics.total.closed + row.metrics.total.unknown }] },
			{ id: 'ticket_type_breakdown', header: 'Jenis Tiket', columns: categoryGroups }
		];
	}
	function headerChildren(column: ColumnDef<TableRow>): ColumnDef<TableRow>[] {
		return 'columns' in column && Array.isArray(column.columns) ? column.columns : [];
	}
	function headerLeafCount(column: ColumnDef<TableRow>): number {
		const children = headerChildren(column);
		return children.length ? children.reduce((total, child) => total + headerLeafCount(child), 0) : 1;
	}
	function headerDepth(column: ColumnDef<TableRow>): number {
		const children = headerChildren(column);
		return children.length ? 1 + Math.max(...children.map(headerDepth)) : 1;
	}
	function buildHeaderRows(): HeaderCell[][] {
		const depth = Math.max(...columns.map(headerDepth));
		const rows: HeaderCell[][] = Array.from({ length: depth }, () => []);
		function add(column: ColumnDef<TableRow>, level: number): void {
			const children = headerChildren(column);
			const label = typeof column.header === 'string' ? column.header : column.id ?? '';
			rows[level].push({ id: column.id ?? label, label, colSpan: headerLeafCount(column), rowSpan: children?.length ? 1 : depth - level });
			for (const child of children ?? []) add(child, level + 1);
		}
		for (const column of columns) add(column, 0);
		return rows;
	}
	let columns = $derived.by(buildColumns);
	const tableDefaults = createTable<TableRow>({
		data: [], columns: buildColumns(),
		getCoreRowModel: getCoreRowModel(), getExpandedRowModel: getExpandedRowModel(),
		getSubRows: (row) => row.children,
		getRowId: (row) => row.id,
		renderFallbackValue: null,
		initialState: { expanded: true, columnPinning: { left: [], right: [] } },
		state: {} as TableState,
		onStateChange: () => undefined
	});
	let tableState = $state<TableState>({ ...tableDefaults.initialState });
	let table = $derived.by(() => createTable<TableRow>({
		data: tree, columns,
		getCoreRowModel: getCoreRowModel(), getExpandedRowModel: getExpandedRowModel(),
		getSubRows: (row) => row.children,
		getRowId: (row) => row.id,
		renderFallbackValue: null,
		initialState: tableDefaults.initialState,
		state: tableState,
		onStateChange: (updater: Updater<TableState>) => {
			tableState = functionalUpdate(updater, tableState);
		}
	}));
	let headerRows = $derived.by(buildHeaderRows);
	let visibleRows = $derived.by(() => table.getRowModel().rows);

	function valueFor(row: TableRow, columnId: string): number {
		if (columnId.startsWith('type:')) {
			const [, segment, type, lifecycle] = columnId.split(':');
			return row.metrics.detailTypes[`${activeBucket}|${segment}|${decodeURIComponent(type)}`]?.[lifecycle as 'open' | 'closed'] ?? 0;
		}
		const parts = columnId.split('_');
		if (parts[0] === 'summary') return row.metrics.segments[parts[2] as Segment][parts[1] === 'open' ? 'open' : 'closed'];
		if (parts[0] === 'detail') return row.metrics.bucketSegments[activeBucket][parts[1] as Segment][parts[2] as Lifecycle];
		return row.metrics.total[parts[1] as Lifecycle];
	}
	function selectionFor(row: TableRow, columnId: string, count: number): RekapCellSelection | null {
		if (!row.scopeId || count <= 0) return null;
		const scope = { scopeLevel: row.kind, scopeId: row.scopeId, scopeName: row.label, count };
		if (columnId === 'total_all') return { ...scope, bucket: activeBucket, label: `${bucketLabels.get(activeBucket)} · Semua status` };
		if (columnId.startsWith('type:')) {
			const [, segment, encodedType, lifecycle] = columnId.split(':');
			const detailType = decodeURIComponent(encodedType);
			const selectedLifecycle: Lifecycle = lifecycle === 'open' ? 'open' : 'closed';
			const kpiSeg = activeBucket === 'obsolete' ? undefined : segment as Segment;
			return { ...scope, bucket: activeBucket, lifecycle: selectedLifecycle,
				...(kpiSeg ? { kpiSeg } : {}), detailType,
				label: `${bucketLabels.get(activeBucket)} · ${detailType} · ${lifeLabels[selectedLifecycle]}` };
		}
		const parts = columnId.split('_');
		const rawLifecycle = parts[0] === 'summary' ? parts[1] : parts[0] === 'detail' ? parts[2] : parts[1];
		const selectedLifecycle: Lifecycle = rawLifecycle === 'open' ? 'open' : rawLifecycle === 'unknown' ? 'unknown' : 'closed';
		if (parts[0] === 'summary') {
			const kpiSeg = parts[2] as Segment;
			return { ...scope, bucket: activeBucket, kpiSeg, lifecycle: selectedLifecycle, label: `${bucketLabels.get(activeBucket)} · ${segments.find((item) => item.key === kpiSeg)?.label} · ${lifeLabels[selectedLifecycle]}` };
		}
		if (parts[0] === 'detail') {
			const kpiSeg = parts[1] as Segment;
			return { ...scope, bucket: activeBucket, kpiSeg, lifecycle: selectedLifecycle, label: `${bucketLabels.get(activeBucket)} · ${segments.find((item) => item.key === kpiSeg)?.label} · ${lifeLabels[selectedLifecycle]}` };
		}
		return { ...scope, bucket: activeBucket, lifecycle: selectedLifecycle, label: `${bucketLabels.get(activeBucket)} · ${lifeLabels[selectedLifecycle]}` };
	}
	function number(value: number): string { return value.toLocaleString('id-ID'); }
</script>

<div class="table-card">
	<div class="table-toolbar">
		<div><p class="eyebrow">Matriks workorder</p><strong>Ringkasan tiket</strong></div>
		<div class="table-badges">
			<span>{bucketLabels.get(activeBucket)}</span>
			<span>{number(overallTotal)} WO</span></div>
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
		<colgroup>
			{#each table.getVisibleLeafColumns() as column (column.id)}
				<col class:hierarchy-column={column.id === 'hierarchy'} />
			{/each}
		</colgroup>
		<thead>
			{#each headerRows as headers}
				<tr>
					{#each headers as header (header.id)}
						<th colspan={header.colSpan} rowspan={header.rowSpan} class:hierarchy-header={header.id === 'hierarchy'} class:total-header={header.id === 'total' || header.id.startsWith('total_')} class:open-header={header.id === 'open_summary'} class:close-header={header.id === 'close_summary'}>
							{header.label}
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
							{@const value = cell.getValue<number>() ?? valueFor(row.original, cell.column.id)}
							{@const selection = selectionFor(row.original, cell.column.id, value)}
			<td class:open-count={cell.column.id.endsWith('_open') || cell.column.id.startsWith('summary_open_') || cell.column.id.endsWith(':open')} class:close-count={cell.column.id.includes('_close') || cell.column.id.startsWith('summary_close_') || cell.column.id.endsWith(':closed')} class:unknown-count={cell.column.id.endsWith('_unknown')}>
								{#if selection && value > 0}<button class="count-button" aria-label={`Buka ${number(value)} tiket: ${selection.label} · ${row.original.label}`} onclick={() => onCellClick(selection)}>{number(value)}</button>{:else}{number(value)}{/if}
							</td>
						{/if}
					{/each}
				</tr>
			{:else}
				<tr><td class="empty" colspan={table.getVisibleLeafColumns().length}>Tidak ada workorder pada bucket {bucketLabels.get(activeBucket)}.</td></tr>
			{/each}
		</tbody>
	</table>
	</div>
</div>

<style>
	.table-card { overflow: hidden; border: 1px solid var(--line); border-radius: var(--radius-surface-compact); background: var(--surface); }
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
	table { width: max-content; min-width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 0; text-align: center; font-size: 11px; white-space: nowrap; }
	col { width: 84px; }
	col.hierarchy-column { width: 260px; }
	thead { position: sticky; top: 0; z-index: 5; }
	th { border-right: 1px solid color-mix(in srgb, var(--line) 65%, transparent); border-bottom: 1px solid var(--line); padding: 7px 4px; background: var(--raised); color: var(--muted); font-size: clamp(9px, .65vw, 10px); font-weight: 700; line-height: 1.2; letter-spacing: .04em; text-align: center; text-transform: uppercase; vertical-align: middle; white-space: normal; overflow-wrap: anywhere; }
	th.hierarchy-header { position: sticky; left: 0; z-index: 8; min-width: 245px; text-align: center; }
	th.total-header { background: var(--surface-soft); color: var(--text); }
	th.open-header { background: color-mix(in srgb, var(--lifecycle-open) 10%, var(--raised)); color: var(--lifecycle-open); }
	th.close-header { background: color-mix(in srgb, var(--lifecycle-close) 10%, var(--raised)); color: var(--lifecycle-close); }
	td { border-right: 1px solid color-mix(in srgb, var(--line) 45%, transparent); border-bottom: 1px solid var(--line); padding: 6px 5px; background: var(--surface); color: var(--text); font-variant-numeric: tabular-nums; }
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
	.open-count { color: var(--lifecycle-open); }
	.close-count { color: var(--lifecycle-close); }
	.unknown-count { color: var(--muted); }
	.count-button { border: 0; border-radius: 4px; padding: 4px 6px; background: transparent; color: inherit; font: inherit; font-weight: 700; cursor: pointer; }
	.count-button:hover { background: var(--surface-soft); text-decoration: underline; }
	.empty { padding: 25px; color: var(--muted); text-align: center; }
	@media (max-width: 640px) { .table-scroll { max-height: 65vh; } .table-toolbar { align-items: flex-start; flex-direction: column; } .table-badges { justify-content: flex-start; } .bucket-picker { grid-template-columns: repeat(2, minmax(0, 1fr)); } col { width: 76px; } col.hierarchy-column { width: 190px; } th { padding: 6px 3px; font-size: 9px; letter-spacing: .02em; } th.hierarchy-header, td.hierarchy-cell { min-width: 175px; } }
</style>
