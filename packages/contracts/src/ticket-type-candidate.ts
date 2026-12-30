import { TSEL_CNQ_TYPE } from './tsel-cnq';
import type { createSourceVlookupResolver } from './source-vlookup';

export const TICKET_TYPE_CANDIDATE_RULE_VERSION = 'ticket-type-candidate-v1';
export const RETENSI_TICKET_TYPE_RULE_VERSION = 'retensi-ticket-type-v1';
export const TSEL_TOP_PRIORITY_RULE_VERSION = 'tsel-top-priority-v1';
const tselTopPriorityTypes = {
	LOW: 'TSEL LOW', MINOR: 'TSEL MINOR', MAJOR: 'TSEL MAJOR', PREMIUM: 'TSEL PREMIUM SITE'
} as const;
export type TselTopPriority = keyof typeof tselTopPriorityTypes;

export function normalizeTselTopPriority(value: unknown): TselTopPriority | null {
	const normalized = typeof value === 'string' ? value.trim().toUpperCase() : '';
	return Object.hasOwn(tselTopPriorityTypes, normalized) ? normalized as TselTopPriority : null;
}

export function readNossaTselTopPriority(payload: unknown): TselTopPriority | null | undefined {
	if (!payload || typeof payload !== 'object' || !Object.hasOwn(payload, 'Top_Priority')) return undefined;
	return normalizeTselTopPriority((payload as Record<string, unknown>).Top_Priority);
}

export interface TicketTypeFacts {
	readonly ownerGroup: string | null;
	readonly customerSegment: string | null;
	readonly sourceTicket: string | null;
	readonly serviceType: string | null;
	readonly serviceNo: string | null;
	readonly realm: string | null;
	readonly channel: string | null;
	readonly customerType: string | null;
	readonly symptom: string | null;
	readonly summary: string | null;
	readonly topPriority?: TselTopPriority | null;
	readonly classificationPath: string | null;
	readonly datinServiceIdDescription: string | null;
}

type CatalogResolver = ReturnType<typeof createSourceVlookupResolver>;

export interface TicketTypeCandidate {
	readonly ticketTypeOne: string | null;
	readonly ticketTypeTwo: string | null;
	readonly reason: 'override' | 'top_priority' | 'catalog' | 'catalog_miss' | 'unsupported_route';
}

const b2cPassThrough = new Set(['SQM', 'CCAN', 'CCAN-PREV', 'UNSPEC', 'PERMINTAAN', 'INFRACARE']);
const nonDatinCatalogLabels = new Set(['INDIBIZ', 'WIFI-ID', 'HVC-EBIS', 'HSI-EBIS']);
const datinTypeOneLabels = new Set(['DATIN', 'VPNIP', 'VPN_IP', 'SIP_TRUNK', 'ASTINET', 'METRO_E', 'IP_TRANSIT']);
const tselSeverityMarkers = [
	['CRITICAL', 'TSEL CRITICAL'],
	['LOW', 'TSEL LOW'],
	['MAJOR', 'TSEL MAJOR'],
	['MINOR', 'TSEL MINOR'],
	['PREMIUM SITE', 'TSEL PREMIUM SITE']
] as const;
const gamasSummaryMarkers = [
	['FEEDER', 'GAMAS FEEDER'],
	['GPON', 'GAMAS GPON'],
	['DISTRIBUSI', 'GAMAS DISTRIBUSI'],
	['ODP', 'GAMAS ODP']
] as const;

function normalizeTicketTypeFact(ticketTypeFact: string | null): string {
	return ticketTypeFact?.trim().toUpperCase() ?? '';
}

function containsFlexibleTicketTypeMarker(ticketSummary: string, marker: string): boolean {
	const normalizedTicketSummary = ticketSummary.toUpperCase().replace(/[^A-Z0-9]+/g, '');
	const normalizedMarker = marker.toUpperCase().replace(/[^A-Z0-9]+/g, '');
	return normalizedTicketSummary.includes(normalizedMarker);
}

function createTicketTypeOverrideCandidate(ticketTypeOne: string, ticketTypeTwo = ticketTypeOne): TicketTypeCandidate {
	return { ticketTypeOne, ticketTypeTwo, reason: 'override' };
}

