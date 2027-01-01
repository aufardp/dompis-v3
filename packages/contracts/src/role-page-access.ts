export const rolePages = [
	{ id: 'ticket-management', label: 'Ticket Management', href: '/ticket-management', permissions: ['tickets.read'] },
	{ id: 'monitoring-gamas', label: 'Monitoring GAMAS', href: '/monitoring-gamas', permissions: ['tickets.read'] },
	{ id: 'semesta', label: 'Semesta', href: '/reports?view=semesta', permissions: ['tickets.read'] },
	{ id: 'rekap-workorder', label: 'Rekap Workorder', href: '/reports?view=rekap', permissions: ['tickets.read'] },
	{ id: 'detail-wo-hi', label: 'Detail WO HI', href: '/reports?view=detail', permissions: ['tickets.read'] },
	{ id: 'monitoring-durasi', label: 'Monitoring Durasi', href: '/monitoring-durasi', permissions: ['tickets.read'] },
	{ id: 'pengawalan', label: 'Pengawalan', href: '/pengawalan', permissions: ['pengawalan.read'] },
	{ id: 'mttr-b2c', label: 'TTR B2C', href: '/pengawalan/pemenangan-balnus', permissions: ['pengawalan.read', 'tickets.read'] },
	{ id: 'mttr-cnop', label: 'TTR CNOP', href: '/pengawalan/pemenangan-balnus?tab=mttr-cnop', permissions: ['pengawalan.read', 'tickets.read'] },
	{ id: 'users', label: 'Pengguna', href: '/admin/users', permissions: ['users.manage', 'users.read'], global: true },
	{ id: 'organization', label: 'Pengelolaan Organisasi', href: '/admin/organization', permissions: ['organization.manage', 'organization.read'], global: true },
	{ id: 'organization-move', label: 'Pindah Unit', href: '/admin/organization/move', permissions: ['organization.manage', 'organization.read'], global: true },
	{ id: 'pengawalan-admin', label: 'Kelola Pengawalan', href: '/admin/pengawalan', permissions: ['pengawalan.manage'], global: true },
	{ id: 'audit', label: 'Audit Log', href: '/admin/audit', permissions: ['audit.read'], global: true },
	{ id: 'sync', label: 'Sinkronisasi', href: '/admin/sync', permissions: ['sync.manage'], global: true },
	{ id: 'incident', label: 'Tarik Incident NOSSA', href: '/admin/nossa-ingestion', permissions: ['sync.manage'], global: true }
] as const;

export type RolePage = typeof rolePages[number];
export type RolePageId = RolePage['id'];

export function rolePageForUrl(url: { pathname: string; searchParams: Pick<URLSearchParams, 'get'> }): RolePage | undefined {
	const { pathname, searchParams } = url;
	if (pathname === '/reports') {
		const view = searchParams.get('view');
		return rolePages.find((page) => page.id === (view === 'rekap' ? 'rekap-workorder' : view === 'detail' ? 'detail-wo-hi' : 'semesta'));
	}
	if (pathname === '/pengawalan/pemenangan-balnus' || /^\/pengawalan\/[^/]+\/cnop\/?$/.test(pathname)) {
		const cnop = pathname !== '/pengawalan/pemenangan-balnus' || searchParams.get('tab') === 'mttr-cnop';
		return rolePages.find((page) => page.id === (cnop ? 'mttr-cnop' : 'mttr-b2c'));
	}
	if (pathname === '/pengawalan/iofn' || pathname === '/pengawalan/event') {
		return rolePages.find((page) => page.id === 'pengawalan');
	}
	return rolePages.find((page) => page.href === pathname ||
		(page.id === 'ticket-management' && pathname.startsWith('/ticket-management/')));
}
