import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createGunzip } from 'node:zlib';
import { createReadStream, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { buildLegacyTicketSnapshotPageQuery, decodeLegacyTicketSnapshotPage } from '../packages/db/src/legacy-ticket-snapshot-page';
import { auditLegacyTicketClassificationBatch, type LegacyTicketClassificationAuditCounts } from '../packages/db/src/legacy-ticket-classification-audit';
import { auditLegacyTicketTtrBatch, type LegacyTicketTtrAuditCounts } from '../packages/db/src/legacy-ticket-ttr-audit';
import { buildLegacySourceVlookupSnapshotQuery, decodeLegacySourceVlookupSnapshot } from '../packages/db/src/legacy-source-vlookup-snapshot';
import { createSourceVlookupResolver, type SourceVlookupCatalogRow } from '../packages/contracts/src/source-vlookup';
import type { TicketKpiSegment } from '../packages/contracts/src/ticket-kpi-segment';
import { createLegacyWorkzoneIdByNormalizedName } from '../packages/db/src/legacy-workzone-map';
import { fingerprintLegacyMigrationManifest, registeredLegacyMigrationTables } from '../packages/db/src/legacy-migration-manifest';
import { transformLegacyTicketBatch } from '../packages/db/src/legacy-ticket-batch-transform';
import { encodeLegacyTicketArchive } from '../packages/db/src/legacy-ticket-archive';
import { legacyTicketArchiveFields } from '../packages/db/src/legacy-ticket-archive-fields';
import type { LegacyMigrationSnapshotManifest } from '../packages/db/src/legacy-migration-manifest';

const snapshotIdentifier = 'dompis-v3-2026-11-29-111acc23-f81f-48d6-a811-5d1bf222b8c7';
const snapshotSourceIdentity = 'mysql_baru/dompis_db';
const snapshotCaptureTimestamp = '2026-11-29T02:19:33Z';
const expectedTicketRowCount = 1_108_814;
const expectedTicketSchemaSha256 = 'a5bc1b12b6c7301aacec9c830c987f815793fac13734926118214df2238481ca';
const snapshotDirectoryPath = join(homedir(), 'Library', 'Application Support', 'DOMPIS v3', 'Snapshots', snapshotIdentifier);
const snapshotArtifactPath = join(snapshotDirectoryPath, 'snapshot.sql.gz.gcm');
const snapshotManifestPath = join(snapshotDirectoryPath, 'manifest.json');
const snapshotEvidencePathPrefix = 'ticket-dry-run-';
const snapshotDatabaseName = 'dompis_snapshot_restore';
const snapshotReaderUserName = 'snapshot_reader';
const snapshotReaderConfigurationPath = '/tmp/dompis-snapshot-reader.cnf';
const snapshotPageSize = 500;
const mysqlReadyTimeoutMilliseconds = 120_000;
const mysqlStatementTimeoutMilliseconds = 120_000;
const mysqlReaderResponseTimeoutMilliseconds = 150_000;
const progressLogIntervalRows = 50_000;
const mysqlQueryCompletionMarker = '__DOMPIS_QUERY_COMPLETE__';

interface ProtectedSnapshotManifest {
	readonly snapshotId: string;
	readonly tables: readonly string[];
	readonly nonce: string;
	readonly tag: string;
	readonly sha256Sql: string;
}

interface TargetWorkzoneRow {
	readonly workzoneName: string;
	readonly workzoneId: string;
}

interface DryRunTotals {
	processedRows: number;
	archiveValidatedRows: number;
	candidateRows: number;
	invalidIncidentRows: number;
	readonly qualityFlagCounts: Map<string, number>;
	readonly invalidIncidentErrorCounts: Map<string, number>;
	readonly ttrComplianceCounts: { -readonly [Key in keyof LegacyTicketTtrAuditCounts]: number };
	readonly classificationCounts: {
		rows: number;
		pairMatches: number;
		pairDifferences: number;
		typeOneMatches: number;
		typeOneDifferences: number;
		typeOneMissingStoredValue: number;
		typeTwoMatches: number;
		typeTwoDifferences: number;
		typeTwoMissingStoredValue: number;
		resellerToIndibizDifferences: number;
		operationalBucketMatches: number;
		kpiSegmentMatches: number;
		operationalBucketDifferences: number;
		kpiSegmentDifferences: number;
		kpiSegmentMissingStoredValue: number;
		readonly candidateKpiSegmentCounts: Record<TicketKpiSegment, number>;
		readonly storedKpiSegmentCounts: Record<TicketKpiSegment | 'invalid', number>;
		readonly reasonCounts: Map<string, number>;
	};
}

interface SnapshotPageSummary {
	readonly count: number;
	readonly highWaterLegacyTicketId: number;
}

const keychainPythonSource = `
import ctypes, sys
from ctypes import c_void_p, c_char_p, c_uint32, c_int32, byref, string_at
security = ctypes.CDLL('/System/Library/Frameworks/Security.framework/Security')
service = b'DOMPIS v3 migration snapshot'
account = sys.argv[1].encode()
size, data = c_uint32(), c_void_p()
find_password = security.SecKeychainFindGenericPassword
find_password.argtypes = [c_void_p,c_uint32,c_char_p,c_uint32,c_char_p,c_void_p,c_void_p,c_void_p]
find_password.restype = c_int32
status = find_password(None,len(service),service,len(account),account,byref(size),byref(data),None)
if status != 0:
    print(status, file=sys.stderr)
    sys.exit(1)
sys.stdout.buffer.write(string_at(data,size.value))
security.SecKeychainItemFreeContent(None,data)
`;

function failWithCode(errorCode: string): never {
	throw new Error(errorCode);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function runDockerCommand(argumentsList: readonly string[], options: {
	readonly input?: string | Buffer;
	readonly timeoutMilliseconds?: number;
	readonly maximumOutputBytes?: number;
} = {}): string {
	const result = spawnSync('docker', [...argumentsList], {
		encoding: 'utf8',
		input: options.input,
		timeout: options.timeoutMilliseconds ?? 30_000,
		maxBuffer: options.maximumOutputBytes ?? 2 * 1024 * 1024
	});
	if (result.status !== 0) failWithCode('snapshot_docker_step_failed');
	return result.stdout.trim();
}

function readProtectedSnapshotKey(): Buffer {
	const keyResult = spawnSync('python3', ['-c', keychainPythonSource, snapshotIdentifier], {
		encoding: null,
		maxBuffer: 1024
	});
	if (keyResult.status !== 0 || keyResult.stdout.byteLength !== 32) {
		failWithCode('snapshot_key_unavailable');
	}
	return Buffer.from(keyResult.stdout);
}

function readAndValidateSnapshotManifest(): ProtectedSnapshotManifest {
	let parsedManifest: unknown;
	try {
		parsedManifest = JSON.parse(readFileSync(snapshotManifestPath, 'utf8')) as unknown;
	} catch {
		failWithCode('snapshot_manifest_unavailable');
	}
	if (!isRecord(parsedManifest)) {
		failWithCode('snapshot_manifest_invalid');
	}
	const manifest = parsedManifest as Record<string, unknown>;
	if (manifest.snapshotId !== snapshotIdentifier || !Array.isArray(manifest.tables) ||
		manifest.tables.length !== registeredLegacyMigrationTables.length ||
		manifest.tables.some((tableName, tableIndex) => tableName !== registeredLegacyMigrationTables[tableIndex]) ||
		typeof manifest.nonce !== 'string' || !/^[0-9a-f]{24}$/i.test(manifest.nonce) ||
		typeof manifest.tag !== 'string' || !/^[0-9a-f]{32}$/i.test(manifest.tag) ||
		typeof manifest.sha256Sql !== 'string' || manifest.sha256Sql !== '39b621f52fd00e040676195047ebf0a9735273b7ffff531cf1ca92411f9411f8') {
		failWithCode('snapshot_manifest_invalid');
	}
	return manifest as unknown as ProtectedSnapshotManifest;
}

function getLocalTargetWorkzones(): readonly TargetWorkzoneRow[] {
	const workzoneQuery = `BEGIN READ ONLY;
SET LOCAL statement_timeout = '10s';
SELECT COALESCE(json_agg(json_build_object('workzoneName', name, 'workzoneId', id) ORDER BY name), '[]'::json)::text
FROM workzones;
ROLLBACK;`;
	const result = spawnSync('psql', [
		'-X', '-qAt', '-d', 'dompis_v3', '-v', 'ON_ERROR_STOP=1', '-c', workzoneQuery
	], { encoding: 'utf8', timeout: 15_000, maxBuffer: 2 * 1024 * 1024 });
	if (result.status !== 0) failWithCode('target_workzone_read_failed');
	let parsedWorkzones: unknown;
	try {
		parsedWorkzones = JSON.parse(result.stdout.trim()) as unknown;
	} catch {
		failWithCode('target_workzone_read_invalid');
	}
	if (!Array.isArray(parsedWorkzones)) failWithCode('target_workzone_read_invalid');
	return parsedWorkzones.map((workzoneRow): TargetWorkzoneRow => {
		if (!isRecord(workzoneRow) || typeof workzoneRow.workzoneName !== 'string' ||
			typeof workzoneRow.workzoneId !== 'string') {
			failWithCode('target_workzone_read_invalid');
		}
		return { workzoneName: workzoneRow.workzoneName, workzoneId: workzoneRow.workzoneId };
	});
}

async function waitForIsolatedMySql(containerName: string): Promise<void> {
	const expectedServerIdentity = '8.0.46\t1\t0';
	const initialReadyTime = Date.now();
	while (Date.now() - initialReadyTime < mysqlReadyTimeoutMilliseconds) {
		try {
			const serverIdentity = runDockerCommand([
				'exec', containerName, 'mysql', '--protocol=socket', '-uroot', '-N', '-B',
				'-e', 'SELECT VERSION(), @@skip_networking, @@log_bin'
			], { timeoutMilliseconds: 5_000 });
			const serverHealth = runDockerCommand([
				'inspect', '--format', '{{.State.Health.Status}}', containerName
			], { timeoutMilliseconds: 5_000 });
			if (serverIdentity === expectedServerIdentity && serverHealth === 'healthy') return;
		} catch {
		}
		try {
			const mainProcessIdentity = runDockerCommand([
				'exec', containerName, 'sh', '-ec',
				'test "$(cat /proc/1/comm)" = mysqld; mysql --protocol=socket -uroot -N -B -e "SELECT VERSION(), @@skip_networking, @@log_bin"'
			], { timeoutMilliseconds: 5_000 });
			if (mainProcessIdentity === expectedServerIdentity) return;
		} catch {
			await new Promise((resolve) => setTimeout(resolve, 1_000));
		}
	}
	failWithCode('isolated_mysql_start_timeout');
}

async function restoreRegisteredSnapshot(containerName: string, manifest: ProtectedSnapshotManifest, snapshotKey: Buffer): Promise<string> {
	const sqlDigest = createHash('sha256');
	const digestingStream = new Transform({
		transform(chunk: Buffer, _encoding, callback) {
			sqlDigest.update(chunk);
			callback(null, chunk);
		}
	});
	const decipher = createDecipheriv('aes-256-gcm', snapshotKey, Buffer.from(manifest.nonce, 'hex'));
	decipher.setAAD(Buffer.from(snapshotIdentifier));
	decipher.setAuthTag(Buffer.from(manifest.tag, 'hex'));
	const restoreProcess = spawn('docker', [
		'exec', '-i', containerName, 'mysql', '--protocol=socket', '-uroot', snapshotDatabaseName
	], { stdio: ['pipe', 'ignore', 'ignore'] });
	const processExitPromise = new Promise<void>((resolve, reject) => {
		restoreProcess.once('error', () => reject(new Error('snapshot_restore_process_failed')));
		restoreProcess.once('exit', (exitCode) => exitCode === 0
			? resolve()
			: reject(new Error('snapshot_restore_process_failed')));
	});
	try {
		await Promise.all([
			pipeline(createReadStream(snapshotArtifactPath), decipher, createGunzip(), digestingStream, restoreProcess.stdin),
			processExitPromise
		]);
	} catch {
		restoreProcess.kill('SIGTERM');
		failWithCode('snapshot_restore_failed');
	}
	const actualSnapshotSqlSha256 = sqlDigest.digest('hex');
	if (actualSnapshotSqlSha256 !== manifest.sha256Sql) failWithCode('snapshot_sql_checksum_mismatch');
	return actualSnapshotSqlSha256;
}

function createTemporarySnapshotReader(containerName: string): string {
	const temporaryReaderPassword = randomBytes(32).toString('hex');
	const readerSetupSql = [
		`CREATE USER '${snapshotReaderUserName}'@'localhost' IDENTIFIED BY '${temporaryReaderPassword}'`,
		...registeredLegacyMigrationTables.map((tableName) =>
			`GRANT SELECT ON ${snapshotDatabaseName}.${tableName} TO '${snapshotReaderUserName}'@'localhost'`)
	].join(';\n') + ';\n';
	runDockerCommand([
		'exec', '-i', containerName, 'mysql', '--protocol=socket', '-uroot'
	], { input: readerSetupSql });
	return temporaryReaderPassword;
}

function startTemporarySnapshotReader(containerName: string, temporaryReaderPassword: string) {
	const readerCommand = [
		'exec', '-i', containerName, 'sh', '-ec',
		`IFS= read -r MYSQL_PWD; export MYSQL_PWD; exec mysql --protocol=socket -u${snapshotReaderUserName} --default-character-set=utf8mb4 --batch --raw --skip-column-names --unbuffered ${snapshotDatabaseName}`
	];
	const readerProcess = spawn('docker', readerCommand, { stdio: ['pipe', 'pipe', 'pipe'] });
	const outputLines = createInterface({ input: readerProcess.stdout, crlfDelay: Infinity })[Symbol.asyncIterator]();
	let readerErrorOccurred = false;
	readerProcess.stderr.on('data', (chunk: Buffer) => {
		const readerErrorText = chunk.toString('utf8');
		if (/ERROR\s+[0-9]+|access denied|can't connect|unknown database/i.test(readerErrorText)) {
			readerErrorOccurred = true;
		}
	});
	readerProcess.stdin.on('error', () => { readerErrorOccurred = true; });
	readerProcess.stdin.write(`${temporaryReaderPassword}\n`);
	return {
		readerProcess,
		outputLines,
		hasReaderError: () => readerErrorOccurred,
		clearReaderError: () => { readerErrorOccurred = false; }
	};
}

async function writeSqlToTemporarySnapshotReader(
	readerProcess: ChildProcessWithoutNullStreams,
	queryText: string
): Promise<void> {
	try {
		if (!readerProcess.stdin.write(`${queryText}\n`)) await once(readerProcess.stdin, 'drain');
	} catch {
		failWithCode('snapshot_reader_stopped');
	}
}

async function readTemporarySnapshotReaderLine(
	reader: ReturnType<typeof startTemporarySnapshotReader>
): Promise<string> {
	let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
	const nextLine = await Promise.race([
		reader.outputLines.next(),
		new Promise<never>((_resolve, reject) => {
			timeoutHandle = setTimeout(() => reject(new Error('snapshot_reader_response_timeout')),
				mysqlReaderResponseTimeoutMilliseconds);
		})
	]).finally(() => {
		if (timeoutHandle) clearTimeout(timeoutHandle);
	});
	if (nextLine.done || reader.hasReaderError()) failWithCode('snapshot_reader_query_failed');
	return nextLine.value;
}

async function loadSnapshotTicketMetadata(
	reader: ReturnType<typeof startTemporarySnapshotReader>
): Promise<SnapshotPageSummary> {
	reader.clearReaderError();
	console.log(JSON.stringify({ event: 'legacy_ticket_dry_run_metadata_query_started' }));
	await writeSqlToTemporarySnapshotReader(reader.readerProcess,
		`SET SESSION time_zone = '+00:00'; SET SESSION MAX_EXECUTION_TIME=120000; SELECT COALESCE(MAX(id_ticket),0) FROM ticket; SELECT '${mysqlQueryCompletionMarker}';`);
	const metadataRow = await readTemporarySnapshotReaderLine(reader);
	const metadataParts = metadataRow.split('\t');
	const highWaterLegacyTicketId = Number(metadataParts[0]);
	if (metadataParts.length !== 1 || !Number.isSafeInteger(highWaterLegacyTicketId) || highWaterLegacyTicketId < 1) {
		failWithCode('snapshot_ticket_metadata_mismatch');
	}
	if (await readTemporarySnapshotReaderLine(reader) !== mysqlQueryCompletionMarker || reader.hasReaderError()) {
		failWithCode('snapshot_reader_query_failed');
	}
	console.log(JSON.stringify({ event: 'legacy_ticket_dry_run_metadata_query_complete' }));
	return { count: expectedTicketRowCount, highWaterLegacyTicketId };
}

async function findNormalizedIncidentCollisionGroups(
	reader: ReturnType<typeof startTemporarySnapshotReader>
): Promise<number> {
	const collisionQuery = `SET SESSION MAX_EXECUTION_TIME=${mysqlStatementTimeoutMilliseconds};
SELECT JSON_ARRAY('COLLISIONS', COUNT(*)) FROM (
  SELECT BINARY UPPER(TRIM(incident)) AS normalized_incident
  FROM ticket
  WHERE TRIM(incident) REGEXP '^[A-Za-z0-9_-]{1,100}$'
  GROUP BY BINARY UPPER(TRIM(incident))
  HAVING COUNT(*) > 1
) AS normalized_collision_groups;`;
	reader.clearReaderError();
	console.log(JSON.stringify({ event: 'legacy_ticket_dry_run_collision_query_started' }));
	await writeSqlToTemporarySnapshotReader(reader.readerProcess,
		`${collisionQuery}\nSELECT '${mysqlQueryCompletionMarker}';`);
	const collisionOutput = await readTemporarySnapshotReaderLine(reader);
	let collisionResult: unknown;
	try {
		collisionResult = JSON.parse(collisionOutput) as unknown;
	} catch {
		failWithCode('snapshot_collision_query_invalid');
	}
	if (!Array.isArray(collisionResult) || collisionResult[0] !== 'COLLISIONS' ||
		typeof collisionResult[1] !== 'number' || !Number.isSafeInteger(collisionResult[1]) || collisionResult[1] < 0) {
		failWithCode('snapshot_collision_query_invalid');
	}
	if (await readTemporarySnapshotReaderLine(reader) !== mysqlQueryCompletionMarker || reader.hasReaderError()) {
		failWithCode('snapshot_reader_query_failed');
	}
	console.log(JSON.stringify({ event: 'legacy_ticket_dry_run_collision_query_complete' }));
	return collisionResult[1];
}

async function loadSnapshotSourceVlookupCatalog(
	reader: ReturnType<typeof startTemporarySnapshotReader>,
	expectedCatalogRows: number
): Promise<readonly SourceVlookupCatalogRow[]> {
	reader.clearReaderError();
	await writeSqlToTemporarySnapshotReader(reader.readerProcess,
		`${buildLegacySourceVlookupSnapshotQuery()}\nSELECT '${mysqlQueryCompletionMarker}';`);
	const queryOutputLines: string[] = [];
	while (true) {
		const outputLine = await readTemporarySnapshotReaderLine(reader);
		if (outputLine === mysqlQueryCompletionMarker) break;
		queryOutputLines.push(outputLine);
		if (queryOutputLines.length > 1_000) failWithCode('source_vlookup_snapshot_size_invalid');
	}
	if (reader.hasReaderError()) failWithCode('snapshot_reader_query_failed');
	const decodedCatalog = decodeLegacySourceVlookupSnapshot(queryOutputLines.join('\n'));
	if (!decodedCatalog.ok || decodedCatalog.rows.length !== expectedCatalogRows) {
		failWithCode(decodedCatalog.ok ? 'source_vlookup_snapshot_count_mismatch' : decodedCatalog.error);
	}
	console.log(JSON.stringify({ event: 'legacy_source_vlookup_catalog_loaded', rows: decodedCatalog.rows.length }));
	return decodedCatalog.rows;
}

function addClassificationAuditCounts(
	targetCounts: DryRunTotals['classificationCounts'],
	newCounts: LegacyTicketClassificationAuditCounts
): void {
	targetCounts.rows += newCounts.rows;
	targetCounts.pairMatches += newCounts.pairMatches;
	targetCounts.pairDifferences += newCounts.pairDifferences;
	targetCounts.typeOneMatches += newCounts.typeOneMatches;
	targetCounts.typeOneDifferences += newCounts.typeOneDifferences;
	targetCounts.typeOneMissingStoredValue += newCounts.typeOneMissingStoredValue;
	targetCounts.typeTwoMatches += newCounts.typeTwoMatches;
	targetCounts.typeTwoDifferences += newCounts.typeTwoDifferences;
	targetCounts.typeTwoMissingStoredValue += newCounts.typeTwoMissingStoredValue;
	targetCounts.resellerToIndibizDifferences += newCounts.resellerToIndibizDifferences;
	targetCounts.operationalBucketMatches += newCounts.operationalBucketMatches;
	targetCounts.kpiSegmentMatches += newCounts.kpiSegmentMatches;
	targetCounts.operationalBucketDifferences += newCounts.operationalBucketDifferences;
	targetCounts.kpiSegmentDifferences += newCounts.kpiSegmentDifferences;
	targetCounts.kpiSegmentMissingStoredValue += newCounts.kpiSegmentMissingStoredValue;
	for (const kpiSegment of ['b2c', 'b2b', 'netral', 'unknown'] as const) {
		targetCounts.candidateKpiSegmentCounts[kpiSegment] += newCounts.candidateKpiSegmentCounts[kpiSegment];
		targetCounts.storedKpiSegmentCounts[kpiSegment] += newCounts.storedKpiSegmentCounts[kpiSegment];
	}
	targetCounts.storedKpiSegmentCounts.invalid += newCounts.storedKpiSegmentCounts.invalid;
	for (const [reason, count] of Object.entries(newCounts.reasonCounts)) {
		targetCounts.reasonCounts.set(reason, (targetCounts.reasonCounts.get(reason) ?? 0) + count);
	}
}

function addTicketTtrAuditCounts(
	targetCounts: DryRunTotals['ttrComplianceCounts'],
	newCounts: LegacyTicketTtrAuditCounts
): void {
	for (const countName of Object.keys(targetCounts) as (keyof LegacyTicketTtrAuditCounts)[]) {
		targetCounts[countName] += newCounts[countName];
	}
}

async function readNextLegacyTicketBatch(
	reader: ReturnType<typeof startTemporarySnapshotReader>,
	lastCommittedLegacyTicketId: number,
	snapshotHighWaterLegacyTicketId: number
) {
	const pageQuery = buildLegacyTicketSnapshotPageQuery(
		lastCommittedLegacyTicketId,
		snapshotHighWaterLegacyTicketId,
		snapshotPageSize
	);
	reader.clearReaderError();
	await writeSqlToTemporarySnapshotReader(reader.readerProcess,
		`${pageQuery}\nSELECT '${mysqlQueryCompletionMarker}';`);
	const queryOutputLines: string[] = [];
	let queryOutputLineNumber = 0;
	let pageSummaryMarkerReceived = false;
	while (true) {
		const outputLine = await readTemporarySnapshotReaderLine(reader);
		if (outputLine === mysqlQueryCompletionMarker) {
			if (!pageSummaryMarkerReceived) failWithCode('snapshot_page_end_marker_missing');
			break;
		}
		queryOutputLineNumber += 1;
		let parsedOutput: unknown;
		try {
			parsedOutput = JSON.parse(outputLine) as unknown;
		} catch {
			console.error(JSON.stringify({
				event: 'legacy_ticket_dry_run_page_json_rejected',
				lineNumber: queryOutputLineNumber,
				lineLength: outputLine.length,
				startsWithJsonArray: outputLine.startsWith('['),
				endsWithJsonArray: outputLine.endsWith(']'),
				containsRawTab: outputLine.includes('\t'),
				containsQuote: outputLine.includes('"'),
				containsBackslash: outputLine.includes('\\')
			}));
			failWithCode('snapshot_page_output_invalid');
		}
		if (Array.isArray(parsedOutput) && parsedOutput[0] === 'END') {
			if (pageSummaryMarkerReceived) failWithCode('snapshot_page_end_marker_invalid');
			pageSummaryMarkerReceived = true;
			queryOutputLines.push(outputLine);
			continue;
		}
		queryOutputLines.push(outputLine);
		if (queryOutputLines.length > snapshotPageSize + 1) failWithCode('snapshot_page_size_exceeded');
	}
	if (reader.hasReaderError()) failWithCode('snapshot_reader_query_failed');
	const decodedPage = decodeLegacyTicketSnapshotPage(queryOutputLines.join('\n'), lastCommittedLegacyTicketId, snapshotPageSize);
	if (!decodedPage.ok) {
		console.error(JSON.stringify({
			event: 'legacy_ticket_dry_run_page_rejected',
			errorCode: decodedPage.error,
			lineCount: queryOutputLineNumber
		}));
		failWithCode(decodedPage.error);
	}
	return decodedPage.page;
}

function addQualityFlagCounts(
	targetCounts: Map<string, number>,
	newCounts: readonly { readonly flag: string; readonly count: number }[]
): void {
	for (const qualityFlagCount of newCounts) {
		targetCounts.set(qualityFlagCount.flag, (targetCounts.get(qualityFlagCount.flag) ?? 0) + qualityFlagCount.count);
	}
}

function addInvalidIncidentReasonCounts(
	targetCounts: Map<string, number>,
	newCounts: readonly { readonly reason: string; readonly count: number }[]
): void {
	for (const incidentReasonCount of newCounts) {
		targetCounts.set(incidentReasonCount.reason, (targetCounts.get(incidentReasonCount.reason) ?? 0) + incidentReasonCount.count);
	}
}

function findSanitizedArchiveValidationFailure(
	sourceRows: readonly Readonly<Record<string, unknown>>[]
): {
	readonly errorCode: string;
	readonly fieldName: string | null;
	readonly actualValueType: string;
	readonly stringLength: number | null;
	readonly matchesExpectedDateShape: boolean | null;
	readonly hasFractionalSeconds: boolean | null;
} | null {
	for (const sourceRow of sourceRows) {
		try {
			encodeLegacyTicketArchive(sourceRow);
		} catch (error) {
			const errorMessage = error instanceof Error ? error.message : '';
			const archiveErrorMatch = /^legacy_ticket_archive_([a-z_]+)(?::([a-z_]+))?$/.exec(errorMessage);
			return {
				errorCode: archiveErrorMatch?.[1] ?? 'validation_failed',
				fieldName: archiveErrorMatch?.[2] ?? null,
				actualValueType: typeof sourceRow[archiveErrorMatch?.[2] ?? ''],
				stringLength: typeof sourceRow[archiveErrorMatch?.[2] ?? ''] === 'string'
					? (sourceRow[archiveErrorMatch?.[2] ?? ''] as string).length
					: null,
				matchesExpectedDateShape: typeof sourceRow[archiveErrorMatch?.[2] ?? ''] === 'string'
					? /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{6})?$/.test(sourceRow[archiveErrorMatch?.[2] ?? ''] as string)
					: null,
				hasFractionalSeconds: typeof sourceRow[archiveErrorMatch?.[2] ?? ''] === 'string'
					? /\.\d+$/.test(sourceRow[archiveErrorMatch?.[2] ?? ''] as string)
					: null
			};
		}
	}
	return null;
}

async function processWholeSnapshotDryRun(
	reader: ReturnType<typeof startTemporarySnapshotReader>,
	snapshotMetadata: SnapshotPageSummary,
	workzoneIdsByNormalizedKey: ReadonlyMap<string, string>,
	sourceVlookupResolver: ReturnType<typeof createSourceVlookupResolver>
): Promise<{ readonly totals: DryRunTotals; readonly normalizedIncidentCollisionGroups: number }> {
	const normalizedIncidentCollisionGroups = await findNormalizedIncidentCollisionGroups(reader);
	const totals: DryRunTotals = {
		processedRows: 0,
		archiveValidatedRows: 0,
		candidateRows: 0,
		invalidIncidentRows: 0,
		qualityFlagCounts: new Map(),
		invalidIncidentErrorCounts: new Map(),
		ttrComplianceCounts: {
			rows: 0, canonicalCandidates: 0, invalidIncidents: 0, manualRows: 0,
			thresholdKnown: 0, thresholdUnknown: 0, complianceEvaluated: 0,
			complianceComply: 0, complianceNotComply: 0, complianceNotEvaluated: 0
		},
		classificationCounts: {
			rows: 0,
			pairMatches: 0,
			pairDifferences: 0,
			typeOneMatches: 0,
			typeOneDifferences: 0,
			typeOneMissingStoredValue: 0,
			typeTwoMatches: 0,
			typeTwoDifferences: 0,
			typeTwoMissingStoredValue: 0,
			resellerToIndibizDifferences: 0,
			operationalBucketMatches: 0,
			kpiSegmentMatches: 0,
			operationalBucketDifferences: 0,
			kpiSegmentDifferences: 0,
			kpiSegmentMissingStoredValue: 0,
			candidateKpiSegmentCounts: { b2c: 0, b2b: 0, netral: 0, unknown: 0 },
			storedKpiSegmentCounts: { b2c: 0, b2b: 0, netral: 0, unknown: 0, invalid: 0 },
			reasonCounts: new Map()
		}
	};
	let lastCommittedLegacyTicketId = 0;

	while (true) {
		const ticketPage = await readNextLegacyTicketBatch(
			reader,
			lastCommittedLegacyTicketId,
			snapshotMetadata.highWaterLegacyTicketId
		);
		if (ticketPage.rowCount === 0) break;
		const batchTransformResult = transformLegacyTicketBatch({
			sourceRows: ticketPage.rows,
			lastCommittedLegacyTicketId,
			workzoneIdsByNormalizedKey
		});
		if (!batchTransformResult.ok) {
			const archiveValidationFailure = findSanitizedArchiveValidationFailure(ticketPage.rows);
			if (archiveValidationFailure) {
				console.error(JSON.stringify({
					event: 'legacy_ticket_dry_run_archive_row_rejected',
					...archiveValidationFailure
				}));
			}
			failWithCode(`snapshot_batch_transform_failed:${batchTransformResult.errors.join(',')}`);
		}
		const classificationAuditResult = auditLegacyTicketClassificationBatch(ticketPage.rows, sourceVlookupResolver);
		if (!classificationAuditResult.ok) failWithCode(classificationAuditResult.error);
		addClassificationAuditCounts(totals.classificationCounts, classificationAuditResult.counts);
		const ttrAuditResult = auditLegacyTicketTtrBatch(ticketPage.rows, sourceVlookupResolver, workzoneIdsByNormalizedKey);
		if (!ttrAuditResult.ok) failWithCode(ttrAuditResult.error);
		addTicketTtrAuditCounts(totals.ttrComplianceCounts, ttrAuditResult.counts);
		totals.processedRows += batchTransformResult.sourceRows;
		totals.archiveValidatedRows += batchTransformResult.archiveValidatedRows;
		totals.candidateRows += batchTransformResult.candidateRows;
		totals.invalidIncidentRows += batchTransformResult.invalidIncidentRows;
		addQualityFlagCounts(totals.qualityFlagCounts, batchTransformResult.qualityFlagCounts);
		addInvalidIncidentReasonCounts(totals.invalidIncidentErrorCounts, batchTransformResult.invalidIncidentErrorCounts);
		lastCommittedLegacyTicketId = batchTransformResult.lastLegacyTicketId;

		if (totals.processedRows % progressLogIntervalRows === 0) {
			console.log(JSON.stringify({
				event: 'legacy_ticket_dry_run_progress',
				processedRows: totals.processedRows,
				candidateRows: totals.candidateRows,
				invalidIncidentRows: totals.invalidIncidentRows
			}));
		}
	}

	if (totals.processedRows !== snapshotMetadata.count || totals.archiveValidatedRows !== totals.processedRows ||
		totals.candidateRows + totals.invalidIncidentRows !== totals.processedRows ||
		totals.ttrComplianceCounts.rows !== totals.processedRows ||
		totals.ttrComplianceCounts.canonicalCandidates !== totals.candidateRows ||
		totals.ttrComplianceCounts.invalidIncidents !== totals.invalidIncidentRows ||
		totals.ttrComplianceCounts.canonicalCandidates + totals.ttrComplianceCounts.invalidIncidents !== totals.processedRows ||
		totals.ttrComplianceCounts.manualRows > totals.ttrComplianceCounts.canonicalCandidates ||
		totals.ttrComplianceCounts.thresholdKnown + totals.ttrComplianceCounts.thresholdUnknown !==
			totals.candidateRows - totals.ttrComplianceCounts.manualRows ||
		totals.ttrComplianceCounts.complianceEvaluated !== totals.ttrComplianceCounts.complianceComply +
			totals.ttrComplianceCounts.complianceNotComply ||
		totals.ttrComplianceCounts.complianceEvaluated + totals.ttrComplianceCounts.complianceNotEvaluated !==
			totals.candidateRows - totals.ttrComplianceCounts.manualRows ||
		totals.classificationCounts.rows !== totals.processedRows ||
		totals.classificationCounts.pairMatches + totals.classificationCounts.pairDifferences !== totals.processedRows ||
		totals.classificationCounts.typeOneMatches + totals.classificationCounts.typeOneDifferences !== totals.processedRows ||
		totals.classificationCounts.typeTwoMatches + totals.classificationCounts.typeTwoDifferences !== totals.processedRows ||
		totals.classificationCounts.operationalBucketMatches + totals.classificationCounts.operationalBucketDifferences !== totals.processedRows ||
		totals.classificationCounts.kpiSegmentMatches + totals.classificationCounts.kpiSegmentDifferences !== totals.processedRows ||
		Object.values(totals.classificationCounts.candidateKpiSegmentCounts).reduce((total, count) => total + count, 0) !== totals.processedRows ||
		Object.values(totals.classificationCounts.storedKpiSegmentCounts).reduce((total, count) => total + count, 0) +
			totals.classificationCounts.kpiSegmentMissingStoredValue !== totals.processedRows ||
		lastCommittedLegacyTicketId !== snapshotMetadata.highWaterLegacyTicketId) {
		failWithCode('snapshot_dry_run_row_accounting_mismatch');
	}
	return { totals, normalizedIncidentCollisionGroups };
}

async function stopTemporarySnapshotReader(reader: ReturnType<typeof startTemporarySnapshotReader> | null): Promise<void> {
	if (!reader) return;
	try {
		reader.readerProcess.stdin.write('\\q\n');
		reader.readerProcess.stdin.end();
		await Promise.race([
			once(reader.readerProcess, 'exit'),
			new Promise((resolve) => setTimeout(resolve, 5_000))
		]);
		if (reader.readerProcess.exitCode === null) reader.readerProcess.kill('SIGTERM');
	} catch {
		reader.readerProcess.kill('SIGTERM');
	}
}

export async function runSnapshotTicketDryRun(rehearse?: (context: {
	manifest: LegacyMigrationSnapshotManifest;
	fingerprint: string;
	workzones: ReadonlyMap<string, string>;
	sourceVlookup: ReturnType<typeof createSourceVlookupResolver>;
	readPageAfter: (legacyId: number) => ReturnType<typeof readNextLegacyTicketBatch>;
}) => Promise<void>): Promise<void> {
	const snapshotManifest = readAndValidateSnapshotManifest();
	const targetWorkzones = getLocalTargetWorkzones();
	const workzoneIdsByNormalizedKey = createLegacyWorkzoneIdByNormalizedName(targetWorkzones);

	const containerName = `dompis-ticket-dry-run-${randomBytes(6).toString('hex')}`;
	let snapshotReaderPassword = '';
	let snapshotReader: ReturnType<typeof startTemporarySnapshotReader> | null = null;
	let protectedSnapshotKey: Buffer | null = null;
	let containerStarted = false;
	try {
		protectedSnapshotKey = readProtectedSnapshotKey();
		runDockerCommand([
			'run', '-d', '--rm', '--name', containerName, '--network', 'none', '--tmpfs', '/var/lib/mysql:rw,size=5g',
			'-e', 'MYSQL_ALLOW_EMPTY_PASSWORD=yes', 'mysql:8.0', '--skip-networking', '--skip-log-bin',
			'--innodb-buffer-pool-size=256M', '--tmpdir=/var/lib/mysql'
		]);
		containerStarted = true;
		await waitForIsolatedMySql(containerName);
		runDockerCommand(['exec', containerName, 'mysql', '--protocol=socket', '-uroot', '-N', '-B', '-e',
			`CREATE DATABASE ${snapshotDatabaseName}`]);
		await restoreRegisteredSnapshot(containerName, snapshotManifest, protectedSnapshotKey);
		console.log(JSON.stringify({ event: 'legacy_ticket_dry_run_snapshot_restored' }));

		const ticketTableCountsSql = registeredLegacyMigrationTables.map((tableName) =>
			`SELECT '${tableName}', COUNT(*) FROM \`${tableName}\``).join(' UNION ALL ');
		const ticketTableCountsOutput = runDockerCommand([
			'exec', containerName, 'mysql', '--protocol=socket', '-uroot', '-N', '-B', snapshotDatabaseName,
			'-e', ticketTableCountsSql
		], { timeoutMilliseconds: 120_000, maximumOutputBytes: 1024 * 1024 });
		const ticketTableCounts = Object.fromEntries(ticketTableCountsOutput.split('\n').map((tableCountLine) => {
			const [tableName, tableCount] = tableCountLine.split('\t');
			return [tableName, Number(tableCount)];
		}));
		if (Object.keys(ticketTableCounts).length !== registeredLegacyMigrationTables.length ||
			ticketTableCounts.ticket !== expectedTicketRowCount) failWithCode('snapshot_table_counts_mismatch');

		const schemaMetadataQuery = 'SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, EXTRA FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME, ORDINAL_POSITION';
		const schemaMetadataOutput = runDockerCommand([
			'exec', containerName, 'mysql', '--protocol=socket', '-uroot', '-N', '-B', snapshotDatabaseName,
			'-e', schemaMetadataQuery
		], { timeoutMilliseconds: 60_000, maximumOutputBytes: 4 * 1024 * 1024 });
		const schemaMetadataRows = schemaMetadataOutput.split('\n');
		const ticketColumnCount = schemaMetadataRows.filter((columnMetadata) => columnMetadata.startsWith('ticket\t')).length;
		const reportedDateColumnMetadata = schemaMetadataRows
			.find((columnMetadata) => columnMetadata.startsWith('ticket\treported_date_dt\t'))?.split('\t');
		const reportedDateColumnType = reportedDateColumnMetadata?.[2];
		const actualTicketSchemaSha256 = createHash('sha256').update(schemaMetadataOutput, 'utf8').digest('hex');
		if (ticketColumnCount !== 84 || !reportedDateColumnType || actualTicketSchemaSha256 !== expectedTicketSchemaSha256) {
			failWithCode('snapshot_ticket_schema_mismatch');
		}

		snapshotReaderPassword = createTemporarySnapshotReader(containerName);
		snapshotReader = startTemporarySnapshotReader(containerName, snapshotReaderPassword);
		console.log(JSON.stringify({ event: 'legacy_ticket_dry_run_reader_started' }));
		const snapshotTicketMetadata = await loadSnapshotTicketMetadata(snapshotReader);
		const sourceVlookupRows = await loadSnapshotSourceVlookupCatalog(snapshotReader, ticketTableCounts.source_vlookup ?? 0);
		let sourceVlookupResolver: ReturnType<typeof createSourceVlookupResolver>;
		try {
			sourceVlookupResolver = createSourceVlookupResolver(sourceVlookupRows);
		} catch {
			failWithCode('source_vlookup_catalog_ambiguous');
		}
		console.log(JSON.stringify({
			event: 'legacy_ticket_dry_run_source_ready',
			sourceRows: snapshotTicketMetadata.count,
			pageSize: snapshotPageSize,
			reportedDateColumnType
		}));
		const targetWorkzoneSnapshotManifest: LegacyMigrationSnapshotManifest = {
			snapshotId: snapshotIdentifier,
			sourceIdentity: snapshotSourceIdentity,
			capturedAt: snapshotCaptureTimestamp,
			sourceSchemaSha256: actualTicketSchemaSha256,
			ticketRowCount: snapshotTicketMetadata.count,
			highWaterLegacyTicketId: snapshotTicketMetadata.highWaterLegacyTicketId,
			capturedTables: registeredLegacyMigrationTables
		};
		const targetWorkzoneSnapshotManifestFingerprint = fingerprintLegacyMigrationManifest(targetWorkzoneSnapshotManifest);
		if (!targetWorkzoneSnapshotManifestFingerprint.ok) failWithCode('snapshot_manifest_identity_invalid');
		const dryRunResult = await processWholeSnapshotDryRun(
			snapshotReader,
			snapshotTicketMetadata,
			workzoneIdsByNormalizedKey,
			sourceVlookupResolver
		);
		const sanitizedEvidence = {
			snapshotId: snapshotIdentifier,
			manifestFingerprint: targetWorkzoneSnapshotManifestFingerprint.fingerprint,
			verifiedAt: new Date().toISOString(),
			targetDatabase: 'dompis_v3 read-only Workzone names and UUIDs',
			targetWorkzoneRows: targetWorkzones.length,
			sourceTableCounts: ticketTableCounts,
			ticketColumnCount,
			ticketSchemaSha256: actualTicketSchemaSha256,
			highWaterLegacyTicketId: snapshotTicketMetadata.highWaterLegacyTicketId,
			normalizedIncidentCollisionGroups: dryRunResult.normalizedIncidentCollisionGroups,
			...dryRunResult.totals,
			qualityFlagCounts: Object.fromEntries([...dryRunResult.totals.qualityFlagCounts.entries()].sort()),
			invalidIncidentErrorCounts: Object.fromEntries([...dryRunResult.totals.invalidIncidentErrorCounts.entries()].sort()),
			ttrComplianceCounts: dryRunResult.totals.ttrComplianceCounts,
			classificationCounts: {
				rows: dryRunResult.totals.classificationCounts.rows,
				pairMatches: dryRunResult.totals.classificationCounts.pairMatches,
				pairDifferences: dryRunResult.totals.classificationCounts.pairDifferences,
				typeOneMatches: dryRunResult.totals.classificationCounts.typeOneMatches,
				typeOneDifferences: dryRunResult.totals.classificationCounts.typeOneDifferences,
				typeOneMissingStoredValue: dryRunResult.totals.classificationCounts.typeOneMissingStoredValue,
				typeTwoMatches: dryRunResult.totals.classificationCounts.typeTwoMatches,
				typeTwoDifferences: dryRunResult.totals.classificationCounts.typeTwoDifferences,
				typeTwoMissingStoredValue: dryRunResult.totals.classificationCounts.typeTwoMissingStoredValue,
				resellerToIndibizDifferences: dryRunResult.totals.classificationCounts.resellerToIndibizDifferences,
				operationalBucketMatches: dryRunResult.totals.classificationCounts.operationalBucketMatches,
				kpiSegmentMatches: dryRunResult.totals.classificationCounts.kpiSegmentMatches,
				operationalBucketDifferences: dryRunResult.totals.classificationCounts.operationalBucketDifferences,
				kpiSegmentDifferences: dryRunResult.totals.classificationCounts.kpiSegmentDifferences,
				kpiSegmentMissingStoredValue: dryRunResult.totals.classificationCounts.kpiSegmentMissingStoredValue,
				candidateKpiSegmentCounts: dryRunResult.totals.classificationCounts.candidateKpiSegmentCounts,
				storedKpiSegmentCounts: dryRunResult.totals.classificationCounts.storedKpiSegmentCounts,
				reasonCounts: Object.fromEntries([...dryRunResult.totals.classificationCounts.reasonCounts.entries()].sort())
			},
			classificationComparison: 'candidate-versus-stored-legacy-fields; source history unchanged',
			kpiSegmentComparison: 'candidate-v2-compatible-category-with-v3-unknown-fallback-versus-stored-legacy-field; source history unchanged',
			sourceValidationStatus: dryRunResult.normalizedIncidentCollisionGroups === 0
				? 'validated' : 'review_required'
		};
		const evidencePath = join(snapshotDirectoryPath, `${snapshotEvidencePathPrefix}${Date.now()}.json`);
		writeFileSync(evidencePath, `${JSON.stringify(sanitizedEvidence, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
		console.log(JSON.stringify({ event: 'legacy_ticket_dry_run_complete', ...sanitizedEvidence }));
		if (rehearse) {
			if (dryRunResult.normalizedIncidentCollisionGroups) failWithCode('migration_collision_review_required');
			const reader = snapshotReader;
			await rehearse({manifest: targetWorkzoneSnapshotManifest, fingerprint: targetWorkzoneSnapshotManifestFingerprint.fingerprint,
				workzones: workzoneIdsByNormalizedKey, sourceVlookup: sourceVlookupResolver,
				readPageAfter: (position) => readNextLegacyTicketBatch(reader, position, snapshotTicketMetadata.highWaterLegacyTicketId)});
		}
	} finally {
		await stopTemporarySnapshotReader(snapshotReader);
		if (containerStarted) {
			try {
				runDockerCommand(['stop', containerName], { timeoutMilliseconds: 30_000 });
			} catch {
				console.error(JSON.stringify({ event: 'snapshot_container_cleanup_failed' }));
			}
		}
		protectedSnapshotKey?.fill(0);
		snapshotReaderPassword = '';
	}
}

if (import.meta.main) {
	runSnapshotTicketDryRun().catch((error: unknown) => {
		const errorCode = error instanceof Error && /^[a-z0-9_,:-]+$/.test(error.message)
			? error.message
			: 'legacy_ticket_dry_run_failed';
		console.error(JSON.stringify({ event: 'legacy_ticket_dry_run_failed', errorCode }));
		process.exitCode = 1;
	});
}
