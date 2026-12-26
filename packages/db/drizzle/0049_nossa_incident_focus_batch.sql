ALTER TABLE "sync_control" ADD COLUMN "incident_focus_batch_id" uuid;--> statement-breakpoint
ALTER TABLE "sync_control" ADD CONSTRAINT "sync_control_incident_focus_batch_id_sync_ingestion_batches_id_fk" FOREIGN KEY ("incident_focus_batch_id") REFERENCES "public"."sync_ingestion_batches"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='dompis_api') THEN
		GRANT UPDATE (incident_focus_batch_id) ON public.sync_control TO dompis_api;
	END IF;
END $$;
