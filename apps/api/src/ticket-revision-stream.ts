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

class RevisionMailbox {
	private pendingRevision: number | null = null;
	private wake: ((revision: number | null) => void) | null = null;

	offer(revision: number): void {
		if (!Number.isSafeInteger(revision) || revision < 0 ||
			(this.pendingRevision !== null && revision <= this.pendingRevision)) return;
		this.pendingRevision = revision;
		if (this.wake) {
			const wake = this.wake;
			this.wake = null;
			const pendingRevision = this.pendingRevision;
			this.pendingRevision = null;
			wake(pendingRevision);
		}
	}

	take(signal: AbortSignal): Promise<number | null> {
		if (this.pendingRevision !== null) {
			const revision = this.pendingRevision;
			this.pendingRevision = null;
			return Promise.resolve(revision);
		}
		if (signal.aborted) return Promise.resolve(null);
		return new Promise((resolve) => {
			const finish = (revision: number | null) => {
				signal.removeEventListener('abort', abort);
				this.wake = null;
				resolve(revision);
			};
			const abort = () => finish(null);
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
	dependencies: TicketRevisionStreamDependencies
): AsyncGenerator<TicketRevisionEvent> {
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
			const revision = await mailbox.take(signal);
			if (revision === null) return;
			if (revision <= lastRevision) continue;
			lastRevision = revision;
			yield { event: 'tickets_changed', id: String(revision), data: { revision } };
		}
	} finally {
		await subscription?.unlisten();
	}
}
