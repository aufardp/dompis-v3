import { createHash, randomUUID } from 'node:crypto';
import { constants, closeSync, lstatSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SQL } from 'bun';
import { auditLegacyTicketClassificationBatch } from '../packages/db/src/legacy-ticket-classification-audit';
import { auditLegacyTicketTtrBatch } from '../packages/db/src/legacy-ticket-ttr-audit';
import {
	buildLegacyLiveTicketPageQuery,
	decodeLegacyLiveTicketPage,
	getLegacyLiveMysqlConnectionConfig,
	getLegacyLiveMysqlClientOptions
} from '../packages/db/src/legacy-ticket-live-source';
import {
	createLegacyLivePageSha256,
	fingerprintLegacyLiveImportManifest,
	type LegacyLiveImportManifest
} from '../packages/db/src/legacy-ticket-live-manifest';
import { encodeLegacyTicketArchive } from '../packages/db/src/legacy-ticket-archive';
import { importLegacyTicketPage } from '../packages/db/src/legacy-ticket-import-page';
import {
	areLegacyLivePostgresRolesSeparated,
	isLegacyMysqlGrantSetReadOnly,
	parseLegacyLiveImportArguments,
	getLegacyLiveSafeFailureDetails,
	getLegacyLivePostgresSqlOptions
} from '../packages/db/src/legacy-ticket-live-import-config';
import { legacyTicketArchiveFields } from '../packages/db/src/legacy-ticket-archive-fields';
import { transformLegacyTicketBatch } from '../packages/db/src/legacy-ticket-batch-transform';
import { createLegacyWorkzoneIdByNormalizedName } from '../packages/db/src/legacy-workzone-map';
import { createSourceVlookupResolver, type SourceVlookupCatalogRow } from '../packages/contracts/src/source-vlookup';

const mysqlConnectionTimeoutSeconds = 5;
const postgresConnectionTimeoutSeconds = 5;
const progressLogRows = 50_000;

interface PgTargetAddress {
	readonly host: string;
	readonly port: number;
	readonly database: string;
}

interface SourceDescriptor {
	readonly address: { readonly host: string; readonly port: number; readonly database: string };
	readonly schemaSha256: string;
	readonly rowCount: number;
	readonly highWaterLegacyTicketId: number;
	readonly sourceVlookupRows: readonly SourceVlookupCatalogRow[];
	readonly sourceVlookupSha256: string;
	readonly normalizedIncidentCollisionGroups: number;
}

interface SourcePage {
	readonly rows: readonly Readonly<Record<string, unknown>>[];
	readonly encodedRows: readonly string[];
	readonly firstId: number;
	readonly lastId: number;
}

interface ImportRun {
	readonly id: string;
	readonly stream: string;
	readonly checkpointPosition: number;
	readonly alreadySucceeded: boolean;
}

function fail(code: string): never {
	throw new Error(code);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asSafeInteger(value: unknown): number | null {
	const numericValue = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN;
	return Number.isSafeInteger(numericValue) && numericValue >= 0 ? numericValue : null;
}

function parsePgTargetAddress(rawUrl: string | undefined): PgTargetAddress {
	if (!rawUrl) fail('legacy_live_target_url_missing');
	try {
		const url = new URL(rawUrl);
		const port = url.port ? Number(url.port) : 5432;
		const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
		if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname ||
			!Number.isInteger(port) || port < 1 || port > 65535 || !database) {
			fail('legacy_live_target_url_invalid');
		}
		return { host: url.hostname, port, database };
	} catch {
		fail('legacy_live_target_url_invalid');
	}
}

function assertSamePgTarget(first: PgTargetAddress, second: PgTargetAddress): void {
	if (first.host !== second.host || first.port !== second.port || first.database !== second.database) {
		fail('legacy_live_target_connections_mismatch');
	}
}

function hashJson(value: unknown): string {
	return createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex');
}

function sourceGrantStrings(rows: readonly Readonly<Record<string, unknown>>[]): string[] {
	return rows.map((row) => Object.values(row)[0]).filter((value): value is string => typeof value === 'string');
}

function readSourceVlookupRows(rows: readonly Readonly<Record<string, unknown>>[]): SourceVlookupCatalogRow[] {
	if (rows.length < 1 || rows.length > 1_000) fail('legacy_mysql_source_vlookup_invalid');
	return rows.map((row) => {
		const sourceValueId = asSafeInteger(row.sourceValueId);
		const nullableText = (value: unknown): string | null | undefined =>
			value === null ? null : typeof value === 'string' ? value : undefined;
		const ticketType = nullableText(row.ticketType);
		const customerTypeKey = nullableText(row.customerTypeKey);
		const secondTicketTypeValue = nullableText(row.secondTicketTypeValue);
		const businessRealm = nullableText(row.businessRealm);
		const firstFlagValue = nullableText(row.firstFlagValue);
		if (sourceValueId === null || sourceValueId < 1 || ticketType === undefined || customerTypeKey === undefined ||
			secondTicketTypeValue === undefined || businessRealm === undefined || firstFlagValue === undefined) {
			fail('legacy_mysql_source_vlookup_invalid');
		}
		return { sourceValueId, ticketType, customerTypeKey, secondTicketTypeValue, businessRealm, firstFlagValue };
	});
}

