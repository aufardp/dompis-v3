ALTER TABLE "sync_runs" DROP CONSTRAINT "sync_runs_origin_check";--> statement-breakpoint
ALTER TABLE "sync_runs" ADD COLUMN "upstream_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sync_runs" ADD COLUMN "http_successes" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sync_runs" ADD COLUMN "http_client_errors" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sync_runs" ADD COLUMN "http_server_errors" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sync_runs" ADD COLUMN "http_network_errors" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sync_runs" ADD COLUMN "http_429" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sync_runs" ADD COLUMN "gate_wait_ms" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sync_runs" ADD COLUMN "gate_wait_max_ms" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sync_runs" ADD COLUMN "gate_database_ms" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sync_runs" ADD COLUMN "gate_database_max_ms" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sync_runs" ADD COLUMN "http_response_ms" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sync_runs" ADD COLUMN "http_response_max_ms" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sync_runs" ADD COLUMN "retry_after_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sync_runs" ADD COLUMN "circuit_open_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sync_runs" ADD COLUMN "auth_pause_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sync_worker_heartbeats" ADD COLUMN "worker_rss_mb" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sync_worker_heartbeats" ADD COLUMN "worker_heap_used_mb" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sync_worker_heartbeats" ADD COLUMN "worker_external_mb" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sync_worker_heartbeats" ADD COLUMN "worker_uptime_seconds" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sync_runs" ADD CONSTRAINT "sync_runs_origin_check" CHECK ("sync_runs"."origin" IS NULL OR "sync_runs"."origin" IN ('scheduled_poll','weekly_review','incident_review','open_inventory'));
--> statement-breakpoint
CREATE VIEW public.nossa_open_inventory_status AS
SELECT
	NULLIF(state #>> '{open_inventory,start}', '')::bigint AS start_seconds,
	NULLIF(state #>> '{open_inventory,end}', '')::bigint AS end_seconds,
	NULLIF(state #>> '{open_inventory,width}', '')::bigint AS width_seconds,
	NULLIF(state #>> '{open_inventory,cycle_started_at}', '')::bigint AS cycle_started_at,
	NULLIF(state #>> '{open_inventory,windows_completed}', '')::integer AS windows_completed,
	NULLIF(state #>> '{open_inventory,unresolved_page_budget_windows}', '')::integer AS unresolved_windows,
	NULLIF(state #>> '{open_inventory,last_cycle_unresolved_page_budget_windows}', '')::integer AS last_cycle_unresolved_windows,
	NULLIF(state #>> '{open_inventory,last_cycle_windows_completed}', '')::integer AS last_cycle_windows_completed,
	NULLIF(state #>> '{open_inventory,next_cycle_at}', '')::bigint AS next_cycle_at,
	NULLIF(state #>> '{open_inventory,retry_after}', '')::bigint AS retry_after
FROM public.sync_checkpoints WHERE stream='nossa_week_review';
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='dompis_api') THEN
		GRANT SELECT ON public.nossa_open_inventory_status TO dompis_api;
	END IF;
END $$;
