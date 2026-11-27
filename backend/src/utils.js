import crypto from 'crypto';
import { config } from './config.js';
export class HttpError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}
export const bad = (m, code) => new HttpError(400, m, code);
export const forbidden = (m = 'Not allowed', code) => new HttpError(403, m, code);
export const notFound = (m = 'Not found') => new HttpError(404, m);
export const conflict = (m, code) => new HttpError(409, m, code);
export const ah = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export const r2 = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export const newToken = (bytes = 24) => crypto.randomBytes(bytes).toString('hex');
const key = crypto.createHash('sha256').update(config.encKey).digest();
export function encrypt(text) {
  if (text == null || text === '') return null;
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64');
}
export function decrypt(b64) {
  if (!b64) return null;
  const buf = Buffer.from(b64, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12));
  d.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString('utf8');
}
export async function audit(conn, { hotelId, userId = null, action, entity = null, entityId = null, before = null, after = null, reason = null }) {
  await conn.query('INSERT INTO audit_logs (hotel_id,user_id,action,entity,entity_id,before_json,after_json,reason) VALUES (?,?,?,?,?,?,?,?)',
    [hotelId, userId, action, entity, entityId, before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null, reason]);
}
export const slugify = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
