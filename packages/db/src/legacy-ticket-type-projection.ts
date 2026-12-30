import { classifyOperationalBucket, type OperationalBucket } from '../../contracts/src/operational-bucket';
import {
	classifyTicketTypeCandidate,
	type TicketTypeCandidate,
	type TicketTypeFacts
} from '../../contracts/src/ticket-type-candidate';
import type { createSourceVlookupResolver } from '../../contracts/src/source-vlookup';
import { classifyTicketKpiSegment, type TicketKpiSegment } from '../../contracts/src/ticket-kpi-segment';

type SourceVlookupResolver = ReturnType<typeof createSourceVlookupResolver>;

export type LegacyTicketTypeProjectionError = 'legacy_ticket_type_input_invalid';

export type LegacyTicketTypeProjectionResult =
	| { readonly ok: true; readonly classification: TicketTypeCandidate; readonly kpiSegment: TicketKpiSegment; readonly operationalBucket: OperationalBucket }
	| { readonly ok: false; readonly error: LegacyTicketTypeProjectionError };

function readNullableText(sourceRow: Readonly<Record<string, unknown>>, fieldName: string): string | null | undefined {
	const sourceValue = sourceRow[fieldName];
	if (sourceValue === null || sourceValue === undefined) return null;
	return typeof sourceValue === 'string' ? sourceValue : undefined;
}

/** Derive v3 ticket type fields from an immutable legacy row and its snapshot lookup catalog. */
export function projectLegacyTicketTypeCandidate(
	sourceRow: Readonly<Record<string, unknown>>,
	sourceVlookupResolver: SourceVlookupResolver
): LegacyTicketTypeProjectionResult {
	const sourceFieldNames = [
		'owner_group', 'customer_segment', 'source_ticket', 'service_type', 'service_no', 'realm', 'channel',
		'customer_type', 'symptom', 'summary', 'classification_path', 'classification_flag', 'sqm_update_reason'
	] as const;
	if (sourceFieldNames.some((fieldName) => {
		const fieldValue = sourceRow[fieldName];
		return fieldValue !== null && fieldValue !== undefined && typeof fieldValue !== 'string';
	})) return { ok: false, error: 'legacy_ticket_type_input_invalid' };

	const ticketTypeFacts: TicketTypeFacts = {
		ownerGroup: readNullableText(sourceRow, 'owner_group') ?? null,
		customerSegment: readNullableText(sourceRow, 'customer_segment') ?? null,
		sourceTicket: readNullableText(sourceRow, 'source_ticket') ?? null,
		serviceType: readNullableText(sourceRow, 'service_type') ?? null,
		serviceNo: readNullableText(sourceRow, 'service_no') ?? null,
		realm: readNullableText(sourceRow, 'realm') ?? null,
		channel: readNullableText(sourceRow, 'channel') ?? null,
		customerType: readNullableText(sourceRow, 'customer_type') ?? null,
		symptom: readNullableText(sourceRow, 'symptom') ?? null,
		summary: readNullableText(sourceRow, 'summary') ?? null,
		classificationPath: readNullableText(sourceRow, 'classification_path') ?? null,
		// The registered historical ticket snapshot has no C_DESCRIPTION_SERVICEID source field.
		datinServiceIdDescription: null
	};
	const ticketTypeCandidate = classifyTicketTypeCandidate(ticketTypeFacts, sourceVlookupResolver);
	const kpiSegment = classifyTicketKpiSegment({
		ticketTypeTwo: ticketTypeCandidate.ticketTypeTwo,
		customerSegment: ticketTypeFacts.customerSegment
	});
	const operationalBucket = classifyOperationalBucket({
		sourceTicket: ticketTypeFacts.sourceTicket,
		channel: ticketTypeFacts.channel,
		classificationFlag: readNullableText(sourceRow, 'classification_flag') ?? null,
		classificationPath: ticketTypeFacts.classificationPath,
		ticketTypeOne: ticketTypeCandidate.ticketTypeOne,
		sqmUpdateReason: readNullableText(sourceRow, 'sqm_update_reason') ?? null
	});
	return { ok: true, classification: ticketTypeCandidate, kpiSegment, operationalBucket };
}
