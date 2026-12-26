ALTER TABLE "nossa_full_open_recovery_windows" ADD COLUMN "issue_samples" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "nossa_full_open_recovery_windows" ADD CONSTRAINT "nossa_full_open_window_issue_samples" CHECK (jsonb_typeof("nossa_full_open_recovery_windows"."issue_samples") = 'array' AND jsonb_array_length("nossa_full_open_recovery_windows"."issue_samples") <= 20);
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='dompis_api') THEN
		GRANT SELECT (issue_samples), UPDATE (issue_samples) ON public.nossa_full_open_recovery_windows TO dompis_api;
	END IF;
END $$;
