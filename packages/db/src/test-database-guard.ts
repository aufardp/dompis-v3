const disposableTestDatabaseNamePattern = /^dompis_v3_test_[a-z0-9_]+$/;
const permittedLocalDatabaseHosts = new Set(['localhost', '127.0.0.1', '::1']);

/**
 * Refuse database-backed test connections unless the caller explicitly names
 * a disposable local database whose URL path matches that name.
 */
export function getVerifiedTestDatabaseUrl(
	databaseUrl: string | undefined,
	explicitlyApprovedDatabaseName: string | undefined
): string {
	if (!databaseUrl || !explicitlyApprovedDatabaseName) {
		throw new Error('test_database_target_rejected');
	}

	let databaseAddress: URL;
	try {
		databaseAddress = new URL(databaseUrl);
	} catch {
		throw new Error('test_database_url_invalid');
	}

	const databaseName = decodeURIComponent(databaseAddress.pathname.slice(1));
	const explicitSocketDirectory = databaseAddress.searchParams.get('host');
	const explicitHostAddress = databaseAddress.searchParams.get('hostaddr');
	if (databaseAddress.protocol !== 'postgresql:' ||
		!permittedLocalDatabaseHosts.has(databaseAddress.hostname) ||
		!disposableTestDatabaseNamePattern.test(databaseName) ||
		databaseName !== explicitlyApprovedDatabaseName ||
		explicitHostAddress !== null ||
		(explicitSocketDirectory !== null &&
			(!explicitSocketDirectory.startsWith('/') || explicitSocketDirectory.startsWith('//')))) {
		throw new Error('test_database_target_rejected');
	}

	return databaseUrl;
}
