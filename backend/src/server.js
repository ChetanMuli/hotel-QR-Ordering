import http from 'http';
import { config } from './config.js';
import { createApp, logger } from './app.js';
import { initRealtime } from './realtime.js';
import { startJobs } from './jobs.js';
import { pool } from './db.js';

const server = http.createServer(createApp());
const io = initRealtime(server);
startJobs(logger);
server.listen(config.port, () => logger.info(`API + realtime listening on :${config.port}`));

function shutdown(sig) {
  logger.info(`Received ${sig}, shutting down gracefully...`);
  io.close();
  server.close(async () => {
    await pool.end().catch(() => {});
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
