import { expect, test } from 'bun:test';
import { classifyOperationalBucket, operationalBucketRuleVersion, resolveOperationalBucket, type OperationalBucket, type OperationalBucketFacts } from './operational-bucket';

const proactive = { sourceTicket: 'PROACTIVE', classificationFlag: 'TECHNICAL' } as const;
const customer = { sourceTicket: 'CUSTOMER', classificationFlag: 'TECHNICAL' } as const;

const bucketFixtures: ReadonlyArray<{ description: string; facts: OperationalBucketFacts; expected: OperationalBucket }> = [
	{ description: 'Unspec uses type one', facts: { ...proactive, channel: '28', ticketTypeOne: 'UNSPEC' }, expected: 'non_kpi_unspec' },
	{ description: 'Unspec B2B matches', facts: { ...proactive, channel: '28', ticketTypeOne: 'UNSPEC B2B' }, expected: 'non_kpi_unspec' },
	{ description: 'missing type one cannot enter Unspec', facts: { ...proactive, channel: '28' }, expected: 'unknown' },
	{ description: 'SQM channel 50 is Proactive', facts: { ...proactive, channel: '50', ticketTypeOne: 'SQM' }, expected: 'kpi_proactive' },
	{ description: 'SQM-CCAN channel 83 is Proactive', facts: { ...proactive, channel: '83', ticketTypeOne: 'SQM-CCAN' }, expected: 'kpi_proactive' },
	{ description: 'SQM channel 28 is Proactive', facts: { ...proactive, channel: '28', ticketTypeOne: 'SQM' }, expected: 'kpi_proactive' },
	{ description: 'SQM-CCAN channel 28 is Proactive', facts: { ...proactive, channel: '28', ticketTypeOne: 'SQM-CCAN' }, expected: 'kpi_proactive' },
	{ description: 'channel 28 UNSPEC stays Unspec instead of Proactive', facts: { ...proactive, channel: '28', ticketTypeOne: 'UNSPEC' }, expected: 'non_kpi_unspec' },
	{ description: 'channel 28 UNSPEC B2B stays Unspec instead of Proactive', facts: { ...proactive, channel: '28', ticketTypeOne: 'UNSPEC B2B' }, expected: 'non_kpi_unspec' },
	{ description: 'channel 50 technical UNSPEC B2B goes to Unspec', facts: { ...proactive, channel: '50', ticketTypeOne: 'UNSPEC B2B' }, expected: 'non_kpi_unspec' },
	{ description: 'channel 50 plain UNSPEC remains outside Unspec', facts: { ...proactive, channel: '50', ticketTypeOne: 'UNSPEC' }, expected: 'unknown' },
	{ description: 'channel 50 UNSPEC B2B still requires the technical category', facts: { ...proactive, channel: '50', ticketTypeOne: 'UNSPEC B2B', classificationFlag: null }, expected: 'unknown' },
	{ description: 'channel 36 technical SQM goes to Proactive', facts: { ...proactive, channel: '36', ticketTypeOne: 'SQM' }, expected: 'kpi_proactive' },
	{ description: 'channel 36 technical SQM-CCAN goes to Proactive', facts: { ...proactive, channel: '36', ticketTypeOne: 'SQM-CCAN' }, expected: 'kpi_proactive' },
	{ description: 'channel 36 SQM still requires PROACTIVE source', facts: { ...customer, channel: '36', ticketTypeOne: 'SQM' }, expected: 'unknown' },
	{ description: 'technical Proactive TSEL is Proactive on channel 36', facts: { ...proactive, channel: '36', ticketTypeOne: 'TSEL', ticketTypeTwo: 'TSEL' }, expected: 'kpi_proactive' },
	{ description: 'technical Proactive TSEL is Proactive on channel 78', facts: { ...proactive, channel: '78', ticketTypeOne: 'TSEL', ticketTypeTwo: 'TSEL' }, expected: 'kpi_proactive' },
	{ description: 'manual SQM Update still takes precedence on channel 36', facts: { ...proactive, channel: '36', ticketTypeOne: 'SQM', sqmUpdateReason: 'synthetic reason' }, expected: 'sqm_update' },
	{ description: 'eligible Customer is Technical', facts: { ...customer, ticketTypeOne: 'REGULER' }, expected: 'kpi_customer' },
	{ description: 'Customer technical TOP OLO is in Customer bucket regardless of channel', facts: { ...customer, channel: '27', ticketTypeOne: ' top olo ' }, expected: 'kpi_customer' },
	{ description: 'technical Proactive TOP OLO follows its Proactive source', facts: { ...proactive, channel: '78', ticketTypeOne: 'TOP OLO', ticketTypeTwo: 'TOP OLO' }, expected: 'kpi_proactive' },
	{ description: 'TOP OLO still requires technical category', facts: { ...customer, channel: '27', ticketTypeOne: 'TOP OLO', classificationFlag: 'NONTECHNICAL' }, expected: 'non_technical' },
	{ description: 'Customer TOP OLO uses its type when category is missing', facts: { sourceTicket: 'CUSTOMER', channel: '27', ticketTypeOne: 'TOP OLO' }, expected: 'kpi_customer' },
	{ description: 'PREMAN on both ticket types is Proactive', facts: { sourceTicket: 'CUSTOMER', classificationFlag: 'TECHNICAL', ticketTypeOne: ' preman ', ticketTypeTwo: 'PREMAN' }, expected: 'kpi_proactive' },
	{ description: 'PREMAN on only one ticket type does not trigger Proactive', facts: { sourceTicket: 'CUSTOMER', classificationFlag: 'TECHNICAL', ticketTypeOne: 'PREMAN' }, expected: 'unknown' },
	{ description: 'Customer family uses its type when category is missing', facts: { sourceTicket: 'CUSTOMER', ticketTypeOne: 'REGULER', ticketTypeTwo: 'REG' }, expected: 'kpi_customer' },
	{ description: 'missing source regular family uses the explicit type pair', facts: { ticketTypeOne: 'REGULER', ticketTypeTwo: 'REG' }, expected: 'kpi_customer' },
	{ description: 'missing source SQM with technical channel is Proactive', facts: { channel: '50', classificationFlag: 'TECHNICAL', ticketTypeOne: 'SQM', ticketTypeTwo: 'SQM' }, expected: 'kpi_proactive' },
	{ description: 'Proactive SQM-CCAN does not require a channel once its type is known', facts: { ...proactive, ticketTypeOne: 'SQM-CCAN', ticketTypeTwo: 'SQM-CCAN' }, expected: 'kpi_proactive' },
	{ description: 'plain UNSPEC family is Unspec without source or channel', facts: { ticketTypeOne: 'UNSPEC', ticketTypeTwo: 'UNSPEC' }, expected: 'non_kpi_unspec' },
	{ description: 'PERMINTAAN type is Non Technical without source', facts: { ticketTypeOne: 'PERMINTAAN', ticketTypeTwo: 'PERMINTAAN' }, expected: 'non_technical' },
	{ description: 'INFRACARE type is Non Technical even with technical category and no source', facts: { classificationFlag: 'TECHNICAL', ticketTypeOne: 'INFRACARE', ticketTypeTwo: 'INFRACARE' }, expected: 'non_technical' },
	{ description: 'UNKNOWN pair is Non Technical regardless of source and category', facts: { sourceTicket: 'FALLOUT', classificationFlag: 'TECHNICAL', ticketTypeOne: 'UNKNOWN', ticketTypeTwo: 'UNKNOWN' }, expected: 'non_technical' },
	{ description: 'known billing flag is Non Technical', facts: { sourceTicket: 'CUSTOMER', classificationFlag: 'BILLING' }, expected: 'non_technical' },
	{ description: 'missing Customer type alone is unclassified', facts: customer, expected: 'unknown' },
	{ description: 'old Reseller label is evaluated as Indibiz', facts: { ...customer, ticketTypeOne: ' reseller ' }, expected: 'kpi_customer' },
	{ description: 'blank update reason is absent', facts: { ...proactive, channel: '50', ticketTypeOne: 'SQM', sqmUpdateReason: ' ' }, expected: 'kpi_proactive' },
	{ description: 'SQM Update beats eligible Proactive', facts: { ...proactive, channel: '50', ticketTypeOne: 'SQM', sqmUpdateReason: 'synthetic reason' }, expected: 'sqm_update' },
	{ description: 'a nonblank manual SQM Update reason remains authoritative after upstream facts change', facts: { ...proactive, sourceTicket: 'CUSTOMER', channel: '28', ticketTypeOne: 'REGULER', sqmUpdateReason: 'synthetic reason' }, expected: 'sqm_update' },
	{ description: 'a nonblank SQM Update reason stays authoritative over other bucket matches', facts: { ...proactive, channel: '50', ticketTypeOne: 'SQM', sqmUpdateReason: 'synthetic reason', classificationPath: 'Z_PERMINTAAN_044' }, expected: 'sqm_update' },
	{ description: 'empty facts are unclassified', facts: {}, expected: 'unknown' }
];

