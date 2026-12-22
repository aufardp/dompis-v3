export const nossaManagedRequestLimit = 40;
export const nossaBackgroundRequestLimit = 8;
export const nossaRateLimitFallbackMs = 60_000;

export function effectiveNossaRequestLimit(configuredRate: number): number {
	return Math.min(configuredRate, nossaManagedRequestLimit);
}
