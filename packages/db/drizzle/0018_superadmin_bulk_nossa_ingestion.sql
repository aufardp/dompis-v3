CREATE TABLE "sync_ingestion_batch_items" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"batch_id" uuid NOT NULL,
	"incident" varchar(32) NOT NULL,
	"position" integer NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"lease_worker_id" uuid,
	"lease_until" timestamp with time zone,
	"source_endpoint" text,
	"run_id" uuid,
	"outcome" text,
	"error_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	CONSTRAINT "sync_ingestion_batch_items_batch_incident_unique" UNIQUE("batch_id","incident"),
	CONSTRAINT "sync_ingestion_batch_items_batch_position_unique" UNIQUE("batch_id","position"),
	CONSTRAINT "sync_ingestion_batch_items_incident_check" CHECK ("sync_ingestion_batch_items"."incident" ~ '^[A-Z0-9_-]{1,32}$'),
	CONSTRAINT "sync_ingestion_batch_items_status_check" CHECK ("sync_ingestion_batch_items"."status" IN ('queued','processing','succeeded','not_found','failed','expired')),
	CONSTRAINT "sync_ingestion_batch_items_attempts_check" CHECK ("sync_ingestion_batch_items"."attempts" >= 0),
	CONSTRAINT "sync_ingestion_batch_items_lease_check" CHECK (("sync_ingestion_batch_items"."status"='processing' AND "sync_ingestion_batch_items"."lease_worker_id" IS NOT NULL AND "sync_ingestion_batch_items"."lease_until" IS NOT NULL) OR ("sync_ingestion_batch_items"."status"<>'processing' AND "sync_ingestion_batch_items"."lease_worker_id" IS NULL AND "sync_ingestion_batch_items"."lease_until" IS NULL)),
	CONSTRAINT "sync_ingestion_batch_items_outcome_check" CHECK ("sync_ingestion_batch_items"."outcome" IS NULL OR "sync_ingestion_batch_items"."outcome" IN ('inserted','updated','unchanged')),
	CONSTRAINT "sync_ingestion_batch_items_endpoint_check" CHECK ("sync_ingestion_batch_items"."source_endpoint" IS NULL OR "sync_ingestion_batch_items"."source_endpoint" IN ('nossa','nossa_closed'))
);
--> statement-breakpoint
CREATE TABLE "sync_ingestion_batches" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"created_by" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"request_hash" "bytea" NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"total_items" integer NOT NULL,
	"completed_items" integer DEFAULT 0 NOT NULL,
	"succeeded_items" integer DEFAULT 0 NOT NULL,
	"not_found_items" integer DEFAULT 0 NOT NULL,
	"failed_items" integer DEFAULT 0 NOT NULL,
	"expired_items" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"items_purged_at" timestamp with time zone,
	CONSTRAINT "sync_ingestion_batches_creator_request_unique" UNIQUE("created_by","request_id"),
	CONSTRAINT "sync_ingestion_batches_hash_length_check" CHECK (octet_length("sync_ingestion_batches"."request_hash")=32),
	CONSTRAINT "sync_ingestion_batches_status_check" CHECK ("sync_ingestion_batches"."status" IN ('queued','processing','succeeded','partial','failed','expired')),
	CONSTRAINT "sync_ingestion_batches_total_check" CHECK ("sync_ingestion_batches"."total_items" BETWEEN 1 AND 200),
	CONSTRAINT "sync_ingestion_batches_counters_check" CHECK ("sync_ingestion_batches"."completed_items" BETWEEN 0 AND "sync_ingestion_batches"."total_items" AND "sync_ingestion_batches"."succeeded_items" >= 0 AND "sync_ingestion_batches"."not_found_items" >= 0 AND "sync_ingestion_batches"."failed_items" >= 0 AND "sync_ingestion_batches"."expired_items" >= 0 AND "sync_ingestion_batches"."completed_items"="sync_ingestion_batches"."succeeded_items"+"sync_ingestion_batches"."not_found_items"+"sync_ingestion_batches"."failed_items"+"sync_ingestion_batches"."expired_items"),
	CONSTRAINT "sync_ingestion_batches_terminal_check" CHECK (("sync_ingestion_batches"."status" IN ('queued','processing') AND "sync_ingestion_batches"."finished_at" IS NULL) OR ("sync_ingestion_batches"."status" IN ('succeeded','partial','failed','expired') AND "sync_ingestion_batches"."finished_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "sync_ingestion_batch_items" ADD CONSTRAINT "sync_ingestion_batch_items_batch_id_sync_ingestion_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."sync_ingestion_batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_ingestion_batch_items" ADD CONSTRAINT "sync_ingestion_batch_items_run_id_sync_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."sync_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_ingestion_batches" ADD CONSTRAINT "sync_ingestion_batches_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sync_ingestion_batch_items_queue" ON "sync_ingestion_batch_items" USING btree ("created_at","position") WHERE "sync_ingestion_batch_items"."status"='queued';--> statement-breakpoint
CREATE INDEX "sync_ingestion_batch_items_expired_lease" ON "sync_ingestion_batch_items" USING btree ("lease_until") WHERE "sync_ingestion_batch_items"."status"='processing';--> statement-breakpoint
CREATE INDEX "sync_ingestion_batch_items_batch_status" ON "sync_ingestion_batch_items" USING btree ("batch_id","status");--> statement-breakpoint
CREATE INDEX "sync_ingestion_batches_creator_created" ON "sync_ingestion_batches" USING btree ("created_by","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "sync_ingestion_batches_expiry" ON "sync_ingestion_batches" USING btree ("expires_at") WHERE "sync_ingestion_batches"."items_purged_at" IS NULL;
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='dompis_api') THEN
		GRANT SELECT, INSERT ON TABLE public.sync_ingestion_batches TO dompis_api;
		GRANT SELECT, INSERT ON TABLE public.sync_ingestion_batch_items TO dompis_api;
	END IF;
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='dompis_worker') THEN
		GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.sync_ingestion_batches TO dompis_worker;
		GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.sync_ingestion_batch_items TO dompis_worker;
	END IF;
END $$;
