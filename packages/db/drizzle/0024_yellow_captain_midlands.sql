ALTER TABLE "semesta_export_jobs" DROP CONSTRAINT "semesta_export_jobs_format_check";--> statement-breakpoint
ALTER TABLE "semesta_export_jobs" ADD CONSTRAINT "semesta_export_jobs_format_check" CHECK ("semesta_export_jobs"."format" IN ('csv_zip','xlsx','source_zip'));--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='dompis_worker') THEN
		GRANT SELECT (source_payload) ON TABLE public.tickets TO dompis_worker;
	END IF;
END $$;
