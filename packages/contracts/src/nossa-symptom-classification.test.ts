import { expect, test } from 'bun:test';
import { classifyNossaSymptomCategory, resolveNossaClassificationCategory } from './nossa-symptom-classification';

test('reads an exact category from the second Symptom segment', () => {
	expect(classifyNossaSymptomCategory('null | TECHNICAL | Jaringan Tidak Layak')).toBe('TECHNICAL');
	expect(classifyNossaSymptomCategory('null | NONTECHNICAL | Permintaan Isolir')).toBe('NONTECHNICAL');
	expect(classifyNossaSymptomCategory('null | NON TECHNICAL | Permintaan Isolir')).toBe('NONTECHNICAL');
});

test('normalizes category case and whitespace', () => {
	expect(classifyNossaSymptomCategory(' |  technical  | Gangguan')).toBe('TECHNICAL');
	expect(classifyNossaSymptomCategory(' | non   technical | Permintaan')).toBe('NONTECHNICAL');
});

test('does not search descriptions or accept unknown/malformed category segments', () => {
	expect(classifyNossaSymptomCategory('null | OTHER | Technical failure')).toBeNull();
	expect(classifyNossaSymptomCategory('Technical failure')).toBeNull();
	expect(classifyNossaSymptomCategory(null)).toBeNull();
	expect(classifyNossaSymptomCategory('null')).toBeNull();
});

test('keeps a provided source classification flag ahead of the Symptom fallback', () => {
	expect(resolveNossaClassificationCategory('TECHNICAL', 'null | NONTECHNICAL | Permintaan Isolir')).toBe('TECHNICAL');
	expect(resolveNossaClassificationCategory('  ', 'null | NON TECHNICAL | Permintaan Isolir')).toBe('NONTECHNICAL');
});
