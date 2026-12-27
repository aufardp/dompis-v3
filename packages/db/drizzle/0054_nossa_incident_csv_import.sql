CREATE TABLE "nossa_incident_csv_chunks" (
	"job_id" uuid NOT NULL,
	"chunk_index" integer NOT NULL,
	"digest" varchar(64) NOT NULL,
	CONSTRAINT "nossa_incident_csv_chunks_job_id_chunk_index_pk" PRIMARY KEY("job_id","chunk_index")
);
--> statement-breakpoint
CREATE TABLE "nossa_incident_csv_items" (
	"job_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"incident" varchar(32) NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"source_endpoint" text,
	"outcome" text,
	"error_code" text,
	CONSTRAINT "nossa_incident_csv_items_job_id_position_pk" PRIMARY KEY("job_id","position"),
	CONSTRAINT "nossa_incident_csv_items_job_incident" UNIQUE("job_id","incident"),
	CONSTRAINT "nossa_incident_csv_items_status" CHECK ("nossa_incident_csv_items"."status" IN ('queued','succeeded','not_found','failed')),
	CONSTRAINT "nossa_incident_csv_items_incident" CHECK ("nossa_incident_csv_items"."incident" ~ '^[A-Z0-9_-]{1,32}$')
);
--> statement-breakpoint
CREATE TABLE "nossa_incident_csv_jobs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"created_by" uuid NOT NULL,
	"file_digest" varchar(64) NOT NULL,
	"status" text DEFAULT 'uploading' NOT NULL,
	"expected_rows" integer NOT NULL,
	"uploaded_rows" integer DEFAULT 0 NOT NULL,
	"unique_rows" integer DEFAULT 0 NOT NULL,
	"next_chunk" integer DEFAULT 0 NOT NULL,
	"succeeded" integer DEFAULT 0 NOT NULL,
	"not_found" integer DEFAULT 0 NOT NULL,
	"failed" integer DEFAULT 0 NOT NULL,
	"requests" integer DEFAULT 0 NOT NULL,
	"active_batch_id" uuid,
	"retry_after_position" integer,
	"revision" integer DEFAULT 0 NOT NULL,
	"last_action_id" uuid,
	"last_action" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	CONSTRAINT "nossa_incident_csv_jobs_status" CHECK ("nossa_incident_csv_jobs"."status" IN ('uploading','ready','queued','running','paused','cancelling','cancelled','completed')),
	CONSTRAINT "nossa_incident_csv_jobs_rows" CHECK ("nossa_incident_csv_jobs"."expected_rows" BETWEEN 1 AND 200000 AND "nossa_incident_csv_jobs"."unique_rows" BETWEEN 0 AND "nossa_incident_csv_jobs"."uploaded_rows" AND "nossa_incident_csv_jobs"."uploaded_rows" <= "nossa_incident_csv_jobs"."expected_rows"),
	CONSTRAINT "nossa_incident_csv_jobs_counters" CHECK ("nossa_incident_csv_jobs"."succeeded" >= 0 AND "nossa_incident_csv_jobs"."not_found" >= 0 AND "nossa_incident_csv_jobs"."failed" >= 0 AND "nossa_incident_csv_jobs"."requests" >= 0 AND "nossa_incident_csv_jobs"."succeeded"+"nossa_incident_csv_jobs"."not_found"+"nossa_incident_csv_jobs"."failed" <= "nossa_incident_csv_jobs"."unique_rows")
);
--> statement-breakpoint
ALTER TABLE "sync_ingestion_batches" ADD COLUMN "csv_import" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "nossa_incident_csv_chunks" ADD CONSTRAINT "nossa_incident_csv_chunks_job_id_nossa_incident_csv_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."nossa_incident_csv_jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nossa_incident_csv_items" ADD CONSTRAINT "nossa_incident_csv_items_job_id_nossa_incident_csv_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."nossa_incident_csv_jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nossa_incident_csv_jobs" ADD CONSTRAINT "nossa_incident_csv_jobs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nossa_incident_csv_jobs" ADD CONSTRAINT "nossa_incident_csv_jobs_active_batch_id_sync_ingestion_batches_id_fk" FOREIGN KEY ("active_batch_id") REFERENCES "public"."sync_ingestion_batches"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "nossa_incident_csv_items_job_status_position" ON "nossa_incident_csv_items" USING btree ("job_id","status","position");--> statement-breakpoint
CREATE INDEX "nossa_incident_csv_jobs_owner_created" ON "nossa_incident_csv_jobs" USING btree ("created_by","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "nossa_incident_csv_jobs_one_upload" ON "nossa_incident_csv_jobs" USING btree ("created_by") WHERE "nossa_incident_csv_jobs"."status" IN ('uploading','ready');--> statement-breakpoint
CREATE UNIQUE INDEX "nossa_incident_csv_jobs_one_active" ON "nossa_incident_csv_jobs" USING btree ((true)) WHERE "nossa_incident_csv_jobs"."status" IN ('queued','running','paused','cancelling');
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='dompis_api') THEN
		GRANT SELECT, INSERT ON public.nossa_incident_csv_jobs, public.nossa_incident_csv_items, public.nossa_incident_csv_chunks TO dompis_api;
		GRANT UPDATE (status,uploaded_rows,unique_rows,next_chunk,revision,last_action_id,last_action,finished_at,retry_after_position)
			ON public.nossa_incident_csv_jobs TO dompis_api;
		GRANT SELECT (gate_key,auth_paused,circuit_until,next_allowed_at) ON public.sync_request_gate TO dompis_api;
		GRANT SELECT (singleton,polling_enabled,incident_focus_until) ON public.sync_control TO dompis_api;
	END IF;
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='dompis_worker') THEN
		GRANT SELECT ON public.nossa_incident_csv_jobs, public.nossa_incident_csv_items TO dompis_worker;
		GRANT UPDATE (status,active_batch_id,retry_after_position,succeeded,not_found,failed,requests,started_at,finished_at)
			ON public.nossa_incident_csv_jobs TO dompis_worker;
		GRANT UPDATE (status,attempts,source_endpoint,outcome,error_code) ON public.nossa_incident_csv_items TO dompis_worker;
		GRANT SELECT (code) ON public.roles TO dompis_worker;
	END IF;
END $$;
