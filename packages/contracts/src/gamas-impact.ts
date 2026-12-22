import type { NossaTicketDisplayDetails } from './nossa-ticket-projection';

export const gamasServiceFields = {
	indihome: 'TOTAL_SERVICE_INDIHOME', indibiz: 'TOTAL_SERVICE_INDIBIZ',
	nodeb: 'TOTAL_SERVICE_NODEB', datin: 'TOTAL_SERVICE_DATIN', vula: 'TOTAL_SERVICE_VULA',
	sdwan: 'TOTAL_SERVICE_SDWAN', wifi: 'TOTAL_SERVICE_WIFI',
	lisIndihome: 'TOTAL_LIS_INDIHOME', lisIndibiz: 'TOTAL_LIS_INDIBIZ'
} as const;

export type GamasSourceCounts = Partial<Record<keyof typeof gamasServiceFields | 'total' | 'impact' | 'reportedChildren', number | null>>;

export function readGamasCount(value: unknown): number | null {
	if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+$/.test(value.trim()))) return null;
	const count = Number(value);
	return Number.isSafeInteger(count) && count >= 0 ? count : null;
}

export interface GamasImpactDetails {
	counts: GamasSourceCounts;
	alertId: string | null;
	devices: { name: string; kind: 'ODC' | 'ODP'; sources: ('Ringkasan' | 'TKNODE')[] }[];
	devicesTruncated: boolean;
	notes: { label: string; value: string }[];
}

export function projectGamasImpactDetails(
	input: { summary: string | null; details: NossaTicketDisplayDetails | null; solution: string | null; worklog: string | null },
	includeReportedChildren: boolean
): GamasImpactDetails {
	const { summary, details, solution, worklog } = input;
	const devices = new Map<string, GamasImpactDetails['devices'][number]>();
	let devicesTruncated = false;
	for (const [source, value] of [['Ringkasan', summary], ['TKNODE', details?.tknode]] as const) {
		if (!value) continue;
		for (const match of value.toUpperCase().matchAll(/(?<![A-Z0-9_/-])(ODC|ODP)-[A-Z0-9]+(?:[-/][A-Z0-9]+)*(?![A-Z0-9_/-])/g)) {
			const existing = devices.get(match[0]);
			if (existing) {
				if (!existing.sources.includes(source)) existing.sources.push(source);
			} else if (devices.size < 250) {
				devices.set(match[0], { name: match[0], kind: match[1] === 'ODC' ? 'ODC' : 'ODP', sources: [source] });
			} else devicesTruncated = true;
		}
	}
	const counts: GamasSourceCounts = {};
	for (const key of [...Object.keys(gamasServiceFields), 'impact', 'total', 'reportedChildren'] as (keyof GamasSourceCounts)[]) {
		if (key === 'reportedChildren' && !includeReportedChildren) continue;
		const value = details?.gamas?.counts?.[key];
		if (value !== undefined) counts[key] = readGamasCount(value);
	}
	if (counts.impact === undefined) counts.impact = readGamasCount(details?.serviceImpactGamas);
	const entries = [
		['Kategori NOSSA', details?.incidentDomain], ['RCA', details?.rca], ['Akar masalah (NOSSA)', details?.rootCause],
		['Penyebab (CTS)', details?.ctsCause], ['Solusi aktual', solution], ['Keterangan solusi', details?.solutionDescription],
		['Pemulihan (CTS)', details?.ctsResolution], ['Worklog terakhir', worklog], ['Ringkasan NOSSA', summary]
	] as const;
	return {
		counts, alertId: details?.gamas?.alertId ?? null, devices: [...devices.values()], devicesTruncated,
		notes: entries.flatMap(([label, value]) => value?.trim() ? [{ label, value }] : [])
	};
}
