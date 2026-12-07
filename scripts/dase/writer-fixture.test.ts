import { expect, test } from 'bun:test';
import { buildWriterObservationBatch, isWriterConcurrentTarget, parseWriterFixtureSize } from './writer-fixture';

test('allows concurrent reads only on the expected private socket cluster', () => {
	expect(isWriterConcurrentTarget({ socket: true, port: '55473', listenAddresses: '' })).toBe(true);
	expect(isWriterConcurrentTarget({ socket: false, port: '55473', listenAddresses: '' })).toBe(false);
	expect(isWriterConcurrentTarget({ socket: true, port: '5432', listenAddresses: '' })).toBe(false);
	expect(isWriterConcurrentTarget({ socket: true, port: '55473', listenAddresses: '*' })).toBe(false);
});

test('allows only the named writer fixture sizes', () => {
	expect(parseWriterFixtureSize('10000')).toBe(10_000);
	expect(parseWriterFixtureSize('3500000')).toBe(3_500_000);
	expect(() => parseWriterFixtureSize('10001')).toThrow('dase_writer_fixture_size_rejected');
	expect(() => parseWriterFixtureSize('3.5m')).toThrow('dase_writer_fixture_size_rejected');
});

test('builds bounded stable batches and changes ten percent for mixed replay', () => {
	const insert = buildWriterObservationBatch(10_000, 'DASE-2', 'insert', 0, 500);
	const replay = buildWriterObservationBatch(10_000, 'DASE-2', 'replay', 0, 500);
	const mixed = buildWriterObservationBatch(10_000, 'DASE-2', 'mixed', 0, 500);
	expect(insert).toHaveLength(500);
	expect(insert[0]?.incident).toBe('DASE-2-0');
	expect(insert[499]?.incident).toBe('DASE-2-499');
	expect(replay.map(row => row.incident)).toEqual(insert.map(row => row.incident));
	expect(mixed.filter((row, index) => row.fields.summary !== replay[index]?.fields.summary)).toHaveLength(50);
	const tail = buildWriterObservationBatch(10_000, 'DASE-2', 'insert', 9_500, 500);
	expect(tail).toHaveLength(500);
	expect(tail[499]?.incident).toBe('DASE-2-9999');
});
