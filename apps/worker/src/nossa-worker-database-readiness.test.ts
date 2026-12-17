import { expect, test } from 'bun:test';
import { validateNossaWorkerDatabaseRole } from './nossa-worker-database-readiness';

const readyRole = {
	roleName: 'dompis_worker',
	roleCanLogin: true,
	roleIsSuperuser: false,
	roleBypassesRls: false,
	hasRoleMemberships: false,
	ownsSyncObjects: false,
	canReadCatalog: true,
	canReadWorkzoneHierarchy: true,
	canReadTickets: true,
	canInsertTickets: true,
	canUpdateTickets: true,
	canReadRuns: true,
	canInsertRuns: true,
	canUpdateRuns: true,
	canInsertStatusEvents: true,
	canReadRevision: true,
	canInsertRevision: true,
	canUpdateRevision: true,
	canInsertQuarantine: true,
	canReadQuarantineWriteMetadata: true,
	canReadRequestGate: true,
	canUpdateRequestGate: true
};

test('accepts only the dedicated least-privilege worker role with required sync grants', () => {
	expect(validateNossaWorkerDatabaseRole(readyRole)).toEqual({ ok: true });
	expect(validateNossaWorkerDatabaseRole({ ...readyRole, roleName: 'pakbreng', roleIsSuperuser: true }))
		.toEqual({ ok: false, reason: 'worker_database_role_unsafe' });
	expect(validateNossaWorkerDatabaseRole({ ...readyRole, roleName: 'dompis_api' }))
		.toEqual({ ok: false, reason: 'worker_database_role_unsafe' });
	expect(validateNossaWorkerDatabaseRole({ ...readyRole, roleCanLogin: false }))
		.toEqual({ ok: false, reason: 'worker_database_role_unsafe' });
	expect(validateNossaWorkerDatabaseRole({ ...readyRole, roleBypassesRls: true }))
		.toEqual({ ok: false, reason: 'worker_database_role_unsafe' });
	expect(validateNossaWorkerDatabaseRole({ ...readyRole, hasRoleMemberships: true }))
		.toEqual({ ok: false, reason: 'worker_database_role_unsafe' });
	expect(validateNossaWorkerDatabaseRole({ ...readyRole, ownsSyncObjects: true }))
		.toEqual({ ok: false, reason: 'worker_database_role_unsafe' });
	expect(validateNossaWorkerDatabaseRole({ ...readyRole, canUpdateTickets: false }))
		.toEqual({ ok: false, reason: 'worker_database_role_unsafe' });
	expect(validateNossaWorkerDatabaseRole({ ...readyRole, canReadWorkzoneHierarchy: false }))
		.toEqual({ ok: false, reason: 'worker_database_role_unsafe' });
	expect(validateNossaWorkerDatabaseRole({ ...readyRole, canReadQuarantineWriteMetadata: false }))
		.toEqual({ ok: false, reason: 'worker_database_role_unsafe' });
	expect(validateNossaWorkerDatabaseRole(null))
		.toEqual({ ok: false, reason: 'worker_database_role_unsafe' });
});

test('fails closed unless the worker can read and update the shared NOSSA request gate', () => {
	expect(validateNossaWorkerDatabaseRole(readyRole)).toEqual({ ok: true });
	expect(validateNossaWorkerDatabaseRole({ ...readyRole, canReadRequestGate: false }))
		.toEqual({ ok: false, reason: 'worker_database_role_unsafe' });
	expect(validateNossaWorkerDatabaseRole({ ...readyRole, canUpdateRequestGate: false }))
		.toEqual({ ok: false, reason: 'worker_database_role_unsafe' });
	const { canReadRequestGate: _read, canUpdateRequestGate: _update, ...missingGate } = readyRole;
	expect(validateNossaWorkerDatabaseRole(missingGate))
		.toEqual({ ok: false, reason: 'worker_database_role_unsafe' });
});
