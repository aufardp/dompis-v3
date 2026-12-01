import { normalizeIncident, type IncidentNormalizationError } from '../../contracts/src/incident';
import { classifyTicketLifecycle, type TicketLifecycle } from '../../contracts/src/ticket-lifecycle';
import { normalizeLegacyWorkzoneName } from './legacy-workzone-map';

interface LegacyTicketCoreInput {
	readonly incident: string;
	readonly status: string | null;
	readonly reportedDateText: string | null;
	readonly reportedDateUtcCompanion: string | null;
	readonly resolvedDateUtc: string | null;
	readonly closedDateUtc: string | null;
	readonly sourceWorkzone: string | null;
}

type LegacyTicketCoreQualityFlag =
	| 'unknown_status'
	| 'missing_reported_at'
	| 'invalid_reported_at'
	| 'invalid_resolved_at'
	| 'invalid_closed_at'
	| 'open_with_legacy_closed_at'
	| 'closed_without_closed_at'
	| 'resolved_before_reported'
	| 'closed_before_reported'
	| 'missing_workzone'
	| 'unmapped_workzone';

interface LegacyTicketCoreFields {
	readonly incident: string;
	readonly status: string;
	readonly lifecycle: TicketLifecycle;
	readonly reportedAt: string | null;
	readonly resolvedAt: string | null;
	readonly closedAt: string | null;
	readonly sourceWorkzone: string | null;
	readonly workzoneId: string | null;
	readonly qualityFlags: readonly LegacyTicketCoreQualityFlag[];
}

type LegacyTicketCoreResult =
	| { readonly disposition: 'quarantined'; readonly incidentError: IncidentNormalizationError }
	| { readonly disposition: 'candidate'; readonly fields: LegacyTicketCoreFields };

function parseLegacyUtcTimestamp(legacyTimestampText: string | null): string | null {
	if (legacyTimestampText === null) return null;
	const timestampMatch = /^([1-9][0-9]{3}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2})(?:\.([0-9]{1,6}))?$/.exec(legacyTimestampText);
	if (!timestampMatch) return null;
	const timestampWithoutFraction = timestampMatch[1];
	if (!timestampWithoutFraction) return null;
	const isoTimestampWithoutFraction = `${timestampWithoutFraction.replace(' ', 'T')}.000Z`;
	const timestamp = new Date(isoTimestampWithoutFraction);
	if (!Number.isFinite(timestamp.valueOf()) || timestamp.toISOString() !== isoTimestampWithoutFraction) return null;
	const fractionalSeconds = timestampMatch[2];
	return fractionalSeconds
		? `${timestampWithoutFraction.replace(' ', 'T')}.${fractionalSeconds.padEnd(6, '0')}Z`
		: isoTimestampWithoutFraction;
}

/** Derives core fields from a verified snapshot. The caller separately retains every original value. */
export function transformLegacyTicketCore(
	source: LegacyTicketCoreInput,
	workzoneIdsByNormalizedKey: ReadonlyMap<string, string>
): LegacyTicketCoreResult {
	const incident = normalizeIncident(source.incident);
	if (!incident.ok) return { disposition: 'quarantined', incidentError: incident.reason };

	const qualityFlags: LegacyTicketCoreQualityFlag[] = [];
	const lifecycle = classifyTicketLifecycle(source.status);
	if (lifecycle === 'unknown') qualityFlags.push('unknown_status');

	const reportTextPresent = Boolean(source.reportedDateText?.trim());
	const reportedAt = reportTextPresent ? parseLegacyUtcTimestamp(source.reportedDateUtcCompanion) : null;
	if (reportedAt === null) {
		qualityFlags.push(reportTextPresent || source.reportedDateUtcCompanion !== null
			? 'invalid_reported_at'
			: 'missing_reported_at');
	}

	const resolvedAt = parseLegacyUtcTimestamp(source.resolvedDateUtc);
	const sourceClosedAt = parseLegacyUtcTimestamp(source.closedDateUtc);
	if (source.resolvedDateUtc !== null && resolvedAt === null) qualityFlags.push('invalid_resolved_at');
	if (source.closedDateUtc !== null && sourceClosedAt === null) qualityFlags.push('invalid_closed_at');
	if (lifecycle === 'open' && source.closedDateUtc !== null) qualityFlags.push('open_with_legacy_closed_at');
	if (lifecycle === 'closed' && sourceClosedAt === null) qualityFlags.push('closed_without_closed_at');
	if (reportedAt !== null && resolvedAt !== null && resolvedAt < reportedAt) qualityFlags.push('resolved_before_reported');
	if (reportedAt !== null && sourceClosedAt !== null && sourceClosedAt < reportedAt) qualityFlags.push('closed_before_reported');

	const workzoneKey = normalizeLegacyWorkzoneName(source.sourceWorkzone);
	const workzoneId = workzoneKey ? workzoneIdsByNormalizedKey.get(workzoneKey) ?? null : null;
	if (!workzoneKey) qualityFlags.push('missing_workzone');
	else if (workzoneId === null) qualityFlags.push('unmapped_workzone');

	return {
		disposition: 'candidate',
		fields: {
			incident: incident.incident,
			status: source.status ?? 'UNKNOWN',
			lifecycle,
			reportedAt,
			resolvedAt,
			closedAt: sourceClosedAt,
			sourceWorkzone: source.sourceWorkzone,
			workzoneId,
			qualityFlags
		}
	};
}
