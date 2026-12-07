import { expect, test } from 'bun:test';
import { decideShadow, type Observation } from './conflict-shadow';

const verified = (sequence: number, facts: string, domain='fixture'): Observation =>
	({ facts, version: { kind:'verified', domain, sequence } });
const unknown = (facts: string): Observation => ({ facts, version:{kind:'unknown'} });

test('keeps canonical facts across stale, conflicting and incomparable observations', () => {
	const closed = verified(10,'closed');
	expect(decideShadow(closed,verified(9,'open'))).toBe('stale');
	expect(decideShadow(closed,verified(10,'open'))).toBe('review');
	expect(decideShadow(closed,unknown('open'))).toBe('review');
	expect(decideShadow(closed,verified(11,'open','other-domain'))).toBe('review');
	expect(decideShadow(unknown('closed'),verified(11,'open'))).toBe('review');
	expect(decideShadow(closed,null)).toBe('no_observation');
});

test('accepts a verified reopen, avoids an identical rewrite and tracks newer version metadata', () => {
	const closed = verified(10,'closed');
	expect(decideShadow(closed,verified(11,'open'))).toBe('apply');
	expect(decideShadow(closed,verified(10,'closed'))).toBe('unchanged');
	expect(decideShadow(closed,verified(11,'closed'))).toBe('record_version');
	expect(decideShadow(closed,unknown('closed'))).toBe('unchanged');
	expect(decideShadow(null,unknown('open'))).toBe('insert');
});
