\set ON_ERROR_STOP on

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';

DO $guard$
BEGIN
    IF current_database() <> 'dompis_v3'
       OR inet_server_addr() IS NOT NULL
       OR current_setting('server_version_num')::int / 10000 <> 18
       OR to_regclass('public.source_vlookup') IS NULL
       OR NOT EXISTS (
           SELECT 1 FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = 'areas'
             AND column_name = 'is_scope_grantable'
       )
    THEN RAISE EXCEPTION 'dompis_local_role_target_rejected';
    END IF;
END
$guard$;

-- Create missing roles; fail closed if an existing role has unsafe attributes.
DO $roles$
DECLARE
    target_role text;
    role_state record;
BEGIN
    FOREACH target_role IN ARRAY ARRAY[
        'dompis_api', 'dompis_worker', 'dompis_archive_writer', 'dompis_backup_operator'
    ] LOOP
        SELECT rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolreplication,
               rolbypassrls, rolinherit
        INTO role_state
        FROM pg_roles
        WHERE rolname = target_role;

        IF FOUND THEN
            IF (target_role = 'dompis_api' AND NOT role_state.rolcanlogin) OR
               (target_role IN ('dompis_archive_writer', 'dompis_backup_operator') AND role_state.rolcanlogin) OR
               role_state.rolsuper OR role_state.rolcreatedb OR
               role_state.rolcreaterole OR role_state.rolreplication OR role_state.rolbypassrls OR
               role_state.rolinherit THEN
                RAISE EXCEPTION 'dompis_local_role_state_rejected';
            END IF;
        ELSE
            EXECUTE format('CREATE ROLE %I NOLOGIN NOINHERIT', target_role);
        END IF;
    END LOOP;

    IF EXISTS (
        SELECT 1
        FROM pg_auth_members m
        JOIN pg_roles parent_role ON parent_role.oid = m.roleid
        JOIN pg_roles worker_role ON worker_role.oid = m.member
        WHERE worker_role.rolname = 'dompis_worker'
    ) THEN
        RAISE EXCEPTION 'dompis_local_worker_membership_rejected';
    END IF;
END
$roles$;

GRANT CONNECT ON DATABASE dompis_v3 TO dompis_api, dompis_worker, dompis_archive_writer, dompis_backup_operator;
GRANT USAGE ON SCHEMA public TO dompis_api, dompis_worker, dompis_archive_writer, dompis_backup_operator;

-- The sync writer reads canonical rows to merge sparse observations and writes current facts atomically.
-- The worker never receives access to ticket_legacy_archive or user/session administration tables.
INSERT INTO public.sync_checkpoints(stream) VALUES ('nossa_incident_review'), ('nossa_week_review')
ON CONFLICT (stream) DO NOTHING;
CREATE OR REPLACE VIEW public.nossa_review_positions AS
SELECT stream, state FROM public.sync_checkpoints
WHERE stream IN ('nossa_incident_review','nossa_week_review') WITH LOCAL CHECK OPTION;
GRANT SELECT, UPDATE (state) ON public.nossa_review_positions TO dompis_worker;

GRANT SELECT ON source_vlookup, tickets, sync_runs, sync_revision TO dompis_worker;
GRANT SELECT (source_payload) ON tickets TO dompis_worker;
GRANT INSERT, UPDATE ON tickets, sync_runs, sync_revision TO dompis_worker;
GRANT INSERT ON ticket_status_events, sync_quarantine TO dompis_worker;
-- ON CONFLICT + RETURNING needs only these technical columns; incident and payload remain unreadable.
GRANT SELECT (id, run_id, fingerprint, reason) ON sync_quarantine TO dompis_worker;
-- Admission reads the administrator control row without locking it for write.
GRANT SELECT ON sync_control TO dompis_worker;
-- The worker may inspect and mutate shared admission state, but cannot seed or delete gate rows.
GRANT SELECT ON sync_request_gate TO dompis_worker;
GRANT UPDATE (next_allowed_at, lease_token, lease_until, auth_paused, consecutive_failures,
    circuit_until, updated_at) ON sync_request_gate TO dompis_worker;
