import type { NossaTicketWriteObservation } from '../../packages/db/src/nossa-ticket-writer';

const allowedWriterFixtureSizes = new Set([10_000, 100_000, 500_000, 1_200_000, 3_500_000]);

export function isWriterConcurrentTarget(target: {
	socket: boolean;
	port: string;
	listenAddresses: string;
}): boolean {
	return target.socket && target.port === '55473' && target.listenAddresses === '';
}

export function parseWriterFixtureSize(value: string | undefined): number {
	const rows = Number(value ?? '10000');
	if (!Number.isSafeInteger(rows) || !allowedWriterFixtureSizes.has(rows))
		throw new Error('dase_writer_fixture_size_rejected');
	return rows;
}

export function buildWriterObservationBatch(
	totalRows: number,
	keyPrefix: string,
	stage: 'insert' | 'replay' | 'mixed',
	offset: number,
	limit: number
): NossaTicketWriteObservation[] {
	const end = Math.min(totalRows, offset + limit);
	const observations: NossaTicketWriteObservation[] = [];
	for (let index = offset; index < end; index++) {
		const changed = stage === 'mixed' && index % 10 === 0;
		observations.push({
			incident: `${keyPrefix}-${index}`,
			status: 'BACKEND',
			fields: {
				status: 'BACKEND',
				summary: changed ? 'Synthetic changed' : 'Synthetic baseline',
				reportedAt: '2026-12-04T01:00:00.000Z'
			}
		});
	}
	return observations;
}
