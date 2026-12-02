import { eq } from 'drizzle-orm';
import { Elysia, sse } from 'elysia';
import { database, listenForTicketChanges, schema } from '@dompis/db';
import { createPermissionGuard } from './permission-guard';
import { TICKET_READ_PERMISSION } from './tickets';
import {
	createTicketRevisionEvents,
	type TicketRevisionStreamDependencies
} from './ticket-revision-stream';

type TicketRevisionDatabase = NonNullable<typeof database>;
type TicketRevisionListen = TicketRevisionStreamDependencies['listen'];

function defaultListen(_databaseConnection: TicketRevisionDatabase): TicketRevisionListen {
	return listenForTicketChanges;
}

export function createTicketRevisionEventRoutes(
	databaseConnection: TicketRevisionDatabase | undefined,
	listen?: TicketRevisionListen
) {
	return new Elysia({ name: 'dompis-ticket-revision-events' })
		.use(createPermissionGuard(databaseConnection))
		.get('/api/tickets/events', ({ request, set }) => {
			set.headers['cache-control'] = 'private, no-store';
			if (!databaseConnection) {
				set.status = 503;
				return { error: 'ticket_data_unavailable' as const };
			}
			const dependencies: TicketRevisionStreamDependencies = {
				listen: listen ?? defaultListen(databaseConnection),
				readCurrentRevision: async () => {
					const [current] = await databaseConnection.select({ revision: schema.syncRevision.revision })
						.from(schema.syncRevision).where(eq(schema.syncRevision.singleton, true)).limit(1);
					return current?.revision ?? 0;
				}
			};
			const revisionEvents = (async function* () {
				for await (const event of createTicketRevisionEvents(request.signal, dependencies)) {
					yield sse(event);
				}
			})();
			return sse(revisionEvents);
		}, { requirePermission: TICKET_READ_PERMISSION });
}
