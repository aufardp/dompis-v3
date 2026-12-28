import { nossaIncidentCsvFocusDurations } from '@dompis/contracts';

export const incidentFocusDurations = [15, 30, 60, 120] as const;
export type IncidentFocusDuration = typeof incidentFocusDurations[number];

export function normalizeIncidentFocusDuration(value: unknown, csv = false): number | null {
	if (typeof value !== 'number' || !Number.isSafeInteger(value)) return null;
	const durations = csv ? nossaIncidentCsvFocusDurations : incidentFocusDurations;
	return durations.find((duration) => duration === value) ?? null;
}

export function incidentFocusIsActive(until: Date | null | undefined, asOf: Date): boolean {
	return until instanceof Date && Number.isFinite(until.getTime()) && until.getTime() > asOf.getTime();
}
