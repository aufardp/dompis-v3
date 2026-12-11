/** PostgreSQL folds unquoted aliases to lowercase, so preserve the camelCase row keys explicitly. */
export function buildLegacyLiveTargetIdentityQuery(): string {
	return `SELECT current_database() AS "databaseName", current_user AS "roleName",
		role.rolsuper AS "isSuperuser", role.rolcreatedb AS "canCreateDatabase", role.rolcreaterole AS "canCreateRole",
		role.rolreplication AS "canReplicate", role.rolbypassrls AS "bypassesRls",
		has_table_privilege(current_user,'public.tickets','INSERT') AS "canInsertTickets",
		has_column_privilege(current_user,'public.tickets','id','SELECT') AS "canReadTicketId",
		has_column_privilege(current_user,'public.tickets','incident','SELECT') AS "canReadTicketIncident",
		has_table_privilege(current_user,'public.ticket_legacy_archive','INSERT') AS "canInsertArchive",
		has_column_privilege(current_user,'public.ticket_legacy_archive','legacy_ticket_id','SELECT') AS "canReadArchiveLegacyId",
		has_column_privilege(current_user,'public.ticket_legacy_archive','run_id','SELECT') AS "canReadArchiveRunId",
		has_column_privilege(current_user,'public.ticket_legacy_archive','ticket_id','SELECT') AS "canReadArchiveTicketId",
		has_column_privilege(current_user,'public.ticket_legacy_archive','row_hash','SELECT') AS "canReadArchiveHash",
		has_column_privilege(current_user,'public.ticket_legacy_archive','reason_code','SELECT') AS "canReadArchiveReason",
		has_column_privilege(current_user,'public.ticket_legacy_archive','disposition','SELECT') AS "canReadArchiveDisposition",
		has_column_privilege(current_user,'public.ticket_legacy_archive','legacy_payload','SELECT') AS "canReadArchivePayload",
		has_table_privilege(current_user,'public.sync_checkpoints','SELECT') AS "canReadCheckpoint",
		has_table_privilege(current_user,'public.sync_checkpoints','UPDATE') AS "canUpdateCheckpoint",
		has_table_privilege(current_user,'public.sync_runs','SELECT') AS "canReadRuns",
		has_table_privilege(current_user,'public.workzones','SELECT') AS "canReadWorkzones",
		has_table_privilege(current_user,'public.sync_runs','INSERT') AS "canInsertRuns",
		has_table_privilege(current_user,'public.sync_runs','UPDATE') AS "canUpdateRuns",
		has_table_privilege(current_user,'public.sync_checkpoints','INSERT') AS "canInsertCheckpoints",
		has_table_privilege(current_user,'public.sync_revision','INSERT') AS "canInsertRevision",
		has_table_privilege(current_user,'public.sync_revision','UPDATE') AS "canUpdateRevision",
		has_column_privilege(current_user,'public.sync_revision','singleton','SELECT') AS "canReadRevisionSingleton",
		has_column_privilege(current_user,'public.sync_revision','revision','SELECT') AS "canReadRevision"
		FROM pg_roles role WHERE role.rolname=current_user`;
}
