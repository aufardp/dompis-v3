import { normalizeIncident } from './incident';

export const maxNossaIncidentBatchSize = 200;
export const maxNossaIncidentBatchInputLength = 8_000;
export const maxNossaIncidentBatchTokens = 400;
const maximumInvalidExamples = 20;

export type NossaIncidentBatchInputError =
	| 'invalid_input'
	| 'input_too_long'
	| 'too_many_tokens'
	| 'empty_input'
	| 'too_many_incidents'
	| 'invalid_incidents';

export type NossaIncidentBatchInputResult =
	| {
			readonly ok: true;
			readonly incidents: readonly string[];
			readonly duplicateCount: number;
			readonly invalid: readonly [];
			readonly invalidCount: 0;
	  }
	| {
			readonly ok: false;
			readonly reason: NossaIncidentBatchInputError;
			readonly incidents: readonly string[];
			readonly duplicateCount: number;
			readonly invalid: readonly string[];
			readonly invalidCount: number;
	  };

/** Parse and validate a bounded manual NOSSA incident list shared by API and UI. */
export function parseNossaIncidentBatchInput(input: unknown): NossaIncidentBatchInputResult {
	if (typeof input !== 'string' && !Array.isArray(input)) {
		return { ok: false, reason: 'invalid_input', incidents: [], duplicateCount: 0, invalid: [], invalidCount: 0 };
	}
	if (Array.isArray(input) && input.some((value) => typeof value !== 'string')) {
		return { ok: false, reason: 'invalid_input', incidents: [], duplicateCount: 0, invalid: [], invalidCount: 0 };
	}
	if (Array.isArray(input) && input.length > maxNossaIncidentBatchTokens) {
		return { ok: false, reason: 'too_many_tokens', incidents: [], duplicateCount: 0, invalid: [], invalidCount: 0 };
	}
	const text = typeof input === 'string' ? input : input.join('\n');
	if (text.length > maxNossaIncidentBatchInputLength) {
		return { ok: false, reason: 'input_too_long', incidents: [], duplicateCount: 0, invalid: [], invalidCount: 0 };
	}
	const tokens = text.split(/[\s,;]+/).filter(Boolean);
	if (tokens.length > maxNossaIncidentBatchTokens) {
		return { ok: false, reason: 'too_many_tokens', incidents: [], duplicateCount: 0, invalid: [], invalidCount: 0 };
	}
	const seen = new Set<string>();
	const incidents: string[] = [];
	const invalid: string[] = [];
	let invalidCount = 0;
	let duplicateCount = 0;
	for (const token of tokens) {
		const candidate = token.replace(/^ +| +$/g, '');
		if (!candidate) continue;
		if (!/^[A-Za-z0-9_-]+$/.test(candidate)) {
			invalidCount += 1;
			if (invalid.length < maximumInvalidExamples) invalid.push(token.slice(0, 80));
			continue;
		}
		const normalized = normalizeIncident(candidate);
		if (!normalized.ok || normalized.incident.length > 32) {
			invalidCount += 1;
			if (invalid.length < maximumInvalidExamples) invalid.push(token.slice(0, 80));
			continue;
		}
		if (seen.has(normalized.incident)) {
			duplicateCount += 1;
			continue;
		}
		seen.add(normalized.incident);
		incidents.push(normalized.incident);
	}
	if (incidents.length > maxNossaIncidentBatchSize) {
		return { ok: false, reason: 'too_many_incidents', incidents, duplicateCount, invalid, invalidCount };
	}
	if (incidents.length === 0 && invalidCount === 0) {
		return { ok: false, reason: 'empty_input', incidents, duplicateCount, invalid, invalidCount };
	}
	if (invalidCount > 0) {
		return { ok: false, reason: 'invalid_incidents', incidents, duplicateCount, invalid, invalidCount };
	}
	return { ok: true, incidents, duplicateCount, invalid: [], invalidCount: 0 };
}
