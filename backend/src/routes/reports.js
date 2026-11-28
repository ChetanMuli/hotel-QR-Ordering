import { Router } from 'express';
import { z } from 'zod';
import { q, one, tx } from '../db.js';
import { ah, bad, forbidden, audit, r2 } from '../utils.js';
import { auth, subscriptionGuard, requirePerm, validate } from '../middleware.js';
import { toCsv, tablePdf, tableXlsx } from '../services/pdf.js';

const r = Router();
r.use(auth, subscriptionGuard, requirePerm('view_reports'));
r.use(ah(async (req, res, next) => { if (req.user.role !== 'SUPER_ADMIN' && req.access && !req.access.limits?.reports) throw forbidden('Reports are not included in your plan', 'PLAN_LIMIT'); next(); }));

const REPORT_TITLES = {
  'sales-by-day': 'Daily Sales Summary',
  'sales-by-week': 'Weekly Sales Summary',
  'sales-by-month': 'Monthly Sales Summary',
  'payment-modes': 'Payment Mode Breakdown',
  'top-items': 'Top Selling Items',
  'bottom-items': 'Least Selling Items',
  'category-sales': 'Category Sales Report',
  'peak-hours': 'Peak Hours Analysis',
  'table-turnover': 'Table Turnover & Revenue',
  'staff-report': 'Staff Collection & Orders Report',
  'discounts-cancellations': 'Discounts & Cancellations Report',
  feedback: 'Customer Feedback Report',
};

// Range: from/to are local (hotel timezone) dates; defaults to last 30 days. Everything is based on PAID bills.
async function range(req) {
  const h = await one('SELECT name, tz_offset_minutes tz FROM hotels WHERE id=?', [req.user.hotelId]);
  const to = /^\d{4}-\d{2}-\d{2}$/.test(req.query.to || '') ? req.query.to : new Date(Date.now() + h.tz * 60000).toISOString().slice(0, 10);
  const from = /^\d{4}-\d{2}-\d{2}$/.test(req.query.from || '') ? req.query.from : new Date(Date.parse(to) - 29 * 86400000).toISOString().slice(0, 10);
  // convert local day boundaries to UTC datetimes
  const toUtc = d => new Date(Date.parse(d) - h.tz * 60000).toISOString().slice(0, 19).replace('T', ' ');
  return { hotelName: h.name, tz: h.tz, from, to, start: toUtc(from), end: toUtc(new Date(Date.parse(to) + 86400000).toISOString().slice(0, 10)) };
}
async function send(req, res, name, rows, extra = {}, g = null) {
  const f = req.query.format;
  const title = REPORT_TITLES[name] || name;
  const meta = g ? { hotelName: g.hotelName, period: `${g.from} to ${g.to}` } : {};
  if (f === 'csv') { res.setHeader('Content-Disposition', `attachment; filename="${name}.csv"`); return res.type('text/csv').send(toCsv(rows)); }
  if (f === 'xlsx') {
    res.setHeader('Content-Disposition', `attachment; filename="${name}.xlsx"`);
    res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    return await tableXlsx(title, rows, res, meta);
  }
  if (f === 'pdf') { res.setHeader('Content-Disposition', `attachment; filename="${name}.pdf"`); res.type('pdf'); return tablePdf(title, rows, res, meta); }
  res.json({ rows, ...extra });
}

