import { expect, test } from 'bun:test';
import { createNossaRunTelemetry } from './nossa-run-telemetry';

test('aggregates request and gate timings without retaining request payloads', () => {
	const telemetry = createNossaRunTelemetry();
	telemetry.record({ type: 'request_gate_admitted', wait_ms: 120, gate_database_ms: 8 });
	telemetry.record({ type: 'request_http_finished', http_response_ms: 350, status: 200 });
	telemetry.record({ type: 'request_http_finished', http_response_ms: 700, status: 429 });
	telemetry.record({ type: 'request_gate_retry_after', retry_after_seconds: 30 });
	telemetry.record({ type: 'request_gate_circuit_open', retry_after_seconds: 30 });
	telemetry.record({ type: 'request_gate_auth_paused' });

	expect(telemetry.snapshot()).toEqual({
		upstreamAttempts: 2, httpSuccesses: 1, httpRedirects: 0, httpClientErrors: 1,
		httpServerErrors: 0, httpNetworkErrors: 0, http429: 1,
		gateWaitMs: 120, gateWaitMaxMs: 120, gateDatabaseMs: 8, gateDatabaseMaxMs: 8,
		httpResponseMs: 1050, httpResponseMaxMs: 700,
		retryAfterCount: 1, circuitOpenCount: 1, authPauseCount: 1
	});
});
