import type { RolePageId } from '@dompis/contracts';

/** Shared endpoints list every page that consumes them. Export jobs also check their report type. */
export function pagesForRequest(request: Request): readonly RolePageId[] {
	const path = decodeURI(new URL(request.url).pathname).replace(/\/+$/, '');
	const within = (base: string) => path === base || path.startsWith(`${base}/`);

	if (path === '/tickets/sync-health' || path === '/api/tickets/events') return ['ticket-management', 'monitoring-gamas'];
	if (within('/tickets') || within('/api/tickets')) return ['ticket-management'];
	if (within('/api/gamas')) return ['monitoring-gamas'];

	if (within('/reports/semesta/exports') && !(path === '/reports/semesta/exports' && request.method === 'POST')) {
		return ['semesta', 'detail-wo-hi'];
	}
	if (within('/reports/semesta') || path === '/reports/semesta.csv') return ['semesta'];
	if (within('/reports/rekap-workorder')) return ['rekap-workorder'];
	if (within('/reports/monitoring-durasi')) return ['monitoring-durasi'];
	if (within('/reports/detail-wo-hi')) return ['detail-wo-hi'];

	if (path === '/api/pengawalan/pemenangan-balnus/organization') return ['mttr-b2c', 'mttr-cnop'];
	if (within('/api/pengawalan/pemenangan-balnus/mttr-cnop') ||
		/^\/api\/pengawalan\/topics\/[^/]+\/cnop$/.test(path)) return ['mttr-cnop'];
	if (within('/api/pengawalan/pemenangan-balnus')) return ['mttr-b2c'];
	if (within('/api/pengawalan/topics') || within('/api/pengawalan/iofn')) return ['pengawalan'];
	if (within('/api/admin/pengawalan')) return ['pengawalan-admin'];

	if (path === '/api/admin/scope-options') return ['ticket-management', 'users', 'organization'];
	if (within('/api/admin/users')) return ['users'];
	if (path === '/api/admin/organization/nodes' || within('/api/admin/organization/move') ||
		path === '/api/admin/organization/move-impact') return ['organization-move'];
	if (within('/api/admin/organization')) return ['organization'];
	if (within('/api/admin/audit-events')) return ['audit'];
	if (path === '/api/admin/nossa/incident-batches/queue-summary') return ['sync', 'incident'];
	if (within('/api/admin/nossa/incident-batches') || within('/api/admin/nossa/incident-imports')) return ['incident'];
	if (within('/api/admin/sync-control') || within('/api/admin/sync-alerts') ||
		within('/api/admin/nossa-reconciliation') || within('/api/admin/nossa/incident-focus')) return ['sync'];

	return [];
}