async function readSourceDescriptor(source: SQL): Promise<SourceDescriptor> {
	const [identity] = await source`SELECT DATABASE() AS databaseName, @@hostname AS hostname, @@port AS port`;
	const connectionConfig = getLegacyLiveMysqlConnectionConfig({ LEGACY_MYSQL_READ_URL: Bun.env.LEGACY_MYSQL_READ_URL });
	if (!connectionConfig.ok || identity?.databaseName !== connectionConfig.config.database ||
		Number(identity?.port) !== connectionConfig.config.port || typeof identity?.hostname !== 'string') {
		fail('legacy_mysql_source_identity_mismatch');
	}
	const grantRows = await source`SHOW GRANTS` as Readonly<Record<string, unknown>>[];
	if (!isLegacyMysqlGrantSetReadOnly(sourceGrantStrings(grantRows), connectionConfig.config.database)) {
		fail('legacy_mysql_source_grants_unsafe');
	}

	const columns = await source`
		SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName, COLUMN_TYPE AS columnType,
			IS_NULLABLE AS isNullable, EXTRA AS extra
		FROM information_schema.COLUMNS
		WHERE TABLE_SCHEMA=${connectionConfig.config.database} AND TABLE_NAME IN ('ticket','source_vlookup')
		ORDER BY TABLE_NAME, ORDINAL_POSITION` as Readonly<Record<string, unknown>>[];
	const ticketColumns = columns.filter((column) => column.tableName === 'ticket').map((column) => column.columnName);
	const expectedTicketColumns = legacyTicketArchiveFields.map(([fieldName]) => fieldName);
	const lookupColumns = new Set(columns.filter((column) => column.tableName === 'source_vlookup').map((column) => column.columnName));
	const expectedLookupColumns = ['value_id', 'jenis_tiket', 'customer_type_key', 'jenis_tiket_2_val', 'realm_b2b', 'flag_1'];
	if (ticketColumns.length !== expectedTicketColumns.length ||
		expectedTicketColumns.some((column, index) => ticketColumns[index] !== column) ||
		expectedLookupColumns.some((column) => !lookupColumns.has(column))) {
		fail('legacy_mysql_source_schema_mismatch');
	}
	const schemaSha256 = hashJson(columns);

	const [stats] = await source`SELECT COUNT(*) AS rowCount, COALESCE(MAX(id_ticket),0) AS highWaterLegacyTicketId FROM ticket`;
	const rowCount = asSafeInteger(stats?.rowCount);
	const highWaterLegacyTicketId = asSafeInteger(stats?.highWaterLegacyTicketId);
	if (rowCount === null || highWaterLegacyTicketId === null ||
		((rowCount === 0) !== (highWaterLegacyTicketId === 0))) fail('legacy_mysql_source_count_invalid');

	const rawLookupRows = await source`
		SELECT value_id AS sourceValueId, jenis_tiket AS ticketType, customer_type_key AS customerTypeKey,
			jenis_tiket_2_val AS secondTicketTypeValue, realm_b2b AS businessRealm, flag_1 AS firstFlagValue
		FROM source_vlookup ORDER BY value_id, customer_type_key, realm_b2b` as Readonly<Record<string, unknown>>[];
	const sourceVlookupRows = readSourceVlookupRows(rawLookupRows);
	let sourceVlookupSha256: string;
	try {
		createSourceVlookupResolver(sourceVlookupRows);
		sourceVlookupSha256 = hashJson(sourceVlookupRows);
	} catch {
		fail('legacy_mysql_source_vlookup_ambiguous');
	}

	const [collisionResult] = await source.unsafe(`
		SELECT COUNT(*) AS collisionGroups FROM (
			SELECT BINARY UPPER(TRIM(incident)) AS normalized_incident FROM ticket
			WHERE TRIM(incident) REGEXP '^[A-Za-z0-9_-]{1,100}$'
			GROUP BY BINARY UPPER(TRIM(incident)) HAVING COUNT(*) > 1
		) AS normalized_collision_groups`);
	const normalizedIncidentCollisionGroups = asSafeInteger(collisionResult?.collisionGroups);
	if (normalizedIncidentCollisionGroups === null) fail('legacy_mysql_source_collision_check_failed');

	return {
		address: { host: connectionConfig.config.host, port: connectionConfig.config.port, database: connectionConfig.config.database },
		schemaSha256, rowCount, highWaterLegacyTicketId, sourceVlookupRows, sourceVlookupSha256,
		normalizedIncidentCollisionGroups
	};
}

async function readSourcePage(source: SQL, previousId: number, highWaterId: number): Promise<SourcePage | null> {
	const rawRows = await source.unsafe(buildLegacyLiveTicketPageQuery(previousId, highWaterId)) as Readonly<Record<string, unknown>>[];
	const encodedRows: string[] = [];
	for (const row of rawRows) {
		if (typeof row.row_json !== 'string') fail('legacy_mysql_page_invalid');
		encodedRows.push(row.row_json);
	}
	const page = decodeLegacyLiveTicketPage(encodedRows, previousId, highWaterId);
	if (!page.ok) fail(page.error);
	if (page.rows.length === 0) return null;
	return {
		rows: page.rows, encodedRows,
		firstId: Number(page.rows[0]?.id_ticket),
		lastId: page.lastLegacyTicketId
	};
}


