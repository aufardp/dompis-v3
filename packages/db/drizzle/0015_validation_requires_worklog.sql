WITH validation_state AS (
	SELECT id,
		(COALESCE(last_updated_work_log ILIKE '%Tech Closed%', false)
			AND upper(btrim(status)) NOT IN ('CLOSED', 'RESOLVED', 'SALAMSIM', 'MEDIACARE', 'FINALCHECK')) AS needs_validation
	FROM tickets
)
UPDATE tickets AS ticket
SET needs_validation = state.needs_validation,
	validation_reason = CASE WHEN state.needs_validation
		THEN 'last_updated_work_log_contains_tech_closed'
		ELSE NULL
	END,
	rule_version = replace(ticket.rule_version, 'ticket-validation-v1', 'ticket-validation-v2')
FROM validation_state AS state
WHERE ticket.id = state.id
	AND (
		ticket.needs_validation IS DISTINCT FROM state.needs_validation
		OR ticket.validation_reason IS DISTINCT FROM CASE WHEN state.needs_validation
			THEN 'last_updated_work_log_contains_tech_closed'
			ELSE NULL
		END
		OR ticket.rule_version LIKE '%ticket-validation-v1%'
	);
