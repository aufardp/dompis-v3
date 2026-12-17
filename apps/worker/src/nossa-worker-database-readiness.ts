import type { SQL } from 'bun';

interface NossaWorkerDatabaseRole {
	readonly roleName: string;
	readonly roleCanLogin: boolean;
	readonly roleIsSuperuser: boolean;
	readonly roleBypassesRls: boolean;
	readonly hasRoleMemberships: boolean;
	readonly ownsSyncObjects: boolean;
	readonly canReadCatalog: boolean;
	readonly canReadWorkzoneHierarchy: boolean;
	readonly canReadTickets: boolean;
	readonly canInsertTickets: boolean;
	readonly canUpdateTickets: boolean;
	readonly canReadRuns: boolean;
	readonly canInsertRuns: boolean;
	readonly canUpdateRuns: boolean;
	readonly canInsertStatusEvents: boolean;
	readonly canReadRevision: boolean;
	readonly canInsertRevision: boolean;
	readonly canUpdateRevision: boolean;
	readonly canInsertQuarantine: boolean;
	readonly canReadQuarantineWriteMetadata: boolean;
	readonly canReadRequestGate: boolean;
	readonly canUpdateRequestGate: boolean;
	readonly canManageIncidentQueue?: boolean;
}

export type NossaWorkerDatabaseReadinessResult =
	| { readonly ok: true }
	| { readonly ok: false; readonly reason: 'worker_database_role_unsafe' };

function isNossaWorkerDatabaseRole(input: unknown): input is NossaWorkerDatabaseRole {
	if (typeof input !== 'object' || input === null || Array.isArray(input)) return false;
	const row = input as Record<string, unknown>;
	return typeof row.roleName === 'string' &&
		['roleCanLogin', 'roleIsSuperuser', 'roleBypassesRls', 'hasRoleMemberships', 'ownsSyncObjects',
			'canReadCatalog', 'canReadWorkzoneHierarchy', 'canReadTickets', 'canInsertTickets', 'canUpdateTickets', 'canReadRuns',
			'canInsertRuns', 'canUpdateRuns', 'canInsertStatusEvents', 'canReadRevision',
			'canInsertRevision', 'canUpdateRevision', 'canInsertQuarantine', 'canReadQuarantineWriteMetadata',
			'canReadRequestGate', 'canUpdateRequestGate']
			.every((key) => typeof row[key] === 'boolean') &&
		(row.canManageIncidentQueue === undefined || typeof row.canManageIncidentQueue === 'boolean');
}

/** Fails closed unless the session is the dedicated non-superuser worker with only the grants it needs. */
export function validateNossaWorkerDatabaseRole(input: unknown): NossaWorkerDatabaseReadinessResult {
	if (!isNossaWorkerDatabaseRole(input) || input.roleName !== 'dompis_worker' || !input.roleCanLogin ||
		input.roleIsSuperuser || input.roleBypassesRls || input.hasRoleMemberships || input.ownsSyncObjects ||
		!input.canReadCatalog || !input.canReadWorkzoneHierarchy || !input.canReadTickets || !input.canInsertTickets || !input.canUpdateTickets ||
		!input.canReadRuns || !input.canInsertRuns || !input.canUpdateRuns || !input.canInsertStatusEvents ||
		!input.canReadRevision || !input.canInsertRevision || !input.canUpdateRevision || !input.canInsertQuarantine ||
		!input.canReadQuarantineWriteMetadata || !input.canReadRequestGate || !input.canUpdateRequestGate || input.canManageIncidentQueue === false) {
		return { ok: false, reason: 'worker_database_role_unsafe' };
	}
	return { ok: true };
}