async function readTargetIdentity(target: SQL, address: PgTargetAddress, rolePurpose: 'writer' | 'control'): Promise<string> {
	const [identity] = await target`SELECT current_database() AS databaseName, current_user AS roleName,
		role.rolsuper AS isSuperuser, role.rolcreatedb AS canCreateDatabase, role.rolcreaterole AS canCreateRole,
		role.rolreplication AS canReplicate, role.rolbypassrls AS bypassesRls,
		has_table_privilege(current_user,'public.tickets','INSERT') AS canInsertTickets,
		has_column_privilege(current_user,'public.tickets','incident','SELECT') AS canReadTicketIncident,
		has_table_privilege(current_user,'public.ticket_legacy_archive','INSERT') AS canInsertArchive,
		has_column_privilege(current_user,'public.ticket_legacy_archive','legacy_ticket_id','SELECT') AS canReadArchiveLegacyId,
		has_column_privilege(current_user,'public.ticket_legacy_archive','run_id','SELECT') AS canReadArchiveRunId,
		has_column_privilege(current_user,'public.ticket_legacy_archive','ticket_id','SELECT') AS canReadArchiveTicketId,
		has_column_privilege(current_user,'public.ticket_legacy_archive','row_hash','SELECT') AS canReadArchiveHash,
		has_column_privilege(current_user,'public.ticket_legacy_archive','reason_code','SELECT') AS canReadArchiveReason,
		has_column_privilege(current_user,'public.ticket_legacy_archive','disposition','SELECT') AS canReadArchiveDisposition,
		has_column_privilege(current_user,'public.ticket_legacy_archive','legacy_payload','SELECT') AS canReadArchivePayload,
		has_table_privilege(current_user,'public.sync_checkpoints','SELECT') AS canReadCheckpoint,
		has_table_privilege(current_user,'public.sync_checkpoints','UPDATE') AS canUpdateCheckpoint,
		has_table_privilege(current_user,'public.sync_runs','SELECT') AS canReadRuns,
		has_table_privilege(current_user,'public.workzones','SELECT') AS canReadWorkzones,
		has_table_privilege(current_user,'public.sync_runs','INSERT') AS canInsertRuns,
		has_table_privilege(current_user,'public.sync_runs','UPDATE') AS canUpdateRuns,
		has_table_privilege(current_user,'public.sync_checkpoints','INSERT') AS canInsertCheckpoints,
		has_table_privilege(current_user,'public.sync_revision','INSERT') AS canInsertRevision,
		has_table_privilege(current_user,'public.sync_revision','UPDATE') AS canUpdateRevision,
		has_column_privilege(current_user,'public.sync_revision','singleton','SELECT') AS canReadRevisionSingleton,
		has_column_privilege(current_user,'public.sync_revision','revision','SELECT') AS canReadRevision
		FROM pg_roles role WHERE role.rolname=current_user`;
	if (identity?.databaseName !== address.database || typeof identity?.roleName !== 'string' ||
		identity.isSuperuser || identity.canCreateDatabase || identity.canCreateRole || identity.canReplicate || identity.bypassesRls) {
		fail('legacy_live_target_identity_or_role_rejected');
	}
	if (identity.canReadArchivePayload) fail('legacy_live_target_archive_access_too_broad');
	if (rolePurpose === 'writer' && (!identity.canInsertTickets || !identity.canReadTicketIncident ||
		!identity.canInsertArchive || !identity.canReadArchiveLegacyId || !identity.canReadArchiveRunId ||
		!identity.canReadArchiveTicketId || !identity.canReadArchiveHash || !identity.canReadArchiveReason ||
		!identity.canReadArchiveDisposition ||
		!identity.canReadCheckpoint || !identity.canUpdateCheckpoint || !identity.canReadRuns || !identity.canReadWorkzones)) {
		fail('legacy_live_target_writer_grants_incomplete');
	}
	if (rolePurpose === 'control' && (!identity.canInsertRuns || !identity.canUpdateRuns || !identity.canReadRuns ||
		!identity.canInsertCheckpoints || !identity.canReadCheckpoint || !identity.canUpdateCheckpoint ||
		!identity.canInsertRevision || !identity.canUpdateRevision ||
		!identity.canReadRevisionSingleton || !identity.canReadRevision)) {
		fail('legacy_live_target_control_grants_incomplete');
	}
	const tables = await target`SELECT table_name AS tableName FROM information_schema.tables
		WHERE table_schema='public' AND table_name IN ('tickets','ticket_legacy_archive','sync_runs','sync_checkpoints','workzones','sync_revision')`;
	const tableNames = new Set(tables.map((row: { tableName: string }) => row.tableName));
	if (['tickets', 'ticket_legacy_archive', 'sync_runs', 'sync_checkpoints', 'workzones', 'sync_revision']
		.some((tableName) => !tableNames.has(tableName))) fail('legacy_live_target_schema_incomplete');
	return identity.roleName;
}

async function readTargetCounts(target: SQL): Promise<{ readonly tickets: number; readonly archives: number }> {
	const [counts] = await target`SELECT (SELECT COUNT(incident) FROM public.tickets) AS tickets,
		(SELECT COUNT(legacy_ticket_id) FROM public.ticket_legacy_archive) AS archives`;
	const tickets = asSafeInteger(counts?.tickets);
	const archives = asSafeInteger(counts?.archives);
	if (tickets === null || archives === null) fail('legacy_live_target_counts_invalid');
	return { tickets, archives };
}

async function getTargetWorkzones(target: SQL): Promise<{
	readonly idsByNormalizedName: ReadonlyMap<string, string>;
	readonly mappingSha256: string;
}> {
	const rows = await target`SELECT id::text AS workzoneId, name AS workzoneName FROM public.workzones` as {
		workzoneId: string; workzoneName: string
	}[];
	const idsByNormalizedName = createLegacyWorkzoneIdByNormalizedName(rows);
	const stableEntries = [...idsByNormalizedName.entries()].sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0);
	return { idsByNormalizedName, mappingSha256: hashJson(stableEntries) };
}

