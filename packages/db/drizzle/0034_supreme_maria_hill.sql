ALTER TABLE "nossa_recovery_windows" ADD COLUMN "state" text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "nossa_recovery_windows" ADD COLUMN "last_run_id" uuid;--> statement-breakpoint
ALTER TABLE "nossa_recovery_windows" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "nossa_ticket_watch" ADD COLUMN "reconciled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "nossa_ticket_watch" ADD COLUMN "completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "nossa_recovery_windows" ADD CONSTRAINT "nossa_recovery_windows_last_run_id_sync_runs_id_fk" FOREIGN KEY ("last_run_id") REFERENCES "public"."sync_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nossa_recovery_windows" ADD CONSTRAINT "nossa_recovery_window_state_check" CHECK ("nossa_recovery_windows"."state" IN ('pending','running','retryable','observed','incomplete'));--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dompis_api') THEN
		GRANT SELECT (reconciled_at, completed_at) ON public.nossa_ticket_watch TO dompis_api;
	END IF;
END $$;
