import { describe, expect, test } from 'bun:test';
import { parseProcessResourceSample, summarizeResourceSamples, type ResourceSample } from './resource-samples';

describe('parseProcessResourceSample', () => {
	test('parses the process monitor CPU percent and resident memory in KiB', () => {
		expect(parseProcessResourceSample('  34.7  81920\n')).toEqual({ cpuPercent: 34.7, rssBytes: 83_886_080 });
		expect(parseProcessResourceSample('')).toBeNull();
		expect(parseProcessResourceSample('NaN 1024')).toBeNull();
	});
});

describe('summarizeResourceSamples', () => {
	test('summarizes CPU and RSS percentiles without claiming absent database samples', () => {
		const samples: ResourceSample[] = [
			{ cpuPercent: 12, rssBytes: 10 * 1024 * 1024, databaseActive: 2, databaseWaiting: 1 },
			{ cpuPercent: 30, rssBytes: 20 * 1024 * 1024, databaseActive: 4, databaseWaiting: 0 },
			{ cpuPercent: 18, rssBytes: 15 * 1024 * 1024, databaseActive: 3, databaseWaiting: 2 }
		];

		expect(summarizeResourceSamples(samples)).toEqual({
			sampleCount: 3,
			cpuPercentP95: 30,
			cpuPercentMax: 30,
			rssMiBMax: 20,
			databaseActiveMax: 4,
			databaseWaitingSamples: 2,
			databaseWaitingMax: 2
		});
		expect(summarizeResourceSamples([])).toBeNull();
	});
});