GRANT SELECT, INSERT, UPDATE, DELETE ON sync_ingestion_batches, sync_ingestion_batch_items TO dompis_worker;
GRANT SELECT, UPDATE ON semesta_export_jobs TO dompis_worker;
GRANT SELECT (id, role_id, global_scope, scope_version, active) ON users TO dompis_worker;
GRANT SELECT (id, active) ON roles TO dompis_worker;
GRANT SELECT (role_id, permission_id) ON role_permissions TO dompis_worker;
GRANT SELECT (id, code) ON permissions TO dompis_worker;
GRANT SELECT (user_id, area_id, region_id, branch_id, service_area_id, workzone_id) ON user_scopes TO dompis_worker;
GRANT SELECT (id, service_area_id, active, code, name) ON workzones TO dompis_worker;
GRANT SELECT (id, branch_id, active, name) ON service_areas TO dompis_worker;
GRANT SELECT (id, region_id, active, name) ON branches TO dompis_worker;
GRANT SELECT (id, area_id, active) ON regions TO dompis_worker;
GRANT SELECT (id, active, is_scope_grantable) ON areas TO dompis_worker;

GRANT SELECT ON roles, permissions, role_permissions, users, user_scopes, sessions,
    areas, regions, branches, service_areas, workzones, audit_events TO dompis_api;
-- SSE sends only compact revision invalidations; the API does not need ticket rows here.
GRANT SELECT (singleton, revision) ON sync_revision TO dompis_api;
GRANT SELECT (id, ticket_id, ticket_version, from_status, to_status, from_lifecycle, to_lifecycle, effective_at, observed_at)
    ON ticket_status_events TO dompis_api;
GRANT UPDATE (revision, updated_at) ON sync_revision TO dompis_api;
-- Keep the retained NOSSA source snapshot unreadable to the API database role.
REVOKE SELECT ON tickets FROM dompis_api;
GRANT SELECT (id, incident, workzone_id, source_workzone, source_witel, source_region,
    status, lifecycle, data_origin, migrated_at, first_source_seen_at, source_endpoint,
    reported_at, status_at, booking_at, resolved_at, closed_at, source_updated_at,
    source_ticket, channel, source_segment, service_id, classification_id, classification_flag,
    classification_path, customer_segment, customer_type, service_type, service_no,
    jenis_tiket_1, jenis_tiket_2, operational_bucket, kpi_seg, guarantee_status, gamas_incident,
    owner_group, summary, source_district, source_tif_region, technology, realm, is_obsolete,
    last_work_log_at, last_updated_work_log, source_inserted_at, ttr_customer_raw, ttr_end_to_end_raw, ttr_pending_raw,
    ttr_slg_raw, actual_solution, c_description_serviceid, solution_code, solution_segment,
    symptom, pending_reason, sqm_update_reason, flagging_manja, flagging_datin, needs_validation,
    validation_reason, sla_seconds, ttr_deadline_at, ttr_comply_status, rule_version,
    quality_flags, source_hash, version, created_at, updated_at) ON tickets TO dompis_api;
GRANT UPDATE (sqm_update_reason, operational_bucket, version, updated_at) ON tickets TO dompis_api;
GRANT SELECT ON ticket_workzone_rollups, ticket_workzone_rollup_state TO dompis_api;
-- Ticket readers may see run status and pending counts, but not incident or payload columns.
GRANT SELECT (id, stream, status, started_at, finished_at, rejected) ON sync_runs TO dompis_api;
GRANT SELECT (run_id, resolved_at) ON sync_quarantine TO dompis_api;
GRANT INSERT, UPDATE ON users, sessions TO dompis_api;
GRANT INSERT, DELETE ON user_scopes TO dompis_api;
GRANT INSERT ON areas, regions, branches, service_areas, workzones, audit_events TO dompis_api;
GRANT UPDATE (active, name, updated_at) ON areas, regions, branches, service_areas, workzones TO dompis_api;
GRANT DELETE ON areas, regions, branches, service_areas, workzones TO dompis_api;
GRANT SELECT, INSERT ON sync_ingestion_batches, sync_ingestion_batch_items TO dompis_api;
GRANT SELECT, INSERT ON semesta_export_jobs TO dompis_api;
GRANT UPDATE (area_id, updated_at) ON regions TO dompis_api;
GRANT UPDATE (region_id, updated_at) ON branches TO dompis_api;
GRANT UPDATE (branch_id, updated_at) ON service_areas TO dompis_api;
GRANT UPDATE (service_area_id, updated_at) ON workzones TO dompis_api;

GRANT INSERT (incident, status, lifecycle, reported_at, resolved_at, closed_at,
    source_workzone, workzone_id, quality_flags, data_origin, migrated_at,
    operational_bucket, kpi_seg, rule_version),
    SELECT (id, incident) ON tickets TO dompis_archive_writer;
GRANT INSERT (legacy_ticket_id, ticket_id, run_id, legacy_payload, disposition, reason_code, row_hash),
    SELECT (legacy_ticket_id, ticket_id, row_hash)
    ON ticket_legacy_archive TO dompis_archive_writer;
