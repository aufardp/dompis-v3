\set ON_ERROR_STOP on

BEGIN READ ONLY;
SET LOCAL statement_timeout = '3s';

SELECT current_database() AS database_name,
       current_setting('server_version') AS server_version,
       inet_server_addr() IS NULL AS unix_socket,
       to_regclass('public.source_vlookup') IS NOT NULL AS has_source_vlookup,
       EXISTS (
           SELECT 1 FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = 'areas'
             AND column_name = 'is_scope_grantable'
       ) AS has_area_grantability;

WITH expected_roles(role_name) AS (
    VALUES ('root'), ('dompis_api'), ('dompis_worker'), ('dompis_archive_writer'),
           ('dompis_backup_operator')
),
protected_archive AS (
    SELECT to_regclass('public.ticket_legacy_archive') AS relation_id
)
SELECT expected_roles.role_name,
       role_catalog.oid IS NOT NULL AS role_exists,
       role_catalog.rolcanlogin AS can_login,
       role_catalog.rolsuper AS is_superuser,
       role_catalog.rolcreaterole AS can_create_role,
       role_catalog.rolbypassrls AS bypasses_row_security,
       CASE WHEN role_catalog.oid IS NOT NULL AND protected_archive.relation_id IS NOT NULL
            THEN has_column_privilege(
                role_catalog.oid, protected_archive.relation_id, 'legacy_payload', 'SELECT'
            )
       END AS can_read_archive_payload,
       CASE WHEN role_catalog.oid IS NOT NULL AND protected_archive.relation_id IS NOT NULL
            THEN has_column_privilege(
                role_catalog.oid, protected_archive.relation_id, 'legacy_payload', 'INSERT'
            )
       END AS can_insert_archive_payload
FROM expected_roles
CROSS JOIN protected_archive
LEFT JOIN pg_roles AS role_catalog ON role_catalog.rolname = expected_roles.role_name
ORDER BY expected_roles.role_name;

ROLLBACK;