function createManifest(
	snapshotId: string,
	capturedAt: string,
	source: SourceDescriptor,
	target: PgTargetAddress,
	workzoneMappingSha256: string,
	pages: LegacyLiveImportManifest['pages']
): LegacyLiveImportManifest {
	return {
		format: 'dompis-live-mysql-ticket-v1', snapshotId, capturedAt,
		source: {
			host: source.address.host, port: source.address.port, database: source.address.database,
			schemaSha256: source.schemaSha256, rowCount: source.rowCount,
			highWaterLegacyTicketId: source.highWaterLegacyTicketId,
			sourceVlookupSha256: source.sourceVlookupSha256,
			normalizedIncidentCollisionGroups: source.normalizedIncidentCollisionGroups
		},
		target: { host: target.host, port: target.port, database: target.database, workzoneMappingSha256 },
		pages
	};
}

function assertSameSourceAndTarget(
	source: SourceDescriptor,
	target: PgTargetAddress,
	manifest: LegacyLiveImportManifest,
	workzoneMappingSha256: string
): void {
	if (source.address.host !== manifest.source.host || source.address.port !== manifest.source.port ||
		source.address.database !== manifest.source.database || source.schemaSha256 !== manifest.source.schemaSha256 ||
		source.rowCount !== manifest.source.rowCount || source.highWaterLegacyTicketId !== manifest.source.highWaterLegacyTicketId ||
		source.sourceVlookupSha256 !== manifest.source.sourceVlookupSha256 ||
		source.normalizedIncidentCollisionGroups !== manifest.source.normalizedIncidentCollisionGroups ||
		target.host !== manifest.target.host || target.port !== manifest.target.port || target.database !== manifest.target.database ||
		workzoneMappingSha256 !== manifest.target.workzoneMappingSha256) {
		fail('legacy_live_source_or_target_manifest_mismatch');
	}
	if (manifest.source.normalizedIncidentCollisionGroups !== 0) fail('legacy_live_incident_collision_review_required');
}

