DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='dompis_worker') THEN
		-- Authorization preflight joins permissions by id while selecting only the permission code.
		GRANT SELECT (id) ON TABLE public.permissions TO dompis_worker;
	END IF;
END $$;
