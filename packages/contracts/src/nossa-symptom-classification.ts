export type NossaSymptomCategory = 'TECHNICAL' | 'NONTECHNICAL';

/** Reads only the explicit category token in the second pipe-delimited Symptom segment. */
export function classifyNossaSymptomCategory(symptom: string | null | undefined): NossaSymptomCategory | null {
	if (typeof symptom !== 'string') return null;
	const category = symptom.split('|')[1]?.trim().toUpperCase().replace(/\s+/g, ' ');
	if (category === 'TECHNICAL') return 'TECHNICAL';
	if (category === 'NONTECHNICAL' || category === 'NON TECHNICAL') return 'NONTECHNICAL';
	return null;
}

/** Keeps an existing source flag authoritative, using Symptom only as a fallback. */
export function resolveNossaClassificationCategory(
	classificationFlag: string | null | undefined,
	symptom: string | null | undefined
): string | null {
	const sourceFlag = classificationFlag?.trim();
	return sourceFlag || classifyNossaSymptomCategory(symptom);
}
