import { expect, test } from 'bun:test';
import { superviseWorkerTasks } from './worker-task-supervisor';

test('a fatal scheduler failure aborts and drains the export task', async () => {
	const controller = new AbortController();
	const failures: string[] = [];
	let exportedDrained = false;
	const result = await superviseWorkerTasks([
		{ name: 'export', run: async () => {
			await new Promise<void>(resolve => controller.signal.addEventListener('abort', () => resolve(), { once: true }));
			exportedDrained = true;
		} },
		{ name: 'nossa', run: async () => { throw new Error('fixture'); } }
	], controller, 500, name => failures.push(name));
	expect(result).toEqual({ failed: true, timedOut: false });
	expect(exportedDrained).toBe(true);
	expect(failures).toEqual(['nossa']);
});

test('bounds the drain when a task ignores an operator stop', async () => {
	const controller = new AbortController();
	const supervised = superviseWorkerTasks([{ name: 'export', run: () => new Promise<void>(() => {}) }], controller, 10, () => {});
	controller.abort();
	expect(await supervised).toEqual({ failed: false, timedOut: true });
});
