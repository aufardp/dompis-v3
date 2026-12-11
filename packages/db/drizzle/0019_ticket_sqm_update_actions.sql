INSERT INTO "permissions" ("code", "description")
VALUES ('tickets.sqm_update', 'Mark and clear eligible tickets in the SQM Update bucket')
ON CONFLICT ("code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT role_row."id", permission_row."id"
FROM "roles" AS role_row
CROSS JOIN "permissions" AS permission_row
WHERE role_row."code" = 'superadmin'
	AND role_row."active" = true
	AND permission_row."code" = 'tickets.sqm_update'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dompis_api') THEN
		GRANT SELECT (id, incident, lifecycle, operational_bucket, source_ticket, channel,
			classification_flag, classification_path, symptom, jenis_tiket_1, jenis_tiket_2,
			sqm_update_reason) ON TABLE public.tickets TO dompis_api;
		GRANT UPDATE (sqm_update_reason, operational_bucket, version, updated_at) ON TABLE public.tickets TO dompis_api;
		GRANT UPDATE (revision, updated_at) ON TABLE public.sync_revision TO dompis_api;
	END IF;
END $$;
