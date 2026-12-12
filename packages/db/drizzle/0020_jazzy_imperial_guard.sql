CREATE TABLE "semesta_export_jobs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"created_by" uuid NOT NULL,
	"scope_version" integer NOT NULL,
	"filters" jsonb NOT NULL,
	"format" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"rows_written" bigint DEFAULT 0 NOT NULL,
	"file_size" bigint,
	"artifact_key" text,
	"failure_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "semesta_export_jobs_scope_version_check" CHECK ("semesta_export_jobs"."scope_version" >= 1),
	CONSTRAINT "semesta_export_jobs_format_check" CHECK ("semesta_export_jobs"."format" IN ('csv_zip','xlsx')),
	CONSTRAINT "semesta_export_jobs_status_check" CHECK ("semesta_export_jobs"."status" IN ('queued','running','succeeded','failed','expired')),
	CONSTRAINT "semesta_export_jobs_rows_check" CHECK ("semesta_export_jobs"."rows_written" >= 0),
	CONSTRAINT "semesta_export_jobs_file_size_check" CHECK ("semesta_export_jobs"."file_size" IS NULL OR "semesta_export_jobs"."file_size" >= 0),
	CONSTRAINT "semesta_export_jobs_terminal_check" CHECK (("semesta_export_jobs"."status" IN ('queued','running') AND "semesta_export_jobs"."finished_at" IS NULL) OR ("semesta_export_jobs"."status" IN ('succeeded','failed','expired') AND "semesta_export_jobs"."finished_at" IS NOT NULL)),
	CONSTRAINT "semesta_export_jobs_artifact_check" CHECK (("semesta_export_jobs"."status"='succeeded' AND "semesta_export_jobs"."artifact_key" IS NOT NULL AND "semesta_export_jobs"."file_size" IS NOT NULL) OR ("semesta_export_jobs"."status"<>'succeeded' AND "semesta_export_jobs"."artifact_key" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "semesta_export_jobs" ADD CONSTRAINT "semesta_export_jobs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "semesta_export_jobs_queue" ON "semesta_export_jobs" USING btree ("created_at") WHERE "semesta_export_jobs"."status"='queued';--> statement-breakpoint
CREATE INDEX "semesta_export_jobs_creator_created" ON "semesta_export_jobs" USING btree ("created_by","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "semesta_export_jobs_expiry" ON "semesta_export_jobs" USING btree ("expires_at") WHERE "semesta_export_jobs"."status" IN ('queued','running','succeeded','failed');
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='dompis_api') THEN
		GRANT SELECT, INSERT ON TABLE public.semesta_export_jobs TO dompis_api;
	END IF;
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='dompis_worker') THEN
		GRANT SELECT, UPDATE ON TABLE public.semesta_export_jobs TO dompis_worker;
	END IF;
END $$;
