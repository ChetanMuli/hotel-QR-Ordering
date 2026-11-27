import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { config } from '../config.js';
import { q, one } from '../db.js';
import { ah, HttpError } from '../utils.js';
import { validate, loginLimiter, auth } from '../middleware.js';
import { getHotelAccess } from '../services/subscription.js';
import { resolvePermissions } from '../permissions.js';

const r = Router();
export const issue = u => ({
  accessToken: jwt.sign({ typ: 'access', sub: u.id, hotelId: u.hotel_id, role: u.role, name: u.name, perms: resolvePermissions(u.role, u.permissions_json) }, config.jwtSecret, { expiresIn: '12h' }),
  refreshToken: jwt.sign({ typ: 'refresh', sub: u.id }, config.jwtRefreshSecret, { expiresIn: '30d' }),
});
const profile = async u => {
  const hotel = u.hotel_id ? await one('SELECT id,name,slug,brand_color,logo_url,tax_percent,discount_limit_percent,pending_alert_minutes,is_open,has_bar FROM hotels WHERE id=?', [u.hotel_id]) : null;
  const access = u.hotel_id ? await getHotelAccess(u.hotel_id) : null;
  return { user: { id: u.id, name: u.name, role: u.role, hotelId: u.hotel_id, permissions: resolvePermissions(u.role, u.permissions_json) }, hotel, subscription: access };
};
const badLogin = () => new HttpError(401, 'Invalid credentials');

r.post('/login', loginLimiter, validate(z.object({ email: z.string().email(), password: z.string().min(1) })), ah(async (req, res) => {
  const u = await one('SELECT * FROM users WHERE email=? AND is_active=1', [req.body.email.toLowerCase()]);
  if (!u || !(await bcrypt.compare(req.body.password, u.password_hash))) throw badLogin();
  res.json({ ...issue(u), ...(await profile(u)) });
}));
// Fast shift-change login for staff: hotel slug + PIN
r.post('/pin-login', loginLimiter, validate(z.object({ slug: z.string().min(1), pin: z.string().regex(/^\d{4,6}$/) })), ah(async (req, res) => {
  const users = await q(`SELECT u.* FROM users u JOIN hotels h ON h.id=u.hotel_id WHERE h.slug=? AND u.is_active=1 AND u.pin_hash IS NOT NULL`, [req.body.slug]);
  for (const u of users) if (await bcrypt.compare(req.body.pin, u.pin_hash)) return res.json({ ...issue(u), ...(await profile(u)) });
  throw badLogin();
}));
r.post('/refresh', validate(z.object({ refreshToken: z.string() })), ah(async (req, res) => {
  let p; try { p = jwt.verify(req.body.refreshToken, config.jwtRefreshSecret); } catch { throw new HttpError(401, 'Session expired'); }
  const u = await one('SELECT * FROM users WHERE id=? AND is_active=1', [p.sub]);
  if (!u) throw new HttpError(401, 'Session expired');
  res.json({ ...issue(u), ...(await profile(u)) });
}));
r.get('/me', auth, ah(async (req, res) => {
  const u = await one('SELECT * FROM users WHERE id=? AND is_active=1', [req.user.id]);
  if (!u) throw new HttpError(401, 'Session expired');
  res.json(await profile(u));
}));
export default r;
