export interface LegacyWorkzoneMappingRow {
	readonly workzoneName: string;
	readonly workzoneId: string;
}

export class DuplicateLegacyWorkzoneNameError extends Error {
	constructor() {
		super('duplicate_legacy_workzone_name');
	}
}

export function normalizeLegacyWorkzoneName(workzoneName: string | null): string | null {
	const normalizedWorkzoneName = workzoneName?.trim().toUpperCase() ?? '';
	return normalizedWorkzoneName.length > 0 ? normalizedWorkzoneName : null;
}

/** Builds a direct, normalized-name lookup; it never resolves parents or fuzzy aliases. */
export function createLegacyWorkzoneIdByNormalizedName(
	workzoneRows: readonly LegacyWorkzoneMappingRow[]
): ReadonlyMap<string, string> {
	const workzoneIdsByNormalizedName = new Map<string, string>();

	for (const workzoneRow of workzoneRows) {
		const normalizedWorkzoneName = normalizeLegacyWorkzoneName(workzoneRow.workzoneName);
		if (normalizedWorkzoneName === null) throw new Error('legacy_workzone_name_blank');
		if (workzoneIdsByNormalizedName.has(normalizedWorkzoneName)) {
			throw new DuplicateLegacyWorkzoneNameError();
		}
		workzoneIdsByNormalizedName.set(normalizedWorkzoneName, workzoneRow.workzoneId);
	}

	return workzoneIdsByNormalizedName;
}
