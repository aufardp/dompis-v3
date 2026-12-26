CREATE TABLE "gamas_bucket_backfill_journal" (
	"run_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"previous_bucket" text NOT NULL,
	"previous_rule_version" text NOT NULL,
	"applied_version" bigint NOT NULL,
	"applied_rule_version" text NOT NULL,
	"restored_at" timestamp with time zone,
	CONSTRAINT "gamas_bucket_backfill_journal_run_id_ticket_id_pk" PRIMARY KEY("run_id","ticket_id")
);
--> statement-breakpoint
CREATE TABLE "gamas_bucket_backfill_runs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"high_water_id" uuid NOT NULL,
	"cursor" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"rollback_started_at" timestamp with time zone,
	"rollback_cursor" uuid
);
--> statement-breakpoint
ALTER TABLE "gamas_bucket_backfill_journal" ADD CONSTRAINT "gamas_bucket_backfill_journal_run_id_gamas_bucket_backfill_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."gamas_bucket_backfill_runs"("id") ON DELETE no action ON UPDATE no action;
