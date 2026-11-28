import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { ZodError } from 'zod';
import { config } from './config.js';
import { one } from './db.js';
import { HttpError, forbidden } from './utils.js';
import { getHotelAccess } from './services/subscription.js';
import { resolvePermissions } from './permissions.js';

const bearer = req => (req.headers.authorization || '').replace(/^Bearer /, '') || req.query.access_token || null;

// Staff authentication. hotelId ALWAYS comes from the token (only SUPER_ADMIN can target a hotel via x-hotel-id).
export function auth(req, res, next) {
  try {
    const p = jwt.verify(bearer(req) || '', config.jwtSecret);
    if (p.typ !== 'access') throw new Error('bad type');
    let hotelId = p.hotelId;
    if (p.role === 'SUPER_ADMIN') {
      const target = req.headers['x-hotel-id'] || req.query.hotelId;
      if (target && Number.isInteger(+target) && +target > 0) hotelId = +target;
    }
    req.user = { id: p.sub, hotelId, role: p.role, name: p.name, permissions: p.perms || resolvePermissions(p.role) };
    next();
  } catch { next(new HttpError(401, 'Please log in again', 'UNAUTHORIZED')); }
}

export const requireRole = (...roles) => (req, res, next) =>
  (roles.includes(req.user.role) || (req.user.role === 'SUPER_ADMIN' && req.user.hotelId))
    ? next()
    : next(forbidden('You do not have permission for this action', 'FORBIDDEN'));

// Checks dynamic user permission (loading latest permissions_json from DB so changes apply immediately).
export const requirePerm = (...perms) => async (req, res, next) => {
  try {
    if (req.user.role === 'SUPER_ADMIN') return next();
    const u = await one('SELECT role, permissions_json FROM users WHERE id=? AND is_active=1', [req.user.id]);
    if (!u) return next(new HttpError(401, 'Please log in again', 'UNAUTHORIZED'));
    const resolved = resolvePermissions(u.role, u.permissions_json);
    req.user.permissions = resolved;
    if (perms.some(p => resolved[p])) return next();
    return next(forbidden('You do not have permission for this action', 'FORBIDDEN'));
  } catch (e) { next(e); }
};

// Blocks staff APIs when the subscription is expired/suspended (after the grace period).
export async function subscriptionGuard(req, res, next) {
  try {
    if (req.user.role === 'SUPER_ADMIN') return next();
    const a = await getHotelAccess(req.user.hotelId);
    req.access = a;
    if (!a.staffAllowed) return next(new HttpError(402, a.message, 'SUBSCRIPTION_' + a.status));
    next();
  } catch (e) { next(e); }
}

// Guest (customer) token issued by the QR scan endpoint. hotelId/tableId come from the QR token lookup.
export function guestAuth(req, res, next) {
  try {
    const p = jwt.verify(bearer(req) || '', config.jwtSecret);
    if (p.typ !== 'guest') throw new Error('bad type');
    req.guest = { hotelId: p.hotelId, tableId: p.tableId };
    next();
  } catch { next(new HttpError(401, 'Session expired. Please scan the QR again.', 'GUEST_EXPIRED')); }
}

export const validate = schema => (req, res, next) => {
  try { req.body = schema.parse(req.body); next(); } catch (e) { next(e); }
};

export const publicLimiter = rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests, slow down.' } });
export const orderLimiter = rateLimit({
  windowMs: 60_000,
  limit: 40,
  keyGenerator: req => req.guest ? `g:${req.guest.hotelId}:${req.guest.tableId}` : req.ip,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, slow down.' },
});
export const loginLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many login attempts. Try later.' } });

export function errorHandler(logger) {
  return (err, req, res, _next) => {
    if (err instanceof ZodError) return res.status(400).json({ error: 'Invalid input', details: err.issues.map(i => `${i.path.join('.')}: ${i.message}`) });
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, code: err.code });
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Duplicate entry', code: 'DUPLICATE' });
    logger?.error({ err }, 'unhandled error');
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  };
}
