import { expect, test } from 'bun:test';
import { createTicketRevisionEvents, type TicketRevisionStreamDependencies } from './ticket-revision-stream';

function createDependencies(initialRevision = 1) {
	let onPayload: ((payload: string) => void) | undefined;
	let onReconnect: (() => Promise<void>) | undefined;
	let currentRevision = initialRevision;
	let unlistenCalls = 0;
	const dependencies: TicketRevisionStreamDependencies = {
		listen: async (payloadHandler, reconnectHandler) => {
			onPayload = payloadHandler;
			onReconnect = reconnectHandler;
			return { unlisten: async () => { unlistenCalls += 1; } };
		},
		readCurrentRevision: async () => currentRevision
	};
	return {
		dependencies,
		notify(payload: string) { onPayload?.(payload); },
		async reconnect(revision: number) {
			currentRevision = revision;
			await onReconnect?.();
		},
		get unlistenCalls() { return unlistenCalls; }
	};
}

test('subscribes before reading current revision and emits only an invalidation revision', async () => {
	const fake = createDependencies(7);
	const controller = new AbortController();
	const events = createTicketRevisionEvents(controller.signal, fake.dependencies);
	const first = await events.next();
	expect(first.value).toEqual({ event: 'tickets_changed', id: '7', data: { revision: 7 } });
	fake.notify('8');
	const next = await events.next();
	expect(next.value).toEqual({ event: 'tickets_changed', id: '8', data: { revision: 8 } });
	await events.return(undefined);
	expect(fake.unlistenCalls).toBe(1);
});

test('ignores malformed, unsafe, duplicate and lower notification revisions', async () => {
	const fake = createDependencies(4);
	const controller = new AbortController();
	const events = createTicketRevisionEvents(controller.signal, fake.dependencies);
	await events.next();
	fake.notify('not-a-number');
	fake.notify('9007199254740992');
	fake.notify('4');
	fake.notify('3');
	fake.notify('6');
	expect((await events.next()).value).toEqual({ event: 'tickets_changed', id: '6', data: { revision: 6 } });
	await events.return(undefined);
});

test('catches up after listener reconnect and releases the subscription when aborted', async () => {
	const fake = createDependencies(2);
	const controller = new AbortController();
	const events = createTicketRevisionEvents(controller.signal, fake.dependencies);
	expect((await events.next()).value).toMatchObject({ id: '2' });
	await fake.reconnect(9);
	expect((await events.next()).value).toEqual({ event: 'tickets_changed', id: '9', data: { revision: 9 } });
	controller.abort();
	expect((await events.next()).done).toBe(true);
	expect(fake.unlistenCalls).toBe(1);
});

test('sends a payload-free heartbeat while idle and still delivers ticket revisions', async () => {
	const fake = createDependencies(7);
	const controller = new AbortController();
	const events = createTicketRevisionEvents(controller.signal, fake.dependencies, 5);
	expect((await events.next()).value).toEqual({
		event: 'tickets_changed', id: '7', data: { revision: 7 }
	});
	expect((await events.next()).value).toEqual({ event: 'heartbeat', data: '' });
	fake.notify('8');
	expect((await events.next()).value).toEqual({
		event: 'tickets_changed', id: '8', data: { revision: 8 }
	});
	controller.abort();
	expect((await events.next()).done).toBe(true);
	expect(fake.unlistenCalls).toBe(1);
});

test('rejects an invalid heartbeat interval before subscribing', async () => {
	const fake = createDependencies();
	const events = createTicketRevisionEvents(new AbortController().signal, fake.dependencies, 0);
	await expect(events.next()).rejects.toThrow('ticket_revision_heartbeat_interval_invalid');
	expect(fake.unlistenCalls).toBe(0);
});
