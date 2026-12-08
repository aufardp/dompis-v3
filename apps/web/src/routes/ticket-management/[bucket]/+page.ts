import { error } from '@sveltejs/kit';
import { isTicketBucket } from '#lib/ticket-management-buckets.js';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ params }) => {
	if (!isTicketBucket(params.bucket)) error(404, 'Kelompok ticket tidak ditemukan');
	return { bucket: params.bucket };
};
