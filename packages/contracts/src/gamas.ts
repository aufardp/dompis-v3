import type { GamasImpactDetails } from './gamas-impact';

export type GamasLevel = 'region' | 'branch' | 'service_area' | 'workzone';

export interface GamasGroup {
	id: string;
	incident: string | null;
	kind: string | null;
	status: string | null;
	lifecycle: string | null;
	reportedAt: string | null;
	recoverySeconds: number | null;
	children: number;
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
