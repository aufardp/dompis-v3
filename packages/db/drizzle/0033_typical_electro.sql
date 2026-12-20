ALTER TABLE "sync_alert_states" DROP CONSTRAINT "sync_alert_states_key_check";--> statement-breakpoint
ALTER TABLE "sync_alert_states" ADD CONSTRAINT "sync_alert_states_key_check" CHECK ("sync_alert_states"."alert_key" IN ('worker_missing','auth_paused','open_stale','closed_stale','reconciliation_stale'));
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dompis_api') THEN
		GRANT SELECT (lease_until) ON public.sync_request_gate TO dompis_api;
	END IF;
END $$;
