import http from 'http';
import { config } from './config.js';
import { createApp, logger } from './app.js';
import { initRealtime } from './realtime.js';
import { startJobs } from './jobs.js';

const server = http.createServer(createApp());
initRealtime(server);
startJobs(logger);
server.listen(config.port, () => logger.info(`API + realtime listening on :${config.port}`));
