import type { FullOpenRecoveryCounters, FullOpenRecoveryIssue, FullOpenRecoveryResource } from '../../contracts/src/nossa-full-open-recovery';
import { sql } from 'drizzle-orm';
import type { NossaTicketDisplayDetails } from '../../contracts/src/nossa-ticket-projection';
import type { TselCnopRule } from '../../contracts/src/tsel-cnop-eligibility';
import type { LegacyTicketArchiveEnvelope } from './legacy-ticket-archive-encryption';
import {
	bigint,
	boolean,
	check,
	customType,
	date,
	index,
	integer,
	jsonb,
	numeric,
	pgTable,
	pgView,
	primaryKey,
	smallint,
	text,
	timestamp,
	unique,
	uniqueIndex,
	uuid,
	varchar
} from 'drizzle-orm/pg-core';

const id = () => uuid('id').primaryKey().default(sql`uuidv7()`);
const timestamptz = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({
	dataType: () => 'bytea'
});

export const areas = pgTable('areas', {
	id: id(),
	isScopeGrantable: boolean('is_scope_grantable').notNull().default(true),
	code: text('code').notNull().unique(),
	name: text('name').notNull(),
	active: boolean('active').notNull().default(true),
	createdAt: timestamptz('created_at').notNull().defaultNow(),
	updatedAt: timestamptz('updated_at').notNull().defaultNow()
});

export const regions = pgTable('regions', {
	id: id(),
	areaId: uuid('area_id').notNull().references(() => areas.id),
	code: text('code').notNull(),
	name: text('name').notNull(),
	active: boolean('active').notNull().default(true),
	createdAt: timestamptz('created_at').notNull().defaultNow(),
	updatedAt: timestamptz('updated_at').notNull().defaultNow()
}, (table) => [unique('regions_area_code_unique').on(table.areaId, table.code)]);

export const branches = pgTable('branches', {
	id: id(),
	regionId: uuid('region_id').notNull().references(() => regions.id),
	code: text('code').notNull(),
	name: text('name').notNull(),
	active: boolean('active').notNull().default(true),
	createdAt: timestamptz('created_at').notNull().defaultNow(),
	updatedAt: timestamptz('updated_at').notNull().defaultNow()
}, (table) => [unique('branches_region_code_unique').on(table.regionId, table.code)]);

export const serviceAreas = pgTable('service_areas', {
	id: id(),
	branchId: uuid('branch_id').notNull().references(() => branches.id),
	code: text('code').notNull(),
	name: text('name').notNull(),
	active: boolean('active').notNull().default(true),
	createdAt: timestamptz('created_at').notNull().defaultNow(),
	updatedAt: timestamptz('updated_at').notNull().defaultNow()
}, (table) => [unique('service_areas_branch_code_unique').on(table.branchId, table.code)]);

export const workzones = pgTable('workzones', {
	id: id(),
	serviceAreaId: uuid('service_area_id').notNull().references(() => serviceAreas.id),
	code: text('code').notNull(),
	name: text('name').notNull(),
	active: boolean('active').notNull().default(true),
	createdAt: timestamptz('created_at').notNull().defaultNow(),
	updatedAt: timestamptz('updated_at').notNull().defaultNow()
}, (table) => [unique('workzones_service_area_code_unique').on(table.serviceAreaId, table.code)]);

export const roles = pgTable('roles', {
	id: id(),
	code: text('code').notNull().unique(),
	name: text('name').notNull(),
	active: boolean('active').notNull().default(true),
	createdAt: timestamptz('created_at').notNull().defaultNow(),
	updatedAt: timestamptz('updated_at').notNull().defaultNow()
});

/**
 * Locally curated source mapping used to classify ticket type fields.
 * `value_id` is required; `customer_type_key` and `realm_b2b` are optional
 * lookup keys consumed by separate classifier paths. Keep this table
 * independent from NOSSA ticket facts and load it as a bounded reference set.
 */
export const sourceVlookup = pgTable('source_vlookup', {
	id: id(),
	/** Legacy channel/service mapping value used by the classifier. */
	sourceValueId: integer('value_id').notNull(),
	sourceDescription: varchar('description', { length: 100 }),
	ticketType: varchar('jenis_tiket', { length: 50 }),
	/** Customer type key mapped to `secondTicketTypeValue`. */
	customerTypeKey: varchar('customer_type_key', { length: 50 }),
	secondTicketTypeValue: varchar('jenis_tiket_2_val', { length: 50 }),
	/** NOSSA business realm key used for B2B type and flag classification. */
	businessRealm: varchar('realm_b2b', { length: 50 }),
	firstFlagValue: varchar('flag_1', { length: 50 }),
	secondFlagValue: varchar('flag_2', { length: 50 })
});

export type SourceVlookup = typeof sourceVlookup.$inferSelect;
export type NewSourceVlookup = typeof sourceVlookup.$inferInsert;

export const permissions = pgTable('permissions', {
	id: id(),
	code: text('code').notNull().unique(),
	description: text('description').notNull(),
	createdAt: timestamptz('created_at').notNull().defaultNow()
});

export const rolePermissions = pgTable('role_permissions', {
	id: id(),
	roleId: uuid('role_id').notNull().references(() => roles.id),
	permissionId: uuid('permission_id').notNull().references(() => permissions.id),
	createdAt: timestamptz('created_at').notNull().defaultNow()
}, (table) => [unique('role_permissions_pair_unique').on(table.roleId, table.permissionId)]);

export const rolePageDenials = pgTable('role_page_denials', {
	roleId: uuid('role_id').notNull().references(() => roles.id),
	page: text('page').notNull()
}, (table) => [
	primaryKey({ name: 'role_page_denials_pkey', columns: [table.roleId, table.page] }),
	check('role_page_denials_known_page', sql`${table.page} IN (
		'ticket-management', 'monitoring-gamas', 'semesta', 'rekap-workorder', 'detail-wo-hi', 'monitoring-durasi',
		'mttr-b2c', 'mttr-cnop', 'users', 'organization', 'organization-move', 'pengawalan-admin', 'audit', 'sync', 'incident'
	)`)
]);

export const users = pgTable('users', {
	id: id(),
	username: text('username').notNull().unique(),
	displayName: text('display_name').notNull(),
	passwordHash: text('password_hash').notNull(),
	mustChangePassword: boolean('must_change_password').notNull().default(false),
	roleId: uuid('role_id').notNull().references(() => roles.id),
	globalScope: boolean('global_scope').notNull().default(false),
	active: boolean('active').notNull().default(true),
	scopeVersion: bigint('scope_version', { mode: 'number' }).notNull().default(1),
	createdAt: timestamptz('created_at').notNull().defaultNow(),
	updatedAt: timestamptz('updated_at').notNull().defaultNow()
}, (table) => [
	check('users_username_canonical_check', sql`${table.username}=lower(btrim(${table.username}))`)
]);

export const userScopes = pgTable('user_scopes', {
	id: id(),
	userId: uuid('user_id').notNull().references(() => users.id),
	areaId: uuid('area_id').references(() => areas.id),
	regionId: uuid('region_id').references(() => regions.id),
	branchId: uuid('branch_id').references(() => branches.id),
	serviceAreaId: uuid('service_area_id').references(() => serviceAreas.id),
	workzoneId: uuid('workzone_id').references(() => workzones.id),
	createdAt: timestamptz('created_at').notNull().defaultNow()
}, (table) => [
	check('user_scopes_exactly_one_target_check', sql`num_nonnulls(${table.areaId}, ${table.regionId}, ${table.branchId}, ${table.serviceAreaId}, ${table.workzoneId})=1`),
	unique('user_scopes_unique_target').on(table.userId, table.areaId, table.regionId, table.branchId, table.serviceAreaId, table.workzoneId).nullsNotDistinct()
]);

export const sessions = pgTable('sessions', {
	id: id(),
	userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
	tokenHash: bytea('token_hash').notNull().unique(),
	createdAt: timestamptz('created_at').notNull().defaultNow(),
	expiresAt: timestamptz('expires_at').notNull(),
	revokedAt: timestamptz('revoked_at')
}, (table) => [
	check('sessions_expiry_check', sql`${table.expiresAt}>${table.createdAt}`),
	index('sessions_user').on(table.userId),
	index('sessions_expiry').on(table.expiresAt)
]);