/** Inspect only role identity and required privileges; never returns credentials or ticket data. */
export async function checkNossaWorkerDatabaseReadiness(database: SQL): Promise<NossaWorkerDatabaseReadinessResult> {
	const [role] = await database`SELECT current_user AS "roleName", r.rolcanlogin AS "roleCanLogin", r.rolsuper AS "roleIsSuperuser", r.rolbypassrls AS "roleBypassesRls",
		EXISTS (SELECT 1 FROM pg_auth_members m WHERE m.member=r.oid) AS "hasRoleMemberships",
		EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname IN ('tickets','sync_runs','ticket_status_events','sync_revision','sync_quarantine','sync_request_gate','source_vlookup','sync_ingestion_batches','sync_ingestion_batch_items') AND c.relowner=r.oid) AS "ownsSyncObjects",
		has_table_privilege(current_user,'public.source_vlookup','SELECT') AS "canReadCatalog",
		(SELECT bool_and(has_column_privilege(current_user, required.relation, required.column_name, 'SELECT'))
		 FROM (VALUES
			('public.workzones', 'id'), ('public.workzones', 'code'), ('public.workzones', 'active'), ('public.workzones', 'service_area_id'),
			('public.service_areas', 'id'), ('public.service_areas', 'active'), ('public.service_areas', 'branch_id'),
			('public.branches', 'id'), ('public.branches', 'active'), ('public.branches', 'region_id'),
			('public.regions', 'id'), ('public.regions', 'active'), ('public.regions', 'area_id'),
			('public.areas', 'id'), ('public.areas', 'active')
		 ) AS required(relation, column_name)) AS "canReadWorkzoneHierarchy",
		has_table_privilege(current_user,'public.tickets','SELECT') AS "canReadTickets",
		has_table_privilege(current_user,'public.tickets','INSERT') AS "canInsertTickets",
		has_table_privilege(current_user,'public.tickets','UPDATE') AS "canUpdateTickets",
		has_table_privilege(current_user,'public.sync_runs','SELECT') AS "canReadRuns",
		has_table_privilege(current_user,'public.sync_runs','INSERT') AS "canInsertRuns",
		has_table_privilege(current_user,'public.sync_runs','UPDATE') AS "canUpdateRuns",
		has_table_privilege(current_user,'public.ticket_status_events','INSERT') AS "canInsertStatusEvents",
		has_table_privilege(current_user,'public.sync_revision','SELECT') AS "canReadRevision",
		has_table_privilege(current_user,'public.sync_revision','INSERT') AS "canInsertRevision",
		has_table_privilege(current_user,'public.sync_revision','UPDATE') AS "canUpdateRevision",
		has_table_privilege(current_user,'public.sync_quarantine','INSERT') AS "canInsertQuarantine",
		(has_column_privilege(current_user,'public.sync_quarantine','id','SELECT') AND
		 has_column_privilege(current_user,'public.sync_quarantine','run_id','SELECT') AND
		 has_column_privilege(current_user,'public.sync_quarantine','fingerprint','SELECT') AND
		 has_column_privilege(current_user,'public.sync_quarantine','reason','SELECT')) AS "canReadQuarantineWriteMetadata",
		has_table_privilege(current_user,'public.sync_request_gate','SELECT') AS "canReadRequestGate",
		(has_column_privilege(current_user,'public.sync_request_gate','next_allowed_at','UPDATE') AND
		 has_column_privilege(current_user,'public.sync_request_gate','lease_token','UPDATE') AND
		 has_column_privilege(current_user,'public.sync_request_gate','lease_until','UPDATE') AND
		 has_column_privilege(current_user,'public.sync_request_gate','auth_paused','UPDATE') AND
		 has_column_privilege(current_user,'public.sync_request_gate','consecutive_failures','UPDATE') AND
		 has_column_privilege(current_user,'public.sync_request_gate','circuit_until','UPDATE') AND
		 has_column_privilege(current_user,'public.sync_request_gate','updated_at','UPDATE')) AS "canUpdateRequestGate",
		(has_table_privilege(current_user,'public.sync_ingestion_batches','SELECT') AND
		 has_table_privilege(current_user,'public.sync_ingestion_batches','INSERT') AND
		 has_table_privilege(current_user,'public.sync_ingestion_batches','UPDATE') AND
		 has_table_privilege(current_user,'public.sync_ingestion_batches','DELETE') AND
		 has_table_privilege(current_user,'public.sync_ingestion_batch_items','SELECT') AND
		 has_table_privilege(current_user,'public.sync_ingestion_batch_items','INSERT') AND
		 has_table_privilege(current_user,'public.sync_ingestion_batch_items','UPDATE') AND
		 has_table_privilege(current_user,'public.sync_ingestion_batch_items','DELETE')) AS "canManageIncidentQueue"
		FROM pg_roles r WHERE r.rolname=current_user`;
	return validateNossaWorkerDatabaseRole(role);
}
