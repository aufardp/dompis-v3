DO $$
BEGIN
	IF EXISTS (
		SELECT 1
		FROM tickets
		WHERE gaul_count IS NOT NULL
			OR reported_by IS NOT NULL
			OR detail <> '{}'::jsonb
	) THEN
		RAISE EXCEPTION 'ticket_retired_columns_need_reconciliation';
	END IF;

	ALTER TABLE tickets
		DROP CONSTRAINT tickets_gaul_count_check,
		DROP CONSTRAINT tickets_detail_object_check,
		DROP CONSTRAINT tickets_lifecycle_closed_date_check,
		DROP COLUMN gaul_count,
		DROP COLUMN reported_by,
		DROP COLUMN detail;
END;
$$;
