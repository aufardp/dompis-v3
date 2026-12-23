export const incidentFocusDurations = [15, 30, 60, 120] as const;
export type IncidentFocusDuration = typeof incidentFocusDurations[number];

export function normalizeIncidentFocusDuration(value: unknown): IncidentFocusDuration | null {
	if (typeof value !== 'number' || !Number.isSafeInteger(value)) return null;
	return incidentFocusDurations.find((duration) => duration === value) ?? null;
}

export function incidentFocusIsActive(until: Date | null | undefined, asOf: Date): boolean {
	return until instanceof Date && Number.isFinite(until.getTime()) && until.getTime() > asOf.getTime();
}
