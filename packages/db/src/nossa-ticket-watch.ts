/** Keep every valid non-CLOSED source status under reconciliation, regardless of lifecycle. */
export function shouldKeepNossaTicketWatched(status: string, alreadyWatched: boolean): boolean {
	return status.trim().toUpperCase() !== 'CLOSED' || alreadyWatched;
}