export const tickets = pgTable('tickets', {
	id: id(),
	incident: text('incident').notNull().unique(),
	workzoneId: uuid('workzone_id').references(() => workzones.id),
	sourceWorkzone: text('source_workzone'),
	sourceWitel: text('source_witel'),
	sourceRegion: text('source_region'),
	status: text('status').notNull(),
	lifecycle: text('lifecycle').notNull(),
	dataOrigin: text('data_origin').notNull(),
	/** Latest complete NOSSA data[] item; sensitive and never exposed by API DTOs. */
	sourcePayload: jsonb('source_payload'),
	/** Fixed allowlist of operational fields for the permission- and scope-checked ticket detail view. */
	displayDetails: jsonb('display_details').$type<NossaTicketDisplayDetails>(),
	migratedAt: timestamptz('migrated_at'),
	firstSourceSeenAt: timestamptz('first_source_seen_at'),
	sourceEndpoint: text('source_endpoint'),
	reportedAt: timestamptz('reported_at'),
	statusAt: timestamptz('status_at'),
	bookingAt: timestamptz('booking_at'),
	resolvedAt: timestamptz('resolved_at'),
	closedAt: timestamptz('closed_at'),
	sourceUpdatedAt: timestamptz('source_updated_at'),
	sourceTicket: text('source_ticket'),
	channel: text('channel'),
	sourceSegment: smallint('source_segment'),
	serviceId: text('service_id'),
	classificationId: text('classification_id'),
	classificationFlag: text('classification_flag'),
	classificationPath: text('classification_path'),
	customerSegment: text('customer_segment'),
	customerType: text('customer_type'),
	serviceType: text('service_type'),
	serviceNo: text('service_no'),
	jenisTiket1: text('jenis_tiket_1'),
	jenisTiket2: text('jenis_tiket_2'),
	operationalBucket: text('operational_bucket').notNull(),
	kpiSeg: text('kpi_seg').notNull(),
	guaranteeStatus: text('guarantee_status'),
	gamasIncident: text('gamas_incident'),
	ownerGroup: text('owner_group'),
	assignTo: text('assign_to'),
	summary: text('summary'),
	sourceDistrict: text('source_district'),
	sourceTifRegion: text('source_tif_region'),
	technology: text('technology'),
	realm: text('realm'),
	isObsolete: boolean('is_obsolete'),
	lastWorkLogAt: timestamptz('last_work_log_at'),
	lastUpdatedWorkLog: text('last_updated_work_log'),
	sourceInsertedAt: timestamptz('source_inserted_at'),
	ttrCustomerRaw: numeric('ttr_customer_raw'),
	ttrEndToEndRaw: numeric('ttr_end_to_end_raw'),
	ttrPendingRaw: numeric('ttr_pending_raw'),
	ttrSlgRaw: numeric('ttr_slg_raw'),
	actualSolution: text('actual_solution'),
	/** NOSSA input used by the v2-compatible DATIN K1/K2/K3 tier rule; omitted from user-facing DTOs. */
	cDescriptionServiceId: text('c_description_serviceid'),
	solutionCode: text('solution_code'),
	solutionSegment: text('solution_segment'),
	symptom: text('symptom'),
	pendingReason: text('pending_reason'),
	sqmUpdateReason: text('sqm_update_reason'),
	flaggingManja: text('flagging_manja'),
	flaggingDatin: text('flagging_datin'),
	needsValidation: boolean('needs_validation').notNull().default(false),
	validationReason: text('validation_reason'),
	slaSeconds: integer('sla_seconds'),
	ttrDeadlineAt: timestamptz('ttr_deadline_at'),
	ttrComplyStatus: text('ttr_comply_status'),
	ruleVersion: text('rule_version').notNull(),
	qualityFlags: text('quality_flags').array().notNull().default(sql`'{}'::text[]`),
	sourceHash: bytea('source_hash'),
	version: bigint('version', { mode: 'number' }).notNull().default(1),
	createdAt: timestamptz('created_at').notNull().defaultNow(),
	updatedAt: timestamptz('updated_at').notNull().defaultNow()
}, (table) => {
	const priorityRank = sql`(CASE WHEN ${table.bookingAt} IS NOT NULL
		OR upper(btrim(${table.customerType})) IN
			('HVC_DIAMOND', 'HVC DIAMOND', 'DIAMOND', 'HVC_PLATINUM', 'HVC PLATINUM', 'PLATINUM')
		THEN 0 ELSE 1 END)`;
	return [
	check('tickets_incident_canonical_check', sql`${table.incident}=upper(btrim(${table.incident})) AND ${table.incident} ~ '^[A-Z0-9_-]{1,100}$'`),
	check('tickets_lifecycle_check', sql`${table.lifecycle} IN ('open','closed','unknown')`),
	check('tickets_data_origin_check', sql`${table.dataOrigin} IN ('legacy','nossa','nossa_closed')`),
	check('tickets_source_endpoint_check', sql`${table.sourceEndpoint} IS NULL OR ${table.sourceEndpoint} IN ('nossa','nossa_closed')`),
	check('tickets_bucket_check', sql`${table.operationalBucket} IN ('kpi_customer','kpi_proactive','non_kpi_unspec','non_technical','sqm_update','obsolete','unknown','gamas')`),
	check('tickets_kpi_segment_check', sql`${table.kpiSeg} IN ('b2c','b2b','netral','unknown')`),
	check('tickets_sla_seconds_check', sql`${table.slaSeconds} IS NULL OR ${table.slaSeconds}>0`),
	check('tickets_ttr_comply_check', sql`${table.ttrComplyStatus} IS NULL OR ${table.ttrComplyStatus} IN ('comply','not_comply')`),
	check('tickets_source_hash_length_check', sql`${table.sourceHash} IS NULL OR octet_length(${table.sourceHash})=32`),
	check('tickets_version_check', sql`${table.version}>0`),
	check('tickets_migration_origin_check', sql`(${table.dataOrigin}='legacy' AND ${table.migratedAt} IS NOT NULL) OR (${table.dataOrigin}<>'legacy' AND ${table.migratedAt} IS NULL)`),
	check('tickets_source_provenance_check', sql`(${table.sourceEndpoint} IS NULL AND ${table.sourceHash} IS NULL AND ${table.firstSourceSeenAt} IS NULL AND ${table.dataOrigin}='legacy') OR (${table.sourceEndpoint} IS NOT NULL AND ${table.sourceHash} IS NOT NULL AND ${table.firstSourceSeenAt} IS NOT NULL)`),
	index('tickets_open_scope_reported').on(table.workzoneId, table.reportedAt.desc(), table.id.desc()).where(sql`${table.lifecycle}='open' AND ${table.reportedAt} IS NOT NULL`),
	index('tickets_open_scope_matrix').on(table.workzoneId, table.operationalBucket).where(sql`${table.lifecycle}='open'`),
	index('tickets_open_priority_reported').on(priorityRank, sql`${table.reportedAt} DESC NULLS LAST`, sql`${table.id} DESC`).where(sql`${table.lifecycle}='open'`),
	index('tickets_open_scope_priority_reported').on(table.workzoneId, priorityRank, sql`${table.reportedAt} DESC NULLS LAST`, sql`${table.id} DESC`).where(sql`${table.lifecycle}='open'`),
	index('tickets_open_global_reported').on(table.reportedAt.desc(), table.id.desc()).where(sql`${table.lifecycle}='open' AND ${table.reportedAt} IS NOT NULL`),
	index('tickets_closed_scope_date').on(table.workzoneId, table.closedAt.desc(), table.id.desc()).where(sql`${table.lifecycle}='closed' AND ${table.closedAt} IS NOT NULL`),
	index('tickets_history_scope_date').on(table.workzoneId, table.reportedAt.desc(), table.id.desc()).where(sql`${table.reportedAt} IS NOT NULL`),
	index('tickets_history_date').on(table.reportedAt.desc(), table.id.desc()).where(sql`${table.reportedAt} IS NOT NULL`),
	index('tickets_closed_date').on(table.closedAt.desc(), table.id.desc()).where(sql`${table.lifecycle}='closed' AND ${table.closedAt} IS NOT NULL`),
	index('tickets_service_reported').on(table.serviceNo, table.reportedAt.desc(), table.id.desc()).where(sql`${table.serviceNo} IS NOT NULL`)
	];
});

