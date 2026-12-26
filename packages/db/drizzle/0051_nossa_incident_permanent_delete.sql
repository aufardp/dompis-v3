CREATE INDEX "nossa_historical_candidates_ticket" ON "nossa_historical_candidates" USING btree ("ticket_id");
--> statement-breakpoint
CREATE TABLE "nossa_incident_absence_evidence" (
	"item_id" uuid PRIMARY KEY NOT NULL,
	"ticket_id" uuid NOT NULL,
	"ticket_version" bigint NOT NULL,
	"checked_from" timestamp with time zone NOT NULL,
	"open_run_id" uuid NOT NULL,
	"closed_run_id" uuid
);
--> statement-breakpoint
ALTER TABLE "nossa_incident_absence_evidence" ADD CONSTRAINT "nossa_incident_absence_evidence_item_id_sync_ingestion_batch_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."sync_ingestion_batch_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nossa_incident_absence_evidence" ADD CONSTRAINT "nossa_incident_absence_evidence_open_run_id_sync_runs_id_fk" FOREIGN KEY ("open_run_id") REFERENCES "public"."sync_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nossa_incident_absence_evidence" ADD CONSTRAINT "nossa_incident_absence_evidence_closed_run_id_sync_runs_id_fk" FOREIGN KEY ("closed_run_id") REFERENCES "public"."sync_runs"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE FUNCTION public.nossa_incident_batch_purge(
	actor_id uuid, batch_request_id uuid, expected_digest text, confirmation text, audit_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog
