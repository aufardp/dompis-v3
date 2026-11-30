import type { createSourceVlookupResolver } from './source-vlookup';

export interface TicketTypeFacts {
	readonly customerSegment: string | null;
	readonly sourceTicket: string | null;
	readonly serviceType: string | null;
	readonly serviceNo: string | null;
	readonly realm: string | null;
	readonly channel: string | null;
	readonly customerType: string | null;
	readonly symptom: string | null;
	readonly summary: string | null;
	readonly classificationPath: string | null;
	readonly datinServiceIdDescription: string | null;
}

type CatalogResolver = ReturnType<typeof createSourceVlookupResolver>;

interface TicketTypeCandidate {
	readonly ticketTypeOne: string | null;
	readonly ticketTypeTwo: string | null;
	readonly reason: 'override' | 'catalog' | 'catalog_miss' | 'unsupported_route';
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

function normalizeTicketTypeFact(value: string | null): string {
	return value?.trim().toUpperCase() ?? '';
}

function containsFlexibleTicketTypeMarker(value: string, marker: string): boolean {
	const normalizedValue = value.toUpperCase().replace(/[^A-Z0-9]+/g, '');
	const normalizedMarker = marker.toUpperCase().replace(/[^A-Z0-9]+/g, '');
	return normalizedValue.includes(normalizedMarker);
}

function override(ticketTypeOne: string, ticketTypeTwo = ticketTypeOne): TicketTypeCandidate {
	return { ticketTypeOne, ticketTypeTwo, reason: 'override' };
}

function appendLegacyDatinTier(ticketTypeTwo: string, serviceIdDescription: string | null): string {
	const normalizedServiceIdDescription = normalizeTicketTypeFact(serviceIdDescription);
	const tierSuffix = normalizedServiceIdDescription === 'K1' || normalizedServiceIdDescription === 'K2'
		? normalizedServiceIdDescription : 'K3';
	return `${ticketTypeTwo} ${tierSuffix}`;
}

/** Evaluates verified candidates without rewriting stored history or assuming a DATIN tier. */
export function classifyTicketTypeCandidate(facts: TicketTypeFacts, catalog: CatalogResolver): TicketTypeCandidate {
	const segment = normalizeTicketTypeFact(facts.customerSegment);
	const source = normalizeTicketTypeFact(facts.sourceTicket);
	const serviceType = normalizeTicketTypeFact(facts.serviceType);
	const symptom = normalizeTicketTypeFact(facts.symptom);
	const summary = normalizeTicketTypeFact(facts.summary);
	const classificationPath = normalizeTicketTypeFact(facts.classificationPath);
	const isB2c = segment === 'DCS' || segment === 'PL-TSEL';

	if (symptom.includes('C_KONTEN') || /\bNON[\s_-]*TECHNICAL\b/.test(symptom)) return override('PERMINTAAN');
	if (serviceType === 'SITE') {
		return override('TSEL', tselSeverityMarkers.find(([marker]) => containsFlexibleTicketTypeMarker(summary, marker))?.[1] ?? 'TSEL');
	}
	if (segment === 'DWS') return override('TOP OLO');
	if (source === 'GAMAS') {
		return override('GAMAS', gamasSummaryMarkers.find(([marker]) => summary.includes(marker))?.[1] ?? 'GAMAS');
	}
	if (/PREMAN(?:[\s_-]?P?\d+)?\b/.test(summary)) return override('PREMAN');
	if (summary.includes('[INFRACARE]')) return override('INFRACARE');
	if (/^NON[ _-]NUMBERING$/.test(serviceType) || symptom === 'Z_NN_01_001' ||
		normalizeTicketTypeFact(facts.serviceNo) === 'NN' || classificationPath.includes('Z_NN')) {
		return override('NON NUMBERING');
	}
	if (/\bBILLING\b/.test(symptom)) return override('BILLING');
	if (isB2c && (symptom === 'TECHNICAL' || symptom.includes('PROACTIVE MAINTENANCE UNSPEC'))) return override('UNSPEC');

	const requestPath = classificationPath.includes('Z_PERMINTAAN');
	const b2bUnspecPath = classificationPath.includes('C_PROACTIVE_005_009');
	if (!isB2c && requestPath && b2bUnspecPath) {
		return { ticketTypeOne: 'PERMINTAAN', ticketTypeTwo: 'UNSPEC B2B', reason: 'override' };
	}
	if (isB2c && serviceType === 'DIGITAL_SPBU') return override('DIGITAL_SPBU');
	if (requestPath) return override('PERMINTAAN');

	if (isB2c) {
		const ticketTypeOne = catalog.findTypeOneByChannel(facts.channel);
		const normalizedTypeOne = normalizeTicketTypeFact(ticketTypeOne);
		const catalogTicketTypeTwo = (normalizedTypeOne === 'REGULER' || normalizedTypeOne === 'REGULAR')
			? catalog.findTypeTwoByCustomerType(facts.customerType) : null;
		const ticketTypeTwo = b2cPassThrough.has(normalizedTypeOne) ? ticketTypeOne :
			(normalizedTypeOne === 'REGULER' || normalizedTypeOne === 'REGULAR')
				? catalogTicketTypeTwo ?? 'REG' : null;
		return {
			ticketTypeOne: ticketTypeOne ?? 'UNKNOWN',
			ticketTypeTwo: ticketTypeTwo ?? 'UNKNOWN',
			reason: ticketTypeOne && (b2cPassThrough.has(normalizedTypeOne) || catalogTicketTypeTwo) ? 'catalog' : 'catalog_miss'
		};
	}
	if (b2bUnspecPath) return override('UNSPEC B2B');
	if (serviceType === 'DWDM') return override('DWDM');
	if (serviceType === 'DIGITAL_SPBU') return override('DIGITAL_SPBU');
	if (!facts.serviceNo?.trim()) return { ticketTypeOne: 'UNKNOWN', ticketTypeTwo: 'UNKNOWN', reason: 'unsupported_route' };
	if (source === 'PROACTIVE') return override('SQM-CCAN');
	if (source !== 'CUSTOMER') return { ticketTypeOne: 'UNKNOWN', ticketTypeTwo: 'UNKNOWN', reason: 'unsupported_route' };

	if (serviceType === 'VPN IP') {
		return { ticketTypeOne: 'VPN IP', ticketTypeTwo: 'VPN IP', reason: 'override' };
	}
	if (normalizeTicketTypeFact(facts.realm) === 'TELKOM.B2B') return override('NON DATIN', 'INDIBIZ');
	const ticketTypeTwo = catalog.findTypeTwoByServiceType(facts.serviceType);
	const normalizedTypeTwo = normalizeTicketTypeFact(ticketTypeTwo);
	const legacyDatinTypeOne = datinTypeOneLabels.has(normalizedTypeTwo.replaceAll('-', '_')) || normalizedTypeTwo.includes('DATIN');
	if (ticketTypeTwo && legacyDatinTypeOne) {
		return { ticketTypeOne: 'DATIN', ticketTypeTwo: appendLegacyDatinTier(ticketTypeTwo, facts.datinServiceIdDescription), reason: 'catalog' };
	}
	const ticketTypeOne = nonDatinCatalogLabels.has(normalizedTypeTwo) ? 'NON DATIN' : ticketTypeTwo;
	return {
		ticketTypeOne: ticketTypeOne ?? 'UNKNOWN',
		ticketTypeTwo: ticketTypeTwo ?? 'UNKNOWN',
		reason: ticketTypeTwo ? 'catalog' : 'catalog_miss'
	};
}
