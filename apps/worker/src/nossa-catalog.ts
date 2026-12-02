import { createHash } from 'node:crypto';
import { createSourceVlookupResolver, deriveNossaTicketFields } from '@dompis/contracts';
import type { SourceVlookupCatalogRow } from '@dompis/contracts';
import type { SQL } from 'bun';

export const maximumNossaCatalogRows = 1000;

export interface NossaCatalogSnapshot {
	readonly rows: readonly SourceVlookupCatalogRow[];
	readonly sha256: string;
	readonly resolver: ReturnType<typeof createSourceVlookupResolver>;
	readonly derive: (state: Readonly<Record<string, unknown>>) => ReturnType<typeof deriveNossaTicketFields>;
}

function isNullableText(value: unknown): value is string | null {
	return value === null || typeof value === 'string';
}

function isCatalogRow(value: unknown): value is SourceVlookupCatalogRow {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const row = value as Record<string, unknown>;
	return Number.isSafeInteger(row.sourceValueId) && Number(row.sourceValueId) > 0 &&
		isNullableText(row.ticketType) && isNullableText(row.customerTypeKey) &&
		isNullableText(row.secondTicketTypeValue) && isNullableText(row.businessRealm) &&
		isNullableText(row.firstFlagValue);
}

/** Build an immutable, bounded resolver snapshot and include its digest in each derived rule version. */
export function createNossaCatalogSnapshot(
	inputRows: readonly unknown[],
	maximumRows = maximumNossaCatalogRows
): NossaCatalogSnapshot {
	if (!Number.isSafeInteger(maximumRows) || maximumRows < 1 || maximumRows > maximumNossaCatalogRows ||
		inputRows.length < 1 || inputRows.length > maximumRows || !inputRows.every(isCatalogRow)) {
		throw new Error('nossa_catalog_snapshot_invalid');
	}
	const rows = inputRows.map((row) => Object.freeze({ ...(row as SourceVlookupCatalogRow) }))
		.sort((left, right) => left.sourceValueId - right.sourceValueId ||
			(left.customerTypeKey ?? '').localeCompare(right.customerTypeKey ?? '') ||
			(left.businessRealm ?? '').localeCompare(right.businessRealm ?? ''));
	const sha256 = createHash('sha256').update(JSON.stringify(rows)).digest('hex');
	const resolver = createSourceVlookupResolver(rows);
	const derive = (state: Readonly<Record<string, unknown>>) => {
		const fields = deriveNossaTicketFields(state, resolver);
		return { ...fields, ruleVersion: `${fields.ruleVersion}+catalog-sha256:${sha256}` } as const;
	};
	return {
		rows: Object.freeze(rows),
		sha256,
		resolver,
		derive
	};
}

/** Read the approved local lookup table in one bounded statement; row values are never logged. */
export async function loadNossaCatalogSnapshot(database: SQL): Promise<NossaCatalogSnapshot> {
	const rows = await database`SELECT value_id AS "sourceValueId", jenis_tiket AS "ticketType", customer_type_key AS "customerTypeKey", jenis_tiket_2_val AS "secondTicketTypeValue", realm_b2b AS "businessRealm", flag_1 AS "firstFlagValue" FROM public.source_vlookup ORDER BY value_id, customer_type_key, realm_b2b LIMIT ${maximumNossaCatalogRows + 1}`;
	return createNossaCatalogSnapshot(rows);
}
