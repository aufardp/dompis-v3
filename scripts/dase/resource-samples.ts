export type ResourceSample = {
	cpuPercent: number;
	rssBytes: number;
	databaseActive: number;
	databaseWaiting: number;
};

export type ProcessResourceSample = {
	cpuPercent: number;
	rssBytes: number;
};

export type ResourceSummary = {
	sampleCount: number;
	cpuPercentP95: number;
	cpuPercentMax: number;
	rssMiBMax: number;
	databaseActiveMax: number;
	databaseWaitingSamples: number;
	databaseWaitingMax: number;
};

export function parseProcessResourceSample(output: string): ProcessResourceSample | null {
	const match = /^\s*(\d+(?:\.\d+)?)\s+(\d+)\s*$/.exec(output);
	if (!match) return null;
	const cpuPercent = Number(match[1]);
	const rssBytes = Number(match[2]) * 1024;
	if (!Number.isFinite(cpuPercent) || !Number.isSafeInteger(rssBytes) || rssBytes < 0) return null;
	return { cpuPercent, rssBytes };
}

export function summarizeResourceSamples(samples: ResourceSample[]): ResourceSummary | null {
	if (samples.length === 0) return null;
	const cpu = samples.map((sample) => sample.cpuPercent).sort((left, right) => left - right);
	return {
		sampleCount: samples.length,
		cpuPercentP95: cpu[Math.ceil(cpu.length * 0.95) - 1]!,
		cpuPercentMax: cpu.at(-1)!,
		rssMiBMax: Math.round((Math.max(...samples.map((sample) => sample.rssBytes)) / (1024 * 1024)) * 10) / 10,
		databaseActiveMax: Math.max(...samples.map((sample) => sample.databaseActive)),
		databaseWaitingSamples: samples.filter((sample) => sample.databaseWaiting > 0).length,
		databaseWaitingMax: Math.max(...samples.map((sample) => sample.databaseWaiting))
	};
}
