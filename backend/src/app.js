import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import helmet from 'helmet';
import cors from 'cors';
import pino from 'pino';
import pinoHttp from 'pino-http';
import { config } from './config.js';
import { one } from './db.js';
import { publicLimiter, errorHandler } from './middleware.js';
import authRoutes from './routes/auth.js';
import { publicRouter, guestRouter } from './routes/public.js';
import staffRoutes from './routes/staff.js';
import ownerRoutes from './routes/owner.js';
import adminRoutes from './routes/admin.js';
import reportRoutes from './routes/reports.js';
import webhookRoutes from './routes/webhooks.js';
import devRoutes from './routes/dev.js';

const uploadDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../uploads');
fs.mkdirSync(uploadDir, { recursive: true });

export const logger = pino({ level: process.env.LOG_LEVEL || (process.env.NODE_ENV === 'test' ? 'silent' : 'info') });
export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: (o, cb) => cb(null, !o || config.corsOrigins.includes(o)), credentials: true }));
  app.use(pinoHttp({ logger, autoLogging: { ignore: req => req.url === '/api/health' } }));
  app.use(express.json({ limit: '2mb', verify: (req, _res, buf) => { req.rawBody = buf; } })); // rawBody needed for webhook signature
  app.get('/api/health', async (_req, res) => {
    try { await one('SELECT 1 ok'); res.json({ ok: true, db: 'up' }); }
    catch { res.status(503).json({ ok: false, db: 'down' }); }
  });
  app.use('/api/uploads', express.static(uploadDir, { maxAge: '7d' }));
  app.use('/api/webhooks', webhookRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/public', publicLimiter, publicRouter);
  app.use('/api/guest', publicLimiter, guestRouter);
  app.use('/api/staff', staffRoutes);
  app.use('/api/owner', ownerRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/admin', adminRoutes);
  if (!config.isProd) app.use('/api/dev', devRoutes); // demo helpers, never mounted in production
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
  app.use(errorHandler(logger));
  return app;
}