/** Exact aggregate projection maintained by canonical ticket writes. */
export const ticketWorkzoneRollupState = pgTable('ticket_workzone_rollup_state', {
	singleton: smallint('singleton').primaryKey().default(1),
	ready: boolean('ready').notNull().default(false),
	rebuiltAt: timestamptz('rebuilt_at')
}, (table) => [check('ticket_workzone_rollup_state_singleton_check', sql`${table.singleton}=1`)]);

export const ticketWorkzoneRollups = pgTable('ticket_workzone_rollups', {
	workzoneId: uuid('workzone_id').notNull().references(() => workzones.id, { onDelete: 'cascade' }),
	lifecycle: text('lifecycle').notNull(),
	operationalBucket: text('operational_bucket').notNull(),
	kpiSeg: text('kpi_seg').notNull(),
	flaggingManja: boolean('flagging_manja').notNull(),
	flaggingDatin: boolean('flagging_datin').notNull(),
	ticketCount: bigint('ticket_count', { mode: 'number' }).notNull()
}, (table) => [
	primaryKey({ name: 'ticket_workzone_rollups_pk', columns: [table.workzoneId, table.lifecycle, table.operationalBucket,
		table.kpiSeg, table.flaggingManja, table.flaggingDatin] }),
	check('ticket_workzone_rollups_count_check', sql`${table.ticketCount}>0`),
	check('ticket_workzone_rollups_lifecycle_check', sql`${table.lifecycle} IN ('open','closed','unknown')`),
	check('ticket_workzone_rollups_bucket_check', sql`${table.operationalBucket} IN ('kpi_customer','kpi_proactive','non_kpi_unspec','non_technical','sqm_update','obsolete','unknown','gamas')`),
	check('ticket_workzone_rollups_kpi_seg_check', sql`${table.kpiSeg} IN ('b2c','b2b','netral','unknown')`)
]);

export const gamasBucketBackfillRuns = pgTable('gamas_bucket_backfill_runs', {
	id: id(),
	highWaterId: uuid('high_water_id').notNull(),
	cursor: uuid('cursor'),
	createdAt: timestamptz('created_at').notNull().defaultNow(),
	completedAt: timestamptz('completed_at'),
	rollbackStartedAt: timestamptz('rollback_started_at'),
	rollbackCursor: uuid('rollback_cursor')
});

export const gamasBucketBackfillJournal = pgTable('gamas_bucket_backfill_journal', {
	runId: uuid('run_id').notNull().references(() => gamasBucketBackfillRuns.id),
	ticketId: uuid('ticket_id').notNull(),
	previousBucket: text('previous_bucket').notNull(),
	previousRuleVersion: text('previous_rule_version').notNull(),
	appliedVersion: bigint('applied_version', { mode: 'bigint' }).notNull(),
	appliedRuleVersion: text('applied_rule_version').notNull(),
	restoredAt: timestamptz('restored_at')
}, table => [primaryKey({ columns: [table.runId, table.ticketId] })]);

export const ticketStatusEvents = pgTable('ticket_status_events', {
	id: id(),
	ticketId: uuid('ticket_id').notNull().references(() => tickets.id),
	ticketVersion: bigint('ticket_version', { mode: 'number' }).notNull(),
	fromStatus: text('from_status'),
	toStatus: text('to_status').notNull(),
	fromLifecycle: text('from_lifecycle'),
	toLifecycle: text('to_lifecycle').notNull(),
	effectiveAt: timestamptz('effective_at'),
	observedAt: timestamptz('observed_at').notNull().defaultNow(),
	sourceEndpoint: text('source_endpoint').notNull()
}, (table) => [
	unique('ticket_status_events_ticket_version_unique').on(table.ticketId, table.ticketVersion),
	check('ticket_status_events_source_check', sql`${table.sourceEndpoint} IN ('nossa','nossa_closed')`)
]);

export const syncRuns = pgTable('sync_runs', {
	id: id(),
	stream: text('stream').notNull(),
	origin: text('origin'),
	status: text('status').notNull(),
	windowFrom: timestamptz('window_from'),
	windowTo: timestamptz('window_to'),
	startedAt: timestamptz('started_at').notNull().defaultNow(),
	finishedAt: timestamptz('finished_at'),
	pages: integer('pages').notNull().default(0),
	fetched: bigint('fetched', { mode: 'bigint' }).notNull().default(sql`0`),
	inserted: bigint('inserted', { mode: 'bigint' }).notNull().default(sql`0`),
	updated: bigint('updated', { mode: 'bigint' }).notNull().default(sql`0`),
	unchanged: bigint('unchanged', { mode: 'bigint' }).notNull().default(sql`0`),
	stale: bigint('stale', { mode: 'bigint' }).notNull().default(sql`0`),
	rejected: bigint('rejected', { mode: 'bigint' }).notNull().default(sql`0`),
	errorCode: text('error_code'),
	upstreamAttempts: integer('upstream_attempts').notNull().default(0),
	httpSuccesses: integer('http_successes').notNull().default(0),
	httpRedirects: integer('http_redirects').notNull().default(0),
	httpClientErrors: integer('http_client_errors').notNull().default(0),
	httpServerErrors: integer('http_server_errors').notNull().default(0),
	httpNetworkErrors: integer('http_network_errors').notNull().default(0),
	http429: integer('http_429').notNull().default(0),
	gateWaitMs: bigint('gate_wait_ms', { mode: 'bigint' }).notNull().default(sql`0`),
	gateWaitMaxMs: integer('gate_wait_max_ms').notNull().default(0),
	gateDatabaseMs: bigint('gate_database_ms', { mode: 'bigint' }).notNull().default(sql`0`),
	gateDatabaseMaxMs: integer('gate_database_max_ms').notNull().default(0),
	httpResponseMs: bigint('http_response_ms', { mode: 'bigint' }).notNull().default(sql`0`),
	httpResponseMaxMs: integer('http_response_max_ms').notNull().default(0),
	retryAfterCount: integer('retry_after_count').notNull().default(0),
	circuitOpenCount: integer('circuit_open_count').notNull().default(0),
	authPauseCount: integer('auth_pause_count').notNull().default(0),
	discoverySummary: jsonb('discovery_summary').$type<Record<string, unknown> | null>().default(null)
}, (table) => [
	check('sync_runs_stream_check', sql`${table.stream} IN ('open','closed','backfill','lookup','legacy_migration')`),
	check('sync_runs_origin_check', sql`${table.origin} IS NULL OR ${table.origin} IN ('scheduled_poll','weekly_review','incident_review','open_inventory','reconciliation','historical_review','full_open_recovery')`),
	check('sync_runs_status_check', sql`${table.status} IN ('running','succeeded','partial','failed')`),
	check('sync_runs_window_check', sql`${table.windowTo} IS NULL OR ${table.windowFrom}<${table.windowTo}`),
	index('sync_runs_stream_started').on(table.stream, table.startedAt.desc())
]);

