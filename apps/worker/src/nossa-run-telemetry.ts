import type { NossaRequestGateEvent } from './nossa-request-gate';

export interface NossaRunTelemetrySnapshot {
	readonly upstreamAttempts: number;
	readonly httpSuccesses: number;
	readonly httpRedirects: number;
	readonly httpClientErrors: number;
	readonly httpServerErrors: number;
	readonly httpNetworkErrors: number;
	readonly http429: number;
	readonly gateWaitMs: number;
	readonly gateWaitMaxMs: number;
	readonly gateDatabaseMs: number;
	readonly gateDatabaseMaxMs: number;
	readonly httpResponseMs: number;
	readonly httpResponseMaxMs: number;
	readonly retryAfterCount: number;
	readonly circuitOpenCount: number;
	readonly authPauseCount: number;
}

/** In-memory run counters; one compact aggregate is persisted when the run finishes. */
export function createNossaRunTelemetry() {
	const value = {
		upstreamAttempts: 0, httpSuccesses: 0, httpRedirects: 0, httpClientErrors: 0,
		httpServerErrors: 0, httpNetworkErrors: 0, http429: 0, gateWaitMs: 0, gateWaitMaxMs: 0,
		gateDatabaseMs: 0, gateDatabaseMaxMs: 0, httpResponseMs: 0, httpResponseMaxMs: 0,
		retryAfterCount: 0, circuitOpenCount: 0, authPauseCount: 0
	};
	return {
		record(event: NossaRequestGateEvent): void {
		switch (event.type) {
			case 'request_gate_admitted':
				value.gateWaitMs += event.wait_ms;
				value.gateWaitMaxMs = Math.max(value.gateWaitMaxMs, event.wait_ms);
				value.gateDatabaseMs += event.gate_database_ms;
				value.gateDatabaseMaxMs = Math.max(value.gateDatabaseMaxMs, event.gate_database_ms);
				break;
			case 'request_http_finished':
				value.upstreamAttempts++;
				value.httpResponseMs += event.http_response_ms;
				value.httpResponseMaxMs = Math.max(value.httpResponseMaxMs, event.http_response_ms);
				if (event.status === null) value.httpNetworkErrors++;
				else if (event.status >= 200 && event.status < 300) value.httpSuccesses++;
				else if (event.status >= 300 && event.status < 400) value.httpRedirects++;
				else if (event.status === 429) { value.httpClientErrors++; value.http429++; }
				else if (event.status >= 400 && event.status < 500) value.httpClientErrors++;
				else if (event.status >= 500) value.httpServerErrors++;
				break;
			case 'request_gate_retry_after': value.retryAfterCount++; break;
			case 'request_gate_circuit_open': value.circuitOpenCount++; break;
			case 'request_gate_auth_paused': value.authPauseCount++; break;
			case 'request_gate_lease_expired': break;
		}
		},
		snapshot(): NossaRunTelemetrySnapshot { return { ...value }; }
	};
}