r.get('/summary', ah(async (req, res) => {
  const g = await range(req); const grp = req.query.group || 'day';
  const expr = { day: 'DATE(DATE_ADD(paid_at, INTERVAL ? MINUTE))', week: "DATE_FORMAT(DATE_SUB(DATE(DATE_ADD(paid_at, INTERVAL ? MINUTE)), INTERVAL WEEKDAY(DATE_ADD(paid_at, INTERVAL ? MINUTE)) DAY), '%Y-%m-%d')", month: "DATE_FORMAT(DATE_ADD(paid_at, INTERVAL ? MINUTE), '%Y-%m')" }[grp];
  if (!expr) throw bad('group must be day, week or month');
  const params = grp === 'week' ? [g.tz, g.tz] : [g.tz];
  const rows = await q(`SELECT ${expr} period, COUNT(*) bills, ROUND(SUM(total),2) revenue, ROUND(AVG(total),2) avg_bill, ROUND(SUM(discount),2) discounts, ROUND(SUM(tax),2) tax
    FROM bills WHERE hotel_id=? AND status='PAID' AND paid_at>=? AND paid_at<? GROUP BY period ORDER BY period`, [...params, req.user.hotelId, g.start, g.end]);
  await send(req, res, `sales-by-${grp}`, rows, { totals: { bills: rows.reduce((a, x) => a + x.bills, 0), revenue: r2(rows.reduce((a, x) => a + x.revenue, 0)) } }, g);
}));
r.get('/payment-modes', ah(async (req, res) => {
  const g = await range(req);
  const rows = await q(`SELECT p.mode, IF(p.is_manual=1,'MANUAL (staff)','GATEWAY (auto)') confirmation, COUNT(*) payments, ROUND(SUM(p.amount),2) amount
    FROM payments p JOIN bills b ON b.id=p.bill_id WHERE p.hotel_id=? AND p.status='SUCCESS' AND b.status='PAID' AND b.paid_at>=? AND b.paid_at<? GROUP BY p.mode, p.is_manual`, [req.user.hotelId, g.start, g.end]);
  await send(req, res, 'payment-modes', rows, {}, g);
}));
const itemsBase = `FROM order_items oi JOIN orders o ON o.id=oi.order_id JOIN bills b ON b.session_id=o.session_id AND b.status='PAID'
  WHERE oi.hotel_id=? AND oi.status<>'CANCELLED' AND b.paid_at>=? AND b.paid_at<?`;
