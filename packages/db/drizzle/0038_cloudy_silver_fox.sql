ALTER TABLE "tickets" ADD COLUMN "assign_to" text;
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dompis_api') THEN
		GRANT SELECT (assign_to) ON TABLE public.tickets TO dompis_api;
		GRANT SELECT (username, display_name) ON TABLE public.users TO dompis_api;
	END IF;
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dompis_worker') THEN
		GRANT SELECT (assign_to) ON TABLE public.tickets TO dompis_worker;
		GRANT INSERT (assign_to) ON TABLE public.tickets TO dompis_worker;
		GRANT UPDATE (assign_to) ON TABLE public.tickets TO dompis_worker;
	END IF;
END $$;
