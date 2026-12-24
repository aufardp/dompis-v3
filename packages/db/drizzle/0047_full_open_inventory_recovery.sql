CREATE TABLE "nossa_full_open_recovery_jobs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"request_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"from_date" text NOT NULL,
	"to_date" text,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"cutoff_at" timestamp with time zone NOT NULL,
	"frontier_at" timestamp with time zone NOT NULL,
	"width_seconds" integer DEFAULT 86400 NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"mode" text DEFAULT 'recovery' NOT NULL,
	"profile" text DEFAULT 'safe' NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"lease_token" uuid,
	"lease_until" timestamp with time zone,
	"current_window_id" uuid,
	"next_request_at" timestamp with time zone,
	"last_commit_at" timestamp with time zone,
	"last_error" text,
	"counters" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "nossa_full_open_recovery_jobs_request_id_unique" UNIQUE("request_id"),
	CONSTRAINT "nossa_full_open_job_range" CHECK ("nossa_full_open_recovery_jobs"."start_at" < "nossa_full_open_recovery_jobs"."end_at" AND "nossa_full_open_recovery_jobs"."end_at" <= "nossa_full_open_recovery_jobs"."cutoff_at" AND "nossa_full_open_recovery_jobs"."frontier_at" BETWEEN "nossa_full_open_recovery_jobs"."start_at" AND "nossa_full_open_recovery_jobs"."end_at"),
	CONSTRAINT "nossa_full_open_job_controls" CHECK ("nossa_full_open_recovery_jobs"."status" IN ('queued','running','paused','finished','partial','cancelled') AND "nossa_full_open_recovery_jobs"."profile" IN ('safe','balanced','accelerated') AND "nossa_full_open_recovery_jobs"."mode" IN ('recovery','audit') AND "nossa_full_open_recovery_jobs"."width_seconds" BETWEEN 1 AND 604800 AND "nossa_full_open_recovery_jobs"."revision" > 0),
	CONSTRAINT "nossa_full_open_job_lease" CHECK (("nossa_full_open_recovery_jobs"."lease_token" IS NULL AND "nossa_full_open_recovery_jobs"."lease_until" IS NULL) OR ("nossa_full_open_recovery_jobs"."lease_token" IS NOT NULL AND "nossa_full_open_recovery_jobs"."lease_until" IS NOT NULL AND "nossa_full_open_recovery_jobs"."current_window_id" IS NOT NULL AND "nossa_full_open_recovery_jobs"."status" = 'running'))
);
--> statement-breakpoint
CREATE TABLE "nossa_full_open_recovery_windows" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"job_id" uuid NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"root_start_at" timestamp with time zone NOT NULL,
	"depth" integer DEFAULT 0 NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"page_offset" integer DEFAULT 0 NOT NULL,
	"pages" integer DEFAULT 0 NOT NULL,
	"failures" integer DEFAULT 0 NOT NULL,
	"retry_at" timestamp with time zone DEFAULT '-infinity'::timestamptz NOT NULL,
	"reason" text,
	"has_issues" boolean DEFAULT false NOT NULL,
	"history" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "nossa_full_open_window_range" CHECK ("nossa_full_open_recovery_windows"."root_start_at" <= "nossa_full_open_recovery_windows"."start_at" AND "nossa_full_open_recovery_windows"."start_at" < "nossa_full_open_recovery_windows"."end_at" AND "nossa_full_open_recovery_windows"."depth" BETWEEN 0 AND 22),
	CONSTRAINT "nossa_full_open_window_state" CHECK ("nossa_full_open_recovery_windows"."state" IN ('pending','observed','split','unresolved') AND "nossa_full_open_recovery_windows"."page_offset" BETWEEN 0 AND 5000 AND "nossa_full_open_recovery_windows"."page_offset" % 250 = 0 AND "nossa_full_open_recovery_windows"."pages" >= 0 AND "nossa_full_open_recovery_windows"."failures" >= 0 AND jsonb_typeof("nossa_full_open_recovery_windows"."history") = 'array' AND jsonb_array_length("nossa_full_open_recovery_windows"."history") <= 21)
);
--> statement-breakpoint
ALTER TABLE "sync_runs" DROP CONSTRAINT "sync_runs_origin_check";--> statement-breakpoint
ALTER TABLE "nossa_full_open_recovery_jobs" ADD CONSTRAINT "nossa_full_open_recovery_jobs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nossa_full_open_recovery_windows" ADD CONSTRAINT "nossa_full_open_recovery_windows_job_id_nossa_full_open_recovery_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."nossa_full_open_recovery_jobs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "nossa_full_open_one_active" ON "nossa_full_open_recovery_jobs" USING btree ((1)) WHERE "nossa_full_open_recovery_jobs"."status" IN ('queued','running','paused');--> statement-breakpoint
CREATE INDEX "nossa_full_open_latest" ON "nossa_full_open_recovery_jobs" USING btree ("created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "nossa_full_open_ready" ON "nossa_full_open_recovery_windows" USING btree ("job_id","retry_at","start_at","id") WHERE "nossa_full_open_recovery_windows"."state" = 'pending';--> statement-breakpoint
CREATE INDEX "nossa_full_open_unresolved" ON "nossa_full_open_recovery_windows" USING btree ("job_id","start_at","id") WHERE "nossa_full_open_recovery_windows"."state" = 'unresolved';--> statement-breakpoint
CREATE INDEX "nossa_full_open_root" ON "nossa_full_open_recovery_windows" USING btree ("job_id","root_start_at");--> statement-breakpoint
ALTER TABLE "sync_runs" ADD CONSTRAINT "sync_runs_origin_check" CHECK ("sync_runs"."origin" IS NULL OR "sync_runs"."origin" IN ('scheduled_poll','weekly_review','incident_review','open_inventory','reconciliation','historical_review','full_open_recovery')) NOT VALID;
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='dompis_worker') THEN
		GRANT SELECT, UPDATE ON public.nossa_full_open_recovery_jobs TO dompis_worker;
		GRANT SELECT, INSERT, UPDATE ON public.nossa_full_open_recovery_windows TO dompis_worker;
	END IF;
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='dompis_api') THEN
		GRANT SELECT ON public.nossa_full_open_recovery_jobs TO dompis_api;
		GRANT SELECT (id,job_id,start_at,end_at,state,reason,retry_at,pages,page_offset,failures,depth)
			ON public.nossa_full_open_recovery_windows TO dompis_api;
		GRANT INSERT (request_id,created_by,from_date,to_date,start_at,end_at,cutoff_at,frontier_at,profile,mode)
			ON public.nossa_full_open_recovery_jobs TO dompis_api;
		GRANT UPDATE (status,revision,lease_token,lease_until,current_window_id,last_error,next_request_at,counters)
			ON public.nossa_full_open_recovery_jobs TO dompis_api;
		GRANT UPDATE (state,page_offset,failures,retry_at,reason,has_issues,history)
			ON public.nossa_full_open_recovery_windows TO dompis_api;
	END IF;
END $$;
