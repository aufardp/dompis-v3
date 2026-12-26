export const ticketManagementBuckets = [
	{ value: 'kpi_customer', label: 'Customer', href: '/ticket-management/kpi_customer' },
	{ value: 'kpi_proactive', label: 'Proactive', href: '/ticket-management/kpi_proactive' },
	{ value: 'gamas', label: 'GAMAS', href: '/ticket-management/gamas' },
	{ value: 'non_kpi_unspec', label: 'Unspec', href: '/ticket-management/non_kpi_unspec' },
	{ value: 'non_technical', label: 'Non Technical', href: '/ticket-management/non_technical' },
	{ value: 'sqm_update', label: 'SQM Update', href: '/ticket-management/sqm_update' },
	{ value: 'obsolete', label: 'Obsolete', href: '/ticket-management/obsolete' },
	{ value: 'unknown', label: 'Belum terklasifikasi', href: '/ticket-management/unknown' }
] as const;

export type TicketBucket = (typeof ticketManagementBuckets)[number]['value'];

export function isTicketBucket(value: string): value is TicketBucket {
	return ticketManagementBuckets.some((bucket) => bucket.value === value);
}
