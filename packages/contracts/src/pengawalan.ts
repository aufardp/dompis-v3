export const cnopIndicators = [
	{ id: 'availability', name: 'Transport Service Availability', target: 99.95 },
	{ id: 'low', name: 'MTTR Low', target: 90 },
	{ id: 'minor', name: 'MTTR Minor', target: 90 },
	{ id: 'major', name: 'MTTR Major', target: 80 },
	{ id: 'critical', name: 'MTTR Critical', target: 70 },
	{ id: 'premium', name: 'MTTR Premium', target: 90 }
] as const;

export type TopicPublication = 'draft' | 'published' | 'archived';
export type TopicPhase = 'upcoming' | 'active' | 'ended';
export type TopicDestination = 'cnop' | 'external';

export interface TopicInput {
	title: string;
	summary: string;
	areaId: string;
	startDate: string;
	endDate: string;
	destination: TopicDestination;
	externalUrl: string;
	internalPath: string;
}
export interface PengawalanTopic extends Omit<TopicInput, 'externalUrl' | 'internalPath'> {
	id: string;
	slug: string;
	areaName: string;
	publication: TopicPublication;
	phase: TopicPhase;
	version: number;
	externalUrl: string | null;
	internalPath: string | null;
}

export function jakartaDate(now = new Date()): string {
	const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
	const get = (type: string) => parts.find((part) => part.type === type)?.value;
	return `${get('year')}-${get('month')}-${get('day')}`;
}

export function validTopicDate(value: string): boolean {
	if (!/^20\d\d-\d\d-\d\d$/.test(value)) return false;
	const parsed = new Date(`${value}T00:00:00Z`);
	return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

export function topicPhase(start: string, end: string, today: string): TopicPhase {
	if (today < start) return 'upcoming';
	return today > end ? 'ended' : 'active';
}

export function cnopMonth(start: string, end: string, today: string, requested?: string): string | null {
	const first = start.slice(0, 7);
	const last = end.slice(0, 7);
	const current = today.slice(0, 7);
	if (requested !== undefined) {
		return /^20\d\d-(0[1-9]|1[0-2])$/.test(requested) && requested >= first && requested <= last ? requested : null;
	}
	return current < first ? first : current > last ? last : current;
}

export function validPengawalanPath(path: string): boolean {
	if (path.length > 500 || !/^\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\/?$/.test(path)) return false;
	const root = path.split('/')[1]?.toLowerCase();
	return root !== undefined && !['api', 'auth', 'admin', 'password-change', 'health', '_app'].includes(root)
		&& path.replace(/\/$/, '') !== '/pengawalan';
}

export function pengawalanDashboardHref(topic: Pick<PengawalanTopic, 'destination' | 'internalPath' | 'externalUrl' | 'slug'>): string | null {
	if (topic.destination === 'external') return topic.externalUrl;
	if (topic.internalPath) return validPengawalanPath(topic.internalPath) ? topic.internalPath : null;
	return `/pengawalan/${topic.slug}/cnop`;
}

export function allowedPengawalanUrl(value: string, allowed: readonly string[]): string | null {
	try {
		const url = new URL(value);
		if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash) return null;
		return allowed.includes(url.href) ? url.href : null;
	} catch {
		return null;
	}
}
