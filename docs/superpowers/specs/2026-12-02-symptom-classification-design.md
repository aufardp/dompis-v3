# Technical Classification from NOSSA Symptom

## Intent

Use the explicit category embedded in the second pipe-delimited segment of NOSSA `Symptom` to classify tickets as Technical or Non Technical when the source does not provide `classificationFlag`. This lets existing operational bucket rules classify NOSSA observations without guessing from descriptive text.

## Approaches

- Parse only the second `|`-delimited segment and accept normalized `TECHNICAL`, `NONTECHNICAL`, or `NON TECHNICAL`. Recommended and approved: it follows the observed NOSSA shape and avoids incidental words in descriptions.
- Search the whole `Symptom` string. Rejected because descriptions can contain the category word without using it as the category.

## Rules and constraints

- A non-empty `classificationFlag` already present in canonical/source state takes precedence.
- Otherwise parse the second segment of `Symptom`; trim and normalize case/whitespace before exact matching.
- Empty, missing, or unrecognized category remains unclassified. Do not infer from summary, classification ID, or other free text.
- Reuse the existing operational bucket decision tree; bump its rule version and the composed NOSSA derived rule version.
- Existing tickets are re-derived when they next receive an accepted NOSSA observation. Do not run a bulk historical rewrite as part of this change; record it as a separate, bounded reclassification action if needed.
- No schema change, new upstream request, or persistence of an inferred `classification_flag` column.

## Acceptance

Tests cover explicit Technical and Non Technical labels, whitespace/case variants, malformed/unknown categories, and precedence of a provided source flag. Operational bucket and composed rule version reflect the new rule. No live endpoint or persistent database operation is part of this change.
