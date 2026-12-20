import { createApp } from './app';
import { database } from '@dompis/db';
import { startSyncWatchdog } from './sync-alerts';

const configuredPort = Number(Bun.env.API_PORT ?? '3000');
const port = Number.isInteger(configuredPort) && configuredPort > 0 && configuredPort <= 65535
	? configuredPort
	: 3000;
const hostname = Bun.env.API_HOST ?? '127.0.0.1';

const app = createApp();
const stopWatchdog = startSyncWatchdog(database);
process.once('SIGTERM', stopWatchdog);
process.once('SIGINT', stopWatchdog);
app.listen({ hostname, port });
console.info({ event: 'api_started', hostname, port });
