CREATE TABLE "sync_control" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"singleton" boolean DEFAULT true NOT NULL,
	"polling_enabled" boolean DEFAULT false NOT NULL,
	"requests_per_minute" integer DEFAULT 20 NOT NULL,
	"revision" bigint DEFAULT 1 NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sync_control_singleton_unique" UNIQUE("singleton"),
	CONSTRAINT "sync_control_singleton_check" CHECK ("sync_control"."singleton"),
	CONSTRAINT "sync_control_rate_check" CHECK ("sync_control"."requests_per_minute" BETWEEN 1 AND 50),
	CONSTRAINT "sync_control_revision_check" CHECK ("sync_control"."revision" >= 1)
);
--> statement-breakpoint
CREATE TABLE "sync_worker_heartbeats" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"singleton" boolean DEFAULT true NOT NULL,
	"worker_id" uuid NOT NULL,
	"heartbeat_at" timestamp with time zone DEFAULT now() NOT NULL,
	"applied_control_revision" bigint NOT NULL,
	CONSTRAINT "sync_worker_heartbeats_singleton_unique" UNIQUE("singleton"),
	CONSTRAINT "sync_worker_heartbeat_singleton_check" CHECK ("sync_worker_heartbeats"."singleton")
);
--> statement-breakpoint
ALTER TABLE "sync_control" ADD CONSTRAINT "sync_control_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
INSERT INTO "sync_control" ("singleton", "polling_enabled", "requests_per_minute")
VALUES (true, false, 20)
ON CONFLICT ("singleton") DO NOTHING;
--> statement-breakpoint
INSERT INTO "permissions" ("code", "description")
VALUES ('sync.manage', 'Manage NOSSA polling controls and monitor sync worker')
ON CONFLICT ("code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT role_row."id", permission_row."id"
FROM "roles" AS role_row
CROSS JOIN "permissions" AS permission_row
WHERE role_row."code" = 'superadmin'
	AND role_row."active" = true
	AND permission_row."code" = 'sync.manage'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='dompis_api') THEN
		GRANT SELECT, UPDATE ON TABLE public.sync_control TO dompis_api;
		GRANT SELECT ON TABLE public.sync_worker_heartbeats TO dompis_api;
		GRANT SELECT (id, stream, status, started_at, finished_at, pages, fetched, inserted, updated, unchanged, rejected, error_code)
			ON TABLE public.sync_runs TO dompis_api;
	END IF;
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='dompis_worker') THEN
		GRANT SELECT ON TABLE public.sync_control TO dompis_worker;
		GRANT SELECT, INSERT, UPDATE ON TABLE public.sync_worker_heartbeats TO dompis_worker;
	END IF;
END $$;