function writeManifestFile(path: string, manifest: LegacyLiveImportManifest): void {
	const outputPath = resolve(path);
	let fd: number | null = null;
	try {
		fd = openSync(outputPath, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW, 0o600);
		writeFileSync(fd, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
	} catch {
		if (fd !== null) {
			try { unlinkSync(outputPath); } catch { /* cleanup only */ }
		}
		fail('legacy_live_manifest_write_failed');
	} finally {
		if (fd !== null) closeSync(fd);
	}
}

function readManifestFile(path: string): LegacyLiveImportManifest {
	try {
		const manifestPath = resolve(path);
		const metadata = lstatSync(manifestPath);
		if (!metadata.isFile() || metadata.isSymbolicLink() || (metadata.mode & 0o077) !== 0 ||
			metadata.uid !== process.getuid?.()) fail('legacy_live_manifest_permissions_invalid');
		const value: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'));
		if (!isRecord(value)) fail('legacy_live_manifest_invalid');
		return value as unknown as LegacyLiveImportManifest;
	} catch (error) {
		if (error instanceof Error && error.message.startsWith('legacy_live_')) throw error;
		return fail('legacy_live_manifest_read_failed');
	}
}

function readArchiveKey(): Buffer {
	const keyPath = Bun.env.LEGACY_ARCHIVE_KEY_FILE ?? fail('legacy_live_archive_key_missing');
	let fd: number | null = null;
	try {
		fd = openSync(keyPath, constants.O_RDONLY | constants.O_NOFOLLOW);
		const metadata = lstatSync(keyPath);
		if (!metadata.isFile() || metadata.isSymbolicLink() || metadata.size !== 32 ||
			(metadata.mode & 0o077) !== 0 || metadata.uid !== process.getuid?.()) {
			fail('legacy_live_archive_key_permissions_invalid');
		}
		return readFileSync(fd);
	} catch (error) {
		if (error instanceof Error && error.message.startsWith('legacy_live_')) throw error;
		return fail('legacy_live_archive_key_unavailable');
	} finally {
		if (fd !== null) closeSync(fd);
	}
}

async function buildDryRunManifest(
	sourceDb: SQL,
	targetDb: SQL,
	sourceDescriptor: SourceDescriptor,
	targetAddress: PgTargetAddress,
	snapshotId: string
): Promise<{ readonly manifest: LegacyLiveImportManifest; readonly report: Readonly<Record<string, unknown>> }> {
	const targetCounts = await readTargetCounts(targetDb);
	if (targetCounts.tickets !== 0 || targetCounts.archives !== 0) fail('legacy_live_target_not_empty');
	if (sourceDescriptor.normalizedIncidentCollisionGroups > 0) fail('legacy_live_incident_collision_review_required');
	const workzoneMapping = await getTargetWorkzones(targetDb);
	let sourceVlookup: ReturnType<typeof createSourceVlookupResolver>;
	try {
		sourceVlookup = createSourceVlookupResolver(sourceDescriptor.sourceVlookupRows);
	} catch {
		fail('legacy_mysql_source_vlookup_ambiguous');
	}
	const pages: LegacyLiveImportManifest['pages'][number][] = [];
	const summary = { sourceRows: 0, candidateRows: 0, invalidIncidentRows: 0, archiveValidatedRows: 0 };
	const classificationAudit = {
		rows: 0, pairMatches: 0, pairDifferences: 0, typeOneMatches: 0, typeOneDifferences: 0,
		typeOneMissingStoredValue: 0, typeTwoMatches: 0, typeTwoDifferences: 0,
		typeTwoMissingStoredValue: 0, resellerToIndibizDifferences: 0, operationalBucketMatches: 0,
		kpiSegmentMatches: 0, operationalBucketDifferences: 0, kpiSegmentDifferences: 0,
		kpiSegmentMissingStoredValue: 0
	};
	const candidateKpiSegmentCounts: Record<'b2c' | 'b2b' | 'netral' | 'unknown', number> = {
		b2c: 0, b2b: 0, netral: 0, unknown: 0
	};
	const storedKpiSegmentCounts: Record<'b2c' | 'b2b' | 'netral' | 'unknown' | 'invalid', number> = {
		b2c: 0, b2b: 0, netral: 0, unknown: 0, invalid: 0
	};
	const classificationReasonCounts: Record<string, number> = {};
	const ttrAudit = {
		rows: 0, canonicalCandidates: 0, invalidIncidents: 0, manualRows: 0, thresholdKnown: 0,
		thresholdUnknown: 0, complianceEvaluated: 0, complianceComply: 0,
		complianceNotComply: 0, complianceNotEvaluated: 0
	};
	let previousId = 0;
	while (previousId < sourceDescriptor.highWaterLegacyTicketId) {
		const page = await readSourcePage(sourceDb, previousId, sourceDescriptor.highWaterLegacyTicketId);
		if (!page) fail('legacy_mysql_source_page_ended_early');
		const transformed = transformLegacyTicketBatch({
			sourceRows: page.rows, lastCommittedLegacyTicketId: previousId,
			workzoneIdsByNormalizedKey: workzoneMapping.idsByNormalizedName
		});
		if (!transformed.ok) fail(`legacy_live_transform_failed:${transformed.errors.join(',')}`);
		const classification = auditLegacyTicketClassificationBatch(page.rows, sourceVlookup);
		if (!classification.ok) fail('legacy_live_classification_audit_failed');
		const ttr = auditLegacyTicketTtrBatch(page.rows, sourceVlookup, workzoneMapping.idsByNormalizedName);
		if (!ttr.ok) fail('legacy_live_ttr_audit_failed');
		for (const key of Object.keys(classificationAudit) as (keyof typeof classificationAudit)[]) {
			classificationAudit[key] += classification.counts[key];
		}
		for (const key of Object.keys(candidateKpiSegmentCounts) as (keyof typeof candidateKpiSegmentCounts)[]) {
			candidateKpiSegmentCounts[key] += classification.counts.candidateKpiSegmentCounts[key];
		}
		for (const key of Object.keys(storedKpiSegmentCounts) as (keyof typeof storedKpiSegmentCounts)[]) {
			storedKpiSegmentCounts[key] += classification.counts.storedKpiSegmentCounts[key];
		}
		for (const [key, count] of Object.entries(classification.counts.reasonCounts)) {
			classificationReasonCounts[key] = (classificationReasonCounts[key] ?? 0) + count;
		}
		for (const key of Object.keys(ttrAudit) as (keyof typeof ttrAudit)[]) {
			ttrAudit[key] += ttr.counts[key];
		}
		for (const row of page.rows) {
			try { encodeLegacyTicketArchive(row); } catch { fail('legacy_live_archive_validation_failed'); }
		}
		pages.push({
			firstLegacyTicketId: page.firstId,
			lastLegacyTicketId: page.lastId,
			rowCount: page.rows.length,
			sha256: createLegacyLivePageSha256(page.encodedRows)
		});
		summary.sourceRows += transformed.sourceRows;
		summary.candidateRows += transformed.candidateRows;
		summary.invalidIncidentRows += transformed.invalidIncidentRows;
		summary.archiveValidatedRows += transformed.archiveValidatedRows;
		previousId = page.lastId;
		if (summary.sourceRows % progressLogRows === 0 || summary.sourceRows === sourceDescriptor.rowCount) {
			console.info(JSON.stringify({ event: 'legacy_live_dry_run_progress', ...summary, lastLegacyTicketId: previousId }));
		}
	}
	if (summary.sourceRows !== sourceDescriptor.rowCount || summary.archiveValidatedRows !== sourceDescriptor.rowCount ||
		(summary.sourceRows > 0 && previousId !== sourceDescriptor.highWaterLegacyTicketId) ||
		(summary.sourceRows === 0 && sourceDescriptor.highWaterLegacyTicketId !== 0)) {
		fail('legacy_live_dry_run_row_accounting_mismatch');
	}
	return {
		manifest: createManifest(snapshotId, new Date().toISOString(), sourceDescriptor, targetAddress,
			workzoneMapping.mappingSha256, pages),
		report: {
			...summary,
			classificationAudit: { ...classificationAudit, candidateKpiSegmentCounts, storedKpiSegmentCounts, reasonCounts: classificationReasonCounts },
			ttrAudit
		}
	};
}

async function createOrResumeRun(
	controlDb: SQL,
	writerDb: SQL,
	manifest: LegacyLiveImportManifest,
	manifestFingerprint: string
): Promise<ImportRun> {
	const stream = `legacy_migration:${manifest.snapshotId}`;
	const [existing] = await controlDb`
		SELECT c.state, c.last_run_id::text AS runId, r.status
		FROM public.sync_checkpoints c LEFT JOIN public.sync_runs r ON r.id=c.last_run_id
		WHERE c.stream=${stream}`;
	if (existing) {
		if (!isRecord(existing.state) || existing.state.manifestFingerprint !== manifestFingerprint ||
			typeof existing.runId !== 'string' || !['running', 'partial', 'failed', 'succeeded'].includes(String(existing.status))) {
			fail('legacy_live_checkpoint_manifest_mismatch');
		}
		const checkpointPosition = asSafeInteger(existing.state.lastCommittedLegacyTicketId);
		if (checkpointPosition === null || checkpointPosition > manifest.source.highWaterLegacyTicketId ||
			(checkpointPosition !== 0 && !manifest.pages.some((page) => page.lastLegacyTicketId === checkpointPosition))) {
			fail('legacy_live_checkpoint_position_invalid');
		}
		const alreadySucceeded = existing.status === 'succeeded';
		if (!alreadySucceeded) {
			await controlDb`UPDATE public.sync_runs SET status='running', finished_at=NULL, error_code=NULL WHERE id=${existing.runId}::uuid`;
		}
		return { id: existing.runId, stream, checkpointPosition, alreadySucceeded };
	}
	const targetCounts = await readTargetCounts(writerDb);
	if (targetCounts.tickets !== 0 || targetCounts.archives !== 0) fail('legacy_live_target_not_empty');
	return controlDb.begin(async (transaction) => {
		const [run] = await transaction`INSERT INTO public.sync_runs(stream,status) VALUES('legacy_migration','running') RETURNING id::text AS id`;
		if (typeof run?.id !== 'string') fail('legacy_live_run_registration_failed');
		const initialState = {
			format: manifest.format,
			manifestFingerprint,
			lastCommittedLegacyTicketId: 0,
			highWaterLegacyTicketId: manifest.source.highWaterLegacyTicketId,
			sourceRowCount: manifest.source.rowCount
		};
		const inserted = await transaction`INSERT INTO public.sync_checkpoints(stream,last_run_id,state)
			VALUES(${stream},${run.id}::uuid,${JSON.stringify(initialState)}::jsonb) RETURNING id`;
		if (inserted.length !== 1) fail('legacy_live_checkpoint_registration_failed');
		return { id: run.id, stream, checkpointPosition: 0, alreadySucceeded: false };
	});
}

async function updateRunStatus(controlDb: SQL, runId: string, status: 'partial' | 'succeeded', errorCode: string | null): Promise<void> {
	await controlDb`UPDATE public.sync_runs SET status=${status}, finished_at=now(), error_code=${errorCode} WHERE id=${runId}::uuid`;
}

async function applyManifest(
	sourceDb: SQL,
	writerDb: SQL,
	controlDb: SQL,
	sourceDescriptor: SourceDescriptor,
	targetAddress: PgTargetAddress,
	manifest: LegacyLiveImportManifest,
	manifestFingerprint: string
): Promise<void> {
	const workzoneMapping = await getTargetWorkzones(writerDb);
	assertSameSourceAndTarget(sourceDescriptor, targetAddress, manifest, workzoneMapping.mappingSha256);
	const run = await createOrResumeRun(controlDb, writerDb, manifest, manifestFingerprint);
	if (run.alreadySucceeded && run.checkpointPosition !== manifest.source.highWaterLegacyTicketId) {
		fail('legacy_live_completed_checkpoint_invalid');
	}
	const sourceVlookup = createSourceVlookupResolver(sourceDescriptor.sourceVlookupRows);
	const archiveKey = readArchiveKey();
	const keyId = Bun.env.LEGACY_ARCHIVE_KEY_ID?.trim();
	if (!keyId || !/^[A-Za-z0-9._:-]{1,128}$/.test(keyId)) {
		archiveKey.fill(0);
		fail('legacy_live_archive_key_id_invalid');
	}
	const [checkpoint] = await controlDb`SELECT state FROM public.sync_checkpoints WHERE stream=${run.stream} AND last_run_id=${run.id}::uuid`;
	const persistedPosition = isRecord(checkpoint?.state) ? asSafeInteger(checkpoint.state.lastCommittedLegacyTicketId) : null;
	if (persistedPosition !== run.checkpointPosition) {
		archiveKey.fill(0);
		fail('legacy_live_checkpoint_changed');
	}

	let previousId = 0;
	let importedAny = false;
	let totalRows = 0;
	try {
		const [checkpoint] = await controlDb`SELECT state FROM public.sync_checkpoints WHERE stream=${run.stream} AND last_run_id=${run.id}::uuid`;
		const persistedPosition = isRecord(checkpoint?.state) ? asSafeInteger(checkpoint.state.lastCommittedLegacyTicketId) : null;
		if (persistedPosition !== run.checkpointPosition) fail('legacy_live_checkpoint_changed');
		for (const expectedPage of manifest.pages) {
			const page = await readSourcePage(sourceDb, previousId, manifest.source.highWaterLegacyTicketId);
			if (!page || page.firstId !== expectedPage.firstLegacyTicketId || page.lastId !== expectedPage.lastLegacyTicketId ||
				page.rows.length !== expectedPage.rowCount || createLegacyLivePageSha256(page.encodedRows) !== expectedPage.sha256) {
				fail('legacy_live_source_page_hash_mismatch');
			}
			if (expectedPage.lastLegacyTicketId > run.checkpointPosition) {
				if (expectedPage.firstLegacyTicketId <= run.checkpointPosition) fail('legacy_live_checkpoint_not_page_boundary');
				const result = await importLegacyTicketPage(writerDb, {
					stream: run.stream,
					runId: run.id,
					archiveKey,
					keyId,
					manifestFingerprint,
					previousId,
					highWaterId: manifest.source.highWaterLegacyTicketId,
					sourceRows: page.rows,
					workzones: workzoneMapping.idsByNormalizedName,
					sourceVlookup
				});
				if (result.lastId !== expectedPage.lastLegacyTicketId) fail('legacy_live_page_write_position_mismatch');
				importedAny = importedAny || !result.replay;
			}
			previousId = page.lastId;
			totalRows += page.rows.length;
			if (totalRows % progressLogRows === 0 || totalRows === manifest.source.rowCount) {
				console.info(JSON.stringify({ event: 'legacy_live_apply_progress', processedRows: totalRows, lastLegacyTicketId: previousId }));
			}
		}
		if (previousId !== manifest.source.highWaterLegacyTicketId || totalRows !== manifest.source.rowCount) {
			if (manifest.source.rowCount !== 0) fail('legacy_live_apply_row_accounting_mismatch');
		}
		const postImportSource = await readSourceDescriptor(sourceDb);
		assertSameSourceAndTarget(postImportSource, targetAddress, manifest, workzoneMapping.mappingSha256);
		const postImportWorkzones = await getTargetWorkzones(writerDb);
		if (postImportWorkzones.mappingSha256 !== manifest.target.workzoneMappingSha256) {
			fail('legacy_live_workzone_mapping_changed');
		}
		let verifyPreviousId = 0;
		for (const expectedPage of manifest.pages) {
			const page = await readSourcePage(sourceDb, verifyPreviousId, manifest.source.highWaterLegacyTicketId);
			if (!page || page.firstId !== expectedPage.firstLegacyTicketId || page.lastId !== expectedPage.lastLegacyTicketId ||
				page.rows.length !== expectedPage.rowCount || createLegacyLivePageSha256(page.encodedRows) !== expectedPage.sha256) {
				fail('legacy_live_source_final_hash_mismatch');
			}
			verifyPreviousId = page.lastId;
		}
		const [archiveCounts] = await writerDb`SELECT COUNT(*) AS rows,
			SUM(CASE WHEN disposition='imported' THEN 1 ELSE 0 END) AS imported,
			SUM(CASE WHEN disposition='quarantined' THEN 1 ELSE 0 END) AS quarantined,
			SUM(CASE WHEN disposition='excluded' THEN 1 ELSE 0 END) AS excluded
			FROM public.ticket_legacy_archive WHERE run_id=${run.id}::uuid`;
		const archiveRows = asSafeInteger(archiveCounts?.rows);
		if (archiveRows === null || archiveRows !== manifest.source.rowCount) fail('legacy_live_archive_reconciliation_failed');
		if (run.alreadySucceeded) {
			console.info(JSON.stringify({ event: 'legacy_live_import_already_complete', sourceRows: archiveRows }));
			return;
		}
		await controlDb`UPDATE public.sync_runs SET status='succeeded', finished_at=now(), pages=${manifest.pages.length},
			fetched=${manifest.source.rowCount}, rejected=${asSafeInteger(archiveCounts?.quarantined) ?? 0} WHERE id=${run.id}::uuid`;
		if (importedAny || archiveRows > 0) {
			const [revision] = await controlDb`INSERT INTO public.sync_revision(singleton,revision) VALUES(true,1)
				ON CONFLICT(singleton) DO UPDATE SET revision=public.sync_revision.revision+1,
				updated_at=transaction_timestamp() RETURNING revision`;
			if (!revision) fail('legacy_live_revision_update_failed');
			await controlDb`SELECT pg_notify('tickets_changed',${String(revision.revision)})`;
		}
		console.info(JSON.stringify({
			event: 'legacy_live_import_complete', sourceRows: archiveRows,
			imported: asSafeInteger(archiveCounts?.imported) ?? 0,
			quarantined: asSafeInteger(archiveCounts?.quarantined) ?? 0,
			excluded: asSafeInteger(archiveCounts?.excluded) ?? 0
		}));
	} catch (error) {
		const safeError = error instanceof Error && /^legacy_[a-z0-9_]+(?::[a-z0-9_,]+)?$/.test(error.message)
			? error.message.slice(0, 120) : 'legacy_live_import_failed';
		try { await updateRunStatus(controlDb, run.id, 'partial', safeError); } catch { /* retain original failure */ }
		throw new Error(safeError, { cause: error });
	} finally {
		archiveKey.fill(0);
	}
}

async function run(): Promise<void> {
	const options = parseLegacyLiveImportArguments(Bun.argv.slice(2));
	if (!options.ok) fail(options.error);
	const manifestPath = options.manifestPath;
	if (!manifestPath) fail('legacy_live_manifest_path_required');
	const sourceUrl = Bun.env.LEGACY_MYSQL_READ_URL;
	if (!sourceUrl) fail('legacy_live_source_url_missing');
	const writerUrl = Bun.env.LEGACY_IMPORT_DATABASE_URL;
	if (!writerUrl) fail('legacy_live_target_url_missing');
	const writerAddress = parsePgTargetAddress(writerUrl);
	const expectedTarget = Bun.env.LEGACY_IMPORT_EXPECTED_TARGET?.trim();
	if (!expectedTarget || expectedTarget !== writerAddress.database) fail('legacy_live_target_confirmation_mismatch');
	const controlUrl = Bun.env.LEGACY_MIGRATION_CONTROL_DATABASE_URL;
	if (!controlUrl) fail('legacy_live_control_url_missing');
	const controlAddress = parsePgTargetAddress(controlUrl);
	assertSamePgTarget(writerAddress, controlAddress);
	const sourceClientOptions = getLegacyLiveMysqlClientOptions(
		{ LEGACY_MYSQL_READ_URL: sourceUrl }, mysqlConnectionTimeoutSeconds
	);
	if (!sourceClientOptions.ok) fail(sourceClientOptions.error);
	const sourceDb = new SQL(sourceClientOptions.options);
	const writerDb = new SQL(writerUrl, getLegacyLivePostgresSqlOptions(postgresConnectionTimeoutSeconds));
	const controlDb = new SQL(controlUrl, getLegacyLivePostgresSqlOptions(postgresConnectionTimeoutSeconds));
	let activeRunId: string | null = null;
	let currentStage = 'mysql_session_setup';
	try {
		await sourceDb`SET SESSION time_zone = '+00:00'`;
		currentStage = 'writer_role_preflight';
		const writerRole = await readTargetIdentity(writerDb, writerAddress, 'writer');
		currentStage = 'control_role_preflight';
		const controlRole = await readTargetIdentity(controlDb, controlAddress, 'control');
		if (!areLegacyLivePostgresRolesSeparated(writerRole, controlRole)) fail('legacy_live_target_roles_not_separated');
		currentStage = 'mysql_source_preflight';
		const sourceDescriptor = await readSourceDescriptor(sourceDb);
		if (options.mode === 'dry-run') {
			currentStage = 'dry_run_stream_and_audit';
			const snapshotId = Bun.env.LEGACY_IMPORT_SNAPSHOT_ID?.trim();
			if (!snapshotId || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(snapshotId)) fail('legacy_live_snapshot_id_invalid');
			const dryRun = await buildDryRunManifest(sourceDb, writerDb, sourceDescriptor, writerAddress, snapshotId);
			const fingerprintResult = fingerprintLegacyLiveImportManifest(dryRun.manifest);
			if (!fingerprintResult.ok) fail('legacy_live_manifest_invalid');
			writeManifestFile(manifestPath, dryRun.manifest);
			currentStage = 'dry_run_report';
			console.info(JSON.stringify({
				event: 'legacy_live_dry_run_complete',
				manifestPath: resolve(manifestPath),
				manifestFingerprint: fingerprintResult.fingerprint,
				...dryRun.report,
				pageCount: dryRun.manifest.pages.length,
				collisionGroups: dryRun.manifest.source.normalizedIncidentCollisionGroups
			}));
			return;
		}
		currentStage = 'apply_manifest_validation';
		const manifest = readManifestFile(manifestPath);
		const fingerprintResult = fingerprintLegacyLiveImportManifest(manifest);
		if (!fingerprintResult.ok || fingerprintResult.fingerprint !== options.manifestFingerprint) {
			fail('legacy_live_manifest_fingerprint_mismatch');
		}
		if (options.targetConfirmation !== writerAddress.database) fail('legacy_live_target_confirmation_mismatch');
		const workzoneMapping = await getTargetWorkzones(writerDb);
		assertSameSourceAndTarget(sourceDescriptor, writerAddress, manifest, workzoneMapping.mappingSha256);
		if (manifest.source.normalizedIncidentCollisionGroups !== 0) fail('legacy_live_incident_collision_review_required');
		const keyId = Bun.env.LEGACY_ARCHIVE_KEY_ID?.trim();
		if (!keyId || !/^[A-Za-z0-9._:-]{1,128}$/.test(keyId)) fail('legacy_live_archive_key_id_invalid');
		const archiveKeyCheck = readArchiveKey();
		archiveKeyCheck.fill(0);
		const [writerLock] = await writerDb`SELECT pg_try_advisory_lock(hashtextextended('dompis-ticket-writer',0)) AS acquired`;
		if (!writerLock?.acquired) fail('legacy_live_ticket_writer_busy');
		try {
			currentStage = 'apply_run_registration';
			const run = await createOrResumeRun(controlDb, writerDb, manifest, fingerprintResult.fingerprint);
			activeRunId = run.id;
			currentStage = 'apply_pages_and_reconciliation';
			await applyManifest(sourceDb, writerDb, controlDb, sourceDescriptor, writerAddress, manifest, fingerprintResult.fingerprint);
		} finally {
			await writerDb`SELECT pg_advisory_unlock(hashtextextended('dompis-ticket-writer',0))`;
		}
	} catch (error) {
		const failure = getLegacyLiveSafeFailureDetails(error, currentStage);
		const safeMessage = failure.errorCode;
		if (activeRunId) {
			try { await updateRunStatus(controlDb, activeRunId, 'partial', safeMessage); } catch { /* sanitized failure is preserved */ }
		}
		console.error(JSON.stringify({ event: 'legacy_live_import_failed', ...failure }));
		process.exitCode = 1;
	} finally {
		await Promise.all([sourceDb.close(), writerDb.close(), controlDb.close()]);
	}
}

if (import.meta.main) void run();

export const legacyLiveImportInternal = {
	writeManifestFile,
	readManifestFile,
	parsePgTargetAddress,
	assertSamePgTarget,
	readSourcePage,
	buildDryRunManifest
};
