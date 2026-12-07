import { resolveScratchApiTarget } from './benchmark-target';

const target = Bun.argv[2];
const { apiPath } = await resolveScratchApiTarget(target ?? '');

let previousCpu = process.cpuUsage();
let previousTime = performance.now();
setInterval(() => {
	const currentTime = performance.now();
	const currentCpu = process.cpuUsage();
	const deltaCpu = process.cpuUsage(previousCpu);
	const elapsedMs = currentTime - previousTime;
	const cpuPercent = ((deltaCpu.user + deltaCpu.system) / 1000 / elapsedMs) * 100;
	previousCpu = currentCpu;
	previousTime = currentTime;
	const rssKiB = Math.round(process.memoryUsage().rss / 1024);
	console.log(`DASE_RESOURCE ${cpuPercent.toFixed(2)} ${rssKiB}`);
}, 1000);

await import(apiPath);

export {};
