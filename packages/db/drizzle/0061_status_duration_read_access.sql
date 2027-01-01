-- Custom SQL migration file, put your code below! --
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dompis_api') THEN
		GRANT SELECT (id, ticket_id, ticket_version, from_status, to_status, from_lifecycle, to_lifecycle, effective_at, observed_at)
		ON public.ticket_status_events TO dompis_api;
	END IF;
END $$;
