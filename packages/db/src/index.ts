import { SQL } from 'bun';
import { drizzle, type BunSQLDatabase } from 'drizzle-orm/bun-sql';
import { sql } from 'drizzle-orm';
import * as schema from './schema';
import { getDatabasePoolMax } from './connection-options';

const connectionString = Bun.env.DATABASE_URL;
const client = connectionString
	? new SQL({ url: connectionString, max: getDatabasePoolMax(Bun.env.DATABASE_POOL_MAX), connectionTimeout: 5 })
	: undefined;

export const database: BunSQLDatabase<typeof schema> | undefined = client
	? drizzle({ client, schema })
	: undefined;

export async function pingDatabase(db: BunSQLDatabase<typeof schema>): Promise<void> {
	await db.execute(sql`SELECT 1`);
}

export async function hasRequiredApiSchema(db: Pick<BunSQLDatabase<typeof schema>, 'execute'>, statusDurationEnabled = false,
	iofnEnabled = false): Promise<boolean> {
	// Ticket detail and reconciliation query these objects even with the pilot flags disabled.
	const [row] = await db.execute(sql`SELECT
		coalesce(has_table_privilege(to_regclass('public.nossa_cnop_ticket_facts'), 'SELECT'), false)
		AND coalesce(has_table_privilege(to_regclass('public.nossa_recovery_retries'), 'SELECT'), false)
		${iofnEnabled ? sql`AND coalesce(has_table_privilege(to_regclass('public.iofn_target_revisions'), 'SELECT'), false)
			AND coalesce(has_table_privilege(to_regclass('public.iofn_targets'), 'SELECT'), false)
			AND coalesce(has_table_privilege(to_regclass('public.iofn_daily_snapshots'), 'SELECT'), false)` : sql.empty()}
		${statusDurationEnabled ? sql`AND (SELECT bool_and(coalesce(has_column_privilege(to_regclass('public.ticket_status_events'), column_name, 'SELECT'), false))
			FROM unnest(ARRAY['id','ticket_id','ticket_version','from_status','to_status','from_lifecycle','to_lifecycle','effective_at','observed_at']) columns(column_name))` : sql.empty()} AS ready`);
	return row?.ready === true;
}

export async function closeDatabase(): Promise<void> {
	if (client) await client.close();
}

export function listenForTicketChanges(
	onPayload: (payload: string) => void,
	onReconnect: () => Promise<void>
) {
	if (!client) throw new Error('ticket_change_listener_unavailable');
	return client.listen('tickets_changed', onPayload, onReconnect);
}

