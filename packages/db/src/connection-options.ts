const defaultDatabasePoolMax = 4;
const maximumDatabasePoolMax = 64;

/** Resolve the API database pool ceiling while keeping malformed configuration fail-closed. */
export function getDatabasePoolMax(value: string | undefined): number {
	if (value === undefined) return defaultDatabasePoolMax;
	if (!/^(?:[1-9]|[1-5][0-9]|6[0-4])$/.test(value)) throw new Error('invalid_database_pool_max');
	const poolMax = Number(value);
	if (!Number.isSafeInteger(poolMax) || poolMax < 1 || poolMax > maximumDatabasePoolMax) {
		throw new Error('invalid_database_pool_max');
	}
	return poolMax;
}
