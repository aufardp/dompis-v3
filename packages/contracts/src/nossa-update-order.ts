interface NossaVersionObservation {
	readonly incident: string;
	readonly sourceLastUpdate: string | null | undefined;
}

export type NossaUpdateOrder =
	| 'different_incident'
	| 'unchanged'
	| 'stale'
	| 'accept_newer'
	| 'advance_source_clock'
	| 'needs_reconciliation';

const sourceClockPattern = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/;

function parseSourceClock(value: string | null | undefined): bigint | null {
	if (!value) return null;
	const match = sourceClockPattern.exec(value);
	if (!match || match[0] !== value) return null;

	const [, localSecond, precision = '', offset] = match;
	if (!localSecond || !offset || localSecond.startsWith('0000-') || offset === '-00:00') return null;
	const localCalendar = new Date(localSecond + 'Z');
	if (!Number.isFinite(localCalendar.valueOf()) ||
		localCalendar.toISOString() !== localSecond + '.000Z') return null;

	const timestamp = Date.parse(localSecond + offset);
	if (!Number.isFinite(timestamp)) return null;
	return BigInt(timestamp) * 1000n + BigInt(precision.padEnd(6, '0'));
}

/**
 * Compares only Last_Update_Ticket. The caller must supply equality after
 * merging allowed present fields and establishing comparable NOSSA provenance.
 */
export function compareNossaUpdates(
	previous: NossaVersionObservation,
	incoming: NossaVersionObservation,
	acceptedFactsMatch: boolean
): NossaUpdateOrder {
	if (previous.incident !== incoming.incident) return 'different_incident';

	const previousClock = parseSourceClock(previous.sourceLastUpdate);
	const incomingClock = parseSourceClock(incoming.sourceLastUpdate);
	if (previousClock !== null && incomingClock !== null) {
		if (incomingClock < previousClock) return 'stale';
		if (incomingClock > previousClock) {
			return acceptedFactsMatch ? 'advance_source_clock' : 'accept_newer';
		}
	}
	return acceptedFactsMatch ? 'unchanged' : 'needs_reconciliation';
}
