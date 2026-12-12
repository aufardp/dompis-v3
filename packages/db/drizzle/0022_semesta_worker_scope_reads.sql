DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='dompis_worker') THEN
		-- Background exports revalidate identity and ticket scope without reading user profile or credential fields.
		GRANT SELECT (id, role_id, global_scope, scope_version, active) ON TABLE public.users TO dompis_worker;
		GRANT SELECT (id, active) ON TABLE public.roles TO dompis_worker;
		GRANT SELECT (role_id, permission_id) ON TABLE public.role_permissions TO dompis_worker;
		GRANT SELECT (code) ON TABLE public.permissions TO dompis_worker;
		GRANT SELECT (user_id, area_id, region_id, branch_id, service_area_id, workzone_id) ON TABLE public.user_scopes TO dompis_worker;
		GRANT SELECT (id, service_area_id, active, code, name) ON TABLE public.workzones TO dompis_worker;
		GRANT SELECT (id, branch_id, active, name) ON TABLE public.service_areas TO dompis_worker;
		GRANT SELECT (id, region_id, active, name) ON TABLE public.branches TO dompis_worker;
		GRANT SELECT (id, area_id, active) ON TABLE public.regions TO dompis_worker;
		GRANT SELECT (id, active, is_scope_grantable) ON TABLE public.areas TO dompis_worker;
	END IF;
END $$;
