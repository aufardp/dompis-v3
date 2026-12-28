export const durationBuckets = ['kpi_customer', 'kpi_proactive', 'non_kpi_unspec', 'gamas'] as const;
export const durationBands = [
	{ label: '0–3 jam', until: 3 },
	{ label: '>3–6 jam', until: 6 },
	{ label: '>6–12 jam', until: 12 },
	{ label: '>12–24 jam', until: 24 },
	{ label: '>24–36 jam', until: 36 },
	{ label: '>36 jam', until: null },
	{ label: 'Durasi tidak tersedia', until: null }
] as const;

export type DurationBucket = typeof durationBuckets[number];
export type DurationScopeLevel = 'region' | 'branch' | 'service_area' | 'workzone';
export interface DurationRow {
	regionId: string;
	region: string;
	branchId: string;
	branch: string;
	serviceAreaId: string;
	serviceArea: string;
	workzoneId: string;
	workzone: string;
	band: number;
	gamas: boolean;
	count: number;
}
export interface DurationTicket {
	id: string;
	incident: string;
	status: string;
	workzone: string;
	serviceArea: string;
	branch: string;
	jenisTiket1: string | null;
	jenisTiket2: string | null;
	ownerGroup: string | null;
	reportedAt: string | null;
	statusAt: string | null;
	gamas: boolean;
}
