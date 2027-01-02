import type { SQL } from 'bun';
import { setTimeout as delay } from 'node:timers/promises';
import { jakartaDate, type IofnLevel } from '@dompis/contracts';
import { createIofnSnapshotWriter } from '@dompis/db';

const dayMs = 86_400_000;
const captureLevels: readonly IofnLevel[] = ['branch', 'region', 'area', 'service_area', 'workzone'];

export async function runIofnDailySnapshots(client: SQL, signal: AbortSignal) {
	const capture = createIofnSnapshotWriter(client);
	let lastDay = '';
	while (!signal.aborted) {
		const now = new Date();
		const day = jakartaDate(now);
		const scheduled = Date.parse(`${day}T23:59:00+07:00`);
		const due = lastDay === day ? scheduled + dayMs : scheduled;
		if (now.getTime() < due) {
			try { await delay(due - now.getTime(), undefined, { signal }); }
			catch (error) { if (!signal.aborted) throw error; }
			continue;
		}
		lastDay = day;
		const month = day.slice(0, 7);
		const previousMonth = new Date(Date.parse(`${month}-01T00:00:00+07:00`) - dayMs);
		for (const level of captureLevels) {
			for (const reportMonth of [month, jakartaDate(previousMonth).slice(0, 7)]) {
				const capturedAt = new Date();
				if (signal.aborted || jakartaDate(capturedAt) !== day) break;
				try { await capture(reportMonth, level, capturedAt); }
				catch { console.error({ event: 'iofn_daily_snapshot_failed', reportMonth, level }); }
			}
		}
	}
}
