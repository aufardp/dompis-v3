CREATE VIEW public.nossa_cnop_ticket_facts AS
SELECT t.id, t.incident, t.workzone_id, t.jenis_tiket_2, t.reported_at, t.resolved_at,
       CASE
         WHEN jsonb_typeof(t.display_details->'incidentDomain') = 'string'
              AND (t.display_details->>'incidentDomain') ~ '[^[:space:]]'
           THEN t.display_details->>'incidentDomain'
         WHEN jsonb_typeof(t.source_payload->'INCIDENT_DOMAIN') = 'string'
              AND (t.source_payload->>'INCIDENT_DOMAIN') ~ '[^[:space:]]'
           THEN t.source_payload->>'INCIDENT_DOMAIN'
       END AS incident_domain
FROM public.tickets t
WHERE upper(btrim(t.jenis_tiket_1)) = 'TSEL';
--> statement-breakpoint
REVOKE ALL ON public.nossa_cnop_ticket_facts FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dompis_api') THEN
		GRANT SELECT ON public.nossa_cnop_ticket_facts TO dompis_api;
	END IF;
END $$;