/** Durable, creator-scoped queue for exact NOSSA incident refreshes. */
export const syncIngestionBatches = pgTable('sync_ingestion_batches', {
	id: id(),
	createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'cascade' }),
	requestId: uuid('request_id').notNull(),
	requestHash: bytea('request_hash').notNull(),
	csvImport: boolean('csv_import').notNull().default(false),
	status: text('status').notNull().default('queued'),
	totalItems: integer('total_items').notNull(),
	completedItems: integer('completed_items').notNull().default(0),
	succeededItems: integer('succeeded_items').notNull().default(0),
	notFoundItems: integer('not_found_items').notNull().default(0),
	failedItems: integer('failed_items').notNull().default(0),
	expiredItems: integer('expired_items').notNull().default(0),
	cancelledItems: integer('cancelled_items').notNull().default(0),
	/** Stops new items from starting while the current provider call settles. */
	cancelRequestedAt: timestamptz('cancel_requested_at'),
	createdAt: timestamptz('created_at').notNull().defaultNow(),
	startedAt: timestamptz('started_at'),
	finishedAt: timestamptz('finished_at'),
	expiresAt: timestamptz('expires_at').notNull(),
	itemsPurgedAt: timestamptz('items_purged_at')
}, (table) => [
	unique('sync_ingestion_batches_creator_request_unique').on(table.createdBy, table.requestId),
	check('sync_ingestion_batches_hash_length_check', sql`octet_length(${table.requestHash})=32`),
	check('sync_ingestion_batches_status_check', sql`${table.status} IN ('queued','processing','cancelling','succeeded','partial','failed','expired','cancelled')`),
	check('sync_ingestion_batches_total_check', sql`${table.totalItems} BETWEEN 1 AND 200`),
	check('sync_ingestion_batches_counters_check', sql`${table.completedItems} BETWEEN 0 AND ${table.totalItems} AND ${table.succeededItems} >= 0 AND ${table.notFoundItems} >= 0 AND ${table.failedItems} >= 0 AND ${table.expiredItems} >= 0 AND ${table.cancelledItems} >= 0 AND ${table.completedItems}=${table.succeededItems}+${table.notFoundItems}+${table.failedItems}+${table.expiredItems}+${table.cancelledItems}`),
	check('sync_ingestion_batches_terminal_check', sql`(${table.status} IN ('queued','processing','cancelling') AND ${table.finishedAt} IS NULL) OR (${table.status} IN ('succeeded','partial','failed','expired','cancelled') AND ${table.finishedAt} IS NOT NULL)`),
	index('sync_ingestion_batches_creator_created').on(table.createdBy, table.createdAt.desc()),
	index('sync_ingestion_batches_expiry').on(table.expiresAt).where(sql`${table.itemsPurgedAt} IS NULL`)
]);

export const nossaIncidentCsvJobs = pgTable('nossa_incident_csv_jobs', {
	id: id(),
	createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'cascade' }),
	fileDigest: varchar('file_digest', { length: 64 }).notNull(),
	status: text('status').notNull().default('uploading'),
	expectedRows: integer('expected_rows').notNull(),
	uploadedRows: integer('uploaded_rows').notNull().default(0),
	uniqueRows: integer('unique_rows').notNull().default(0),
	nextChunk: integer('next_chunk').notNull().default(0),
	succeeded: integer('succeeded').notNull().default(0),
	notFound: integer('not_found').notNull().default(0),
	failed: integer('failed').notNull().default(0),
	requests: integer('requests').notNull().default(0),
	activeBatchId: uuid('active_batch_id').references(() => syncIngestionBatches.id, { onDelete: 'set null' }),
	retryAfterPosition: integer('retry_after_position'),
	revision: integer('revision').notNull().default(0),
	lastActionId: uuid('last_action_id'),
	lastAction: text('last_action'),
	createdAt: timestamptz('created_at').notNull().defaultNow(),
	startedAt: timestamptz('started_at'),
	finishedAt: timestamptz('finished_at')
}, table => [
	index('nossa_incident_csv_jobs_owner_created').on(table.createdBy, table.createdAt.desc()),
	uniqueIndex('nossa_incident_csv_jobs_one_upload').on(table.createdBy).where(sql`${table.status} IN ('uploading','ready')`),
	uniqueIndex('nossa_incident_csv_jobs_one_active').on(sql`(true)`).where(sql`${table.status} IN ('queued','running','paused','cancelling')`),
	check('nossa_incident_csv_jobs_status', sql`${table.status} IN ('uploading','ready','queued','running','paused','cancelling','cancelled','completed')`),
	check('nossa_incident_csv_jobs_rows', sql`${table.expectedRows} BETWEEN 1 AND 200000 AND ${table.uniqueRows} BETWEEN 0 AND ${table.uploadedRows} AND ${table.uploadedRows} <= ${table.expectedRows}`),
	check('nossa_incident_csv_jobs_counters', sql`${table.succeeded} >= 0 AND ${table.notFound} >= 0 AND ${table.failed} >= 0 AND ${table.requests} >= 0 AND ${table.succeeded}+${table.notFound}+${table.failed} <= ${table.uniqueRows}`)
]);

export const nossaIncidentCsvItems = pgTable('nossa_incident_csv_items', {
	jobId: uuid('job_id').notNull().references(() => nossaIncidentCsvJobs.id, { onDelete: 'cascade' }),
	position: integer('position').notNull(),
	incident: varchar('incident', { length: 32 }).notNull(),
	status: text('status').notNull().default('queued'),
	attempts: integer('attempts').notNull().default(0),
	sourceEndpoint: text('source_endpoint'),
	outcome: text('outcome'),
	errorCode: text('error_code')
}, table => [
	primaryKey({ columns: [table.jobId, table.position] }),
	unique('nossa_incident_csv_items_job_incident').on(table.jobId, table.incident),
	index('nossa_incident_csv_items_job_status_position').on(table.jobId, table.status, table.position),
	check('nossa_incident_csv_items_status', sql`${table.status} IN ('queued','succeeded','not_found','failed')`),
	check('nossa_incident_csv_items_incident', sql`${table.incident} ~ '^[A-Z0-9_-]{1,32}$'`)
]);

export const nossaIncidentCsvChunks = pgTable('nossa_incident_csv_chunks', {
	jobId: uuid('job_id').notNull().references(() => nossaIncidentCsvJobs.id, { onDelete: 'cascade' }),
	chunkIndex: integer('chunk_index').notNull(),
	digest: varchar('digest', { length: 64 }).notNull()
}, table => [primaryKey({ columns: [table.jobId, table.chunkIndex] })]);

export const syncIngestionBatchItems = pgTable('sync_ingestion_batch_items', {
	id: id(),
	batchId: uuid('batch_id').notNull().references(() => syncIngestionBatches.id, { onDelete: 'cascade' }),
	incident: varchar('incident', { length: 32 }).notNull(),
	position: integer('position').notNull(),
	status: text('status').notNull().default('queued'),
	attempts: integer('attempts').notNull().default(0),
	/** Next endpoint to check; `null` after the lookup reaches a terminal result. */
	lookupEndpoint: text('lookup_endpoint').default('nossa'),
	leaseWorkerId: uuid('lease_worker_id'),
	leaseUntil: timestamptz('lease_until'),
	sourceEndpoint: text('source_endpoint'),
	runId: uuid('run_id').references(() => syncRuns.id),
	outcome: text('outcome'),
	errorCode: text('error_code'),
	createdAt: timestamptz('created_at').notNull().defaultNow(),
	startedAt: timestamptz('started_at'),
	finishedAt: timestamptz('finished_at')
}, (table) => [
	unique('sync_ingestion_batch_items_batch_incident_unique').on(table.batchId, table.incident),
	unique('sync_ingestion_batch_items_batch_position_unique').on(table.batchId, table.position),
	check('sync_ingestion_batch_items_incident_check', sql`${table.incident} ~ '^[A-Z0-9_-]{1,32}$'`),
	check('sync_ingestion_batch_items_status_check', sql`${table.status} IN ('queued','processing','succeeded','not_found','failed','expired','cancelled')`),
	check('sync_ingestion_batch_items_attempts_check', sql`${table.attempts} >= 0`),
	check('sync_ingestion_batch_items_lookup_endpoint_check', sql`${table.lookupEndpoint} IN ('nossa','nossa_closed') OR ${table.lookupEndpoint} IS NULL`),
	check('sync_ingestion_batch_items_lease_check', sql`(${table.status}='processing' AND ${table.leaseWorkerId} IS NOT NULL AND ${table.leaseUntil} IS NOT NULL) OR (${table.status}<>'processing' AND ${table.leaseWorkerId} IS NULL AND ${table.leaseUntil} IS NULL)`),
	check('sync_ingestion_batch_items_outcome_check', sql`${table.outcome} IS NULL OR ${table.outcome} IN ('inserted','updated','unchanged')`),
	check('sync_ingestion_batch_items_endpoint_check', sql`${table.sourceEndpoint} IS NULL OR ${table.sourceEndpoint} IN ('nossa','nossa_closed')`),
	index('sync_ingestion_batch_items_queue').on(table.createdAt, table.position).where(sql`${table.status}='queued'`),
	index('sync_ingestion_batch_items_expired_lease').on(table.leaseUntil).where(sql`${table.status}='processing'`),
	index('sync_ingestion_batch_items_batch_status').on(table.batchId, table.status)
]);

