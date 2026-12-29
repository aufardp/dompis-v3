export const TSEL_CNQ_TYPE = 'TSEL CNQ';
export const TSEL_CNQ_TTR_HOURS = 6;
export const TSEL_CNQ_RULE_VERSION = 'tsel-cnq-v2';

export function isTselCnqTicketType(ticketType: unknown): boolean {
	return typeof ticketType === 'string' && ticketType.trim().toUpperCase().replace(/[\s_-]+/g, ' ') === TSEL_CNQ_TYPE;
}
