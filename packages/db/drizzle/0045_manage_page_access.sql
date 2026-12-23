CREATE FUNCTION public.set_pengawalan_role_access(
    actor_id uuid, target_role_id uuid, expected_enabled boolean, desired_enabled boolean, request_id text
) RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
    target_code text;
    read_permission_id uuid;
    was_enabled boolean;
BEGIN
    IF expected_enabled IS NULL OR desired_enabled IS NULL OR NOT EXISTS (
        SELECT 1
        FROM public.users u
        JOIN public.roles r ON r.id = u.role_id
        JOIN public.role_permissions rp ON rp.role_id = r.id
        JOIN public.permissions p ON p.id = rp.permission_id
        WHERE u.id = actor_id AND u.active AND u.global_scope AND NOT u.must_change_password
            AND r.active AND r.code = 'superadmin' AND p.code = 'users.manage'
    ) THEN
        RETURN 'forbidden';
    END IF;

    SELECT r.code INTO target_code
    FROM public.roles r WHERE r.id = target_role_id AND r.active FOR UPDATE;
    IF NOT FOUND THEN RETURN 'role_not_found'; END IF;
    IF target_code = 'superadmin' THEN RETURN 'protected_role'; END IF;

    SELECT p.id INTO read_permission_id FROM public.permissions p WHERE p.code = 'pengawalan.read';
    IF NOT FOUND THEN RETURN 'unavailable'; END IF;

    SELECT EXISTS (
        SELECT 1 FROM public.role_permissions rp
        WHERE rp.role_id = target_role_id AND rp.permission_id = read_permission_id
    ) INTO was_enabled;

    IF was_enabled <> expected_enabled THEN RETURN 'access_changed'; END IF;
    IF was_enabled = desired_enabled THEN RETURN 'unchanged'; END IF;

    IF desired_enabled THEN
        INSERT INTO public.role_permissions (role_id, permission_id)
        VALUES (target_role_id, read_permission_id);
    ELSE
        DELETE FROM public.role_permissions rp
        WHERE rp.role_id = target_role_id AND rp.permission_id = read_permission_id;
    END IF;

    INSERT INTO public.audit_events (actor_id, action, target_id, request_id, metadata)
    VALUES (actor_id, 'role.page_access_changed', target_role_id, request_id,
        jsonb_build_object('page', 'pengawalan', 'enabled', desired_enabled, 'previousEnabled', was_enabled));
    RETURN 'updated';
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.set_pengawalan_role_access(uuid, uuid, boolean, boolean, text) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'dompis_api') THEN
        GRANT EXECUTE ON FUNCTION public.set_pengawalan_role_access(uuid, uuid, boolean, boolean, text) TO dompis_api;
    END IF;
END;
$$;
