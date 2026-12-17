export const nossaWorkzoneRuleVersion = 'nossa-workzone-direct-v1';
export const unmappedNossaWorkzoneFlag = 'unmapped_workzone';

export function normalizeNossaWorkzoneCode(value: unknown): string {
	return typeof value === 'string' ? value.replace(/^ +| +$/g, '').replace(/[a-z]/g, letter => letter.toUpperCase()) : '';
}

/** Use only fixed SQL column references here. Values must be bound separately. */
export function normalizedNossaWorkzoneSql(column: 'w.code' | 't.source_workzone'): string {
	return `translate(btrim(${column}), 'abcdefghijklmnopqrstuvwxyz', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ')`;
}

export const nossaWorkzoneHierarchySql = `
	FROM public.workzones w
	JOIN public.service_areas sa ON sa.id = w.service_area_id
	JOIN public.branches b ON b.id = sa.branch_id
	JOIN public.regions r ON r.id = b.region_id
	JOIN public.areas a ON a.id = r.area_id`;

export const nossaWorkzoneHierarchyActiveSql = 'w.active AND sa.active AND b.active AND r.active AND a.active';
