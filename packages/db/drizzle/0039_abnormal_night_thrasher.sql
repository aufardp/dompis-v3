ALTER TABLE "tickets" ADD COLUMN "display_details" jsonb;
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dompis_api') THEN
		GRANT SELECT (display_details) ON TABLE public.tickets TO dompis_api;
	END IF;
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dompis_worker') THEN
		GRANT SELECT (display_details) ON TABLE public.tickets TO dompis_worker;
		GRANT INSERT (display_details) ON TABLE public.tickets TO dompis_worker;
		GRANT UPDATE (display_details) ON TABLE public.tickets TO dompis_worker;
	END IF;
END $$;
