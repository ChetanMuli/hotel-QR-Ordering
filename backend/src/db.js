import mysql from 'mysql2/promise';
import { config } from './config.js';
import { flush } from './realtime.js';
export const pool = mysql.createPool({
  ...config.db,
  waitForConnections: true,
  connectionLimit: +(process.env.DB_POOL_LIMIT || (config.isProd ? 60 : 25)),
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000,
  decimalNumbers: true,
  timezone: 'Z',
});
export const q = async (sql, params = [], conn = pool) => (await conn.query(sql, params))[0];
export const one = async (sql, params = [], conn = pool) => (await q(sql, params, conn))[0] || null;
// Runs fn inside a transaction. fn(conn, emit). Realtime events are flushed only after commit.
export async function tx(fn) {
  const conn = await pool.getConnection();
  const events = [];
  const emit = (hotelId, event, payload = {}, tableId = null) => events.push({ hotelId, tableId, event, payload });
  try {
    await conn.beginTransaction();
    const result = await fn(conn, emit);
    await conn.commit();
    flush(events);
    return result;
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
}
