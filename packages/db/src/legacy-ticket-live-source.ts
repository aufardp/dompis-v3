import { legacyTicketArchiveFields } from './legacy-ticket-archive-fields';

export const maximumLegacyLiveTicketPageSize = 500;

export function getLegacyLiveMysqlSqlOptions(connectionTimeoutSeconds = 5) {
	return { max: 1, connectionTimeout: connectionTimeoutSeconds, tls: 'require' as const };
}

export type LegacyLiveMysqlClientOptions = {
	readonly adapter: 'mysql';
	readonly hostname: string;
	readonly port: number;
	readonly database: string;
	readonly username: string;
	readonly password: string;
	readonly max: 1;
	readonly connectionTimeout: number;
	readonly tls: 'require';
};

export type LegacyLiveMysqlClientOptionsResult =
	| { readonly ok: true; readonly options: LegacyLiveMysqlClientOptions }
	| { readonly ok: false; readonly error: 'legacy_mysql_url_invalid' };

export interface LegacyLiveMysqlConnectionConfig {
	readonly host: string;
	readonly port: number;
	readonly database: string;
	readonly username: string;
}

export type LegacyLiveMysqlConfigResult =
	| { readonly ok: true; readonly config: LegacyLiveMysqlConnectionConfig }
	| { readonly ok: false; readonly error: 'legacy_mysql_url_invalid' };

export type LegacyLiveTicketPageResult =
	| { readonly ok: true; readonly rows: readonly Readonly<Record<string, unknown>>[]; readonly lastLegacyTicketId: number }
	| { readonly ok: false; readonly error: 'legacy_mysql_page_invalid' | 'legacy_mysql_page_order_invalid' };

/** Exposes only non-secret connection identity for safe preflight evidence. */
export function getLegacyLiveMysqlConnectionConfig(
	environment: Readonly<Record<string, string | undefined>>
): LegacyLiveMysqlConfigResult {
	const rawUrl = environment.LEGACY_MYSQL_READ_URL?.trim();
	if (!rawUrl) return { ok: false, error: 'legacy_mysql_url_invalid' };

	try {
		const url = new URL(rawUrl);
		const port = url.port ? Number(url.port) : 3306;
		const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
		const username = decodeURIComponent(url.username);
		if (url.protocol !== 'mysql:' || !url.hostname || !Number.isInteger(port) || port < 1 || port > 65535 ||
			!database || !username || !url.password) {
			return { ok: false, error: 'legacy_mysql_url_invalid' };
		}
		return { ok: true, config: { host: url.hostname, port, database, username } };
	} catch {
		return { ok: false, error: 'legacy_mysql_url_invalid' };
	}
}

/** Builds Bun.SQL options from an encoded DSN, decoding credentials before the driver receives them. */
export function getLegacyLiveMysqlClientOptions(
	environment: Readonly<Record<string, string | undefined>>,
	connectionTimeoutSeconds = 5
): LegacyLiveMysqlClientOptionsResult {
	const connection = getLegacyLiveMysqlConnectionConfig(environment);
	if (!connection.ok || !Number.isSafeInteger(connectionTimeoutSeconds) || connectionTimeoutSeconds < 1) {
		return { ok: false, error: 'legacy_mysql_url_invalid' };
	}
	try {
		const rawUrl = environment.LEGACY_MYSQL_READ_URL?.trim();
		if (!rawUrl) return { ok: false, error: 'legacy_mysql_url_invalid' };
		const url = new URL(rawUrl);
		const password = decodeURIComponent(url.password);
		if (!password) return { ok: false, error: 'legacy_mysql_url_invalid' };
		return {
			ok: true,
			options: {
				adapter: 'mysql',
				hostname: connection.config.host,
				port: connection.config.port,
				database: connection.config.database,
				username: connection.config.username,
				password,
				...getLegacyLiveMysqlSqlOptions(connectionTimeoutSeconds),
				max: 1 as const
			}
		};
	} catch {
		return { ok: false, error: 'legacy_mysql_url_invalid' };
	}
}

/** Fixed projection of all archive fields; numeric bounds are validated before interpolation. */
export function buildLegacyLiveTicketPageQuery(
	lastCommittedLegacyTicketId: number,
	highWaterLegacyTicketId: number,
	pageSize: number = maximumLegacyLiveTicketPageSize
): string {
	if (!Number.isSafeInteger(lastCommittedLegacyTicketId) || lastCommittedLegacyTicketId < 0 ||
		!Number.isSafeInteger(highWaterLegacyTicketId) || highWaterLegacyTicketId < 0 ||
		lastCommittedLegacyTicketId > highWaterLegacyTicketId) {
		throw new Error('invalid_legacy_live_page_bounds');
	}
	if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > maximumLegacyLiveTicketPageSize) {
		throw new Error('invalid_legacy_live_page_size');
	}
	const fields = legacyTicketArchiveFields.map(([fieldName]) => `\`${fieldName}\``).join(', ');
	return [
		`SELECT CAST(JSON_ARRAY('ROW', ${fields}) AS CHAR) AS row_json FROM \`ticket\``,
		`WHERE \`id_ticket\` > ${lastCommittedLegacyTicketId} AND \`id_ticket\` <= ${highWaterLegacyTicketId}`,
		`ORDER BY \`id_ticket\` ASC LIMIT ${pageSize};`
	].join('\n');
}

/** Decodes at most one MySQL page without returning source values in error objects. */
export function decodeLegacyLiveTicketPage(
	encodedRows: readonly string[],
	lastCommittedLegacyTicketId: number,
	highWaterLegacyTicketId: number
): LegacyLiveTicketPageResult {
	if (!Number.isSafeInteger(lastCommittedLegacyTicketId) || lastCommittedLegacyTicketId < 0 ||
		!Number.isSafeInteger(highWaterLegacyTicketId) || highWaterLegacyTicketId < lastCommittedLegacyTicketId ||
		encodedRows.length > maximumLegacyLiveTicketPageSize) {
		return { ok: false, error: 'legacy_mysql_page_invalid' };
	}
	const rows: Record<string, unknown>[] = [];
	let previousId = lastCommittedLegacyTicketId;
	for (const encodedRow of encodedRows) {
		let value: unknown;
		try {
			value = JSON.parse(encodedRow) as unknown;
		} catch {
			return { ok: false, error: 'legacy_mysql_page_invalid' };
		}
		if (!Array.isArray(value) || value.length !== legacyTicketArchiveFields.length + 1 || value[0] !== 'ROW') {
			return { ok: false, error: 'legacy_mysql_page_invalid' };
		}
		const row = Object.fromEntries(legacyTicketArchiveFields.map(([fieldName], index) => [fieldName, value[index + 1]]));
		const id = row.id_ticket;
		if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= previousId || id > highWaterLegacyTicketId) {
			return { ok: false, error: 'legacy_mysql_page_order_invalid' };
		}
		previousId = id;
		rows.push(row);
	}
	return { ok: true, rows, lastLegacyTicketId: previousId };
}
