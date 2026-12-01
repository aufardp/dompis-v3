import { projectTicketTtrCompliance } from '../../contracts/src/ticket-ttr-compliance-projection';
import type { createSourceVlookupResolver } from '../../contracts/src/source-vlookup';
import { transformLegacyTicketCore } from './legacy-ticket-core';
import { projectLegacyTicketTypeCandidate } from './legacy-ticket-type-projection';

type SourceVlookupResolver = ReturnType<typeof createSourceVlookupResolver>;

export interface LegacyTicketTtrAuditCounts {
	readonly rows: number;
	readonly canonicalCandidates: number;
	readonly invalidIncidents: number;
	readonly manualRows: number;
	readonly thresholdKnown: number;
	readonly thresholdUnknown: number;
	readonly complianceEvaluated: number;
	readonly complianceComply: number;
	readonly complianceNotComply: number;
	readonly complianceNotEvaluated: number;
}

export type LegacyTicketTtrAuditError =
	| 'legacy_ticket_ttr_input_invalid'
	| 'legacy_ticket_ttr_type_projection_invalid';

export type LegacyTicketTtrAuditResult =
	| { readonly ok: true; readonly counts: LegacyTicketTtrAuditCounts }
	| { readonly ok: false; readonly error: LegacyTicketTtrAuditError };

function readNullableText(sourceRow: Readonly<Record<string, unknown>>, fieldName: string): string | null | undefined {
	const value = sourceRow[fieldName];
	if (value === null || value === undefined) return null;
	return typeof value === 'string' ? value : undefined;
}

/** Aggregate historical TTR eligibility using the exact shared ticket projections, without returning row data. */
export function auditLegacyTicketTtrBatch(
	sourceRows: readonly Readonly<Record<string, unknown>>[],
	sourceVlookupResolver: SourceVlookupResolver,
	workzoneIdsByNormalizedName: ReadonlyMap<string, string>
): LegacyTicketTtrAuditResult {
	const counts = {
		rows: sourceRows.length,
		canonicalCandidates: 0,
		invalidIncidents: 0,
		manualRows: 0,
		thresholdKnown: 0,
		thresholdUnknown: 0,
		complianceEvaluated: 0,
		complianceComply: 0,
		complianceNotComply: 0,
		complianceNotEvaluated: 0
	};

	for (const sourceRow of sourceRows) {
		if (sourceRow.is_manual !== 0 && sourceRow.is_manual !== 1) {
			return { ok: false, error: 'legacy_ticket_ttr_input_invalid' };
		}

		const incident = readNullableText(sourceRow, 'incident');
		const status = readNullableText(sourceRow, 'status');
		const reportedDateText = readNullableText(sourceRow, 'reported_date');
		const reportedDateUtcCompanion = readNullableText(sourceRow, 'reported_date_dt');
		const resolvedDateUtc = readNullableText(sourceRow, 'resolve_date');
		const closedDateUtc = readNullableText(sourceRow, 'closed_at');
		const sourceWorkzone = readNullableText(sourceRow, 'workzone');
		const customerSegment = readNullableText(sourceRow, 'customer_segment');
		const customerType = readNullableText(sourceRow, 'customer_type');
		const ticketIdGamas = readNullableText(sourceRow, 'ticket_id_gamas');
		if ([incident, status, reportedDateText, reportedDateUtcCompanion, resolvedDateUtc, closedDateUtc,
			sourceWorkzone, customerSegment, customerType, ticketIdGamas].includes(undefined)) {
			return { ok: false, error: 'legacy_ticket_ttr_input_invalid' };
		}

		const core = transformLegacyTicketCore({
			incident: incident ?? '', status: status ?? null, reportedDateText: reportedDateText ?? null,
			reportedDateUtcCompanion: reportedDateUtcCompanion ?? null, resolvedDateUtc: resolvedDateUtc ?? null,
			closedDateUtc: closedDateUtc ?? null, sourceWorkzone: sourceWorkzone ?? null
		}, workzoneIdsByNormalizedName);
		if (core.disposition === 'quarantined') {
			counts.invalidIncidents += 1;
			continue;
		}
		counts.canonicalCandidates += 1;
		if (sourceRow.is_manual === 1) {
			counts.manualRows += 1;
			continue;
		}
		const typeProjection = projectLegacyTicketTypeCandidate(sourceRow, sourceVlookupResolver);
		if (!typeProjection.ok) return { ok: false, error: 'legacy_ticket_ttr_type_projection_invalid' };
		const compliance = projectTicketTtrCompliance({
			status: core.fields.status,
			customerSegment: customerSegment ?? null,
			customerType: customerType ?? null,
			ticketTypeOne: typeProjection.classification.ticketTypeOne,
			ticketTypeTwo: typeProjection.classification.ticketTypeTwo,
			ticketIdGamas: ticketIdGamas ?? null,
			reportedDate: core.fields.reportedAt,
			resolveDate: core.fields.resolvedAt
		});
		if (compliance.slaSeconds === null) counts.thresholdUnknown += 1;
		else counts.thresholdKnown += 1;
		if (compliance.status === 'comply') counts.complianceComply += 1;
		else if (compliance.status === 'not_comply') counts.complianceNotComply += 1;
		else counts.complianceNotEvaluated += 1;
	}

	if (counts.canonicalCandidates + counts.invalidIncidents !== counts.rows || counts.manualRows > counts.canonicalCandidates) {
		return { ok: false, error: 'legacy_ticket_ttr_input_invalid' };
	}
	counts.complianceEvaluated = counts.complianceComply + counts.complianceNotComply;
	return { ok: true, counts };
}
