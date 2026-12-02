import { classifyTicketLifecycle } from './ticket-lifecycle';

export type NossaTicketStream = 'open' | 'closed';

/** Endpoint stream is an independent invariant from status-derived lifecycle. */
export function doesNossaStatusMatchStream(status: string, stream: NossaTicketStream): boolean {
	return classifyTicketLifecycle(status) === stream;
}
