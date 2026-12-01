import type { createSourceVlookupResolver } from '../../contracts/src/source-vlookup';
import type { TicketKpiSegment } from '../../contracts/src/ticket-kpi-segment';
import { projectLegacyTicketTypeCandidate } from './legacy-ticket-type-projection';

type SourceVlookupResolver = ReturnType<typeof createSourceVlookupResolver>;

export interface LegacyTicketClassificationAuditCounts {
	readonly rows: number;
	readonly pairMatches: number;
	readonly pairDifferences: number;
	readonly typeOneMatches: number;
	readonly typeOneDifferences: number;
	readonly typeOneMissingStoredValue: number;
	readonly typeTwoMatches: number;
	readonly typeTwoDifferences: number;
	readonly typeTwoMissingStoredValue: number;
	readonly resellerToIndibizDifferences: number;
	readonly operationalBucketMatches: number;
	readonly kpiSegmentMatches: number;
	readonly operationalBucketDifferences: number;
	readonly kpiSegmentDifferences: number;
	readonly kpiSegmentMissingStoredValue: number;
	readonly candidateKpiSegmentCounts: Readonly<Record<TicketKpiSegment, number>>;
	readonly storedKpiSegmentCounts: Readonly<Record<TicketKpiSegment | 'invalid', number>>;
	readonly reasonCounts: Readonly<Record<string, number>>;
}

export type LegacyTicketClassificationAuditError = 'source_ticket_classification_input_invalid';

export type LegacyTicketClassificationAuditResult =
	| { readonly ok: true; readonly counts: LegacyTicketClassificationAuditCounts }
	| { readonly ok: false; readonly error: LegacyTicketClassificationAuditError };

function normalizeStoredClassification(value: string | null): string | null {
	const normalizedValue = value?.trim().toUpperCase();
	return normalizedValue ? normalizedValue : null;
}

function isMatchingClassification(storedValue: string | null, candidateValue: string | null): boolean {
	return normalizeStoredClassification(storedValue) === normalizeStoredClassification(candidateValue);
}

function isTicketKpiSegment(value: string): value is TicketKpiSegment {
	return value === 'b2c' || value === 'b2b' || value === 'netral' || value === 'unknown';
}