for (const fixture of bucketFixtures) {
	test(fixture.description, () => expect(classifyOperationalBucket(fixture.facts)).toBe(fixture.expected));
}

test('approved precedence applies regardless of candidate insertion order', () => {
	expect(resolveOperationalBucket(new Set(['sqm_update', 'obsolete', 'gamas']))).toBe('gamas');
	expect(resolveOperationalBucket(new Set(['kpi_customer', 'kpi_proactive']))).toBe('kpi_proactive');
	expect(resolveOperationalBucket(new Set(['kpi_proactive', 'non_kpi_unspec']))).toBe('non_kpi_unspec');
	expect(resolveOperationalBucket(new Set(['non_kpi_unspec', 'non_technical']))).toBe('non_technical');
	expect(resolveOperationalBucket(new Set(['non_technical', 'sqm_update']))).toBe('sqm_update');
	expect(resolveOperationalBucket(new Set(['sqm_update', 'obsolete']))).toBe('obsolete');
	expect(resolveOperationalBucket(new Set())).toBe('unknown');
});

test('bucket rule versions change only for the newly approved cohorts', () => {
	expect(operationalBucketRuleVersion('kpi_customer', 'TOP OLO', '27')).toBe('operational-bucket-v9');
	expect(operationalBucketRuleVersion('non_kpi_unspec', 'UNSPEC B2B', '50', 'PROACTIVE')).toBe('operational-bucket-v7');
	expect(operationalBucketRuleVersion('kpi_proactive', 'SQM', '36', 'PROACTIVE')).toBe('operational-bucket-v7');
	expect(operationalBucketRuleVersion('kpi_proactive', 'SQM', '36', null)).toBe('operational-bucket-v9');
	expect(operationalBucketRuleVersion('kpi_customer', 'REGULER', '21')).toBe('operational-bucket-v9');
	expect(operationalBucketRuleVersion('non_technical', 'UNKNOWN', '28')).toBe('operational-bucket-v9');
	expect(operationalBucketRuleVersion('gamas', 'GAMAS', '50')).toBe('operational-bucket-v6');
});