GRANT SELECT (id, stream) ON sync_runs TO dompis_archive_writer;
GRANT SELECT ON ticket_legacy_archive TO dompis_backup_operator;

COMMIT;

GRANT SELECT, UPDATE (seed_after, seed_complete, gap_checked_at) ON public.nossa_reconciliation TO dompis_worker;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nossa_ticket_watch TO dompis_worker;
GRANT SELECT, INSERT, UPDATE ON public.nossa_recovery_windows TO dompis_worker;
GRANT SELECT, UPDATE (enabled) ON public.nossa_reconciliation TO dompis_api;
GRANT SELECT (due_at, verified_at, reason, lease_until) ON public.nossa_ticket_watch TO dompis_api;
GRANT SELECT ON public.nossa_recovery_windows TO dompis_api;
GRANT SELECT, INSERT, UPDATE ON public.nossa_recovery_retries TO dompis_worker;
GRANT SELECT ON public.nossa_recovery_retries TO dompis_api;
GRANT UPDATE (state, attempts, retry_at, updated_at) ON public.nossa_recovery_retries TO dompis_api;
GRANT SELECT (lease_until) ON public.sync_request_gate TO dompis_api;

-- Monthly NOSSA historical review. The API reads progress without candidate identifiers.
GRANT SELECT ON public.nossa_historical_scans TO dompis_api;
GRANT INSERT (created_by, from_month, to_month, report_from, report_until, cutoff_at) ON public.nossa_historical_scans TO dompis_api;
GRANT UPDATE (status, lease_token, lease_until) ON public.nossa_historical_scans TO dompis_api;
GRANT SELECT (scan_id, result) ON public.nossa_historical_candidates TO dompis_api;
GRANT SELECT (scan_id, month, resource, state, pages, retry_at) ON public.nossa_historical_windows TO dompis_api;
GRANT INSERT (scan_id, month, resource, start_at, end_at) ON public.nossa_historical_windows TO dompis_api;
GRANT SELECT ON public.nossa_historical_scans TO dompis_worker;
GRANT UPDATE (status, seed_complete, seed_after_at, seed_after_id, next_request_at, last_request_at, lease_token, lease_until)
	ON public.nossa_historical_scans TO dompis_worker;
GRANT SELECT, INSERT ON public.nossa_historical_candidates TO dompis_worker;
GRANT UPDATE (result) ON public.nossa_historical_candidates TO dompis_worker;
GRANT SELECT, INSERT, UPDATE ON public.nossa_historical_windows TO dompis_worker;

-- Roles may be provisioned after the page access migration.
DO $$
BEGIN
    IF to_regprocedure('public.set_role_page_access(uuid,uuid,text,boolean,boolean,text)') IS NOT NULL THEN
        GRANT SELECT ON public.role_page_denials TO dompis_api;
        GRANT EXECUTE ON FUNCTION public.set_role_page_access(uuid, uuid, text, boolean, boolean, text) TO dompis_api;
        REVOKE EXECUTE ON FUNCTION public.set_pengawalan_role_access(uuid, uuid, boolean, boolean, text) FROM dompis_api;
    ELSIF to_regprocedure('public.set_pengawalan_role_access(uuid,uuid,boolean,boolean,text)') IS NOT NULL THEN
        GRANT EXECUTE ON FUNCTION public.set_pengawalan_role_access(uuid, uuid, boolean, boolean, text) TO dompis_api;
    END IF;
END;
$$;

-- Full Open Inventory Recovery can be migrated before creating the runtime roles.
DO $$
BEGIN
    IF to_regclass('public.nossa_full_open_recovery_jobs') IS NOT NULL THEN
        GRANT SELECT, UPDATE ON public.nossa_full_open_recovery_jobs TO dompis_worker;
        GRANT SELECT, INSERT, UPDATE ON public.nossa_full_open_recovery_windows TO dompis_worker;
        GRANT SELECT ON public.nossa_full_open_recovery_jobs TO dompis_api;
        GRANT SELECT (id,job_id,start_at,end_at,state,reason,retry_at,pages,page_offset,failures,depth)
            ON public.nossa_full_open_recovery_windows TO dompis_api;
        GRANT INSERT (request_id,created_by,from_date,to_date,start_at,end_at,cutoff_at,frontier_at,profile,mode)
            ON public.nossa_full_open_recovery_jobs TO dompis_api;
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'nossa_full_open_recovery_jobs' AND column_name = 'resource'
        ) THEN
            GRANT INSERT (resource) ON public.nossa_full_open_recovery_jobs TO dompis_api;
        END IF;
        GRANT UPDATE (status,revision,lease_token,lease_until,current_window_id,last_error,next_request_at,counters)
            ON public.nossa_full_open_recovery_jobs TO dompis_api;
        GRANT UPDATE (state,page_offset,failures,retry_at,reason,has_issues,history)
            ON public.nossa_full_open_recovery_windows TO dompis_api;
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema='public' AND table_name='nossa_full_open_recovery_windows' AND column_name='issue_samples'
        ) THEN
            GRANT SELECT (issue_samples), UPDATE (issue_samples) ON public.nossa_full_open_recovery_windows TO dompis_api;
        END IF;
    END IF;
