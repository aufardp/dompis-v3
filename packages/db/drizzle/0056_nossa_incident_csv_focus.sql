ALTER TABLE "sync_control" ADD COLUMN "incident_focus_csv_job_id" uuid;--> statement-breakpoint
ALTER TABLE "sync_control" ADD COLUMN "incident_focus_csv_revision" integer;--> statement-breakpoint
ALTER TABLE "sync_control" ADD CONSTRAINT "sync_control_incident_focus_csv_job_id_nossa_incident_csv_jobs_id_fk" FOREIGN KEY ("incident_focus_csv_job_id") REFERENCES "public"."nossa_incident_csv_jobs"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='dompis_api') THEN
		GRANT SELECT (incident_focus_csv_job_id, incident_focus_csv_revision),
			UPDATE (incident_focus_csv_job_id, incident_focus_csv_revision) ON public.sync_control TO dompis_api;
	END IF;
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='dompis_worker') THEN
		GRANT SELECT (incident_focus_csv_job_id, incident_focus_csv_revision) ON public.sync_control TO dompis_worker;
	END IF;
END $$;
