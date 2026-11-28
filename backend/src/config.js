import 'dotenv/config';
const env = process.env;
export const config = {
  port: +(env.PORT || 4000),
  isProd: env.NODE_ENV === 'production',
  db: { host: env.DB_HOST || '127.0.0.1', port: +(env.DB_PORT || 3306), user: env.DB_USER || 'hotelqr', password: env.DB_PASSWORD || '', database: env.DB_NAME || 'hotelqr' },
  jwtSecret: env.JWT_SECRET || 'dev-access-secret',
  jwtRefreshSecret: env.JWT_REFRESH_SECRET || 'dev-refresh-secret',
  encKey: env.ENCRYPTION_KEY || 'dev-encryption-key-change-me-please',
  appUrl: (env.APP_URL || 'http://localhost:5173').replace(/\/+$/, ''),
  corsOrigins: (env.CORS_ORIGINS || env.APP_URL || 'http://localhost:5173').split(',').map(s => s.trim().replace(/\/+$/, '')),
  superAdmin: { email: env.SUPER_ADMIN_EMAIL || 'super@hotelqr.local', password: env.SUPER_ADMIN_PASSWORD || 'Super@12345' },
};
if (config.isProd && /change-me|dev-/.test(config.jwtSecret + config.jwtRefreshSecret + config.encKey)) {
  throw new Error('Refusing to start in production with default secrets. Set JWT_SECRET, JWT_REFRESH_SECRET, ENCRYPTION_KEY.');
}
