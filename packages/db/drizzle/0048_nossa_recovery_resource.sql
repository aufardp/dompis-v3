ALTER TABLE "nossa_full_open_recovery_jobs" ADD COLUMN "resource" text DEFAULT 'nossa' NOT NULL;--> statement-breakpoint
ALTER TABLE "nossa_full_open_recovery_jobs" ADD CONSTRAINT "nossa_full_open_job_resource" CHECK ("nossa_full_open_recovery_jobs"."resource" IN ('nossa','nossa_closed'));--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dompis_api') THEN
		GRANT INSERT (resource) ON public.nossa_full_open_recovery_jobs TO dompis_api;
	END IF;
END $$;
