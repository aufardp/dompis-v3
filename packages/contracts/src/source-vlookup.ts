export interface SourceVlookupCatalogRow {
	readonly sourceValueId: number;
	readonly ticketType: string | null;
	readonly customerTypeKey: string | null;
	readonly secondTicketTypeValue: string | null;
	readonly businessRealm: string | null;
	readonly firstFlagValue: string | null;
}

export type SourceVlookupKeyFamily = 'channel' | 'customer_type' | 'service_type';

export class DuplicateSourceVlookupKeyError extends Error {
	constructor(readonly keyFamily: SourceVlookupKeyFamily) {
		super(`duplicate_source_vlookup_${keyFamily}`);
	}
}

function normalizeLookupKey(value: string | null | undefined): string {
	return value?.trim().toUpperCase() ?? '';
}

function normalizeLookupOutput(value: string | null): string | null {
	const label = value?.trim();
	if (!label) return null;
	return label.toUpperCase() === 'RESELLER' ? 'INDIBIZ' : label;
}

function insertUniqueLookup<Key>(
	index: Map<Key, string | null>,
	key: Key,
	value: string | null,
	keyFamily: SourceVlookupKeyFamily
): void {
	if (index.has(key)) throw new DuplicateSourceVlookupKeyError(keyFamily);
	index.set(key, normalizeLookupOutput(value));
}

/** Builds a batch-local resolver for the three observed catalog lookup paths. */
export function createSourceVlookupResolver(rows: readonly SourceVlookupCatalogRow[]) {
	const typeOneByChannel = new Map<number, string | null>();
	const typeTwoByCustomerType = new Map<string, string | null>();
	const typeTwoByServiceType = new Map<string, string | null>();

	for (const row of rows) {
		insertUniqueLookup(typeOneByChannel, row.sourceValueId, row.ticketType, 'channel');
		const customerType = normalizeLookupKey(row.customerTypeKey);
		if (customerType) {
			insertUniqueLookup(typeTwoByCustomerType, customerType, row.secondTicketTypeValue, 'customer_type');
		}
		const serviceType = normalizeLookupKey(row.businessRealm);
		if (serviceType) {
			insertUniqueLookup(typeTwoByServiceType, serviceType, row.firstFlagValue, 'service_type');
		}
	}

	return {
		findTypeOneByChannel(channel: string | null | undefined): string | null {
			const channelText = channel?.trim() ?? '';
			if (!/^[0-9]+$/.test(channelText)) return null;
			const channelId = Number(channelText);
			if (!Number.isSafeInteger(channelId) || channelId <= 0 || channelId > 2147483647) return null;
			return typeOneByChannel.get(channelId) ?? null;
		},
		findTypeTwoByCustomerType(customerType: string | null | undefined): string | null {
			return typeTwoByCustomerType.get(normalizeLookupKey(customerType)) ?? null;
		},
		findTypeTwoByServiceType(serviceType: string | null | undefined): string | null {
			return typeTwoByServiceType.get(normalizeLookupKey(serviceType)) ?? null;
		}
	};
}