export interface SemestaExportFilters {
	readonly report?: 'detail_wo_hi';
	readonly sourceFileFormat?: 'csv' | 'jsonl';
	readonly operationalStatusDayVersion?: 1;
	readonly period: '30d' | '90d' | 'ytd' | 'all' | 'custom';
	readonly dateFrom: string | null;
	readonly dateTo: string | null;
	readonly reportedDateFrom?: string | null;
	readonly reportedDateTo?: string | null;
	readonly statusDateFrom: string | null;
	readonly statusDateTo: string | null;
	readonly lifecycle?: 'open' | 'closed' | 'unknown';
	readonly status?: string;
	readonly bucket?: string;
	readonly kpiSeg?: 'b2c' | 'b2b' | 'netral' | 'unknown';
	readonly jenisTiket1?: string;
	readonly jenisTiket2?: string;
	readonly classificationFlag?: string;
	readonly incident?: string;
	readonly areaId?: string;
	readonly regionId?: string;
	readonly branchId?: string;
	readonly serviceAreaId?: string;
	readonly workzoneId?: string;
	readonly resolvedAtFrom?: string;
	readonly resolvedAtBefore?: string;
	readonly expectedRows?: number;
}

/** Provider evidence for explicit hard deletion. API roles cannot write this table. */
export const nossaIncidentAbsenceEvidence = pgTable('nossa_incident_absence_evidence', {
	itemId: uuid('item_id').primaryKey().references(() => syncIngestionBatchItems.id, { onDelete: 'cascade' }),
	// This is a snapshot of the old identity and must survive its deletion until batch cleanup.
	ticketId: uuid('ticket_id').notNull(),
	ticketVersion: bigint('ticket_version', { mode: 'bigint' }).notNull(),
	checkedFrom: timestamptz('checked_from').notNull(),
	openRunId: uuid('open_run_id').notNull().references(() => syncRuns.id),
	closedRunId: uuid('closed_run_id').references(() => syncRuns.id)
});

export const semestaExportJobs = pgTable('semesta_export_jobs', {
	id: id(),
	createdBy: uuid('created_by').notNull().references(() => users.id, { onDelete: 'cascade' }),
	scopeVersion: integer('scope_version').notNull(),
	filters: jsonb('filters').$type<SemestaExportFilters>().notNull(),
	format: text('format').notNull(),
	status: text('status').notNull().default('queued'),
	rowsWritten: bigint('rows_written', { mode: 'number' }).notNull().default(0),
	fileSize: bigint('file_size', { mode: 'number' }),
	artifactKey: text('artifact_key'),
	failureCode: text('failure_code'),
	leaseWorkerId: uuid('lease_worker_id'),
	leaseUntil: timestamptz('lease_until'),
	createdAt: timestamptz('created_at').notNull().defaultNow(),
	startedAt: timestamptz('started_at'),
	finishedAt: timestamptz('finished_at'),
	expiresAt: timestamptz('expires_at').notNull(),
	updatedAt: timestamptz('updated_at').notNull().defaultNow()
}, (table) => [
	check('semesta_export_jobs_scope_version_check', sql`${table.scopeVersion} >= 1`),
	check('semesta_export_jobs_format_check', sql`${table.format} IN ('csv_zip','xlsx','source_zip')`),
	check('semesta_export_jobs_status_check', sql`${table.status} IN ('queued','running','succeeded','failed','expired')`),
	check('semesta_export_jobs_rows_check', sql`${table.rowsWritten} >= 0`),
	check('semesta_export_jobs_file_size_check', sql`${table.fileSize} IS NULL OR ${table.fileSize} >= 0`),
	check('semesta_export_jobs_terminal_check', sql`(${table.status} IN ('queued','running') AND ${table.finishedAt} IS NULL) OR (${table.status} IN ('succeeded','failed','expired') AND ${table.finishedAt} IS NOT NULL)`),
	check('semesta_export_jobs_artifact_check', sql`(${table.status}='succeeded' AND ${table.artifactKey} IS NOT NULL AND ${table.fileSize} IS NOT NULL) OR (${table.status}<>'succeeded' AND ${table.artifactKey} IS NULL)`),
	check('semesta_export_jobs_lease_check', sql`(${table.status}='running' AND ${table.leaseWorkerId} IS NOT NULL AND ${table.leaseUntil} IS NOT NULL) OR (${table.status}<>'running' AND ${table.leaseWorkerId} IS NULL AND ${table.leaseUntil} IS NULL)`),
	index('semesta_export_jobs_queue').on(table.createdAt).where(sql`${table.status}='queued'`),
	index('semesta_export_jobs_creator_created').on(table.createdBy, table.createdAt.desc()),
	index('semesta_export_jobs_expiry').on(table.expiresAt).where(sql`${table.status} IN ('queued','running','succeeded','failed')`),
	index('semesta_export_jobs_expired_lease').on(table.leaseUntil).where(sql`${table.status}='running'`)
]);

/** One durable admission state per shared NOSSA credential budget. */
export const syncRequestGate = pgTable('sync_request_gate', {
	/** The fixed provider key, currently only `nossa`. */
	gateKey: text('gate_key').primaryKey(),
	nextAllowedAt: timestamptz('next_allowed_at').notNull(),
	leaseToken: uuid('lease_token'),
	leaseUntil: timestamptz('lease_until'),
	authPaused: boolean('auth_paused').notNull().default(false),
	consecutiveFailures: integer('consecutive_failures').notNull().default(0),
	circuitUntil: timestamptz('circuit_until'),
	updatedAt: timestamptz('updated_at').notNull().defaultNow()
}, (table) => [
	check('sync_request_gate_key_check', sql`${table.gateKey}='nossa'`),
	check('sync_request_gate_failure_count_check', sql`${table.consecutiveFailures} BETWEEN 0 AND 3`),
	check('sync_request_gate_lease_pair_check', sql`(${table.leaseToken} IS NULL)=(${table.leaseUntil} IS NULL)`),
	check('sync_request_gate_circuit_state_check', sql`(${table.consecutiveFailures}<3 AND ${table.circuitUntil} IS NULL) OR (${table.consecutiveFailures}=3 AND ${table.circuitUntil} IS NOT NULL)`)
]);

export const ticketLegacyArchive = pgTable('ticket_legacy_archive', {
	id: id(),
	legacyTicketId: bigint('legacy_ticket_id', { mode: 'number' }).notNull().unique(),
	ticketId: uuid('ticket_id').references(() => tickets.id),
	runId: uuid('run_id').notNull().references(() => syncRuns.id),
	legacyPayload: jsonb('legacy_payload').$type<LegacyTicketArchiveEnvelope>().notNull(),
	disposition: text('disposition').notNull(),
	reasonCode: text('reason_code'),
	rowHash: bytea('row_hash').notNull(),
	migratedAt: timestamptz('migrated_at').notNull().defaultNow()
}, (table) => [
	check('ticket_legacy_archive_payload_check', sql`jsonb_typeof(${table.legacyPayload})='object'`),
	check('ticket_legacy_archive_disposition_check', sql`${table.disposition} IN ('imported','merged','quarantined','excluded')`),
	check('ticket_legacy_archive_hash_length_check', sql`octet_length(${table.rowHash})=32`),
	check('ticket_legacy_archive_mapping_check', sql`(${table.disposition} IN ('imported','merged') AND ${table.ticketId} IS NOT NULL) OR (${table.disposition} IN ('quarantined','excluded') AND ${table.ticketId} IS NULL)`),
	check('ticket_legacy_archive_reason_check', sql`${table.disposition}='imported' OR ${table.reasonCode} IS NOT NULL`),
	index('ticket_legacy_archive_ticket').on(table.ticketId).where(sql`${table.ticketId} IS NOT NULL`)
]);

