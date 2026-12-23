ALTER TABLE "sync_control" ADD COLUMN "incident_focus_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sync_control" ADD COLUMN "incident_focus_updated_by" uuid;--> statement-breakpoint
ALTER TABLE "sync_control" ADD COLUMN "incident_focus_updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sync_control" ADD CONSTRAINT "sync_control_incident_focus_updated_by_users_id_fk" FOREIGN KEY ("incident_focus_updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='dompis_api') THEN
		REVOKE UPDATE ON TABLE public.sync_control FROM dompis_api;
		GRANT UPDATE (polling_enabled, requests_per_minute, revision, updated_by, updated_at,
			incident_focus_until, incident_focus_updated_by, incident_focus_updated_at)
			ON TABLE public.sync_control TO dompis_api;
	END IF;
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='dompis_worker') THEN
		GRANT SELECT ON TABLE public.sync_control TO dompis_worker;
	END IF;
END $$;
