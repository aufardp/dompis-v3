import type { NossaTicketDisplayDetails, NossaTicketSourceFields } from './nossa-ticket-projection';
import { readNossaTselTopPriority } from './ticket-type-candidate';

export interface NossaTicketObservationForMerge {
	readonly incident: string;
	readonly status: string;
	readonly fields: NossaTicketSourceFields;
	readonly displayDetails?: NossaTicketDisplayDetails;
	/** Full upstream data[] item, kept internally and never returned by ticket DTOs. */
	readonly sourcePayload?: Readonly<Record<string, unknown>>;
}

/** Merge only present source keys, then recompute deterministic derived fields from the effective state. */
export function mergeNossaTicketObservation<Derived extends object>(
	previous: Readonly<Record<string, unknown>> | null,
	observation: NossaTicketObservationForMerge,
	derive: (effectiveSourceState: Readonly<Record<string, unknown>>) => Derived
): Readonly<Record<string, unknown>> {
	if (previous !== null && previous.incident !== observation.incident) {
		throw new Error('nossa_ticket_incident_mismatch');
	}
	if (observation.fields.status !== observation.status) {
		throw new Error('nossa_ticket_status_mismatch');
	}
	const previousDetails = previous?.displayDetails as NossaTicketDisplayDetails | null | undefined;
	const incoming = observation.displayDetails;
	const gamas = incoming?.gamas || previousDetails?.gamas ? {
		...previousDetails?.gamas, ...incoming?.gamas,
		counts: { ...previousDetails?.gamas?.counts, ...incoming?.gamas?.counts }
	} : undefined;
	const effectiveSourceState: Record<string, unknown> = {
		...(previous ?? {}),
		...observation.fields,
		...(observation.displayDetails === undefined ? {} : { displayDetails: { ...incoming, ...(gamas ? { gamas } : {}) } }),
		...(observation.sourcePayload === undefined ? {} : { sourcePayload: observation.sourcePayload }),
		incident: observation.incident,
		status: observation.status
	};
	const serviceType = effectiveSourceState.serviceType;
	if (typeof serviceType === 'string' && serviceType.trim().toUpperCase() === 'SITE') {
		// Keep the known priority across sparse observations without changing the retained source row.
		const incomingPriority = readNossaTselTopPriority(observation.sourcePayload);
		const previousServiceType = previous?.serviceType;
		let previousPriority: ReturnType<typeof readNossaTselTopPriority>;
		if (typeof previousServiceType === 'string' && previousServiceType.trim().toUpperCase() === 'SITE') {
			previousPriority = previousDetails?.tselTopPriority === undefined
				? readNossaTselTopPriority(previous?.sourcePayload) : previousDetails.tselTopPriority;
		}
		const priority = incomingPriority === undefined ? previousPriority : incomingPriority;
		const details = (effectiveSourceState.displayDetails as NossaTicketDisplayDetails | null | undefined) ?? {};
		if (priority || previousPriority || previousDetails?.tselTopPriority !== undefined) {
			effectiveSourceState.displayDetails = { ...details, tselTopPriority: priority ?? null };
		}
	}
	const previousSqmUpdateReason = previous?.sqmUpdateReason;
	const hasPreviousSqmUpdateReason = typeof previousSqmUpdateReason === 'string' && previousSqmUpdateReason.trim().length > 0;
	if (hasPreviousSqmUpdateReason) {
		effectiveSourceState.sqmUpdateReason = previousSqmUpdateReason;
	}
	const merged: Record<string, unknown> = { ...effectiveSourceState, ...derive(effectiveSourceState) };
	merged.incident = observation.incident;
	merged.status = observation.status;
	if (hasPreviousSqmUpdateReason) merged.sqmUpdateReason = previousSqmUpdateReason;
	if (previous !== null) {
		for (const field of [
			'id', 'createdAt', 'updatedAt', 'dataOrigin', 'migratedAt', 'version',
			'legacyArchiveId', 'legacyPayload', 'ticketLegacyArchiveId'
		]) {
			if (Object.hasOwn(previous, field)) merged[field] = previous[field];
		}
	}
	return merged;
}
