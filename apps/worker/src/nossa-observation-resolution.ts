import { createHash } from 'node:crypto';
import { parseSourceTimestamp, type NossaWindowObservation } from '@dompis/contracts';
import type { NossaWindowRejectedObservation } from './nossa-window-driver';

function utc(value: unknown): string | null {
	const parsed = parseSourceTimestamp(value);
	return parsed.ok ? parsed.utcTimestamp : null;
}

function canonicalJson(value: unknown): string {
	return JSON.stringify(value, (_, item: unknown) => {
		if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
		return Object.fromEntries(Object.entries(item).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
	});
}

function compare(a: NossaWindowObservation, b: NossaWindowObservation): -1 | 0 | 1 | null {
	const aStatus = utc(a.sourceStatusDate);
	const bStatus = utc(b.sourceStatusDate);
	if (aStatus && bStatus && aStatus !== bStatus) return aStatus > bStatus ? 1 : -1;
	if (a.status !== b.status) return null;
	const aUpdate = utc(a.sourceLastUpdate);
	const bUpdate = utc(b.sourceLastUpdate);
	if (aStatus === bStatus && aUpdate && bUpdate && aUpdate !== bUpdate) return aUpdate > bUpdate ? 1 : -1;
	return aStatus === bStatus && aUpdate === bUpdate && canonicalJson(a.sourceRow) === canonicalJson(b.sourceRow) ? 0 : null;
}

/** Select only a candidate that can account for every observation of the incident. */
export function resolveNossaObservations(items: readonly NossaWindowObservation[]) {
	const groups = new Map<string, NossaWindowObservation[]>();
	for (const item of items) {
		const group = groups.get(item.incident);
		if (group) group.push(item);
		else groups.set(item.incident, [item]);
	}
	const observations: NossaWindowObservation[] = [];
	const rejections: NossaWindowRejectedObservation[] = [];
	for (const [incident, group] of groups) {
		let best = group[0]!;
		for (const item of group.slice(1)) if (compare(item, best) === 1) best = item;
		if (group.every(item => {
			if (item === best) return true;
			const order = compare(best, item);
			return order === 0 || order === 1;
		})) {
			observations.push(best);
		} else {
			rejections.push({ incident, reason: 'conflicting_observation',
				fingerprint: createHash('sha256').update(incident).digest() });
		}
	}
	return { observations, rejections };
}
