ALTER TABLE "sync_runs" ADD COLUMN "http_redirects" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='dompis_api') THEN
		GRANT SELECT (id, stream, origin, status, window_from, window_to, started_at, finished_at, pages,
			fetched, inserted, updated, unchanged, rejected, error_code, upstream_attempts, http_successes,
			http_redirects, http_client_errors, http_server_errors, http_network_errors, http_429, gate_wait_ms,
			gate_wait_max_ms, gate_database_ms, gate_database_max_ms, http_response_ms, http_response_max_ms,
			retry_after_count, circuit_open_count, auth_pause_count) ON public.sync_runs TO dompis_api;
	END IF;
END $$;
