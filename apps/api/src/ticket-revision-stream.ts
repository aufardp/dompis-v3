export interface TicketRevisionSubscription {
	unlisten(): Promise<void>;
}

export interface TicketRevisionStreamDependencies {
	listen(
		onPayload: (payload: string) => void,
		onReconnect: () => Promise<void>
	): Promise<TicketRevisionSubscription>;
	readCurrentRevision(): Promise<number>;
}

interface TicketRevisionEvent {
	readonly event: 'tickets_changed';
	readonly id: string;
	readonly data: { readonly revision: number };
}

interface TicketRevisionHeartbeatEvent {
	readonly event: 'heartbeat';
	readonly data: '';
}

type TicketRevisionStreamEvent = TicketRevisionEvent | TicketRevisionHeartbeatEvent;
type MailboxResult =
	| { readonly type: 'revision'; readonly revision: number }
	| { readonly type: 'heartbeat' }
	| { readonly type: 'closed' };

const DEFAULT_HEARTBEAT_INTERVAL_MS = 25_000;

class RevisionMailbox {
	private pendingRevision: number | null = null;
	private wake: ((result: MailboxResult) => void) | null = null;

	offer(revision: number): void {
		if (!Number.isSafeInteger(revision) || revision < 0 ||
			(this.pendingRevision !== null && revision <= this.pendingRevision)) return;
		this.pendingRevision = revision;
		if (this.wake) {
			const wake = this.wake;
			this.wake = null;
			const pendingRevision = this.pendingRevision;
			this.pendingRevision = null;
			wake({ type: 'revision', revision: pendingRevision });
		}
	}

	take(signal: AbortSignal, heartbeatIntervalMs: number): Promise<MailboxResult> {
		if (this.pendingRevision !== null) {
			const revision = this.pendingRevision;
			this.pendingRevision = null;
			return Promise.resolve({ type: 'revision', revision });
		}
		if (signal.aborted) return Promise.resolve({ type: 'closed' });
		return new Promise((resolve) => {
			let settled = false;
			const timer = setTimeout(() => finish({ type: 'heartbeat' }), heartbeatIntervalMs);
			const finish = (result: MailboxResult) => {
				if (settled) return;
				settled = true;
				clearTimeout(timer);
				signal.removeEventListener('abort', abort);
				this.wake = null;
				resolve(result);
			};
			const abort = () => finish({ type: 'closed' });
			this.wake = finish;
			signal.addEventListener('abort', abort, { once: true });
		});
	}
}

function parseRevision(payload: string): number | null {
	if (!/^(?:0|[1-9][0-9]*)$/.test(payload)) return null;
	const parsed = Number(payload);
	return Number.isSafeInteger(parsed) ? parsed : null;
}

/** Stream compact revision invalidations only; ticket data is always fetched through scoped APIs. */
export async function* createTicketRevisionEvents(
	signal: AbortSignal,
	dependencies: TicketRevisionStreamDependencies,
	heartbeatIntervalMs = DEFAULT_HEARTBEAT_INTERVAL_MS
): AsyncGenerator<TicketRevisionStreamEvent> {
	if (!Number.isSafeInteger(heartbeatIntervalMs) || heartbeatIntervalMs < 1) {
		throw new RangeError('ticket_revision_heartbeat_interval_invalid');
	}
	if (signal.aborted) return;
	const mailbox = new RevisionMailbox();
	let lastRevision = -1;
	let subscription: TicketRevisionSubscription | undefined;
	try {
		subscription = await dependencies.listen((payload) => {
			const revision = parseRevision(payload);
			if (revision !== null) mailbox.offer(revision);
		}, async () => {
			try {
				mailbox.offer(await dependencies.readCurrentRevision());
			} catch {
				console.error({ event: 'ticket_revision_catchup_failed' });
			}
		});
		mailbox.offer(await dependencies.readCurrentRevision());
		while (!signal.aborted) {
			const result = await mailbox.take(signal, heartbeatIntervalMs);
			if (result.type === 'closed') return;
			if (result.type === 'heartbeat') {
				yield { event: 'heartbeat', data: '' };
				continue;
			}
			const revision = result.revision;
			if (revision <= lastRevision) continue;
			lastRevision = revision;
			yield { event: 'tickets_changed', id: String(revision), data: { revision } };
		}
	} finally {
		await subscription?.unlisten();
	}
}
