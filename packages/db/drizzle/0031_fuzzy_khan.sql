CREATE TABLE "sync_alert_settings" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"singleton" boolean DEFAULT true NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"telegram_chat_id" text,
	"open_stale_minutes" integer DEFAULT 10 NOT NULL,
	"closed_stale_minutes" integer DEFAULT 15 NOT NULL,
	"worker_stale_seconds" integer DEFAULT 90 NOT NULL,
	"repeat_minutes" integer DEFAULT 30 NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sync_alert_settings_singleton_unique" UNIQUE("singleton"),
	CONSTRAINT "sync_alert_settings_singleton_check" CHECK ("sync_alert_settings"."singleton"),
	CONSTRAINT "sync_alert_settings_open_stale_check" CHECK ("sync_alert_settings"."open_stale_minutes" BETWEEN 4 AND 1440),
	CONSTRAINT "sync_alert_settings_closed_stale_check" CHECK ("sync_alert_settings"."closed_stale_minutes" BETWEEN 5 AND 1440),
	CONSTRAINT "sync_alert_settings_worker_stale_check" CHECK ("sync_alert_settings"."worker_stale_seconds" BETWEEN 45 AND 3600),
	CONSTRAINT "sync_alert_settings_repeat_check" CHECK ("sync_alert_settings"."repeat_minutes" BETWEEN 5 AND 1440),
	CONSTRAINT "sync_alert_settings_chat_check" CHECK ("sync_alert_settings"."telegram_chat_id" IS NULL OR length(btrim("sync_alert_settings"."telegram_chat_id")) BETWEEN 1 AND 128)
);
--> statement-breakpoint
CREATE TABLE "sync_alert_states" (
	"alert_key" text PRIMARY KEY NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	"first_detected_at" timestamp with time zone,
	"last_notified_at" timestamp with time zone,
	"last_attempt_at" timestamp with time zone,
	"last_delivery_error_code" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sync_alert_states_key_check" CHECK ("sync_alert_states"."alert_key" IN ('worker_missing','auth_paused','open_stale','closed_stale'))
);
--> statement-breakpoint
ALTER TABLE "sync_alert_settings" ADD CONSTRAINT "sync_alert_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
INSERT INTO "sync_alert_settings" ("singleton", "enabled") VALUES (true, false)
ON CONFLICT ("singleton") DO NOTHING;
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dompis_api') THEN
		GRANT SELECT, INSERT, UPDATE ON TABLE public.sync_alert_settings TO dompis_api;
		GRANT SELECT, INSERT, UPDATE ON TABLE public.sync_alert_states TO dompis_api;
		GRANT SELECT (gate_key, auth_paused, consecutive_failures, circuit_until, next_allowed_at, updated_at)
			ON TABLE public.sync_request_gate TO dompis_api;
		GRANT UPDATE (auth_paused, consecutive_failures, circuit_until, next_allowed_at, updated_at)
			ON TABLE public.sync_request_gate TO dompis_api;
	END IF;
END $$;
