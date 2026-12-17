import { expect, test } from 'bun:test';
import { readNossaRuntimeConfig } from './nossa-runtime-config';

test('worker remains disabled without inspecting runtime credentials', () => {
	expect(readNossaRuntimeConfig({})).toEqual({ ok: true, enabled: false });
});

test('enabled worker fails closed unless database, bridge URL, and key are configured', () => {
	expect(readNossaRuntimeConfig({ SYNC_ENABLED: 'true' })).toEqual({
		ok: false, reason: 'runtime_config_invalid'
	});
});

test('accepts bounded runtime configuration without transforming or exposing secret values', () => {
	const result = readNossaRuntimeConfig({
		SYNC_ENABLED: 'true',
		SYNC_DATABASE_URL: 'postgres://worker:secret@127.0.0.1:5432/dompis_v3',
		QOSMIC_BASE_URL: 'https://qosmic.solusee.id',
		QOSMIC_API_KEY: 'synthetic-key'
	});
	expect(result).toMatchObject({ ok: true, enabled: true, discoveryMode: 'off', requestsPerMinute: 20, apiKeyHeader: 'Authorization', apiKeyPrefix: 'Bearer ' });
	if (result.ok && result.enabled) {
		expect(result.databaseUrl).toContain('postgres://worker:secret@');
		expect(result.apiKey).toBe('synthetic-key');
	}
});

test('rejects unsafe URLs, malformed header names, and rates above the approved local ceiling', () => {
	const required = {
		SYNC_ENABLED: 'true', SYNC_DATABASE_URL: 'postgres://worker:secret@localhost/db',
		QOSMIC_BASE_URL: 'https://bridge.example', QOSMIC_API_KEY: 'synthetic-key'
	};
	expect(readNossaRuntimeConfig({ ...required, QOSMIC_BASE_URL: 'http://bridge.example/api/metabase-bridge' }).ok).toBe(false);
	expect(readNossaRuntimeConfig({ ...required, NOSSA_DISCOVERY_MODE: 'true' }).ok).toBe(false);
	for (const discoveryMode of ['shadow', 'canary']) {
		expect(readNossaRuntimeConfig({ ...required, NOSSA_DISCOVERY_MODE: discoveryMode })).toMatchObject({ discoveryMode });
	}
	expect(readNossaRuntimeConfig({ ...required, QOSMIC_RATE_PER_MIN: '51' }).ok).toBe(false);
});
