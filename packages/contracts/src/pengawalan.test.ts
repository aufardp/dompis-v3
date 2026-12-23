import { expect, test } from 'bun:test';
import { allowedPengawalanUrl, cnopMonth, jakartaDate, pengawalanDashboardHref, topicPhase, validPengawalanPath, validTopicDate } from './pengawalan';

test('uses WIB boundaries and inclusive dates for a one-day topic', () => {
	const before = jakartaDate(new Date('2026-12-31T16:59:59Z'));
	const after = jakartaDate(new Date('2026-12-31T17:00:00Z'));
	expect(before).toBe('2026-12-31');
	expect(after).toBe('2027-01-01');
	expect(topicPhase(after, after, before)).toBe('upcoming');
	expect(topicPhase(after, after, after)).toBe('active');
	expect(topicPhase(after, after, '2027-01-02')).toBe('ended');
	expect(validTopicDate('2028-02-29')).toBe(true);
	expect(validTopicDate('2027-02-29')).toBe(false);
	expect(cnopMonth('2026-12-22', '2027-01-04', '2027-02-01')).toBe('2027-01');
	expect(cnopMonth('2026-12-22', '2027-01-04', '2026-11-01')).toBe('2026-12');
	expect(cnopMonth('2026-12-22', '2027-01-04', '2027-01-01', '2027-02')).toBeNull();
});

test('accepts only the fully configured external destination', () => {
	const allowed = ['https://example.com/kpi'];
	expect(allowedPengawalanUrl(allowed[0]!, allowed)).toBe(allowed[0]!);
	for (const url of ['http://example.com/kpi', 'https://example.com.evil.test/kpi', 'https://example.com/other',
		'https://example.com/kpi?token=abc', 'https://user@example.com/kpi', 'javascript:alert(1)']) {
		expect(allowedPengawalanUrl(url, allowed)).toBeNull();
	}
});

test('opens a custom same-origin page and keeps the default CNOP address for existing topics', () => {
	const topic = { slug: 'posko', destination: 'cnop' as const, internalPath: null, externalUrl: null };
	expect(pengawalanDashboardHref(topic)).toBe('/pengawalan/posko/cnop');
	expect(pengawalanDashboardHref({ ...topic, internalPath: '/pengawalan/posko-nataru' })).toBe('/pengawalan/posko-nataru');
	for (const path of ['//outside.test', '/\\outside.test', '/%2foutside.test', '/a/../admin', '/api/tickets', '/auth/logout', '/pengawalan/']) {
		expect(validPengawalanPath(path)).toBe(false);
		expect(pengawalanDashboardHref({ ...topic, internalPath: path })).toBeNull();
	}
});
