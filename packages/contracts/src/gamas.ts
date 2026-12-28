import type { GamasImpactDetails } from './gamas-impact';

export type GamasActiveRange = 'today' | 'all';
export type GamasLevel = 'region' | 'branch' | 'service_area' | 'workzone';
export const gamasReviewReasons = {
	parent_unavailable: 'Detail induk tidak tersedia',
	parent_status_unknown: 'Status induk belum diketahui',
	closed_with_active_children: 'Induk ditutup, tiket anak masih aktif'
} as const;
export type GamasReviewReason = keyof typeof gamasReviewReasons;

export const emptyGamasParentReferences: readonly string[] = ['-', '--', 'NULL', 'UNDEFINED', 'NA', 'NONE'];

export function hasGamasParentReference(incident: string, parent: string | null | undefined): boolean {
	const reference = parent?.trim().toUpperCase() ?? '';
	return /^[A-Z0-9_-]{1,100}$/.test(reference) && reference !== incident.toUpperCase() &&
		!emptyGamasParentReferences.includes(reference);
}

export interface GamasGroup {
	id: string;
	incident: string | null;
	kind: string | null;
	status: string | null;
	lifecycle: string | null;
	reportedAt: string | null;
	statusAt: string | null;
	recoverySeconds: number | null;
	children: number;
	activeChildren?: number;
	reviewReason?: GamasReviewReason | null;
	workzone?: string | null;
}
export interface GamasChild { id: string; incident: string; status: string | null; workzone: string }
export interface GamasOverview {
	asOf: string;
	total: number;
	active: number;
	children: number;
	median: number | null;
	p90: number | null;
	sample: number;
	missingDuration: number;
	trend: { date: string; total: number }[];
	impact: { id: string; name: string; groups: number; children: number }[];
	kinds: string[];
	groups: GamasGroup[];
}


export interface GamasGroupDetail extends GamasGroup {
	resolvedAt: string | null;
	closedAt: string | null;
	impact: GamasImpactDetails;
}
