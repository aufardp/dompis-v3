const WIB_DAY_MS = 86_400_000;
const WIB_OFFSET_MS = 25_200_000;

export function jakartaDayNumber(time: number): number {
	return Math.floor((time + WIB_OFFSET_MS) / WIB_DAY_MS);
}

export function isTodayInJakarta(asOf: string): boolean {
	return jakartaDayNumber(Date.parse(asOf)) === jakartaDayNumber(Date.now());
}
