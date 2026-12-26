export type WorkerTask = { name: string; run: () => Promise<void> };

export async function superviseWorkerTasks(
	tasks: readonly WorkerTask[], controller: AbortController, drainMs: number, onFailure: (name: string) => void
): Promise<{ failed: boolean; timedOut: boolean }> {
	let failed = false;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let stop: (() => void) | undefined;
	const deadline = new Promise<true>(resolve => {
		stop = () => { timer = setTimeout(() => resolve(true), drainMs); };
		if (controller.signal.aborted) stop();
		else controller.signal.addEventListener('abort', stop, { once: true });
	});
	try {
		const running = Promise.all(tasks.map(async task => {
			try {
				await task.run();
				if (!controller.signal.aborted) throw new Error('worker_task_exited');
			} catch {
				failed = true;
				controller.abort();
				onFailure(task.name);
			}
		})).then(() => false as const);
		const timedOut = await Promise.race([running, deadline]);
		return { failed, timedOut };
	} finally {
		if (timer) clearTimeout(timer);
		if (stop) controller.signal.removeEventListener('abort', stop);
	}
}
