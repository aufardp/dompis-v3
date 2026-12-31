import {
	ticketPriorityQueueInactiveHours, ticketPriorityQueueRisks,
	type TicketPriorityQueueItem, type TicketPriorityQueueReason, type TicketPriorityQueueRisk
} from '@dompis/contracts';
import type { readTicketPriorityQueue } from '@dompis/db';
import { calculateTicketTtrView } from './ticket-ttr-view';

type QueueData = NonNullable<Awaited<ReturnType<typeof readTicketPriorityQueue>>>;
type QueueCandidate = QueueData['rows'][number];
const inactivityMs = ticketPriorityQueueInactiveHours * 3600_000;

function lastActivity(row: QueueCandidate, asOfMs: number) {
	const isValid = (time: Date | null): time is Date => time !== null && time.getTime() <= asOfMs;
	const lastLog = isValid(row.lastWorkLogAt) ? row.lastWorkLogAt : null;
	const statusAt = isValid(row.statusAt) ? row.statusAt : null;
	if (lastLog && (!statusAt || lastLog > statusAt)) return { at: lastLog, reason: 'worklog_inactive' as const };
	if (statusAt) return { at: statusAt, reason: 'status_inactive' as const };
	return { at: isValid(row.reportedAt) ? row.reportedAt : null, reason: 'no_update_recorded' as const };
}

export function rankTicketPriorityQueue(data: QueueData, asOf: Date) {
	const counts: Record<TicketPriorityQueueRisk, number> = { overdue: 0, near: 0, inactive: 0 };
	const asOfMs = asOf.getTime();
	const ranked: { id: string; orderAt: number; item: TicketPriorityQueueItem }[] = [];
	for (const row of data.rows) {
		if (row.lifecycle !== 'open') continue;
		const view = calculateTicketTtrView({ ...row, resolveDateUtc: null }, asOf);
		const deadlineAt = view.priorityCountdownState && view.priorityCountdownAt ? view.priorityCountdownAt : null;
		const activity = lastActivity(row, asOfMs);
		const stale = activity.at !== null && asOfMs - activity.at.getTime() >= inactivityMs;
		const reasons: TicketPriorityQueueReason[] = [];
		const deadlineMs = deadlineAt === null ? null : Date.parse(deadlineAt);
		let risk: TicketPriorityQueueRisk;
		if (deadlineMs !== null && deadlineMs <= asOfMs) {
			risk = 'overdue';
			reasons.push('deadline_passed');
		} else if (deadlineMs !== null && view.priorityCountdownState === 'near') {
			risk = 'near';
			reasons.push('deadline_near');
		} else if (stale) {
			risk = 'inactive';
		} else {
			continue;
		}
		if (stale) reasons.push(activity.reason);
		counts[risk]++;
		ranked.push({
			id: row.id, orderAt: risk === 'inactive' ? activity.at!.getTime() : deadlineMs!,
			item: {
				incident: row.incident, status: row.status, ownerGroup: row.ownerGroup,
				workzone: { code: data.workzone.code, name: data.workzone.name }, risk, reasons,
				deadlineAt, lastActivityAt: activity.at?.toISOString() ?? null
			}
		});
	}
	ranked.sort((a, b) => ticketPriorityQueueRisks.indexOf(a.item.risk) - ticketPriorityQueueRisks.indexOf(b.item.risk) ||
		a.orderAt - b.orderAt || a.id.localeCompare(b.id));
	return { counts, ranked };
}