export { hasUserScopeGrant, loadAuthorizationContext, loadActiveUserAuthorizationContext, selectAuthorizedWorkzoneIds, ticketAccessPredicate, type AuthorizationContext, type ActiveUserAuthorizationContext, type TicketAuthorizationContext } from './authorization';
export { writeNossaRejections, type NossaRejection, type NossaRejectionReason } from './nossa-rejection-writer';
export { writeNossaTicketBatch, type NossaSyncStream, type NossaTicketWriteBatchInput, type NossaTicketWriteBatchResult, type NossaTicketWriteObservation } from './nossa-ticket-writer';
export { appendAuditEvent, type AuditEventInput } from './audit';
export { setTicketSqmUpdateReason, type TicketSqmUpdateResult } from './ticket-sqm-update';
export {
	readSyncControl,
	updateSyncControlRow,
	readSyncWorkerHeartbeat,
	writeSyncWorkerHeartbeat,
	type SyncControlPatch,
	type SyncControlState,
	type SyncWorkerHeartbeat
} from './sync-control';
export { createSession, findActiveLoginIdentity, revokeSession } from './authentication';
export { cancelIncidentBatchForCreator, createOrResumeIncidentBatch, getIncidentBatchForCreator, getIncidentQueueSummary, IncidentBatchConflictError, IncidentBatchNotCancellableError, listActiveIncidentBatchesForCreator, listRecentIncidentBatchesForCreator } from './sync-ingestion-batches';
export type { IncidentActiveBatchSummary, IncidentBatchItemView, IncidentBatchView, IncidentQueueSummary } from './sync-ingestion-batches';
export { findTicketDetail, getTicketOverview, countTicketsForFilters, getTicketSyncHealth, listTickets, buildTicketPredicates, type TicketListFilters, type TicketListPosition } from './tickets';
export { listTicketPriorityWorkzones, readTicketPriorityQueue, ticketPriorityQueueCandidateCap } from './ticket-priority-queue';
export { findTicketServiceHistoryAnchor, readTicketServiceHistory, ticketServiceHistoryLimit, ticketServiceHistoryPageSize } from './ticket-service-history';
export { analyticsPageSize, readStatusDuration, readStatusDurationTickets, statusDurationCandidateCap } from './status-duration';
export { readIncidentSpike, readIncidentSpikeTickets } from './incident-spikes';
export { getSemestaTrends, getWorkorderMatrix, getWorkorderHourlyClose, getSemestaFilterValues, listScopedSemestaOrganizationOptions, listSemestaExportRows, listSemestaSourceExportRows, type SemestaOrganizationLevel } from './reports';
export { createSemestaExportJob, getSemestaExportJobForCreator, listSemestaExportJobsForCreator, listUnexpiredSemestaExportArtifactKeys, claimSemestaExportJob, reportSemestaExportProgress, completeSemestaExportJob, failSemestaExportJob, expireSemestaExportJobs, SemestaExportLimitError, type SemestaExportFormat, type SemestaExportJobView, type SemestaExportStatus } from './semesta-export-jobs';
export {
	createLegacyWorkzoneIdByNormalizedName,
	DuplicateLegacyWorkzoneNameError,
	normalizeLegacyWorkzoneName,
	type LegacyWorkzoneMappingRow
} from './legacy-workzone-map';
export {
	validateLegacyTicketRowAccounting,
	type LegacyTicketRowAccountingError,
	type LegacyTicketRowAccountingInput,
	type LegacyTicketRowAccountingResult
} from './legacy-ticket-row-accounting';
export {
	validateLegacyTicketBatchIdentity,
	type LegacyTicketArchiveIdentity,
	type LegacyTicketBatchDisposition,
	type LegacyTicketBatchIdentityError,
	type LegacyTicketBatchIdentityResult,
	type LegacyTicketSourceIdentity
} from './legacy-ticket-batch-identity';
export {
	fingerprintLegacyMigrationManifest,
	registeredLegacyMigrationTables,
	type LegacyMigrationManifestError,
	type LegacyMigrationManifestResult,
	type LegacyMigrationSnapshotManifest
} from './legacy-migration-manifest';
export {
	validateLegacyMigrationCheckpointResume,
	type LegacyMigrationCheckpointResumeError,
	type LegacyMigrationCheckpointResumeInput,
	type LegacyMigrationCheckpointResumeResult
} from './legacy-migration-checkpoint';
export {
	transformLegacyTicketBatch,
	type LegacyTicketBatchTransformError,
	type LegacyTicketBatchTransformInput,
	type LegacyTicketBatchTransformResult
} from './legacy-ticket-batch-transform';
export {
	buildLegacyTicketSnapshotPageQuery,
	decodeLegacyTicketSnapshotPage,
	maximumLegacyTicketSnapshotPageSize,
	type LegacyTicketSnapshotPage,
	type LegacyTicketSnapshotPageError,
	type LegacyTicketSnapshotPageResult
} from './legacy-ticket-snapshot-page';
export {
	auditLegacyTicketClassificationBatch,
	type LegacyTicketClassificationAuditCounts,
	type LegacyTicketClassificationAuditError,
	type LegacyTicketClassificationAuditResult
} from './legacy-ticket-classification-audit';
export {
	buildLegacySourceVlookupSnapshotQuery,
	decodeLegacySourceVlookupSnapshot,
	maximumLegacySourceVlookupRows,
	type LegacySourceVlookupSnapshotError,
	type LegacySourceVlookupSnapshotResult
} from './legacy-source-vlookup-snapshot';
export {
	buildLegacyLiveTicketPageQuery,
	decodeLegacyLiveTicketPage,
	getLegacyLiveMysqlConnectionConfig,
	maximumLegacyLiveTicketPageSize,
	type LegacyLiveMysqlConfigResult,
	type LegacyLiveMysqlConnectionConfig,
	type LegacyLiveTicketPageResult
} from './legacy-ticket-live-source';
export {
	createLegacyLivePageSha256,
	fingerprintLegacyLiveImportManifest,
	type LegacyLiveImportManifest,
	type LegacyLiveImportManifestError,
	type LegacyLiveImportPageManifest,
	type LegacyLiveImportManifestResult
} from './legacy-ticket-live-manifest';
export {
	areLegacyLivePostgresRolesSeparated,
	isLegacyMysqlGrantSetReadOnly,
	parseLegacyLiveImportArguments,
	type LegacyLiveImportArgumentsResult
} from './legacy-ticket-live-import-config';
export {
	legacyTicketTargetColumnDisposition,
	validateLegacyTicketProjectionColumnNames,
	type LegacyTicketProjectionColumnValidationResult
} from './legacy-ticket-target-contract';
export {
	projectLegacyTicketTypeCandidate,
	type LegacyTicketTypeProjectionError,
	type LegacyTicketTypeProjectionResult
} from './legacy-ticket-type-projection';
export { schema };
export type { NewSourceVlookup, SourceVlookup, SemestaExportFilters } from './schema';

export { readGamasDashboard, readGamasChildren, readGamasGroupDetail, type GamasFilters, type GamasLevel } from './gamas';
export * from './pengawalan';
export * from './pengawalan-pemenangan';

export * from './pengawalan-mttr-cnop';
export * from './cnop-exclusion-rules';

export * from './nossa-incident-csv';
export { readDurationMatrix, readDurationTickets } from './monitoring-duration';
export * from './iofn-targets';
export * from './iofn-report';
export * from './iofn-whf';
export * from './iofn-daily-snapshot';
