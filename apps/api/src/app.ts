import { Elysia } from 'elysia';
import { randomBytes, randomUUID } from 'node:crypto';
import { closeDatabase, database, hasRequiredApiSchema } from '@dompis/db';
import type { ReadinessState } from '@dompis/contracts';
import { createAuthRoutes } from './auth';
import { createTicketRoutes } from './tickets';
import { createTicketAnalyticsRoutes } from './ticket-analytics';
import { createTicketRevisionEventRoutes } from './ticket-revision-events';
import { createUserRoutes } from './users';
import { createOrganizationImpactRoutes } from './organization-impact';
import { createAuditRoutes } from './audit';
import { createOrganizationMoveRoutes } from './organization-move';
import { createOrganizationAdminRoutes } from './organization-admin';
import { createNossaFullOpenRecoveryRoutes } from './nossa-full-open-recovery';
import { createNossaHistoricalScanRoutes } from './nossa-historical-scan';
import { createSyncControlRoutes } from './sync-control';
import { createSyncAlertRoutes } from './sync-alerts';
import { createGamasRoutes } from './gamas';
import { createPengawalanRoutes } from './pengawalan';
import { createIofnRoutes } from './iofn';
import { createReportRoutes } from './reports';
import { createNossaIncidentBatchRoutes } from './nossa-incident-batches';
import { createNossaIncidentCsvRoutes } from './nossa-incident-csv';
import { createNossaIncidentFocusRoutes } from './nossa-incident-focus';
import { parseTicketCursorSecret } from './ticket-cursor';

const MAX_REQUEST_BODY_BYTES = 16 * 1024;

function isValidAppOrigin(value: string | undefined): value is string {
	if (!value) return false;
	try {
		const origin = new URL(value);
		return (origin.protocol === 'http:' || origin.protocol === 'https:') && origin.origin === value;
	} catch {
		return false;
	}
}

function safeErrorType(error: unknown): 'TypeError' | 'RangeError' | 'SyntaxError' | 'Error' | 'unknown' {
	if (error instanceof TypeError) return 'TypeError';
	if (error instanceof RangeError) return 'RangeError';
	if (error instanceof SyntaxError) return 'SyntaxError';
	if (error instanceof Error) return 'Error';
	return 'unknown';
}

export function createApp() {
	const configuredAppOrigin = Bun.env.APP_ORIGIN;
	const appOrigin = isValidAppOrigin(configuredAppOrigin) ? configuredAppOrigin : undefined;
	const appOriginFailure = configuredAppOrigin ? 'auth_origin_invalid' as const : 'auth_origin_not_configured' as const;
	const configuredCursorSecret = Bun.env.TICKET_CURSOR_SECRET;
	const parsedCursorSecret = parseTicketCursorSecret(configuredCursorSecret);
	const ticketCursorSecret = parsedCursorSecret ?? randomBytes(32);
	const cursorSecretFailure = configuredCursorSecret !== undefined && parsedCursorSecret === null
		? 'ticket_cursor_secret_invalid' as const
		: Bun.env.NODE_ENV === 'production' && configuredCursorSecret === undefined
			? 'ticket_cursor_secret_not_configured' as const
			: null;

	return new Elysia({ serve: { maxRequestBodySize: MAX_REQUEST_BODY_BYTES } })
		.onRequest(({ set }) => {
			set.headers['x-request-id'] = randomUUID();
			set.headers['x-content-type-options'] = 'nosniff';
			set.headers['x-frame-options'] = 'DENY';
			set.headers['referrer-policy'] = 'no-referrer';
		})
		.onError(({ code, error, set }) => {
			const responseRequestId = set.headers['x-request-id'];
			const requestId = typeof responseRequestId === 'string' ? responseRequestId : randomUUID();
			const statusCode = error instanceof Error && 'status' in error &&
				typeof error.status === 'number' && error.status >= 400 && error.status <= 599
				? error.status
				: code === 'NOT_FOUND' ? 404 : 500;
			const publicError = statusCode === 404
				? 'not_found'
				: statusCode < 500 ? 'invalid_request' : 'internal_error';

			set.status = statusCode;
			set.headers['x-request-id'] = requestId;
			set.headers['cache-control'] = 'no-store';
			if (statusCode >= 500) {
				console.error({
					event: 'api_request_failed',
					requestId,
					errorCode: code,
					errorType: safeErrorType(error)
				});
			}
			return { error: publicError, requestId };
		})
		.get('/health/live', () => ({ status: 'alive' as const }))
		.get('/health/ready', async ({ set }): Promise<ReadinessState> => {
			set.headers['cache-control'] = 'no-store';
			if (!database) {
				set.status = 503;
				return { status: 'not_ready', reason: 'database_not_configured' };
			}
			if (!appOrigin) {
				set.status = 503;
				return { status: 'not_ready', reason: appOriginFailure };
			}
			if (cursorSecretFailure) {
				set.status = 503;
				return { status: 'not_ready', reason: cursorSecretFailure };
			}

			try {
				if (!await hasRequiredApiSchema(database, Bun.env.TICKET_STATUS_DURATION_ENABLED === 'true', Bun.env.PENGAWALAN_IOFN_ENABLED === 'true')) {
					set.status = 503;
					return { status: 'not_ready', reason: 'database_schema_unavailable' };
				}
				return { status: 'ready' };
			} catch (error: unknown) {
				const requestId = set.headers['x-request-id'];
				console.error({
					event: 'readiness_check_failed',
					requestId: typeof requestId === 'string' ? requestId : 'unknown',
					errorType: safeErrorType(error)
				});
				set.status = 503;
				return { status: 'not_ready', reason: 'database_unavailable' };
			}
		})
		.use(createAuthRoutes(database, appOrigin))
		.use(createTicketRoutes(database, ticketCursorSecret))
		.use(createTicketAnalyticsRoutes(database, ticketCursorSecret))
		.use(createReportRoutes(database, ticketCursorSecret))
		.use(createGamasRoutes(database))
		.use(createPengawalanRoutes(database, appOrigin, (Bun.env.PENGAWALAN_EXTERNAL_URLS ?? '').split(',').map((url) => url.trim()).filter(Boolean)))
		.use(createIofnRoutes(database, appOrigin))
		.use(createTicketRevisionEventRoutes(database))
		.use(createUserRoutes(database, appOrigin))
		.use(createOrganizationImpactRoutes(database, appOrigin))
		.use(createAuditRoutes(database))
		.use(createOrganizationMoveRoutes(database, appOrigin))
		.use(createOrganizationAdminRoutes(database, appOrigin))
		.use(createSyncControlRoutes(database, appOrigin))
		.use(createNossaIncidentFocusRoutes(database, appOrigin))
		.use(createNossaHistoricalScanRoutes(database, appOrigin))
		.use(createNossaFullOpenRecoveryRoutes(database, appOrigin))
		.use(createSyncAlertRoutes(database, appOrigin))
		.use(createNossaIncidentBatchRoutes(database, appOrigin))
		.use(createNossaIncidentCsvRoutes(database, appOrigin))
		.onStop(async () => {
			await closeDatabase();
		});
}
