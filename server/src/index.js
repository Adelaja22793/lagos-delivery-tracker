import http from 'node:http';
import { config } from './config.js';
import { createApp } from './app.js';
import { initRealtime } from './realtime.js';
import { refreshActiveEtas } from './services/deliveries.js';
import { stopAll } from './services/simulator.js';
import { pool } from './db.js';

const server = http.createServer(createApp());
initRealtime(server);

// Traffic changes even when riders stand still: re-price ETAs every minute.
const etaTimer = setInterval(() => refreshActiveEtas().catch((e) => console.error('[eta refresh]', e.message)), 60_000);

server.listen(config.port, () => {
  console.log(`Lagos tracker API on http://localhost:${config.port}/api`);
});

async function shutdown() {
  clearInterval(etaTimer);
  stopAll();
  server.close();
  await pool.end();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
