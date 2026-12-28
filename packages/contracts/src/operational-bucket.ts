export const OPERATIONAL_BUCKET_RULE_VERSION = 'operational-bucket-v9';
export const GAMAS_OPERATIONAL_BUCKET_RULE_VERSION = 'operational-bucket-v6';
const ADDITIONAL_CHANNEL_RULE_VERSION = 'operational-bucket-v7';

export const gamasTicketTypes = ['GAMAS', 'GAMAS FEEDER', 'GAMAS GPON', 'GAMAS DISTRIBUSI', 'GAMAS ODP'] as const;
const gamasSubtypeSet = new Set<string>(gamasTicketTypes);

const operationalBucketPrecedence = [
	'gamas',
	'obsolete',
	'sqm_update',
	'non_technical',
	'non_kpi_unspec',
	'kpi_proactive',
	'kpi_customer'
] as const;

type MatchedOperationalBucket = (typeof operationalBucketPrecedence)[number];
export type OperationalBucket = MatchedOperationalBucket | 'unknown';

export interface OperationalBucketFacts {
	readonly sourceTicket?: string | null;
	readonly channel?: string | null;
	readonly classificationFlag?: string | null;
	readonly classificationPath?: string | null;
	readonly ticketTypeOne?: string | null;
	readonly ticketTypeTwo?: string | null;
	readonly sqmUpdateReason?: string | null;
}

const customerTicketTypes = new Set([
	'REGULER', 'DATIN', 'NON DATIN', 'TSEL', 'VPN IP', 'CCAN', 'REGULAR', 'DWDM',
	'DIGITAL_SPBU', 'DIGITAL SPBU', 'ASTINET', 'METRO-E', 'INDIBIZ', 'WIFI-ID', 'TOP OLO'
]);

const nonTechnicalTicketTypes = new Set([
	'PERMINTAAN', 'INFRACARE', 'BILLING', 'DIGITAL_SPBU', 'DIGITAL SPBU', 'UNKNOWN', 'NON NUMBERING'
]);

function normalizeBucketToken(value: string | null | undefined): string {
	return value?.trim().toUpperCase() ?? '';
}

function isSqmType(ticketType: string): boolean {
	return ticketType === 'SQM' || ticketType === 'SQM-CCAN';
}

function isAdditionalUnspecMatch(ticketType: string, channel: string | undefined): boolean {
	return ticketType === 'UNSPEC B2B' && channel === '50';
}

export function operationalBucketRuleVersion(
	bucket: OperationalBucket,
	typeOne: string | null,
	channel: string | null,
	sourceTicket: string | null = null
): string {
	const type = normalizeBucketToken(typeOne);
	const channelCode = channel?.trim();
	const source = normalizeBucketToken(sourceTicket);
	if (bucket === 'gamas') return GAMAS_OPERATIONAL_BUCKET_RULE_VERSION;
	if (bucket === 'kpi_customer' && customerTicketTypes.has(type)) return OPERATIONAL_BUCKET_RULE_VERSION;
	if ((bucket === 'non_kpi_unspec' && source === 'PROACTIVE' && isAdditionalUnspecMatch(type, channelCode)) ||
		(bucket === 'kpi_proactive' && source === 'PROACTIVE' && channelCode === '36' && isSqmType(type))) return ADDITIONAL_CHANNEL_RULE_VERSION;
	if ((bucket === 'non_kpi_unspec' && type === 'UNSPEC') ||
		(bucket === 'non_technical' && nonTechnicalTicketTypes.has(type)) ||
		(bucket === 'kpi_proactive' && (type === 'TSEL' || type === 'TOP OLO' || isSqmType(type)))) return OPERATIONAL_BUCKET_RULE_VERSION;
	return 'operational-bucket-v5';
}

export function isGamasTicketType(ticketTypeOne: string | null | undefined, ticketTypeTwo: string | null | undefined): boolean {
	return normalizeBucketToken(ticketTypeOne) === 'GAMAS' || gamasSubtypeSet.has(normalizeBucketToken(ticketTypeTwo));
}

export function resolveOperationalBucket(matches: ReadonlySet<MatchedOperationalBucket>): OperationalBucket {
	return operationalBucketPrecedence.find((bucket) => matches.has(bucket)) ?? 'unknown';
}

/** Classifies operational membership independently of ticket lifecycle and TTR. */
export function classifyOperationalBucket(facts: OperationalBucketFacts): OperationalBucket {
	if (isGamasTicketType(facts.ticketTypeOne, facts.ticketTypeTwo)) return 'gamas';
	if (typeof facts.sqmUpdateReason === 'string' && facts.sqmUpdateReason.trim().length > 0) return 'sqm_update';
	const sourceTicket = normalizeBucketToken(facts.sourceTicket);
	const classificationFlag = normalizeBucketToken(facts.classificationFlag);
	const inputTicketType = normalizeBucketToken(facts.ticketTypeOne);
	const ticketType = inputTicketType === 'RESELLER' ? 'INDIBIZ' : inputTicketType;
	const ticketTypeTwo = normalizeBucketToken(facts.ticketTypeTwo);
	const channel = facts.channel?.trim();
	const customerSource = sourceTicket === 'CUSTOMER';
	const proactiveSource = sourceTicket === 'PROACTIVE';
	const missingSource = sourceTicket.length === 0;
	const technical = classificationFlag === 'TECHNICAL';
	const technicalSqm = technical && isSqmType(ticketType);
	const matches = new Set<MatchedOperationalBucket>();
	if (ticketType === 'PREMAN' && ticketTypeTwo === 'PREMAN') matches.add('kpi_proactive');
	if (ticketType === 'UNKNOWN' && ticketTypeTwo === 'UNKNOWN') matches.add('non_technical');
	if (ticketType === 'UNSPEC' && ticketTypeTwo === 'UNSPEC') matches.add('non_kpi_unspec');

	if (normalizeBucketToken(facts.classificationPath) === 'Z_PERMINTAAN_044') matches.add('obsolete');
	if ((customerSource || proactiveSource) &&
		(classificationFlag === 'NONTECHNICAL' || classificationFlag === 'NON TECHNICAL' ||
			classificationFlag === 'BILLING' || nonTechnicalTicketTypes.has(ticketType)) ||
		((missingSource || customerSource || proactiveSource) &&
			(ticketType === 'PERMINTAAN' || ticketType === 'INFRACARE'))) matches.add('non_technical');
	if (proactiveSource && technical && ((channel === '28' &&
		(ticketType === 'UNSPEC' || ticketType === 'UNSPEC B2B')) ||
		isAdditionalUnspecMatch(ticketType, channel))) matches.add('non_kpi_unspec');
	if (technicalSqm && (proactiveSource || (missingSource &&
		(channel === '28' || channel === '36' || channel === '50' || channel === '83')))) matches.add('kpi_proactive');
	if (proactiveSource && technical && (ticketType === 'TSEL' || ticketType === 'TOP OLO')) matches.add('kpi_proactive');
	if ((customerSource || missingSource) && customerTicketTypes.has(ticketType)) matches.add('kpi_customer');

	return resolveOperationalBucket(matches);
}
