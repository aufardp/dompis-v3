import { parseSourceTimestamp } from './source-timestamp';

export const fullOpenRecoveryFloor = '2026-01-01';
export const fullOpenRecoveryPageLimit = 250;
export const fullOpenRecoveryIssueLimit = 20;
export type FullOpenRecoveryIssue = { readonly incident: string; readonly reason: string };
export const fullOpenRecoveryProfiles = { safe: 1, balanced: 2, accelerated: 4 } as const;
export type FullOpenRecoveryResource = 'nossa' | 'nossa_closed';
export type FullOpenRecoveryProfile = keyof typeof fullOpenRecoveryProfiles;
export type FullOpenRecoveryStatus = 'queued' | 'running' | 'paused' | 'finished' | 'partial' | 'cancelled';
export type FullOpenRecoveryAction = 'pause' | 'resume' | 'cancel' | 'retry';
export const fullOpenRecoveryFlag = 'NOSSA_FULL_OPEN_INVENTORY_RECOVERY_ENABLED';
export const fullOpenRecoveryRateFlag = 'NOSSA_FULL_OPEN_INVENTORY_RECOVERY_MAX_RATE';

export function fullOpenRecoveryProfileCap(value: string | undefined): 1 | 2 | 4 {
	return value === '4' ? 4 : value === '2' ? 2 : 1;
}

const day = 86_400_000;

export function fullOpenRecoveryRange(fromDate: string, toDate: string | undefined, now: number) {
	function midnight(value: string) {
		if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
		const parsed = parseSourceTimestamp(`${value}T00:00:00+07:00`);
		return parsed.ok ? Date.parse(parsed.utcTimestamp) : NaN;
	}
	if (fromDate < fullOpenRecoveryFloor) return null;
	const start = midnight(fromDate);
	const cutoff = Math.floor(now / 1000) * 1000;
	const end = toDate ? Math.min(midnight(toDate) + day, cutoff) : cutoff;
	if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end - start > 366 * day) return null;
	return { start: new Date(start), end: new Date(end), cutoff: new Date(cutoff) };
}

export type FullOpenRecoveryCounters = {
	requests: number; retries: number; fetched: number; inserted: number; updated: number; unchanged: number;
	rejected: number; outsideTarget: number; stale: number; conflicts: number; windowsPending: number; windowsObserved: number; windowsUnresolved: number; secondsObserved: number;
};
export const emptyFullOpenRecoveryCounters: FullOpenRecoveryCounters = {
	requests: 0, retries: 0, fetched: 0, inserted: 0, updated: 0, unchanged: 0, rejected: 0,
	outsideTarget: 0, stale: 0, conflicts: 0, windowsPending: 0, windowsObserved: 0, windowsUnresolved: 0, secondsObserved: 0
};

export function nextFullOpenRecoveryStatus(status: FullOpenRecoveryStatus, action: FullOpenRecoveryAction): FullOpenRecoveryStatus | null {
	const active = status === 'queued' || status === 'running';
	if (action === 'pause' && active) return 'paused';
	if (action === 'resume' && status === 'paused') return 'queued';
	if (action === 'cancel' && (active || status === 'paused')) return 'cancelled';
	if (action === 'retry' && status === 'partial') return 'queued';
	return null;
}
