\set ON_ERROR_STOP on
\if :{?incidents}
\else
  \set incidents ''
\endif
\if :{?from_date}
\else
  \set from_date ''
\endif
\if :{?until_date}
\else
  \set until_date ''
\endif
\if :{?apply}
\else
  \set apply false
\endif
\if :{?confirm_db}
\else
  \set confirm_db ''
\endif
\if :{?expected}
\else
  \set expected 0
\endif

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';

SELECT btrim(:'incidents') <> '' AS use_incidents,
       CASE WHEN btrim(:'incidents') <> ''
            THEN :'from_date' = '' AND :'until_date' = ''
                 AND cardinality(ids) BETWEEN 1 AND 200
                 AND NOT EXISTS (SELECT 1 FROM unnest(ids) AS i(value) WHERE value !~ '^[A-Z0-9_-]{1,100}$')
            ELSE coalesce((nullif(:'until_date', '')::date - nullif(:'from_date', '')::date) BETWEEN 1 AND 31, false)
       END AS valid_selection
FROM (SELECT regexp_split_to_array(upper(btrim(:'incidents')), '[[:space:],;]+') AS ids) AS selection \gset
\if :valid_selection
\else
  DO $$BEGIN RAISE EXCEPTION 'Gunakan 1–200 incident atau from_date dan until_date untuk rentang WIB 1–31 hari.'; END$$;
\endif

\if :apply
  SELECT current_database() = :'confirm_db' AND :'expected'::integer BETWEEN 1 AND 200 AS confirmed \gset
  \if :confirmed
    SELECT pg_try_advisory_xact_lock(hashtextextended('dompis-ticket-writer', 0)) AS writer_lock \gset
    \if :writer_lock
    \else
      DO $$BEGIN RAISE EXCEPTION 'Writer tiket sedang bekerja. Coba lagi setelah transaksi selesai.'; END$$;
    \endif
  \else
    DO $$BEGIN RAISE EXCEPTION 'Apply memerlukan confirm_db yang cocok dan expected antara 1 hingga 200.'; END$$;
  \endif
\endif

CREATE TEMP TABLE tsel_domain_candidates ON COMMIT DROP AS
SELECT t.id, t.version, t.source_payload->>'INCIDENT_DOMAIN' AS domain
FROM public.tickets t
WHERE (
        (:'use_incidents'::boolean AND t.incident = ANY(regexp_split_to_array(upper(btrim(:'incidents')), '[[:space:],;]+')))
        OR (NOT :'use_incidents'::boolean
            AND t.reported_at >= (nullif(:'from_date', '')::date::timestamp AT TIME ZONE 'Asia/Jakarta')
            AND t.reported_at < (nullif(:'until_date', '')::date::timestamp AT TIME ZONE 'Asia/Jakarta'))
      )
  AND upper(btrim(t.jenis_tiket_1)) = 'TSEL'
  AND coalesce(t.display_details->>'incidentDomain', '') !~ '[^[:space:]]'
  AND jsonb_typeof(t.source_payload->'INCIDENT_DOMAIN') = 'string'
  AND t.source_payload->>'INCIDENT_DOMAIN' ~ '[^[:space:]]'
LIMIT 201;

WITH active AS (
    SELECT revision, rules FROM public.cnop_exclusion_rule_revisions ORDER BY revision DESC LIMIT 1
)
SELECT current_database() AS database, (SELECT revision FROM active) AS revisi_aturan,
       count(*) AS kandidat,
       count(*) FILTER (WHERE EXISTS (
           SELECT 1 FROM active CROSS JOIN LATERAL jsonb_array_elements(active.rules) AS marker
           WHERE marker->>'enabled' = 'true'
             AND c.domain ~* replace(marker->>'term', ' ', '[[:space:][:punct:]]*')
       )) AS cocok_penanda_aktif,
       count(*) > 200 AS melebihi_batas_apply
FROM tsel_domain_candidates c;

\if :apply
  SELECT count(*) = :'expected'::integer AS matches_preview FROM tsel_domain_candidates \gset
  \if :matches_preview
    DO $backfill$
    DECLARE
        changed integer;
        revision_id bigint;
        empty_details jsonb;
    BEGIN
        -- The detail API requires every allowlisted key when display_details is an object.
        SELECT jsonb_object_agg(field, 'null'::jsonb) INTO empty_details
        FROM unnest(ARRAY[
            'deviceName', 'rkInformation', 'tknode', 'impactedSite', 'tscResult', 'tscResultCategory',
            'sccResult', 'rca', 'rootCause', 'ctsCause', 'ctsResolution', 'solutionDescription',
            'mycxResult', 'serviceCategory', 'serviceImpactGamas', 'workingHour', 'slgNcx',
            'datek', 'dcType', 'oltHostname', 'gaul'
        ]) AS fields(field);

        UPDATE public.tickets t
        SET display_details = empty_details
              || CASE WHEN jsonb_typeof(t.display_details) = 'object' THEN t.display_details ELSE '{}'::jsonb END
              || jsonb_build_object('incidentDomain', c.domain),
            version = t.version + 1,
            updated_at = transaction_timestamp()
        FROM tsel_domain_candidates c
        WHERE t.id = c.id AND t.version = c.version
          AND coalesce(t.display_details->>'incidentDomain', '') !~ '[^[:space:]]';

        GET DIAGNOSTICS changed = ROW_COUNT;
        IF changed <> (SELECT count(*) FROM tsel_domain_candidates) THEN
            RAISE EXCEPTION 'Sebagian kandidat berubah. Jalankan preview ulang sebelum apply.';
        END IF;

        INSERT INTO public.sync_revision(singleton, revision) VALUES (true, 1)
        ON CONFLICT (singleton) DO UPDATE
        SET revision = public.sync_revision.revision + 1, updated_at = transaction_timestamp()
        RETURNING revision INTO revision_id;
        PERFORM pg_notify('tickets_changed', revision_id::text);
        RAISE NOTICE 'Incident Domain dipulihkan untuk % tiket TSEL.', changed;
    END
    $backfill$;
    COMMIT;
  \else
    DO $$BEGIN RAISE EXCEPTION 'Jumlah kandidat berbeda dari expected. Jalankan preview ulang.'; END$$;
  \endif
\else
  ROLLBACK;
\endif
