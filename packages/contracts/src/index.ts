export type ReadinessState =
	| { status: 'ready' }
	| {
			status: 'not_ready';
			reason: 'database_not_configured' | 'database_unavailable' | 'database_schema_unavailable' | 'auth_origin_not_configured' | 'auth_origin_invalid' |
				'ticket_cursor_secret_not_configured' | 'ticket_cursor_secret_invalid';
		};

export { normalizeIncident } from './incident';
export type { IncidentNormalization, IncidentNormalizationError } from './incident';
export {
	maxNossaIncidentBatchInputLength,
	maxNossaIncidentBatchSize,
	maxNossaIncidentBatchTokens,
	parseNossaIncidentBatchInput
} from './nossa-incident-batch-input';
export type { NossaIncidentBatchInputError, NossaIncidentBatchInputResult } from './nossa-incident-batch-input';
export { classifyOperationalBucket, gamasTicketTypes, isGamasTicketType, OPERATIONAL_BUCKET_RULE_VERSION, resolveOperationalBucket } from './operational-bucket';
export type { OperationalBucket, OperationalBucketFacts } from './operational-bucket';
export { resolveNossaClassificationCategory } from './nossa-symptom-classification';
export {
	formatSqmUpdateReason,
	isSqmUpdateReasonCode,
	SQM_UPDATE_NOTE_MAX_LENGTH,
	SQM_UPDATE_NOTE_MIN_LENGTH,
	SQM_UPDATE_REASON_MAX_LENGTH,
	SQM_UPDATE_REASON_OPTIONS
} from './sqm-update-reason';
export type { SqmUpdateReasonCode } from './sqm-update-reason';
export { createSourceVlookupResolver, DuplicateSourceVlookupKeyError } from './source-vlookup';
export type { SourceVlookupCatalogRow, SourceVlookupKeyFamily } from './source-vlookup';
export { classifyTicketTypeCandidate } from './ticket-type-candidate';
export type { TicketTypeCandidate, TicketTypeFacts } from './ticket-type-candidate';
export { classifyTicketKpiSegment } from './ticket-kpi-segment';
export type { TicketKpiSegment, TicketKpiSegmentFacts } from './ticket-kpi-segment';
export { classifyTicketLifecycle, isTicketReopen, OPEN_TICKET_STATUSES } from './ticket-lifecycle';
export type { TicketLifecycle } from './ticket-lifecycle';
export { decideNossaTicketRefresh } from './nossa-ticket-refresh';
export type { NossaTicketIdentity, NossaTicketRefreshDecision } from './nossa-ticket-refresh';
export { inspectNossaWindowScan, splitNossaWindowAtMaximumOffset } from './nossa-window-scan';
export type { NossaWindowPage, NossaWindowSplitResult } from './nossa-window-scan';
export { buildNossaWindowPageRequestTarget } from './nossa-window-request';
export type {
	NossaWindowPageRequestTargetInput,
	NossaWindowPageRequestTargetResult
} from './nossa-window-request';
export { validateNossaWindowPageResponse } from './nossa-window-response';
export type {
	NossaWindowObservation,
	NossaWindowPageRequest,
	NossaWindowPageRejection,
	NossaWindowPageResponseError,
	NossaWindowPageResponseResult,
	NossaWindowResource,
	NossaWindowRowRejectionReason
} from './nossa-window-response';
export { projectNossaTicketSourceFields } from './nossa-ticket-projection';
export type { NossaTicketProjectionResult, NossaTicketSourceFields } from './nossa-ticket-projection';
export { mergeNossaTicketObservation } from './nossa-ticket-merge';
export { deriveNossaTicketFields, NOSSA_TICKET_DERIVED_RULE_VERSION } from './nossa-ticket-derived';
export type { NossaTicketObservationForMerge } from './nossa-ticket-merge';
export { parseSourceTimestamp } from './source-timestamp';
export type { SourceTimestampError, SourceTimestampResult } from './source-timestamp';
export { resolveTicketDisplayedMaxTtrDeadline } from './ticket-displayed-max-ttr';
export type { TicketDisplayedMaxTtrDeadline, TicketDisplayedMaxTtrFacts } from './ticket-displayed-max-ttr';
export { evaluateB2cTicketTtrCompliance } from './ticket-b2c-ttr-compliance';
export { isTselCnqTicketType } from './tsel-cnq';
export type {
	B2cTtrComplianceFacts,
	B2cTtrComplianceResult,
	B2cTtrComplianceStatus
} from './ticket-b2c-ttr-compliance';
export { resolveB2cComplianceThresholdHours } from './ticket-b2c-ttr-compliance';
export { evaluateB2bTicketTtrCompliance, resolveB2bTicketTtrThresholdHours } from './ticket-b2b-ttr-compliance';
export type { B2bTtrComplianceFacts, B2bTtrComplianceResult } from './ticket-b2b-ttr-compliance';
export { evaluateManjaTicketTtrCompliance } from './ticket-manja-ttr-compliance';
export type { ManjaTtrComplianceFacts, ManjaTtrComplianceResult } from './ticket-manja-ttr-compliance';
export { projectTicketTtrCompliance } from './ticket-ttr-compliance-projection';
export type { TicketTtrComplianceProjection, TicketTtrComplianceProjectionFacts } from './ticket-ttr-compliance-projection';
export { resolveTicketPriorityCountdown } from './ticket-priority-countdown';
export * from './ticket-priority-queue';
export * from './ticket-service-history';
export * from './ticket-analytics';
export type {
	TicketPriorityCountdownBucket,
	TicketPriorityCountdownDeadlineSource,
	TicketPriorityCountdownFacts,
	TicketPriorityCountdownResult,
	TicketPriorityCountdownState
} from './ticket-priority-countdown';
export { validateNossaExactIncidentResponse } from './nossa-incident-response';
export type { NossaExactIncidentResponseError } from './nossa-incident-response';

export { gamasReviewReasons, hasGamasParentReference } from './gamas';
export type { GamasActiveRange, GamasLevel, GamasGroup, GamasChild, GamasOverview, GamasGroupDetail, GamasReviewReason } from './gamas';

export { effectiveNossaRequestLimit, nossaBackgroundRequestLimit, nossaManagedRequestLimit, nossaRateLimitFallbackMs } from './nossa-request-policy';
export * from './nossa-historical-scan';
export * from './pengawalan';
export * from './ticket-compliance-label';

export * from './mttr-cnop';
export * from './tsel-cnop-eligibility';

export * from './role-page-access';

export * from './nossa-full-open-recovery';

export * from './nossa-incident-csv';
export * from './monitoring-duration';
export * from './iofn';
export * from './iofn-whf';