/** Compare candidate type fields to source history while returning aggregate counts only. */
export function auditLegacyTicketClassificationBatch(
	sourceRows: readonly Readonly<Record<string, unknown>>[],
	sourceVlookupResolver: SourceVlookupResolver
): LegacyTicketClassificationAuditResult {
	let typeOneMatches = 0;
	let typeOneDifferences = 0;
	let typeOneMissingStoredValue = 0;
	let typeTwoMatches = 0;
	let typeTwoDifferences = 0;
	let typeTwoMissingStoredValue = 0;
	let resellerToIndibizDifferences = 0;
	let operationalBucketMatches = 0;
	let kpiSegmentMatches = 0;
	let operationalBucketDifferences = 0;
	let kpiSegmentDifferences = 0;
	let kpiSegmentMissingStoredValue = 0;
	let pairMatches = 0;
	let pairDifferences = 0;
	const candidateKpiSegmentCounts: Record<TicketKpiSegment, number> = {
	b2c: 0,
	b2b: 0,
	netral: 0,
	unknown: 0
	};
	const storedKpiSegmentCounts: Record<TicketKpiSegment | 'invalid', number> = {
	b2c: 0,
	b2b: 0,
	netral: 0,
	unknown: 0,
	invalid: 0
	};
	const reasonCounts = new Map<string, number>();

	for (const sourceRow of sourceRows) {
		const nullableFactFields = [
			'customer_segment', 'source_ticket', 'service_type', 'service_no', 'realm', 'channel',
			'customer_type', 'symptom', 'summary', 'classification_path', 'jenis_tiket_1', 'jenis_tiket_2', 'kpi_seg', 'operational_bucket'
		] as const;
		if (nullableFactFields.some((fieldName) => {
			const sourceValue = sourceRow[fieldName];
			return sourceValue !== null && sourceValue !== undefined && typeof sourceValue !== 'string';
		})) return { ok: false, error: 'source_ticket_classification_input_invalid' };

		const projectedTicketType = projectLegacyTicketTypeCandidate(sourceRow, sourceVlookupResolver);
		if (!projectedTicketType.ok) return { ok: false, error: 'source_ticket_classification_input_invalid' };
		const ticketTypeCandidate = projectedTicketType.classification;
		const storedTypeOneValue = sourceRow.jenis_tiket_1;
		const storedTypeTwoValue = sourceRow.jenis_tiket_2;
		const storedTypeOne = typeof storedTypeOneValue === 'string' ? storedTypeOneValue : null;
		const storedTypeTwo = typeof storedTypeTwoValue === 'string' ? storedTypeTwoValue : null;
		if (storedTypeOne === null || storedTypeOne.trim() === '') typeOneMissingStoredValue += 1;
		if (storedTypeTwo === null || storedTypeTwo.trim() === '') typeTwoMissingStoredValue += 1;
		const typeOneMatchesCurrentRow = isMatchingClassification(storedTypeOne, ticketTypeCandidate.ticketTypeOne);
		const typeTwoMatchesCurrentRow = isMatchingClassification(storedTypeTwo, ticketTypeCandidate.ticketTypeTwo);
		const storedBucket = sourceRow.operational_bucket;
		if (typeof storedBucket === 'string' && storedBucket.trim().toLowerCase() === projectedTicketType.operationalBucket) operationalBucketMatches += 1;
		else operationalBucketDifferences += 1;
		const candidateKpiSegment = projectedTicketType.kpiSegment;
		const storedKpiSegmentValue = sourceRow.kpi_seg;
		const normalizedStoredKpiSegment = typeof storedKpiSegmentValue === 'string'
			? storedKpiSegmentValue.trim().toLowerCase() : '';
		const isStoredKpiSegment = isTicketKpiSegment(normalizedStoredKpiSegment);
		candidateKpiSegmentCounts[candidateKpiSegment] += 1;
		if (isStoredKpiSegment) storedKpiSegmentCounts[normalizedStoredKpiSegment] += 1;
		else if (normalizedStoredKpiSegment) storedKpiSegmentCounts.invalid += 1;
		if (!normalizedStoredKpiSegment) kpiSegmentMissingStoredValue += 1;
		if (normalizedStoredKpiSegment === candidateKpiSegment) kpiSegmentMatches += 1;
		else kpiSegmentDifferences += 1;
		if (typeOneMatchesCurrentRow) typeOneMatches += 1;
		else typeOneDifferences += 1;
		if (typeTwoMatchesCurrentRow) typeTwoMatches += 1;
		else typeTwoDifferences += 1;
		if (typeOneMatchesCurrentRow && typeTwoMatchesCurrentRow) pairMatches += 1;
		else pairDifferences += 1;
		const storedTypeOneNormalized = normalizeStoredClassification(storedTypeOne);
		const storedTypeTwoNormalized = normalizeStoredClassification(storedTypeTwo);
		const candidateTypeOneNormalized = normalizeStoredClassification(ticketTypeCandidate.ticketTypeOne);
		const candidateTypeTwoNormalized = normalizeStoredClassification(ticketTypeCandidate.ticketTypeTwo);
		if ((storedTypeOneNormalized === 'RESELLER' && candidateTypeOneNormalized === 'INDIBIZ') ||
			(storedTypeTwoNormalized === 'RESELLER' && candidateTypeTwoNormalized === 'INDIBIZ')) {
			resellerToIndibizDifferences += 1;
		}
		reasonCounts.set(ticketTypeCandidate.reason, (reasonCounts.get(ticketTypeCandidate.reason) ?? 0) + 1);
	}

	return {
		ok: true,
		counts: {
			rows: sourceRows.length,
			pairMatches,
			pairDifferences,
			typeOneMatches,
			typeOneDifferences,
			typeOneMissingStoredValue,
			typeTwoMatches,
			typeTwoDifferences,
			typeTwoMissingStoredValue,
			resellerToIndibizDifferences,
			operationalBucketMatches,
			kpiSegmentMatches,
			operationalBucketDifferences,
			kpiSegmentDifferences,
			kpiSegmentMissingStoredValue,
			candidateKpiSegmentCounts,
			storedKpiSegmentCounts,
			reasonCounts: Object.fromEntries([...reasonCounts.entries()].sort(([firstReason], [secondReason]) =>
				firstReason.localeCompare(secondReason)))
		}
	};
}