test('owner-reviewed Open unknown patterns all resolve to the approved target buckets', () => {
	const groups: ReadonlyArray<{ count: number; facts: OperationalBucketFacts; expected: OperationalBucket }> = [
		{ count: 231, facts: { sourceTicket: 'CUSTOMER', ticketTypeOne: 'REGULER', ticketTypeTwo: 'REG' }, expected: 'kpi_customer' },
		{ count: 3, facts: { ticketTypeOne: 'REGULER', ticketTypeTwo: 'REG' }, expected: 'kpi_customer' },
		{ count: 18, facts: { sourceTicket: 'CUSTOMER', ticketTypeOne: 'DATIN', ticketTypeTwo: 'ASTINET K3' }, expected: 'kpi_customer' },
		{ count: 24, facts: { sourceTicket: 'CUSTOMER', ticketTypeOne: 'NON DATIN', ticketTypeTwo: 'INDIBIZ' }, expected: 'kpi_customer' },
		{ count: 1, facts: { sourceTicket: 'CUSTOMER', ticketTypeOne: 'TOP OLO', ticketTypeTwo: 'TOP OLO' }, expected: 'kpi_customer' },
		{ count: 1, facts: { sourceTicket: 'CUSTOMER', ticketTypeOne: 'VPN IP', ticketTypeTwo: 'VPN IP' }, expected: 'kpi_customer' },
		{ count: 2, facts: { sourceTicket: 'CUSTOMER', ticketTypeOne: 'NON DATIN', ticketTypeTwo: 'WIFI-ID' }, expected: 'kpi_customer' },
		{ count: 67, facts: { ticketTypeOne: 'UNSPEC', ticketTypeTwo: 'UNSPEC' }, expected: 'non_kpi_unspec' },
		{ count: 18, facts: { channel: '50', classificationFlag: 'TECHNICAL', ticketTypeOne: 'SQM', ticketTypeTwo: 'SQM' }, expected: 'kpi_proactive' },
		{ count: 29, facts: { sourceTicket: 'PROACTIVE', classificationFlag: 'TECHNICAL', ticketTypeOne: 'TSEL', ticketTypeTwo: 'TSEL' }, expected: 'kpi_proactive' },
		{ count: 1, facts: { sourceTicket: 'PROACTIVE', classificationFlag: 'TECHNICAL', ticketTypeOne: 'SQM-CCAN', ticketTypeTwo: 'SQM-CCAN' }, expected: 'kpi_proactive' },
		{ count: 2, facts: { sourceTicket: 'PROACTIVE', classificationFlag: 'TECHNICAL', ticketTypeOne: 'TOP OLO', ticketTypeTwo: 'TOP OLO' }, expected: 'kpi_proactive' },
		{ count: 42, facts: { ticketTypeOne: 'PERMINTAAN', ticketTypeTwo: 'PERMINTAAN' }, expected: 'non_technical' },
		{ count: 10, facts: { ticketTypeOne: 'INFRACARE', ticketTypeTwo: 'INFRACARE' }, expected: 'non_technical' },
		{ count: 11, facts: { sourceTicket: 'FALLOUT', classificationFlag: 'TECHNICAL', ticketTypeOne: 'UNKNOWN', ticketTypeTwo: 'UNKNOWN' }, expected: 'non_technical' }
	];
	const totals = new Map<OperationalBucket, number>();
	for (const group of groups) {
		expect(classifyOperationalBucket(group.facts)).toBe(group.expected);
		totals.set(group.expected, (totals.get(group.expected) ?? 0) + group.count);
	}
	expect(Object.fromEntries(totals)).toEqual({
		kpi_customer: 280,
		non_kpi_unspec: 67,
		kpi_proactive: 50,
		non_technical: 63
	});
	expect([...totals.values()].reduce((total, count) => total + count, 0)).toBe(460);
});

test('GAMAS family takes priority over SQM Update and Obsolete', () => {
	for (const ticketTypeTwo of ['GAMAS', ' gamas feeder ', 'GAMAS GPON', 'GAMAS DISTRIBUSI', 'GAMAS ODP']) {
		expect(classifyOperationalBucket({ ticketTypeTwo, sqmUpdateReason: 'marked', classificationPath: 'Z_PERMINTAAN_044' })).toBe('gamas');
	}
	expect(classifyOperationalBucket({ ticketTypeOne: 'GAMAS' })).toBe('gamas');
	expect(classifyOperationalBucket({ ticketTypeTwo: 'GAMAS INTERNAL' })).toBe('unknown');
});
