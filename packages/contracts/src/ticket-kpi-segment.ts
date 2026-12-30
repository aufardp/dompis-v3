export const TICKET_KPI_SEGMENT_RULE_VERSION = 'ticket-kpi-segment-v1';

export type TicketKpiSegment = 'b2c' | 'b2b' | 'netral' | 'unknown';

export interface TicketKpiSegmentFacts {
	readonly ticketTypeTwo: string | null;
	readonly customerSegment: string | null;
}

const neutralTicketTypes = new Set([
	'unknown',
	'digital-spbu',
	'non-numbering',
	'billing',
	'infracare',
	'gamas',
	'gamas-feeder',
	'gamas-gpon',
	'gamas-distribusi',
	'gamas-odp',
	'preman'
]);

const businessToConsumerTicketTypes = new Set([
	'reg',
	'reguler',
	'regular',
	'reg-/-reguler',
	'customer',
	'customerr',
	'cust',
	'custoner',
	'hvc',
	'hvc-gold',
	'hvc-platinum',
	'hvc-diamond',
	'sqm',
	'unspec',
	'unspecified'
]);

const businessToBusinessTicketTypes = new Set([
	'sqm-ccan',
	'sqmccan',
	'ccan',
	'indibiz',
	'indi-biz',
	'indibiz-pro',
	'pro',
	'datin',
	'datin-enterprise',
	'enterprise',
	'astinet',
	'non-datin',
	'wifi-id',
	'wifi',
	'wifiid',
	'tsel',
	'tsel-critical',
	'tsel-major',
	'tsel-minor',
	'tsel-low',
	'tsel-premium-site',
	'tsel-cnq',
	'top-olo',
	'vpn-ip',
	'vpnip',
	'metro-e',
	'dwdm',
	'sip-trunk',
	'siptrunk',
	'ip-transit',
	'iptransit',
	'unspec-b2b'
]);

function normalizeTicketKpiType(ticketTypeTwo: string | null): string {
	return ticketTypeTwo?.trim().toLowerCase().replace(/[\s_]+/g, '-') ?? '';
}

function normalizeTicketCustomerSegment(customerSegment: string | null): string {
	return customerSegment?.trim().toUpperCase() ?? '';
}

function removeDatinTierSuffix(normalizedTicketType: string): string {
	return normalizedTicketType.replace(/-k[123]$/, '');
}

/** Classifies KPI segment from the resolved type 2 and uses customer segment for the PERMINTAAN family. */
export function classifyTicketKpiSegment(ticketKpiSegmentFacts: TicketKpiSegmentFacts): TicketKpiSegment {
	const normalizedTicketType = normalizeTicketKpiType(ticketKpiSegmentFacts.ticketTypeTwo);
	if (!normalizedTicketType) return 'unknown';
	if (neutralTicketTypes.has(normalizedTicketType)) return 'netral';

	if (normalizedTicketType === 'retensi' || normalizedTicketType === 'permintaan' || normalizedTicketType.startsWith('permintaan-')) {
		const normalizedCustomerSegment = normalizeTicketCustomerSegment(ticketKpiSegmentFacts.customerSegment);
		return normalizedCustomerSegment === 'DCS' || normalizedCustomerSegment === 'PL-TSEL' ? 'b2c' : 'b2b';
	}

	if (businessToConsumerTicketTypes.has(normalizedTicketType)) return 'b2c';

	const normalizedTypeWithoutDatinTier = removeDatinTierSuffix(normalizedTicketType);
	if (businessToBusinessTicketTypes.has(normalizedTicketType) ||
		businessToBusinessTicketTypes.has(normalizedTypeWithoutDatinTier)) return 'b2b';

	return 'unknown';
}
