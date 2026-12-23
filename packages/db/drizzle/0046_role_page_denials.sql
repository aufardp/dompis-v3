CREATE TABLE public.role_page_denials (
    role_id uuid NOT NULL CONSTRAINT role_page_denials_role_id_roles_id_fk REFERENCES public.roles(id),
    page text NOT NULL,
    CONSTRAINT role_page_denials_pkey PRIMARY KEY (role_id, page),
    CONSTRAINT role_page_denials_known_page CHECK (page IN (
        'ticket-management', 'monitoring-gamas', 'semesta', 'rekap-workorder', 'detail-wo-hi',
        'mttr-b2c', 'mttr-cnop', 'users', 'organization', 'organization-move',
        'pengawalan-admin', 'audit', 'sync', 'incident'
    ))
);
--> statement-breakpoint
CREATE FUNCTION public.set_role_page_access(
    actor_id uuid, target_role_id uuid, target_page text, expected_enabled boolean, desired_enabled boolean, request_id text
) RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
    target_code text;
    required_permissions text[];
    permitted boolean;
    was_enabled boolean;
BEGIN
    IF target_page = 'pengawalan' THEN
        RETURN public.set_pengawalan_role_access(actor_id, target_role_id, expected_enabled, desired_enabled, request_id);
    END IF;

    required_permissions := CASE target_page
        WHEN 'users' THEN ARRAY['users.manage', 'users.read']
        WHEN 'organization' THEN ARRAY['organization.manage', 'organization.read']
        WHEN 'organization-move' THEN ARRAY['organization.manage', 'organization.read']
        WHEN 'pengawalan-admin' THEN ARRAY['pengawalan.manage']
        WHEN 'audit' THEN ARRAY['audit.read']
        WHEN 'sync' THEN ARRAY['sync.manage']
        WHEN 'incident' THEN ARRAY['sync.manage']
        WHEN 'mttr-b2c' THEN ARRAY['pengawalan.read', 'tickets.read']
        WHEN 'mttr-cnop' THEN ARRAY['pengawalan.read', 'tickets.read']
        ELSE CASE WHEN target_page IN ('ticket-management','monitoring-gamas','semesta','rekap-workorder','detail-wo-hi')
            THEN ARRAY['tickets.read'] END
    END;
    IF required_permissions IS NULL THEN RETURN 'page_not_found'; END IF;

    IF expected_enabled IS NULL OR desired_enabled IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.users u
        JOIN public.roles r ON r.id = u.role_id
        JOIN public.role_permissions rp ON rp.role_id = r.id
        JOIN public.permissions p ON p.id = rp.permission_id
        WHERE u.id = actor_id AND u.active AND u.global_scope AND NOT u.must_change_password
            AND r.active AND r.code = 'superadmin' AND p.code = 'users.manage'
    ) THEN RETURN 'forbidden'; END IF;

    SELECT r.code INTO target_code FROM public.roles r WHERE r.id = target_role_id AND r.active FOR UPDATE;
    IF NOT FOUND THEN RETURN 'role_not_found'; END IF;
    IF target_code = 'superadmin' THEN RETURN 'protected_role'; END IF;

    SELECT required_permissions <@ COALESCE(array_agg(p.code), ARRAY[]::text[]) INTO permitted
    FROM public.role_permissions rp JOIN public.permissions p ON p.id = rp.permission_id
    WHERE rp.role_id = target_role_id;
    IF NOT permitted THEN RETURN 'base_permission_required'; END IF;

    SELECT NOT EXISTS (SELECT 1 FROM public.role_page_denials d
        WHERE d.role_id = target_role_id AND d.page = target_page) INTO was_enabled;
    IF was_enabled <> expected_enabled THEN RETURN 'access_changed'; END IF;
    IF was_enabled = desired_enabled THEN RETURN 'unchanged'; END IF;

    IF desired_enabled THEN
        DELETE FROM public.role_page_denials d WHERE d.role_id = target_role_id AND d.page = target_page;
    ELSE
        INSERT INTO public.role_page_denials (role_id, page) VALUES (target_role_id, target_page);
    END IF;

    INSERT INTO public.audit_events (actor_id, action, target_id, request_id, metadata)
    VALUES (actor_id, 'role.page_access_changed', target_role_id, request_id,
        jsonb_build_object('page', target_page, 'enabled', desired_enabled, 'previousEnabled', was_enabled));
    RETURN 'updated';
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.set_role_page_access(uuid, uuid, text, boolean, boolean, text) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'dompis_api') THEN
        GRANT SELECT ON TABLE public.role_page_denials TO dompis_api;
        GRANT EXECUTE ON FUNCTION public.set_role_page_access(uuid, uuid, text, boolean, boolean, text) TO dompis_api;
        REVOKE EXECUTE ON FUNCTION public.set_pengawalan_role_access(uuid, uuid, boolean, boolean, text) FROM dompis_api;
    END IF;
END;
$$;
