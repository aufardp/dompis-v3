import type { SQL } from 'bun';
import type { NossaWindowResource } from '@dompis/contracts';
import { formatNossaWibSecond } from './nossa-adaptive-window';
import type { NossaSyncCycleResult } from './nossa-sync-cycle';

const week = 7 * 86400;
type Position = 'nossa_week_review' | 'nossa_incident_review';
export interface ReviewRequest {
	resource: NossaWindowResource;
	dateFrom: string;
	dateTo: string;
	limit: number;
	incident?: string;
	onePage?: boolean;
}
type Run = (request: ReviewRequest) => Promise<NossaSyncCycleResult | undefined>;

async function position(database: SQL, stream: Position) {
	const [row] = await database`SELECT state FROM public.nossa_review_positions WHERE stream=${stream}`;
	if (!row) throw new Error('review_position_missing');
	return row.state as Record<string, unknown>;
}

async function save(database: SQL, stream: Position, state: Record<string, unknown>) {
	await database`UPDATE public.nossa_review_positions SET state=${JSON.stringify(state)}::text::jsonb WHERE stream=${stream}`;
}

export async function reviewOldIncident(database: SQL, now: number, run: Run) {
	const key = 'nossa_incident_review';
	const state = await position(database, key);
	const [ticket] = await database`SELECT incident FROM public.tickets
		WHERE lifecycle='open' AND (status_at IS NULL OR status_at < ${new Date(now - week * 1000)})
		AND incident > ${typeof state.after === 'string' ? state.after : ''}
		AND incident ~ '^[A-Z0-9_-]{1,32}$' ORDER BY incident LIMIT 1`;
	if (ticket) {
		const incident = String(ticket.incident);
		const bound = formatNossaWibSecond(Math.floor(now / 1000));
		for (const resource of ['nossa', 'nossa_closed'] as const) {
			const result = await run({ resource, incident, limit: 1000, dateFrom: bound, dateTo: bound });
			if (result?.scanState !== 'observed_end' || result.rejected ||
				result.observations.some(row => row.incident === incident)) break;
		}
	}
	// Each attempt gets a turn, including misses or failures, on the next pass.
	await save(database, key, { after: ticket?.incident ?? '' });
}

export async function reviewWeek(database: SQL, now: number, run: Run) {
	const key = 'nossa_week_review';
	const state = await position(database, key);
	const end = typeof state.end === 'number' ? state.end : Math.floor(now / 1000);
	const start = typeof state.start === 'number' ? state.start : end - week;
	const width = typeof state.width === 'number' ? state.width : 3600;
	const stop = Math.min(end, start + width);
	const resource = state.resource === 'nossa_closed' ? 'nossa_closed' : 'nossa';
	await save(database, key, { start, end, resource, width });
	const result = await run({ resource, dateFrom: formatNossaWibSecond(start),
		dateTo: formatNossaWibSecond(stop - 1), limit: 1000, onePage: width > 1 });
	if (result?.failureReason === 'review_page_budget') {
		await save(database, key, { start, end, resource, width: Math.max(1, Math.floor(width / 2)) });
		return;
	}
	if (result?.scanState !== 'observed_end') return;
	const next = resource === 'nossa' ? { start, end, width, resource: 'nossa_closed' } :
		stop < end ? { start: stop, end, resource: 'nossa' } : {};
	await save(database, key, next);
}
