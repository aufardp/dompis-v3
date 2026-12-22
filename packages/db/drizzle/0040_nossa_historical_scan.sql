CREATE TABLE "nossa_historical_candidates" (
	"scan_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"result" text DEFAULT 'unseen' NOT NULL,
	CONSTRAINT "nossa_historical_candidates_scan_id_ticket_id_pk" PRIMARY KEY("scan_id","ticket_id"),
	CONSTRAINT "nossa_historical_candidates_result" CHECK ("nossa_historical_candidates"."result" IN ('unseen','closed','active','review'))
);
--> statement-breakpoint
CREATE TABLE "nossa_historical_scans" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"from_month" text NOT NULL,
	"to_month" text NOT NULL,
	"report_from" timestamp with time zone NOT NULL,
	"report_until" timestamp with time zone NOT NULL,
	"cutoff_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"seed_complete" boolean DEFAULT false NOT NULL,
	"seed_after_at" timestamp with time zone,
	"seed_after_id" uuid,
	"next_request_at" timestamp with time zone,
	"last_request_at" timestamp with time zone,
	"lease_token" uuid,
	"lease_until" timestamp with time zone,
	CONSTRAINT "nossa_historical_scans_status" CHECK ("nossa_historical_scans"."status" IN ('queued','running','paused','finished','partial')),
	CONSTRAINT "nossa_historical_scans_range" CHECK ("nossa_historical_scans"."report_from" < "nossa_historical_scans"."report_until" AND "nossa_historical_scans"."report_until" <= "nossa_historical_scans"."cutoff_at")
);
--> statement-breakpoint
CREATE TABLE "nossa_historical_windows" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"scan_id" uuid NOT NULL,
	"resource" text NOT NULL,
	"month" text NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"page_offset" integer DEFAULT 0 NOT NULL,
	"pages" integer DEFAULT 0 NOT NULL,
	"failures" integer DEFAULT 0 NOT NULL,
	"depth" integer DEFAULT 0 NOT NULL,
	"reason" text,
	"retry_at" timestamp with time zone,
	"page_history" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "nossa_historical_windows_state" CHECK ("nossa_historical_windows"."state" IN ('pending','observed','split','unresolved')),
	CONSTRAINT "nossa_historical_windows_resource" CHECK ("nossa_historical_windows"."resource" IN ('nossa','nossa_closed')),
	CONSTRAINT "nossa_historical_windows_range" CHECK ("nossa_historical_windows"."start_at" < "nossa_historical_windows"."end_at")
);
--> statement-breakpoint
ALTER TABLE "sync_runs" DROP CONSTRAINT "sync_runs_origin_check";--> statement-breakpoint
ALTER TABLE "nossa_historical_candidates" ADD CONSTRAINT "nossa_historical_candidates_scan_id_nossa_historical_scans_id_fk" FOREIGN KEY ("scan_id") REFERENCES "public"."nossa_historical_scans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nossa_historical_candidates" ADD CONSTRAINT "nossa_historical_candidates_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nossa_historical_scans" ADD CONSTRAINT "nossa_historical_scans_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nossa_historical_windows" ADD CONSTRAINT "nossa_historical_windows_scan_id_nossa_historical_scans_id_fk" FOREIGN KEY ("scan_id") REFERENCES "public"."nossa_historical_scans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "nossa_historical_single_active" ON "nossa_historical_scans" USING btree ((true)) WHERE "nossa_historical_scans"."status" IN ('queued','running','paused');--> statement-breakpoint
CREATE INDEX "nossa_historical_windows_scan_start" ON "nossa_historical_windows" USING btree ("scan_id","start_at","depth","resource");--> statement-breakpoint
ALTER TABLE "sync_runs" ADD CONSTRAINT "sync_runs_origin_check" CHECK ("sync_runs"."origin" IS NULL OR "sync_runs"."origin" IN ('scheduled_poll','weekly_review','incident_review','open_inventory','reconciliation','historical_review'));
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dompis_api') THEN
		GRANT SELECT ON public.nossa_historical_scans TO dompis_api;
		GRANT INSERT (created_by, from_month, to_month, report_from, report_until, cutoff_at) ON public.nossa_historical_scans TO dompis_api;
		GRANT UPDATE (status, lease_token, lease_until) ON public.nossa_historical_scans TO dompis_api;
		GRANT SELECT (scan_id, result) ON public.nossa_historical_candidates TO dompis_api;
		GRANT SELECT (scan_id, month, resource, state, pages, retry_at) ON public.nossa_historical_windows TO dompis_api;
		GRANT INSERT (scan_id, month, resource, start_at, end_at) ON public.nossa_historical_windows TO dompis_api;
	END IF;
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dompis_worker') THEN
		GRANT SELECT ON public.nossa_historical_scans TO dompis_worker;
		GRANT UPDATE (status, seed_complete, seed_after_at, seed_after_id, next_request_at, last_request_at, lease_token, lease_until)
			ON public.nossa_historical_scans TO dompis_worker;
		GRANT SELECT, INSERT ON public.nossa_historical_candidates TO dompis_worker;
		GRANT UPDATE (result) ON public.nossa_historical_candidates TO dompis_worker;
		GRANT SELECT, INSERT, UPDATE ON public.nossa_historical_windows TO dompis_worker;
	END IF;
END $$;
