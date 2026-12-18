DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dompis_api') THEN
		GRANT UPDATE (name, updated_at) ON TABLE public.areas TO dompis_api;
		GRANT UPDATE (name, updated_at) ON TABLE public.regions TO dompis_api;
		GRANT UPDATE (name, updated_at) ON TABLE public.branches TO dompis_api;
		GRANT UPDATE (name, updated_at) ON TABLE public.service_areas TO dompis_api;
		GRANT UPDATE (name, updated_at) ON TABLE public.workzones TO dompis_api;
	END IF;
END $$;