r.get('/items', ah(async (req, res) => {
  const g = await range(req); const dir = req.query.order === 'asc' ? 'ASC' : 'DESC';
  const rows = await q(`SELECT oi.name item, SUM(oi.qty) qty, ROUND(SUM(oi.line_total),2) sales ${itemsBase} GROUP BY oi.menu_item_id, oi.name ORDER BY qty ${dir} LIMIT 50`, [req.user.hotelId, g.start, g.end]);
  await send(req, res, dir === 'DESC' ? 'top-items' : 'bottom-items', rows, {}, g);
}));
r.get('/categories', ah(async (req, res) => {
  const g = await range(req);
  const rows = await q(`SELECT c.name category, SUM(oi.qty) qty, ROUND(SUM(oi.line_total),2) sales ${itemsBase.replace('FROM order_items oi', 'FROM order_items oi JOIN menu_items mi ON mi.id=oi.menu_item_id JOIN categories c ON c.id=mi.category_id')} GROUP BY c.id, c.name ORDER BY sales DESC`, [req.user.hotelId, g.start, g.end]);
  await send(req, res, 'category-sales', rows, {}, g);
}));
r.get('/peak-hours', ah(async (req, res) => {
  const g = await range(req);
  const rows = await q(`SELECT HOUR(DATE_ADD(paid_at, INTERVAL ? MINUTE)) hour, COUNT(*) bills, ROUND(SUM(total),2) revenue FROM bills WHERE hotel_id=? AND status='PAID' AND paid_at>=? AND paid_at<? GROUP BY hour ORDER BY hour`, [g.tz, req.user.hotelId, g.start, g.end]);
  await send(req, res, 'peak-hours', rows, {}, g);
}));
r.get('/tables', ah(async (req, res) => {
  const g = await range(req);
  const rows = await q(`SELECT t.number \`table\`, COUNT(*) sessions, ROUND(SUM(b.total),2) revenue, ROUND(AVG(TIMESTAMPDIFF(MINUTE,s.opened_at,s.closed_at)),1) avg_turnover_min
    FROM bills b JOIN table_sessions s ON s.id=b.session_id JOIN dining_tables t ON t.id=s.table_id WHERE b.hotel_id=? AND b.status='PAID' AND b.paid_at>=? AND b.paid_at<? GROUP BY t.id, t.number ORDER BY revenue DESC`, [req.user.hotelId, g.start, g.end]);
  await send(req, res, 'table-turnover', rows, {}, g);
}));
r.get('/staff', ah(async (req, res) => {
  const g = await range(req);
  const rows = await q(`SELECT u.name staff, u.role,
      (SELECT COUNT(*) FROM orders o WHERE o.created_by=u.id AND o.created_at>=? AND o.created_at<?) orders_taken,
      (SELECT COUNT(*) FROM payments p WHERE p.confirmed_user_id=u.id AND p.status='SUCCESS' AND p.confirmed_at>=? AND p.confirmed_at<?) payments_taken,
      (SELECT COALESCE(ROUND(SUM(p.amount),2),0) FROM payments p WHERE p.confirmed_user_id=u.id AND p.status='SUCCESS' AND p.confirmed_at>=? AND p.confirmed_at<?) amount_collected
    FROM users u WHERE u.hotel_id=? ORDER BY amount_collected DESC`, [g.start, g.end, g.start, g.end, g.start, g.end, req.user.hotelId]);
  await send(req, res, 'staff-report', rows, {}, g);
}));
r.get('/discounts-cancellations', ah(async (req, res) => {
  const g = await range(req);
  const rows = await q(`SELECT 'Discount' type, b.bill_number ref, b.discount amount, NULL reason, b.paid_at at FROM bills b WHERE b.hotel_id=? AND b.discount>0 AND b.paid_at>=? AND b.paid_at<?
    UNION ALL SELECT 'Cancelled item', oi.name, oi.line_total, oi.cancel_reason, oi.created_at FROM order_items oi WHERE oi.hotel_id=? AND oi.status='CANCELLED' AND oi.created_at>=? AND oi.created_at<? ORDER BY at DESC`,
    [req.user.hotelId, g.start, g.end, req.user.hotelId, g.start, g.end]);
  await send(req, res, 'discounts-cancellations', rows, {}, g);
}));
// Daily closing: system cash vs counted cash
r.get('/closing', ah(async (req, res) => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : null;
  const g = await range({ ...req, query: { from: date, to: date } });
  const sums = await q(`SELECT p.mode, ROUND(SUM(p.amount),2) amount FROM payments p WHERE p.hotel_id=? AND p.status='SUCCESS' AND p.confirmed_at>=? AND p.confirmed_at<? GROUP BY p.mode`, [req.user.hotelId, g.start, g.end]);
  const b = await one("SELECT COUNT(*) bills, COALESCE(SUM(discount),0) discounts FROM bills WHERE hotel_id=? AND status='PAID' AND paid_at>=? AND paid_at<?", [req.user.hotelId, g.start, g.end]);
  const c = await one("SELECT COUNT(*) n FROM order_items WHERE hotel_id=? AND status='CANCELLED' AND created_at>=? AND created_at<?", [req.user.hotelId, g.start, g.end]);
  const done = await one('SELECT * FROM daily_closings WHERE hotel_id=? AND closing_date=?', [req.user.hotelId, g.from]);
  const by = m => sums.find(s => s.mode === m)?.amount || 0;
  res.json({ date: g.from, systemCash: by('CASH'), online: by('ONLINE'), card: by('CARD'), bills: b.bills, discounts: b.discounts, cancellations: c.n, closing: done });
}));
r.post('/closing', validate(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), counted_cash: z.number().min(0), note: z.string().max(255).optional() })), ah(async (req, res) => {
  const g = await range({ ...req, query: { from: req.body.date, to: req.body.date } });
  const { amount } = (await one("SELECT COALESCE(ROUND(SUM(amount),2),0) amount FROM payments WHERE hotel_id=? AND status='SUCCESS' AND mode='CASH' AND confirmed_at>=? AND confirmed_at<?", [req.user.hotelId, g.start, g.end]));
  await tx(async conn => {
    await conn.query('INSERT INTO daily_closings (hotel_id,closing_date,system_cash,counted_cash,difference,note,closed_by) VALUES (?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE counted_cash=VALUES(counted_cash), system_cash=VALUES(system_cash), difference=VALUES(difference), note=VALUES(note), closed_by=VALUES(closed_by)',
      [req.user.hotelId, req.body.date, amount, req.body.counted_cash, r2(req.body.counted_cash - amount), req.body.note || null, req.user.id]);
    await audit(conn, { hotelId: req.user.hotelId, userId: req.user.id, action: 'DAILY_CLOSING', after: { date: req.body.date, system: amount, counted: req.body.counted_cash } });
  });
  res.json({ systemCash: amount, difference: r2(req.body.counted_cash - amount) });
}));
r.get('/feedback', ah(async (req, res) => {
  const g = await range(req);
  const rows = await q('SELECT rating, comment, created_at FROM feedback WHERE hotel_id=? AND created_at>=? AND created_at<? ORDER BY id DESC LIMIT 200', [req.user.hotelId, g.start, g.end]);
  await send(req, res, 'feedback', rows, {}, g);
}));
export default r;
