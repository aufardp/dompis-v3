\set ON_ERROR_STOP on
\if :{?from_date}
\else
  \set from_date 2026-12-01
\endif
\if :{?until_date}
\else
  \set until_date 2027-01-01
\endif
\if :{?apply}
\else
  \set apply false
\endif
\if :{?expected}
\else
  \set expected 0
\endif
\if :{?confirm_db}
\else
  \set confirm_db ''
\endif

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

SELECT (:'until_date'::date - :'from_date'::date) BETWEEN 1 AND 31 AS valid_range \gset
\if :valid_range
\else
  DO $$BEGIN RAISE EXCEPTION 'Pilih rentang 1 sampai 31 hari. until_date bersifat eksklusif.'; END$$;
\endif

\if :apply
  SELECT current_database() = :'confirm_db' AND :'expected'::integer BETWEEN 1 AND 500 AS confirmed \gset
  \if :confirmed
    SELECT pg_advisory_xact_lock(hashtextextended('dompis-ticket-writer', 0));
  \else
    DO $$BEGIN RAISE EXCEPTION 'Apply memerlukan confirm_db yang cocok dan expected antara 1 hingga 500.'; END$$;
  \endif
\endif

-- CNQ pada SITE mendahului jenis TSEL generik, penanda kelas lain, dan fallback prioritas.
CREATE TEMP TABLE cnq_backfill_candidates ON COMMIT DROP AS
SELECT t.id, t.version, t.jenis_tiket_2, t.rule_version, b.name AS branch,
       coalesce(t.resolved_at >= t.reported_at AND t.resolved_at <= transaction_timestamp(), false) AS resolusi_valid
FROM public.tickets t
JOIN public.workzones w ON w.id = t.workzone_id
JOIN public.service_areas sa ON sa.id = w.service_area_id
JOIN public.branches b ON b.id = sa.branch_id
WHERE t.reported_at >= (:'from_date'::date::timestamp AT TIME ZONE 'Asia/Jakarta')
  AND t.reported_at < (:'until_date'::date::timestamp AT TIME ZONE 'Asia/Jakarta')
  AND t.reported_at <= transaction_timestamp()
  AND upper(btrim(t.service_type)) = 'SITE'
  AND upper(btrim(t.jenis_tiket_1)) = 'TSEL'
  AND upper(btrim(t.jenis_tiket_2)) IN (
      'TSEL', 'TSEL LOW', 'TSEL MINOR', 'TSEL MAJOR', 'TSEL CRITICAL', 'TSEL PREMIUM SITE'
  )
  AND upper(coalesce(t.summary, '')) ~ '(^|[^A-Z0-9])CNQ($|[^A-Z0-9])'
  AND strpos(upper(coalesce(t.symptom, '')), 'C_KONTEN') = 0
  AND upper(coalesce(t.symptom, '')) !~ '(^|[^A-Z0-9_])NON[[:space:]_-]*TECHNICAL($|[^A-Z0-9_])'
ORDER BY t.reported_at, t.id
LIMIT 501;

SELECT current_database() AS database, :'from_date' AS mulai_wib, :'until_date' AS sebelum_wib,
       count(*) AS kandidat, count(*) FILTER (WHERE resolusi_valid) AS siap_dinilai,
       count(*) FILTER (WHERE NOT resolusi_valid) AS resolve_belum_valid,
       count(*) > 500 AS melebihi_batas_apply
FROM cnq_backfill_candidates;

SELECT branch, count(*) AS kandidat
FROM cnq_backfill_candidates
GROUP BY branch
ORDER BY kandidat DESC, branch;

\if :apply
  SELECT count(*) = :'expected'::integer AS matched_preview FROM cnq_backfill_candidates \gset
  \if :matched_preview
    DO $backfill$
    DECLARE
        changed integer;
        revision_id bigint;
    BEGIN
        UPDATE public.tickets t
        SET jenis_tiket_2 = 'TSEL CNQ',
            kpi_seg = 'b2b',
            rule_version = concat_ws('+', nullif(array_to_string(
                array_remove(array_remove(array_remove(string_to_array(t.rule_version, '+'),
                    'tsel-top-priority-v1'), 'tsel-cnq-v1'), 'tsel-cnq-v2'), '+'), ''), 'tsel-cnq-v2'),
            version = t.version + 1,
            updated_at = transaction_timestamp()
        FROM cnq_backfill_candidates c
        WHERE t.id = c.id AND t.version = c.version
          AND t.jenis_tiket_2 = c.jenis_tiket_2 AND t.rule_version = c.rule_version;

        GET DIAGNOSTICS changed = ROW_COUNT;
        IF changed <> (SELECT count(*) FROM cnq_backfill_candidates) THEN
            RAISE EXCEPTION 'Sebagian kandidat berubah selama backfill. Transaksi dibatalkan.';
        END IF;

        UPDATE public.sync_revision
        SET revision = revision + 1, updated_at = transaction_timestamp()
        WHERE singleton = true RETURNING revision INTO revision_id;
        IF revision_id IS NULL THEN
            RAISE EXCEPTION 'Revisi sinkronisasi tidak tersedia.';
        END IF;
        PERFORM pg_notify('tickets_changed', revision_id::text);
        RAISE NOTICE '% tiket dipetakan menjadi TSEL CNQ.', changed;
    END
    $backfill$;
    COMMIT;
  \else
    DO $$BEGIN RAISE EXCEPTION 'Jumlah kandidat tidak sama dengan expected. Jalankan preview ulang.'; END$$;
  \endif
\else
  ROLLBACK;
\endif