function appendLegacyDatinTier(ticketTypeTwo: string, serviceIdDescription: string | null): string {
	const normalizedServiceIdDescription = normalizeTicketTypeFact(serviceIdDescription);
	const tierSuffix = normalizedServiceIdDescription === 'K1' || normalizedServiceIdDescription === 'K2'
		? normalizedServiceIdDescription : 'K3';
	return `${ticketTypeTwo} ${tierSuffix}`;
}

/** Evaluates verified candidates without rewriting stored history or assuming a DATIN tier. */
export function classifyTicketTypeCandidate(
	ticketTypeFacts: TicketTypeFacts,
	sourceVlookupResolver: CatalogResolver
): TicketTypeCandidate {
	if (normalizeTicketTypeFact(ticketTypeFacts.ownerGroup) === 'ERM-RETENSI') {
		return createTicketTypeOverrideCandidate('PERMINTAAN', 'RETENSI');
	}

	const normalizedCustomerSegment = normalizeTicketTypeFact(ticketTypeFacts.customerSegment);
	const normalizedSourceTicket = normalizeTicketTypeFact(ticketTypeFacts.sourceTicket);
	const normalizedServiceType = normalizeTicketTypeFact(ticketTypeFacts.serviceType);
	const normalizedSymptom = normalizeTicketTypeFact(ticketTypeFacts.symptom);
	const normalizedSummary = normalizeTicketTypeFact(ticketTypeFacts.summary);
	const normalizedClassificationPath = normalizeTicketTypeFact(ticketTypeFacts.classificationPath);
	const isBusinessToConsumerTicket = normalizedCustomerSegment === 'DCS' || normalizedCustomerSegment === 'PL-TSEL';

	if (normalizedSymptom.includes('C_KONTEN') || /\bNON[\s_-]*TECHNICAL\b/.test(normalizedSymptom)) return createTicketTypeOverrideCandidate('PERMINTAAN');
	if (normalizedServiceType === 'SITE') {
		if (/(?:^|[^A-Z0-9])CNQ(?:$|[^A-Z0-9])/.test(normalizedSummary)) {
			return createTicketTypeOverrideCandidate('TSEL', TSEL_CNQ_TYPE);
		}
		const summaryType = tselSeverityMarkers.find(([marker]) => containsFlexibleTicketTypeMarker(normalizedSummary, marker))?.[1];
		if (summaryType) return createTicketTypeOverrideCandidate('TSEL', summaryType);
		if (ticketTypeFacts.topPriority) {
			return { ticketTypeOne: 'TSEL', ticketTypeTwo: tselTopPriorityTypes[ticketTypeFacts.topPriority], reason: 'top_priority' };
		}
		return createTicketTypeOverrideCandidate('TSEL');
	}
	if (normalizedCustomerSegment === 'DWS') return createTicketTypeOverrideCandidate('TOP OLO');
	if (normalizedSourceTicket === 'GAMAS') {
		return createTicketTypeOverrideCandidate('GAMAS', gamasSummaryMarkers.find(([marker]) => normalizedSummary.includes(marker))?.[1] ?? 'GAMAS');
	}
	if (/PREMAN(?:[\s_-]?P?\d+)?\b/.test(normalizedSummary)) return createTicketTypeOverrideCandidate('PREMAN');
	if (normalizedSummary.includes('[INFRACARE]')) return createTicketTypeOverrideCandidate('INFRACARE');
	if (/^NON[ _-]NUMBERING$/.test(normalizedServiceType) || normalizedSymptom === 'Z_NN_01_001' ||
		normalizeTicketTypeFact(ticketTypeFacts.serviceNo) === 'NN' || normalizedClassificationPath.includes('Z_NN')) {
		return createTicketTypeOverrideCandidate('NON NUMBERING');
	}
	if (/\bBILLING\b/.test(normalizedSymptom)) return createTicketTypeOverrideCandidate('BILLING');
	if (isBusinessToConsumerTicket && (normalizedSymptom === 'TECHNICAL' || normalizedSymptom.includes('PROACTIVE MAINTENANCE UNSPEC'))) return createTicketTypeOverrideCandidate('UNSPEC');

	const isRequestClassificationPath = normalizedClassificationPath.includes('Z_PERMINTAAN');
	const isBusinessToBusinessUnspecPath = normalizedClassificationPath.includes('C_PROACTIVE_005_009');
	if (!isBusinessToConsumerTicket && isRequestClassificationPath && isBusinessToBusinessUnspecPath) {
		return { ticketTypeOne: 'PERMINTAAN', ticketTypeTwo: 'UNSPEC B2B', reason: 'override' };
	}
	if (isBusinessToConsumerTicket && normalizedServiceType === 'DIGITAL_SPBU') return createTicketTypeOverrideCandidate('DIGITAL_SPBU');
	if (isRequestClassificationPath) return createTicketTypeOverrideCandidate('PERMINTAAN');

	if (isBusinessToConsumerTicket) {
		const ticketTypeOne = sourceVlookupResolver.findTypeOneByChannel(ticketTypeFacts.channel);
		const normalizedTypeOne = normalizeTicketTypeFact(ticketTypeOne);
		const catalogTicketTypeTwo = (normalizedTypeOne === 'REGULER' || normalizedTypeOne === 'REGULAR')
			? sourceVlookupResolver.findTypeTwoByCustomerType(ticketTypeFacts.customerType) : null;
		const ticketTypeTwo = b2cPassThrough.has(normalizedTypeOne) ? ticketTypeOne :
			(normalizedTypeOne === 'REGULER' || normalizedTypeOne === 'REGULAR')
				? catalogTicketTypeTwo ?? 'REG' : null;
		return {
			ticketTypeOne: ticketTypeOne ?? 'UNKNOWN',
			ticketTypeTwo: ticketTypeTwo ?? 'UNKNOWN',
			reason: ticketTypeOne && (b2cPassThrough.has(normalizedTypeOne) || catalogTicketTypeTwo) ? 'catalog' : 'catalog_miss'
		};
	}
	if (isBusinessToBusinessUnspecPath) return createTicketTypeOverrideCandidate('UNSPEC B2B');
	if (normalizedServiceType === 'DWDM') return createTicketTypeOverrideCandidate('DWDM');
	if (normalizedServiceType === 'DIGITAL_SPBU') return createTicketTypeOverrideCandidate('DIGITAL_SPBU');
	if (!ticketTypeFacts.serviceNo?.trim()) return { ticketTypeOne: 'UNKNOWN', ticketTypeTwo: 'UNKNOWN', reason: 'unsupported_route' };
	if (normalizedSourceTicket === 'PROACTIVE') return createTicketTypeOverrideCandidate('SQM-CCAN');
	if (normalizedSourceTicket !== 'CUSTOMER') return { ticketTypeOne: 'UNKNOWN', ticketTypeTwo: 'UNKNOWN', reason: 'unsupported_route' };

	if (normalizedServiceType === 'VPN IP') {
		return { ticketTypeOne: 'VPN IP', ticketTypeTwo: 'VPN IP', reason: 'override' };
	}
	if (normalizeTicketTypeFact(ticketTypeFacts.realm) === 'TELKOM.B2B') return createTicketTypeOverrideCandidate('NON DATIN', 'INDIBIZ');
	const ticketTypeTwo = sourceVlookupResolver.findTypeTwoByServiceType(ticketTypeFacts.serviceType);
	const normalizedTypeTwo = normalizeTicketTypeFact(ticketTypeTwo);
	const legacyDatinTypeOne = datinTypeOneLabels.has(normalizedTypeTwo.replaceAll('-', '_')) || normalizedTypeTwo.includes('DATIN');
	if (ticketTypeTwo && legacyDatinTypeOne) {
		return { ticketTypeOne: 'DATIN', ticketTypeTwo: appendLegacyDatinTier(ticketTypeTwo, ticketTypeFacts.datinServiceIdDescription), reason: 'catalog' };
	}
	const ticketTypeOne = nonDatinCatalogLabels.has(normalizedTypeTwo) ? 'NON DATIN' : ticketTypeTwo;
	return {
		ticketTypeOne: ticketTypeOne ?? 'UNKNOWN',
		ticketTypeTwo: ticketTypeTwo ?? 'UNKNOWN',
		reason: ticketTypeTwo ? 'catalog' : 'catalog_miss'
	};
}