END $$;

-- Allow explicit incident batch focus when provisioned after migration 0049.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema='public' AND table_name='sync_control' AND column_name='incident_focus_batch_id'
    ) THEN
        GRANT UPDATE (incident_focus_batch_id) ON public.sync_control TO dompis_api;
    END IF;
END $$;

DO $$
BEGIN
    IF to_regclass('public.nossa_incident_absence_evidence') IS NOT NULL THEN
        GRANT SELECT, INSERT ON public.nossa_incident_absence_evidence TO dompis_worker;
        GRANT UPDATE (closed_run_id) ON public.nossa_incident_absence_evidence TO dompis_worker;
        GRANT EXECUTE ON FUNCTION public.nossa_incident_batch_purge(uuid,uuid,text,text,text) TO dompis_api;
    END IF;
END $$;

-- Apply the same CSV privileges when roles are provisioned after migration 0054.
DO $$
BEGIN
    IF to_regclass('public.nossa_incident_csv_jobs') IS NOT NULL THEN
        GRANT SELECT, INSERT ON public.nossa_incident_csv_jobs, public.nossa_incident_csv_items, public.nossa_incident_csv_chunks TO dompis_api;
        GRANT UPDATE (status,uploaded_rows,unique_rows,next_chunk,revision,last_action_id,last_action,finished_at,retry_after_position)
            ON public.nossa_incident_csv_jobs TO dompis_api;
        GRANT SELECT (gate_key,auth_paused,circuit_until,next_allowed_at) ON public.sync_request_gate TO dompis_api;
        GRANT SELECT (singleton,polling_enabled,incident_focus_until) ON public.sync_control TO dompis_api;
        GRANT SELECT ON public.nossa_incident_csv_jobs, public.nossa_incident_csv_items TO dompis_worker;
        GRANT UPDATE (status,active_batch_id,retry_after_position,succeeded,not_found,failed,requests,started_at,finished_at)
            ON public.nossa_incident_csv_jobs TO dompis_worker;
        GRANT UPDATE (status,attempts,source_endpoint,outcome,error_code) ON public.nossa_incident_csv_items TO dompis_worker;
        GRANT SELECT (code) ON public.roles TO dompis_worker;
    END IF;
END $$;

DO $$
BEGIN
    IF to_regclass('public.cnop_exclusion_rule_revisions') IS NOT NULL THEN
        GRANT SELECT, INSERT (revision, rules, created_by) ON public.cnop_exclusion_rule_revisions TO dompis_api;
    END IF;
    IF to_regclass('public.nossa_cnop_ticket_facts') IS NOT NULL THEN
        GRANT SELECT ON public.nossa_cnop_ticket_facts TO dompis_api;
    END IF;
    IF to_regclass('public.iofn_target_revisions') IS NOT NULL AND to_regclass('public.iofn_targets') IS NOT NULL THEN
        GRANT SELECT, INSERT (revision, effective_month, created_by) ON public.iofn_target_revisions TO dompis_api;
        GRANT SELECT, INSERT (revision_id, pi, lower_bp, upper_bp) ON public.iofn_targets TO dompis_api;
    END IF;
    IF to_regclass('public.iofn_daily_snapshots') IS NOT NULL THEN
        GRANT SELECT ON public.iofn_daily_snapshots TO dompis_api;
        GRANT SELECT, INSERT ON public.iofn_daily_snapshots TO dompis_worker;
        GRANT UPDATE (day, captured_at, rule_revision, "values") ON public.iofn_daily_snapshots TO dompis_worker;
        GRANT SELECT ON public.iofn_target_revisions, public.iofn_targets,
            public.cnop_exclusion_rule_revisions, public.nossa_cnop_ticket_facts TO dompis_worker;
        GRANT SELECT (name) ON public.areas TO dompis_worker;
    END IF;
END $$;