export const syncCheckpoints = pgTable('sync_checkpoints', {
	id: id(),
	stream: text('stream').notNull().unique(),
	coveredUntil: timestamptz('covered_until'),
	lastSuccessAt: timestamptz('last_success_at'),
	lastAttemptAt: timestamptz('last_attempt_at'),
	lastRunId: uuid('last_run_id').references(() => syncRuns.id),
	state: jsonb('state').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`)
});

/** Sanitized open-inventory cursor fields for the sync dashboard; incident review cursor is excluded. */
export const nossaOpenInventoryStatus = pgView('nossa_open_inventory_status', {
	startSeconds: bigint('start_seconds', { mode: 'number' }),
	endSeconds: bigint('end_seconds', { mode: 'number' }),
	widthSeconds: bigint('width_seconds', { mode: 'number' }),
	cycleStartedAt: bigint('cycle_started_at', { mode: 'number' }),
	windowsCompleted: integer('windows_completed'),
	unresolvedWindows: integer('unresolved_windows'),
	lastCycleUnresolvedWindows: integer('last_cycle_unresolved_windows'),
	lastCycleWindowsCompleted: integer('last_cycle_windows_completed'),
	nextCycleAt: bigint('next_cycle_at', { mode: 'number' }),
	retryAfter: bigint('retry_after', { mode: 'number' })
}).existing();

/** CNOP facts projected by the database without granting API access to the raw NOSSA payload. */
export const nossaCnopTicketFacts = pgView('nossa_cnop_ticket_facts', {
	id: uuid('id').notNull(),
	incident: text('incident').notNull(),
	workzoneId: uuid('workzone_id'),
	jenisTiket2: text('jenis_tiket_2'),
	reportedAt: timestamptz('reported_at'),
	resolvedAt: timestamptz('resolved_at'),
	incidentDomain: text('incident_domain')
}).existing();

/** Singleton operator-controlled polling state. Provider credentials remain in the worker environment. */
export const syncControl = pgTable('sync_control', {
	id: id(),
	singleton: boolean('singleton').notNull().default(true).unique(),
	pollingEnabled: boolean('polling_enabled').notNull().default(false),
	requestsPerMinute: integer('requests_per_minute').notNull().default(20),
	revision: bigint('revision', { mode: 'number' }).notNull().default(1),
	incidentFocusUntil: timestamptz('incident_focus_until'),
	incidentFocusUpdatedBy: uuid('incident_focus_updated_by').references(() => users.id, { onDelete: 'set null' }),
	incidentFocusUpdatedAt: timestamptz('incident_focus_updated_at'),
	incidentFocusBatchId: uuid('incident_focus_batch_id').references(() => syncIngestionBatches.id, { onDelete: 'set null' }),
	incidentFocusCsvJobId: uuid('incident_focus_csv_job_id').references(() => nossaIncidentCsvJobs.id, { onDelete: 'set null' }),
	incidentFocusCsvRevision: integer('incident_focus_csv_revision'),
	updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
	updatedAt: timestamptz('updated_at').notNull().defaultNow()
}, (table) => [
	check('sync_control_singleton_check', sql`${table.singleton}`),
	check('sync_control_rate_check', sql`${table.requestsPerMinute} BETWEEN 1 AND 50`),
	check('sync_control_revision_check', sql`${table.revision} >= 1`)
]);

/** Latest observed worker process heartbeat; one scheduler process is supported. */
export const syncWorkerHeartbeats = pgTable('sync_worker_heartbeats', {
	id: id(),
	singleton: boolean('singleton').notNull().default(true).unique(),
	workerId: uuid('worker_id').notNull(),
	heartbeatAt: timestamptz('heartbeat_at').notNull().defaultNow(),
	appliedControlRevision: bigint('applied_control_revision', { mode: 'number' }).notNull(),
	workerRssMb: integer('worker_rss_mb').notNull().default(0),
	workerHeapUsedMb: integer('worker_heap_used_mb').notNull().default(0),
	workerExternalMb: integer('worker_external_mb').notNull().default(0),
	workerUptimeSeconds: integer('worker_uptime_seconds').notNull().default(0)
}, (table) => [check('sync_worker_heartbeat_singleton_check', sql`${table.singleton}`)]);

/** Superadmin-managed watchdog policy. Telegram token is process secret and never stored here. */
export const syncAlertSettings = pgTable('sync_alert_settings', {
	id: id(),
	singleton: boolean('singleton').notNull().default(true).unique(),
	enabled: boolean('enabled').notNull().default(false),
	telegramChatId: text('telegram_chat_id'),
	openStaleMinutes: integer('open_stale_minutes').notNull().default(10),
	closedStaleMinutes: integer('closed_stale_minutes').notNull().default(15),
	workerStaleSeconds: integer('worker_stale_seconds').notNull().default(90),
	repeatMinutes: integer('repeat_minutes').notNull().default(30),
	updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
	updatedAt: timestamptz('updated_at').notNull().defaultNow()
}, (table) => [
	check('sync_alert_settings_singleton_check', sql`${table.singleton}`),
	check('sync_alert_settings_open_stale_check', sql`${table.openStaleMinutes} BETWEEN 4 AND 1440`),
	check('sync_alert_settings_closed_stale_check', sql`${table.closedStaleMinutes} BETWEEN 5 AND 1440`),
	check('sync_alert_settings_worker_stale_check', sql`${table.workerStaleSeconds} BETWEEN 45 AND 3600`),
	check('sync_alert_settings_repeat_check', sql`${table.repeatMinutes} BETWEEN 5 AND 1440`),
	check('sync_alert_settings_chat_check', sql`${table.telegramChatId} IS NULL OR length(btrim(${table.telegramChatId})) BETWEEN 1 AND 128`)
]);

/** Durable deduplication and delivery status for each watchdog condition. */
export const syncAlertStates = pgTable('sync_alert_states', {
	alertKey: text('alert_key').primaryKey(),
	active: boolean('active').notNull().default(false),
	firstDetectedAt: timestamptz('first_detected_at'),
	lastNotifiedAt: timestamptz('last_notified_at'),
	lastAttemptAt: timestamptz('last_attempt_at'),
	lastDeliveryErrorCode: text('last_delivery_error_code'),
	updatedAt: timestamptz('updated_at').notNull().defaultNow()
}, (table) => [check('sync_alert_states_key_check', sql`${table.alertKey} IN ('worker_missing','auth_paused','open_stale','closed_stale','reconciliation_stale')`)]);

export const syncQuarantine = pgTable('sync_quarantine', {
	id: id(),
	runId: uuid('run_id').notNull().references(() => syncRuns.id),
	incident: text('incident'),
	reason: text('reason').notNull(),
	fingerprint: bytea('fingerprint').notNull(),
	payload: jsonb('payload').$type<Record<string, unknown>>(),
	createdAt: timestamptz('created_at').notNull().defaultNow(),
	resolvedAt: timestamptz('resolved_at')
}, (table) => [
	unique('sync_quarantine_run_fingerprint_reason_unique').on(table.runId, table.fingerprint, table.reason),
	index('sync_quarantine_pending').on(table.createdAt).where(sql`${table.resolvedAt} IS NULL`)
]);

export const syncRevision = pgTable('sync_revision', {
	id: id(),
	singleton: boolean('singleton').notNull().default(true).unique(),
	revision: bigint('revision', { mode: 'number' }).notNull().default(0),
	updatedAt: timestamptz('updated_at').notNull().defaultNow()
}, (table) => [check('sync_revision_singleton_check', sql`${table.singleton}`)]);

export const auditEvents = pgTable('audit_events', {
	id: id(),
	actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
	action: text('action').notNull(),
	targetId: uuid('target_id'),
	requestId: text('request_id').notNull(),
	metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
	createdAt: timestamptz('created_at').notNull().defaultNow()
}, (table) => [index('audit_events_date').on(table.createdAt.desc(), table.id.desc())]);

export const nossaReconciliation = pgTable('nossa_reconciliation', {
	id: id(),
	singleton: boolean('singleton').notNull().default(true).unique(),
	enabled: boolean('enabled').notNull().default(false),
	seedAfter: uuid('seed_after'),
	seedComplete: boolean('seed_complete').notNull().default(false),
	gapCheckedAt: timestamptz('gap_checked_at')
}, (table) => [check('nossa_reconciliation_singleton_check', sql`${table.singleton}`)]);

export const nossaTicketWatch = pgTable('nossa_ticket_watch', {
	ticketId: uuid('ticket_id').primaryKey().references(() => tickets.id, { onDelete: 'cascade' }),
	dueAt: timestamptz('due_at').notNull().defaultNow(),
	verifiedAt: timestamptz('verified_at'),
	reconciledAt: timestamptz('reconciled_at'),
	completedAt: timestamptz('completed_at'),
	attempts: integer('attempts').notNull().default(0),
	failures: integer('failures').notNull().default(0),
	reason: text('reason'),
	leaseToken: uuid('lease_token'),
	leaseUntil: timestamptz('lease_until')
}, (table) => [index('nossa_ticket_watch_due_idx').on(table.dueAt, table.ticketId)]);

export const nossaRecoveryWindows = pgTable('nossa_recovery_windows', {
	id: id(),
	stream: text('stream').notNull(),
	startAt: timestamptz('start_at').notNull(),
	endAt: timestamptz('end_at').notNull(),
	cursorAt: timestamptz('cursor_at').notNull(),
	widthSeconds: integer('width_seconds').notNull().default(3600),
	retryAt: timestamptz('retry_at'),
	unresolved: jsonb('unresolved').notNull().default(sql`'[]'::jsonb`),
	state: text('state').notNull().default('pending'),
	lastRunId: uuid('last_run_id').references(() => syncRuns.id),
	updatedAt: timestamptz('updated_at').notNull().defaultNow()
}, (table) => [
	uniqueIndex('nossa_recovery_window_stream_end_idx').on(table.stream, table.endAt),
	check('nossa_recovery_window_stream_check', sql`${table.stream} IN ('open','closed')`),
	check('nossa_recovery_window_state_check', sql`${table.state} IN ('pending','running','retryable','observed','incomplete')`)
]);

export const nossaRecoveryRetries = pgTable('nossa_recovery_retries', {
	id: id(),
	windowId: uuid('window_id').notNull().references(() => nossaRecoveryWindows.id, { onDelete: 'cascade' }),
	startAt: timestamptz('start_at').notNull(),
	endAt: timestamptz('end_at').notNull(),
	state: text('state').notNull().default('queued'),
	reason: text('reason').notNull(),
	attempts: integer('attempts').notNull().default(0),
	retryAt: timestamptz('retry_at').notNull().defaultNow(),
	leaseToken: uuid('lease_token'),
	leaseUntil: timestamptz('lease_until'),
	lastRunId: uuid('last_run_id').references(() => syncRuns.id),
	updatedAt: timestamptz('updated_at').notNull().defaultNow()
}, (table) => [
	uniqueIndex('nossa_recovery_retry_range_idx').on(table.windowId, table.startAt, table.endAt),
	index('nossa_recovery_retry_due_idx').on(table.retryAt, table.id).where(sql`${table.state} IN ('queued','running')`),
	check('nossa_recovery_retry_bounds_check', sql`${table.startAt} < ${table.endAt}`),
	check('nossa_recovery_retry_attempts_check', sql`${table.attempts} BETWEEN 0 AND 3`),
	check('nossa_recovery_retry_state_check', sql`${table.state} IN ('queued','running','split','resolved','needs_review')`),
	check('nossa_recovery_retry_lease_check', sql`CASE WHEN ${table.state} = 'running' THEN
		${table.leaseToken} IS NOT NULL AND ${table.leaseUntil} IS NOT NULL
		ELSE ${table.leaseToken} IS NULL AND ${table.leaseUntil} IS NULL END`)
]);

export const nossaHistoricalScans = pgTable('nossa_historical_scans', {
	id: id(),
	createdBy: uuid('created_by').notNull().references(() => users.id),
	createdAt: timestamptz('created_at').notNull().defaultNow(),
	fromMonth: text('from_month').notNull(),
	toMonth: text('to_month').notNull(),
	reportFrom: timestamptz('report_from').notNull(),
	reportUntil: timestamptz('report_until').notNull(),
	cutoffAt: timestamptz('cutoff_at').notNull(),
	status: text('status').notNull().default('queued'),
	seedComplete: boolean('seed_complete').notNull().default(false),
	seedAfterAt: timestamptz('seed_after_at'),
	seedAfterId: uuid('seed_after_id'),
	nextRequestAt: timestamptz('next_request_at'),
	lastRequestAt: timestamptz('last_request_at'),
	leaseToken: uuid('lease_token'),
	leaseUntil: timestamptz('lease_until')
}, table => [
	check('nossa_historical_scans_status', sql`${table.status} IN ('queued','running','paused','finished','partial')`),
	check('nossa_historical_scans_range', sql`${table.reportFrom} < ${table.reportUntil} AND ${table.reportUntil} <= ${table.cutoffAt}`),
	uniqueIndex('nossa_historical_single_active').on(sql`(true)`).where(sql`${table.status} IN ('queued','running','paused')`)
]);

export const nossaHistoricalCandidates = pgTable('nossa_historical_candidates', {
	scanId: uuid('scan_id').notNull().references(() => nossaHistoricalScans.id),
	ticketId: uuid('ticket_id').notNull().references(() => tickets.id),
	result: text('result').notNull().default('unseen')
}, table => [
	primaryKey({ columns: [table.scanId, table.ticketId] }),
	index('nossa_historical_candidates_ticket').on(table.ticketId),
	check('nossa_historical_candidates_result', sql`${table.result} IN ('unseen','closed','active','review')`)
]);

export const nossaHistoricalWindows = pgTable('nossa_historical_windows', {
	id: id(),
	scanId: uuid('scan_id').notNull().references(() => nossaHistoricalScans.id),
	resource: text('resource').notNull(),
	month: text('month').notNull(),
	startAt: timestamptz('start_at').notNull(),
	endAt: timestamptz('end_at').notNull(),
	state: text('state').notNull().default('pending'),
	offset: integer('page_offset').notNull().default(0),
	pages: integer('pages').notNull().default(0),
	failures: integer('failures').notNull().default(0),
	depth: integer('depth').notNull().default(0),
	reason: text('reason'),
	retryAt: timestamptz('retry_at'),
	pageHistory: jsonb('page_history').notNull().default(sql`'[]'::jsonb`)
}, table => [
	index('nossa_historical_windows_scan_start').on(table.scanId, table.startAt, table.depth, table.resource),
	check('nossa_historical_windows_state', sql`${table.state} IN ('pending','observed','split','unresolved')`),
	check('nossa_historical_windows_resource', sql`${table.resource} IN ('nossa','nossa_closed')`),
	check('nossa_historical_windows_range', sql`${table.startAt} < ${table.endAt}`)
]);

export const cnopExclusionRuleRevisions = pgTable('cnop_exclusion_rule_revisions', {
	id: id(),
	revision: integer('revision').notNull().unique(),
	rules: jsonb('rules').$type<TselCnopRule[]>().notNull(),
	createdBy: uuid('created_by').references(() => users.id),
	createdAt: timestamptz('created_at').notNull().defaultNow()
}, (table) => [
	check('cnop_exclusion_revision_positive', sql`${table.revision} > 0`),
	check('cnop_exclusion_rules_bounded', sql`CASE WHEN jsonb_typeof(${table.rules}) = 'array'
		THEN jsonb_array_length(${table.rules}) <= 32 ELSE false END`)
]);

export const iofnTargetRevisions = pgTable('iofn_target_revisions', {
	id: id(),
	revision: integer('revision').notNull().unique(),
	effectiveMonth: date('effective_month', { mode: 'string' }),
	createdBy: uuid('created_by').references(() => users.id),
	createdAt: timestamptz('created_at').notNull().defaultNow()
}, (table) => [
	check('iofn_revision_month_valid', sql`(${table.revision} = 1 AND ${table.effectiveMonth} IS NULL) OR
		(${table.revision} > 1 AND ${table.effectiveMonth} IS NOT NULL AND isfinite(${table.effectiveMonth})
		AND extract(day FROM ${table.effectiveMonth}) = 1)`)
]);

export const iofnTargets = pgTable('iofn_targets', {
	id: id(),
	revisionId: uuid('revision_id').notNull().references(() => iofnTargetRevisions.id),
	pi: smallint('pi').notNull(),
	lower: smallint('lower_bp').notNull(),
	upper: smallint('upper_bp')
}, (table) => [
	unique('iofn_target_revision_pi_unique').on(table.revisionId, table.pi),
	check('iofn_target_values_valid', sql`${table.pi} BETWEEN 1 AND 24 AND ${table.lower} BETWEEN 0 AND 10000
		AND ((${table.pi} IN (3, 17, 22, 23, 24) AND ${table.upper} IS NOT NULL AND ${table.upper} BETWEEN ${table.lower} AND 10000)
		OR (${table.pi} NOT IN (3, 17, 22, 23, 24) AND ${table.upper} IS NULL))`)
]);

export const iofnDailySnapshots = pgTable('iofn_daily_snapshots', {
	reportMonth: date('report_month', { mode: 'string' }).notNull(),
	level: text('level').notNull(),
	slot: smallint('slot').notNull(),
	unitId: uuid('unit_id').notNull(),
	day: date('day', { mode: 'string' }).notNull(),
	capturedAt: timestamptz('captured_at').notNull(),
	ruleRevision: integer('rule_revision').notNull(),
	values: jsonb('values').$type<Record<string, number>>().notNull()
}, (table) => [
	primaryKey({ columns: [table.reportMonth, table.level, table.slot, table.unitId] }),
	check('iofn_snapshot_slot', sql`${table.slot} IN (0, 1)`),
	check('iofn_snapshot_level', sql`${table.level} IN ('area', 'region', 'branch', 'service_area', 'workzone')`),
	check('iofn_snapshot_values', sql`jsonb_typeof(${table.values}) = 'object'`)
]);

export const pengawalanTopics = pgTable('pengawalan_topics', {
	id: id(),
	slug: varchar('slug', { length: 100 }).notNull().unique(),
	title: varchar('title', { length: 120 }).notNull(),
	summary: varchar('summary', { length: 500 }).notNull(),
	areaId: uuid('area_id').notNull().references(() => areas.id),
	startDate: date('start_date', { mode: 'string' }).notNull(),
	endDate: date('end_date', { mode: 'string' }).notNull(),
	destination: text('destination').$type<'cnop' | 'external'>().notNull(),
	externalUrl: varchar('external_url', { length: 500 }),
	internalPath: varchar('internal_path', { length: 500 }),
	publication: text('publication').$type<'draft' | 'published' | 'archived'>().notNull().default('draft'),
	version: integer('version').notNull().default(1),
	createdBy: uuid('created_by').notNull().references(() => users.id),
	updatedBy: uuid('updated_by').notNull().references(() => users.id),
	createdAt: timestamptz('created_at').notNull().defaultNow(),
	updatedAt: timestamptz('updated_at').notNull().defaultNow()
}, (table) => [
	check('pengawalan_topic_title', sql`length(btrim(${table.title})) > 0`),
	check('pengawalan_topic_dates', sql`${table.startDate} <= ${table.endDate}`),
	check('pengawalan_topic_publication', sql`${table.publication} IN ('draft','published','archived')`),
	check('pengawalan_topic_internal_path_kind', sql`${table.internalPath} IS NULL OR ${table.destination} = 'cnop'`),
	check('pengawalan_topic_destination', sql`(${table.destination} = 'cnop' AND ${table.externalUrl} IS NULL) OR (${table.destination} = 'external' AND ${table.externalUrl} IS NOT NULL)`)
]);

export const nossaFullOpenRecoveryJobs = pgTable('nossa_full_open_recovery_jobs', {
	id: id(),
	requestId: uuid('request_id').notNull().unique(),
	createdBy: uuid('created_by').notNull().references(() => users.id),
	createdAt: timestamptz('created_at').notNull().defaultNow(),
	fromDate: text('from_date').notNull(),
	toDate: text('to_date'),
	startAt: timestamptz('start_at').notNull(),
	endAt: timestamptz('end_at').notNull(),
	cutoffAt: timestamptz('cutoff_at').notNull(),
	frontierAt: timestamptz('frontier_at').notNull(),
	widthSeconds: integer('width_seconds').notNull().default(86400),
	status: text('status').notNull().default('queued'),
	mode: text('mode').notNull().default('recovery'),
	resource: text('resource').$type<FullOpenRecoveryResource>().notNull().default('nossa'),
	profile: text('profile').notNull().default('safe'),
	revision: integer('revision').notNull().default(1),
	leaseToken: uuid('lease_token'),
	leaseUntil: timestamptz('lease_until'),
	currentWindowId: uuid('current_window_id'),
	nextRequestAt: timestamptz('next_request_at'),
	lastCommitAt: timestamptz('last_commit_at'),
	lastError: text('last_error'),
	counters: jsonb('counters').$type<FullOpenRecoveryCounters>().notNull().default(sql`'{}'::jsonb`)
}, (t) => [
	uniqueIndex('nossa_full_open_one_active').on(sql`(1)`).where(sql`${t.status} IN ('queued','running','paused')`),
	index('nossa_full_open_latest').on(t.createdAt.desc(), t.id.desc()),
	check('nossa_full_open_job_range', sql`${t.startAt} < ${t.endAt} AND ${t.endAt} <= ${t.cutoffAt} AND ${t.frontierAt} BETWEEN ${t.startAt} AND ${t.endAt}`),
	check('nossa_full_open_job_controls', sql`${t.status} IN ('queued','running','paused','finished','partial','cancelled') AND ${t.profile} IN ('safe','balanced','accelerated') AND ${t.mode} IN ('recovery','audit') AND ${t.widthSeconds} BETWEEN 1 AND 604800 AND ${t.revision} > 0`),
	check('nossa_full_open_job_resource', sql`${t.resource} IN ('nossa','nossa_closed')`),
	check('nossa_full_open_job_lease', sql`(${t.leaseToken} IS NULL AND ${t.leaseUntil} IS NULL) OR (${t.leaseToken} IS NOT NULL AND ${t.leaseUntil} IS NOT NULL AND ${t.currentWindowId} IS NOT NULL AND ${t.status} = 'running')`)
]);

export const nossaFullOpenRecoveryWindows = pgTable('nossa_full_open_recovery_windows', {
	id: id(),
	jobId: uuid('job_id').notNull().references(() => nossaFullOpenRecoveryJobs.id),
	startAt: timestamptz('start_at').notNull(),
	endAt: timestamptz('end_at').notNull(),
	rootStartAt: timestamptz('root_start_at').notNull(),
	depth: integer('depth').notNull().default(0),
	state: text('state').notNull().default('pending'),
	offset: integer('page_offset').notNull().default(0),
	pages: integer('pages').notNull().default(0),
	failures: integer('failures').notNull().default(0),
	retryAt: timestamptz('retry_at').notNull().default(sql`'-infinity'::timestamptz`),
	reason: text('reason'),
	hasIssues: boolean('has_issues').notNull().default(false),
	history: jsonb('history').notNull().default(sql`'[]'::jsonb`),
	issueSamples: jsonb('issue_samples').$type<FullOpenRecoveryIssue[]>().notNull().default(sql`'[]'::jsonb`)
}, (t) => [
	index('nossa_full_open_ready').on(t.jobId, t.retryAt, t.startAt, t.id).where(sql`${t.state} = 'pending'`),
	index('nossa_full_open_unresolved').on(t.jobId, t.startAt, t.id).where(sql`${t.state} = 'unresolved'`),
	index('nossa_full_open_root').on(t.jobId, t.rootStartAt),
	check('nossa_full_open_window_range', sql`${t.rootStartAt} <= ${t.startAt} AND ${t.startAt} < ${t.endAt} AND ${t.depth} BETWEEN 0 AND 22`),
	check('nossa_full_open_window_issue_samples', sql`jsonb_typeof(${t.issueSamples}) = 'array' AND jsonb_array_length(${t.issueSamples}) <= 20`),
	check('nossa_full_open_window_state', sql`${t.state} IN ('pending','observed','split','unresolved') AND ${t.offset} BETWEEN 0 AND 5000 AND ${t.offset} % 250 = 0 AND ${t.pages} >= 0 AND ${t.failures} >= 0 AND jsonb_typeof(${t.history}) = 'array' AND jsonb_array_length(${t.history}) <= 21`)
]);
