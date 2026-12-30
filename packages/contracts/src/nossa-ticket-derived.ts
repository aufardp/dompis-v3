import { classifyOperationalBucket, operationalBucketRuleVersion, OPERATIONAL_BUCKET_RULE_VERSION } from './operational-bucket';
import { classifyTicketKpiSegment, TICKET_KPI_SEGMENT_RULE_VERSION } from './ticket-kpi-segment';
import { classifyTicketLifecycle, TICKET_LIFECYCLE_RULE_VERSION } from './ticket-lifecycle';
import { classifyTicketTypeCandidate, normalizeTselTopPriority, readNossaTselTopPriority, RETENSI_TICKET_TYPE_RULE_VERSION, TICKET_TYPE_CANDIDATE_RULE_VERSION, TSEL_TOP_PRIORITY_RULE_VERSION } from './ticket-type-candidate';
import { resolveNossaClassificationCategory } from './nossa-symptom-classification';
import { TECH_CLOSED_VALIDATION_REASON, type NossaTicketDisplayDetails } from './nossa-ticket-projection';
import { TSEL_CNQ_RULE_VERSION, TSEL_CNQ_TYPE } from './tsel-cnq';
import type { createSourceVlookupResolver } from './source-vlookup';

type SourceVlookupResolver = ReturnType<typeof createSourceVlookupResolver>;

const derivedRuleVersion = (bucketVersion: string, usedTselPriority = false, usedTselCnq = false, usedRetensi = false) => [
	'nossa-derived-v3', TICKET_TYPE_CANDIDATE_RULE_VERSION, TICKET_KPI_SEGMENT_RULE_VERSION,
	TICKET_LIFECYCLE_RULE_VERSION, bucketVersion, 'ticket-validation-v2',
	...(usedTselPriority ? [TSEL_TOP_PRIORITY_RULE_VERSION] : []),
	...(usedTselCnq ? [TSEL_CNQ_RULE_VERSION] : []),
	...(usedRetensi ? [RETENSI_TICKET_TYPE_RULE_VERSION] : [])
].join('+');

export const NOSSA_TICKET_DERIVED_RULE_VERSION = derivedRuleVersion(OPERATIONAL_BUCKET_RULE_VERSION);

const validationExcludedStatuses = new Set(['CLOSED', 'RESOLVED', 'SALAMSIM', 'MEDIACARE', 'FINALCHECK']);

function nullableText(state: Readonly<Record<string, unknown>>, key: string): string | null {
	const value = state[key];
	if (value === undefined || value === null) return null;
	if (typeof value !== 'string') throw new Error('invalid_nossa_derived_state');
	return value;
}

/** Derive only rule outputs whose inputs have explicit mappings or preserved canonical facts. */
export function deriveNossaTicketFields(
	state: Readonly<Record<string, unknown>>,
	resolver: SourceVlookupResolver
) {
	const status = nullableText(state, 'status');
	const lastUpdatedWorkLog = nullableText(state, 'lastUpdatedWorkLog');
	const sourceTicket = nullableText(state, 'sourceTicket');
	const channel = nullableText(state, 'channel');
	const customerSegment = nullableText(state, 'customerSegment');
	const customerType = nullableText(state, 'customerType');
	const serviceType = nullableText(state, 'serviceType');
	const serviceNo = nullableText(state, 'serviceNo');
	const realm = nullableText(state, 'realm');
	const symptom = nullableText(state, 'symptom');
	const summary = nullableText(state, 'summary');
	const classificationPath = nullableText(state, 'classificationPath');
	const classificationFlag = nullableText(state, 'classificationFlag');
	const sqmUpdateReason = nullableText(state, 'sqmUpdateReason');
	const datinServiceIdDescription = nullableText(state, 'cDescriptionServiceId');

	const rawPriority = readNossaTselTopPriority(state.sourcePayload);
	const details = state.displayDetails as NossaTicketDisplayDetails | null | undefined;
	const topPriority = rawPriority === undefined ? normalizeTselTopPriority(details?.tselTopPriority) : rawPriority;
	const classification = classifyTicketTypeCandidate({
		ownerGroup: nullableText(state, 'ownerGroup'),
		customerSegment, sourceTicket, serviceType, serviceNo, realm, channel, customerType,
		symptom, summary, topPriority, classificationPath, datinServiceIdDescription
	}, resolver);
	const lifecycle = classifyTicketLifecycle(status);
	const kpiSeg = classifyTicketKpiSegment({ ticketTypeTwo: classification.ticketTypeTwo, customerSegment });
	const operationalBucket = classifyOperationalBucket({
		sourceTicket, channel, classificationFlag: resolveNossaClassificationCategory(classificationFlag, symptom), classificationPath,
		ticketTypeOne: classification.ticketTypeOne, ticketTypeTwo: classification.ticketTypeTwo, sqmUpdateReason
	});
	const hasTechClosedWorkLog = lastUpdatedWorkLog?.toLowerCase().includes('tech closed') ?? false;
	const needsValidation = hasTechClosedWorkLog &&
		!validationExcludedStatuses.has((status ?? '').trim().toUpperCase());

	return {
		lifecycle,
		jenisTiket1: classification.ticketTypeOne,
		jenisTiket2: classification.ticketTypeTwo,
		kpiSeg,
		operationalBucket,
		needsValidation,
		validationReason: hasTechClosedWorkLog ? TECH_CLOSED_VALIDATION_REASON : null,
		ruleVersion: derivedRuleVersion(operationalBucketRuleVersion(operationalBucket, classification.ticketTypeOne, channel, sourceTicket),
			classification.reason === 'top_priority', classification.ticketTypeTwo === TSEL_CNQ_TYPE,
			classification.ticketTypeOne === 'PERMINTAAN' && classification.ticketTypeTwo === 'RETENSI')
	} as const;
}
