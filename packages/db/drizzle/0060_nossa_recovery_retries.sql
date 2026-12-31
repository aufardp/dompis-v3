CREATE TABLE "nossa_recovery_retries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"window_id" uuid NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"state" text DEFAULT 'queued' NOT NULL,
	"reason" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"retry_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lease_token" uuid,
	"lease_until" timestamp with time zone,
	"last_run_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "nossa_recovery_retry_bounds_check" CHECK ("nossa_recovery_retries"."start_at" < "nossa_recovery_retries"."end_at"),
	CONSTRAINT "nossa_recovery_retry_attempts_check" CHECK ("nossa_recovery_retries"."attempts" BETWEEN 0 AND 3),
	CONSTRAINT "nossa_recovery_retry_state_check" CHECK ("nossa_recovery_retries"."state" IN ('queued','running','split','resolved','needs_review')),
	CONSTRAINT "nossa_recovery_retry_lease_check" CHECK (CASE WHEN "nossa_recovery_retries"."state" = 'running' THEN
		"nossa_recovery_retries"."lease_token" IS NOT NULL AND "nossa_recovery_retries"."lease_until" IS NOT NULL
		ELSE "nossa_recovery_retries"."lease_token" IS NULL AND "nossa_recovery_retries"."lease_until" IS NULL END)
);
--> statement-breakpoint
ALTER TABLE "nossa_recovery_retries" ADD CONSTRAINT "nossa_recovery_retries_window_id_nossa_recovery_windows_id_fk" FOREIGN KEY ("window_id") REFERENCES "public"."nossa_recovery_windows"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nossa_recovery_retries" ADD CONSTRAINT "nossa_recovery_retries_last_run_id_sync_runs_id_fk" FOREIGN KEY ("last_run_id") REFERENCES "public"."sync_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "nossa_recovery_retry_range_idx" ON "nossa_recovery_retries" USING btree ("window_id","start_at","end_at");--> statement-breakpoint
CREATE INDEX "nossa_recovery_retry_due_idx" ON "nossa_recovery_retries" USING btree ("retry_at","id") WHERE "nossa_recovery_retries"."state" IN ('queued','running');
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dompis_worker') THEN
		GRANT SELECT, INSERT, UPDATE ON public.nossa_recovery_retries TO dompis_worker;
	END IF;
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dompis_api') THEN
		GRANT SELECT ON public.nossa_recovery_retries TO dompis_api;
		GRANT UPDATE (state, attempts, retry_at, updated_at) ON public.nossa_recovery_retries TO dompis_api;
	END IF;
END $$;
