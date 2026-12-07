/** Fixture for shadow comparisons. No provider clock is treated as verified by this module. */
type SourceVersion = { readonly kind:'unknown' } |
	{ readonly kind:'verified'; readonly domain:string; readonly sequence:number };

export interface Observation {
	readonly facts: string;
	readonly version: SourceVersion;
}

export function decideShadow(previous: Observation | null, incoming: Observation | null):
	'no_observation' | 'insert' | 'unchanged' | 'record_version' | 'stale' | 'review' | 'apply' {
	if (!incoming) return 'no_observation';
	if (!previous) return 'insert';
	const sameFacts = previous.facts === incoming.facts;
	const old = previous.version;
	const next = incoming.version;
	if (old.kind !== 'verified' || next.kind !== 'verified' || old.domain !== next.domain) {
		return sameFacts ? 'unchanged' : 'review';
	}
	if (!Number.isSafeInteger(old.sequence) || !Number.isSafeInteger(next.sequence)) return 'review';
	if (next.sequence < old.sequence) return sameFacts ? 'unchanged' : 'stale';
	if (next.sequence === old.sequence) return sameFacts ? 'unchanged' : 'review';
	return sameFacts ? 'record_version' : 'apply';
}
