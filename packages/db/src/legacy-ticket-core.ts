import { normalizeIncident, type IncidentNormalizationError } from '../../contracts/src/incident';
import { classifyTicketLifecycle, type TicketLifecycle } from '../../contracts/src/ticket-lifecycle';

interface LegacyTicketCoreInput {
	readonly incident: string;
	readonly status: string | null;
	readonly reportedDateText: string | null;
	readonly reportedDateUtcCompanion: string | null;
	readonly resolvedDateUtc: string | null;
	readonly closedDateUtc: string | null;
	readonly sourceWorkzone: string | null;
	/** Exact lookup key produced using the audited MySQL normalization. */
	readonly normalizedWorkzoneKey: string | null;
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

function parseLegacyUtcSecond(value: string | null): string | null {
	if (value === null || value.length !== 19 || !/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}$/.test(value)) {
		return null;
	}
	const iso = value.replace(' ', 'T') + '.000Z';
	const timestamp = new Date(iso);
	return Number.isFinite(timestamp.valueOf()) && timestamp.toISOString() === iso ? iso : null;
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
	const reportedAt = reportTextPresent ? parseLegacyUtcSecond(source.reportedDateUtcCompanion) : null;
	if (reportedAt === null) {
		qualityFlags.push(reportTextPresent || source.reportedDateUtcCompanion !== null
			? 'invalid_reported_at'
			: 'missing_reported_at');
	}

	const resolvedAt = parseLegacyUtcSecond(source.resolvedDateUtc);
	const sourceClosedAt = parseLegacyUtcSecond(source.closedDateUtc);
	if (source.resolvedDateUtc !== null && resolvedAt === null) qualityFlags.push('invalid_resolved_at');
	if (source.closedDateUtc !== null && sourceClosedAt === null) qualityFlags.push('invalid_closed_at');
	if (lifecycle === 'open' && source.closedDateUtc !== null) qualityFlags.push('open_with_legacy_closed_at');
	if (lifecycle === 'closed' && sourceClosedAt === null) qualityFlags.push('closed_without_closed_at');
	if (reportedAt !== null && resolvedAt !== null && resolvedAt < reportedAt) qualityFlags.push('resolved_before_reported');
	if (reportedAt !== null && sourceClosedAt !== null && sourceClosedAt < reportedAt) qualityFlags.push('closed_before_reported');

	const workzoneKey = source.sourceWorkzone === null ? null : source.normalizedWorkzoneKey;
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
			closedAt: lifecycle === 'open' ? null : sourceClosedAt,
			sourceWorkzone: source.sourceWorkzone,
			workzoneId,
			qualityFlags
		}
	};
}