AS $$
DECLARE
	batch_uuid uuid;
	snapshot jsonb;
	fingerprint text;
	ticket_ids uuid[];
	affected integer;
	audit_uuid uuid;
	revision_no bigint;
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM public.users u JOIN public.roles r ON r.id=u.role_id
		JOIN public.role_permissions rp ON rp.role_id=r.id JOIN public.permissions p ON p.id=rp.permission_id
		WHERE u.id=actor_id AND u.active AND u.global_scope AND r.active AND r.code='superadmin' AND p.code='sync.manage'
	) THEN RETURN jsonb_build_object('error','forbidden'); END IF;

	SELECT b.id INTO batch_uuid FROM public.sync_ingestion_batches b
	WHERE b.created_by=actor_id AND b.request_id=batch_request_id AND b.finished_at IS NOT NULL
	  AND b.completed_items=b.total_items AND b.status IN ('succeeded','partial','failed')
	  AND b.cancel_requested_at IS NULL AND b.items_purged_at IS NULL AND b.expires_at>statement_timestamp();
	IF batch_uuid IS NULL THEN RETURN jsonb_build_object('error','purge_batch_unavailable'); END IF;

	IF expected_digest IS NOT NULL THEN
		IF NOT pg_try_advisory_xact_lock(hashtextextended('dompis-ticket-writer',0)) THEN
			RETURN jsonb_build_object('error','purge_busy');
		END IF;
		PERFORM 1 FROM public.sync_ingestion_batches b WHERE b.id=batch_uuid AND b.items_purged_at IS NULL FOR UPDATE;
		IF NOT FOUND THEN RETURN jsonb_build_object('error','purge_batch_unavailable'); END IF;
		-- Do not race the creation or progression of active historical candidate lists.
		LOCK TABLE public.nossa_historical_scans IN SHARE MODE NOWAIT;
		PERFORM t.id FROM public.sync_ingestion_batch_items i
		JOIN public.nossa_incident_absence_evidence e ON e.item_id=i.id
		JOIN public.tickets t ON t.id=e.ticket_id
		WHERE i.batch_id=batch_uuid ORDER BY t.id FOR UPDATE OF t;
	END IF;

	SELECT COALESCE(jsonb_agg(jsonb_build_object(
		'incident', x.incident, 'ticketId', x.ticket_id, 'version', x.ticket_version::text,
		'status', x.status, 'openCheckedAt', x.open_at, 'closedCheckedAt', x.closed_at,
		'statusEvents', x.status_events, 'legacyArchives', x.legacy_archives, 'historicalEntries', x.historical_entries
	) ORDER BY x.incident), '[]'::jsonb), COALESCE(array_agg(x.ticket_id), ARRAY[]::uuid[])
	INTO snapshot,ticket_ids
	FROM (
		SELECT i.incident, e.ticket_id,e.ticket_version,t.status,o.finished_at AS open_at,c.finished_at AS closed_at,
			(SELECT count(*) FROM public.ticket_status_events h WHERE h.ticket_id=t.id) AS status_events,
			(SELECT count(*) FROM public.ticket_legacy_archive a WHERE a.ticket_id=t.id) AS legacy_archives,
			(SELECT count(*) FROM public.nossa_historical_candidates h WHERE h.ticket_id=t.id) AS historical_entries
		FROM public.sync_ingestion_batch_items i
		JOIN public.nossa_incident_absence_evidence e ON e.item_id=i.id
		JOIN public.tickets t ON t.id=e.ticket_id AND t.incident=i.incident AND t.version=e.ticket_version
		JOIN public.sync_runs o ON o.id=e.open_run_id
		JOIN public.sync_runs c ON c.id=e.closed_run_id
		LEFT JOIN public.nossa_ticket_watch w ON w.ticket_id=t.id
		WHERE i.batch_id=batch_uuid AND i.status='not_found'
			AND e.checked_from >= statement_timestamp()-interval '2 hours'
			AND t.updated_at<=e.checked_from AND (w.verified_at IS NULL OR w.verified_at<=e.checked_from)
			AND o.started_at >= e.checked_from AND o.finished_at <= c.started_at
			AND c.finished_at <= i.finished_at
			AND o.stream='open' AND c.stream='closed' AND o.origin='incident_review' AND c.origin='incident_review'
			AND o.status='partial' AND c.status='partial' AND o.error_code='coverage_unproven' AND c.error_code='coverage_unproven'
			AND o.window_from IS NULL AND o.window_to IS NULL AND c.window_from IS NULL AND c.window_to IS NULL
			AND o.pages=1 AND c.pages=1 AND o.fetched=0 AND c.fetched=0 AND o.rejected=0 AND c.rejected=0
			AND o.upstream_attempts=1 AND c.upstream_attempts=1 AND o.http_successes=1 AND c.http_successes=1
			AND NOT EXISTS (
				SELECT 1 FROM public.nossa_historical_candidates h JOIN public.nossa_historical_scans s ON s.id=h.scan_id
				WHERE h.ticket_id=t.id AND s.status IN ('queued','running','paused')
			)
	) x;

	fingerprint := encode(sha256(convert_to(jsonb_build_array(batch_uuid,snapshot)::text,'UTF8')),'hex');
	IF expected_digest IS NULL THEN
		-- Return only operator-facing fields. The digest still binds identity and version.
		RETURN jsonb_build_object('digest',fingerprint, 'items', (
			SELECT COALESCE(jsonb_agg(entry - 'ticketId' - 'version' ORDER BY entry->>'incident'),'[]'::jsonb)
			FROM jsonb_array_elements(snapshot) entry
		));
	END IF;

	IF expected_digest <> fingerprint OR cardinality(ticket_ids)=0 OR cardinality(ticket_ids)>200
		OR confirmation IS DISTINCT FROM 'HAPUS ' || cardinality(ticket_ids)::text || ' TIKET' THEN
		RETURN jsonb_build_object('error','purge_preview_changed');
	END IF;

	DELETE FROM public.ticket_status_events h WHERE h.ticket_id=ANY(ticket_ids);
	DELETE FROM public.ticket_legacy_archive a WHERE a.ticket_id=ANY(ticket_ids);
	DELETE FROM public.nossa_historical_candidates h WHERE h.ticket_id=ANY(ticket_ids);
	-- Ticket Watch is cascaded by its FK, and workzone rollups use the existing DELETE trigger.
	DELETE FROM public.tickets t WHERE t.id=ANY(ticket_ids);
	GET DIAGNOSTICS affected = ROW_COUNT;
	IF affected <> cardinality(ticket_ids) THEN RAISE EXCEPTION 'nossa_purge_target_changed'; END IF;

	INSERT INTO public.audit_events(actor_id,action,target_id,request_id,metadata)
	VALUES(actor_id,'sync.incident_batch_permanent_delete',batch_uuid,left(coalesce(audit_request_id,'unknown'),128),
		jsonb_build_object('deleted',affected,'incidents',(
			SELECT jsonb_agg(entry->>'incident' ORDER BY entry->>'incident') FROM jsonb_array_elements(snapshot) entry
		))) RETURNING id INTO audit_uuid;
	INSERT INTO public.sync_revision(singleton,revision) VALUES(true,1)
	ON CONFLICT(singleton) DO UPDATE SET revision=public.sync_revision.revision+1,updated_at=transaction_timestamp()
	RETURNING revision INTO revision_no;
	PERFORM pg_notify('tickets_changed', revision_no::text);
	RETURN jsonb_build_object('deleted',affected,'auditId',audit_uuid);
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.nossa_incident_batch_purge(uuid,uuid,text,text,text) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='dompis_api') THEN
		GRANT EXECUTE ON FUNCTION public.nossa_incident_batch_purge(uuid,uuid,text,text,text) TO dompis_api;
	END IF;
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='dompis_worker') THEN
		GRANT SELECT, INSERT ON public.nossa_incident_absence_evidence TO dompis_worker;
		GRANT UPDATE (closed_run_id) ON public.nossa_incident_absence_evidence TO dompis_worker;
	END IF;
END $$;
