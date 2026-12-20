CREATE TABLE "nossa_reconciliation" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"singleton" boolean DEFAULT true NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"seed_after" uuid,
	"seed_complete" boolean DEFAULT false NOT NULL,
	"gap_checked_at" timestamp with time zone,
	CONSTRAINT "nossa_reconciliation_singleton_unique" UNIQUE("singleton"),
	CONSTRAINT "nossa_reconciliation_singleton_check" CHECK ("nossa_reconciliation"."singleton")
);
--> statement-breakpoint
CREATE TABLE "nossa_recovery_windows" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"stream" text NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"cursor_at" timestamp with time zone NOT NULL,
	"width_seconds" integer DEFAULT 3600 NOT NULL,
	"retry_at" timestamp with time zone,
	"unresolved" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "nossa_recovery_window_stream_check" CHECK ("nossa_recovery_windows"."stream" IN ('open','closed'))
);
--> statement-breakpoint
CREATE TABLE "nossa_ticket_watch" (
	"ticket_id" uuid PRIMARY KEY NOT NULL,
	"due_at" timestamp with time zone DEFAULT now() NOT NULL,
	"verified_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	"failures" integer DEFAULT 0 NOT NULL,
	"reason" text,
	"lease_token" uuid,
	"lease_until" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "nossa_ticket_watch" ADD CONSTRAINT "nossa_ticket_watch_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "nossa_recovery_window_stream_end_idx" ON "nossa_recovery_windows" USING btree ("stream","end_at");--> statement-breakpoint
CREATE INDEX "nossa_ticket_watch_due_idx" ON "nossa_ticket_watch" USING btree ("due_at","ticket_id");
--> statement-breakpoint
INSERT INTO public.nossa_reconciliation (singleton) VALUES (true);
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dompis_worker') THEN
		GRANT SELECT, UPDATE (seed_after, seed_complete, gap_checked_at) ON public.nossa_reconciliation TO dompis_worker;
		GRANT SELECT, INSERT, UPDATE, DELETE ON public.nossa_ticket_watch TO dompis_worker;
		GRANT SELECT, INSERT, UPDATE ON public.nossa_recovery_windows TO dompis_worker;
	END IF;
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dompis_api') THEN
		GRANT SELECT, UPDATE (enabled) ON public.nossa_reconciliation TO dompis_api;
		GRANT SELECT (due_at, verified_at, reason, lease_until) ON public.nossa_ticket_watch TO dompis_api;
		GRANT SELECT ON public.nossa_recovery_windows TO dompis_api;
	END IF;
END $$;
