import { TSEL_CNQ_TYPE, TSEL_CNQ_TTR_HOURS } from './tsel-cnq';
import { parseSourceTimestamp } from './source-timestamp';
import { classifyTicketLifecycle } from './ticket-lifecycle';
import { compareTicketTtrDeadline } from './ticket-ttr-compliance-utils';

export interface B2bTtrComplianceFacts {
	readonly status: string | null;
	readonly ticketTypeOne: unknown;
	readonly ticketTypeTwo: unknown;
	readonly ticketIdGamas: unknown;
	readonly reportedDate: unknown;
	readonly resolveDate: unknown;
}

export interface B2bTtrComplianceResult {
	readonly status: 'comply' | 'not_comply';
	readonly thresholdHours: number;
}

export const neutralTicketTypes: ReadonlySet<string> = new Set([
	'UNKNOWN',
	'DIGITAL SPBU',
	'NON NUMBERING',
	'BILLING',
	'INFRACARE',
	'GAMAS',
	'GAMAS FEEDER',
	'GAMAS GPON',
	'GAMAS DISTRIBUSI',
	'GAMAS ODP',
	'PREMAN'
]);

export const ticketTypeThresholds: ReadonlyMap<string, number> = new Map<string, number>([
	['INDIBIZ', 24],
	['NON DATIN', 24],
	['WIFI ID', 24],
	['PERMINTAAN', 24],
	['UNSPEC B2B', 24],
	['TSEL', 24],
	['TSEL LOW', 24],
	['TSEL MINOR', 16],
	['TSEL MAJOR', 8],
	['TSEL CRITICAL', 4],
	['TSEL PREMIUM SITE', 2],
	[TSEL_CNQ_TYPE, TSEL_CNQ_TTR_HOURS],
	['SQM CCAN', 4],
	['DWDM', 7.2],
	['SIP TRUNK', 10],
	['ASTINET', 1.5],
	['METRO E', 1.5],
	['VPN IP', 1.5],
	['VPNIP', 1.5],
	['IP TRANSIT', 1.5]
]);

export const datinFamilyTicketTypes: ReadonlySet<string> = new Set(['DATIN', 'ASTINET', 'METRO E', 'VPN IP', 'VPNIP', 'IP TRANSIT']);

function normalizeTicketType(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const normalizedValue = value.trim().toUpperCase().replace(/[\s_-]+/g, ' ');
	return normalizedValue.length > 0 ? normalizedValue : null;
}

function resolveDatinFamilyThresholdHours(ticketTypeOne: string | null, ticketTypeTwo: string | null): number | null {
	const ticketTypeTwoBase = ticketTypeTwo?.replace(/\s+K[123]$/, '') ?? null;
	const isDatinFamily = ticketTypeOne === 'DATIN' ||
		(ticketTypeTwoBase !== null && datinFamilyTicketTypes.has(ticketTypeTwoBase));
	if (!isDatinFamily || ticketTypeTwoBase === 'SIP TRUNK') return null;

	if (ticketTypeTwo !== null && /(?:^|\s)K3$/.test(ticketTypeTwo)) return 7.2;
	if (ticketTypeTwo !== null && /(?:^|\s)K2$/.test(ticketTypeTwo)) return 3.6;
	return 1.5;
}

/** Resolve the verified B2B threshold precedence; neutral/unknown types are not evaluated. */
export function resolveB2bTicketTtrThresholdHours(
	ticketTypeOneValue: unknown,
	ticketTypeTwoValue: unknown,
	ticketIdGamas: unknown
): number | null {
	const ticketTypeOne = normalizeTicketType(ticketTypeOneValue);
	const ticketTypeTwo = normalizeTicketType(ticketTypeTwoValue);
	if (ticketTypeOne === null && ticketTypeTwo === null) return null;
	if ((ticketTypeOne !== null && neutralTicketTypes.has(ticketTypeOne)) ||
		(ticketTypeTwo !== null && neutralTicketTypes.has(ticketTypeTwo))) return null;

	if (ticketTypeTwo === 'TOP OLO') {
		return typeof ticketIdGamas === 'string' && ticketIdGamas.trim().length > 0 ? 7 : 4;
	}

	const datinFamilyThresholdHours = resolveDatinFamilyThresholdHours(ticketTypeOne, ticketTypeTwo);
	if (datinFamilyThresholdHours !== null) return datinFamilyThresholdHours;

	return (ticketTypeTwo === null ? null : ticketTypeThresholds.get(ticketTypeTwo)) ??
		(ticketTypeOne === null ? null : ticketTypeThresholds.get(ticketTypeOne)) ?? null;
}

/** Evaluate B2B compliance using reported time, closed status and the resolved catalog threshold. */
export function evaluateB2bTicketTtrCompliance(
	facts: B2bTtrComplianceFacts
): B2bTtrComplianceResult | null {
	if (classifyTicketLifecycle(facts.status) !== 'closed') return null;

	const thresholdHours = resolveB2bTicketTtrThresholdHours(
		facts.ticketTypeOne,
		facts.ticketTypeTwo,
		facts.ticketIdGamas
	);
	if (thresholdHours === null) return null;

	const parsedReportedDate = parseSourceTimestamp(facts.reportedDate);
	const parsedResolveDate = parseSourceTimestamp(facts.resolveDate);
	if (!parsedReportedDate.ok || !parsedResolveDate.ok) return null;
	if (normalizeTicketType(facts.ticketTypeTwo) === 'SQM CCAN') {
		const reportedDate = new Date(parsedReportedDate.utcTimestamp);
		const reportedHourInWib = (reportedDate.getUTCHours() + 7) % 24;
		if (reportedHourInWib < 8 || reportedHourInWib >= 17) return null;
	}

	const complianceStatus = compareTicketTtrDeadline(
		parsedReportedDate.utcTimestamp,
		parsedResolveDate.utcTimestamp,
		thresholdHours
	);
	if (complianceStatus === null) return null;
	return {
		status: complianceStatus,
		thresholdHours
	};
}
