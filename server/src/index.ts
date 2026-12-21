import { loadEnv } from './config/env.js';
import { closeDbPool } from './db/pool.js';
import { createApp } from './app.js';

const env = loadEnv();
const app = createApp();

const server = app.listen(env.port, () => {
  console.log(
    `[server] Bosque Inn API listening on http://localhost:${env.port} (env=${env.nodeEnv}, tz=${env.hotelTimezone})`
  );
});

async function shutdown(signal: string) {
  console.log(`[server] Received ${signal}, closing gracefully...`);
  server.close(async () => {
    await closeDbPool();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
