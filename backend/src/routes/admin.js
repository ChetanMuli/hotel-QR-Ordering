import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { q, one, tx } from '../db.js';
import { ah, bad, notFound, newToken, slugify, audit } from '../utils.js';
import { auth, requireRole, validate } from '../middleware.js';
import { computeStatus, getHotelAccess } from '../services/subscription.js';

const r = Router();
r.use(auth, requireRole('SUPER_ADMIN'));
const DAY = 86400000;
const iso = d => d.toISOString().slice(0, 10);
const addMonths = (from, m) => { const d = new Date(from); d.setUTCMonth(d.getUTCMonth() + m); return d; };

function enrichHotelRow(h, now = Date.now()) {
  const effectiveStatus = h.end_date ? computeStatus(h, h.is_active, now) : 'EXPIRED';
  const daysLeft = h.end_date ? Math.ceil((new Date(h.end_date).getTime() + DAY - now) / DAY) : -999;
  return { ...h, tables: +h.tables || 0, revenue: +h.revenue || 0, effectiveStatus, daysLeft };
}

r.get('/plans', ah(async (req, res) => res.json(await q('SELECT p.*, (SELECT COUNT(*) FROM subscriptions s WHERE s.plan_id=p.id) hotels_count FROM plans p ORDER BY p.price_monthly'))));
r.put('/plans/:id', validate(z.object({ max_tables: z.number().int().min(1), max_staff: z.number().int().min(1), online_payments: z.boolean(), multi_language: z.boolean(), reports: z.boolean(), price_monthly: z.number().min(0) })), ah(async (req, res) => {
  const b = req.body; await q('UPDATE plans SET max_tables=?,max_staff=?,online_payments=?,multi_language=?,reports=?,price_monthly=? WHERE id=?', [b.max_tables, b.max_staff, +b.online_payments, +b.multi_language, +b.reports, b.price_monthly, +req.params.id]); res.json({ ok: true });
}));

// Lightweight index for dropdowns / hotel pickers even at 200+ hotels
r.get('/hotels/options', ah(async (req, res) => {
  res.json(await q(`SELECT h.id, h.name, h.slug, h.upi_id, s.plan_id, p.price_monthly plan_price
    FROM hotels h LEFT JOIN subscriptions s ON s.hotel_id=h.id LEFT JOIN plans p ON p.id=s.plan_id ORDER BY h.name`));
}));

r.get('/hotels', ah(async (req, res) => {
  const search = String(req.query.q || '').trim();
  const statusFilter = String(req.query.status || 'ALL').toUpperCase();
  const planId = req.query.plan_id && req.query.plan_id !== 'ALL' ? +req.query.plan_id : null;
  const upiFilter = String(req.query.upi || 'ALL').toUpperCase();
  const sort = String(req.query.sort || 'newest');

  const where = ['1=1'];
  const params = [];
  if (search) {
    where.push('(h.name LIKE ? OR h.slug LIKE ? OR h.upi_id LIKE ? OR h.bank_name LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like, like);
  }
  if (planId) { where.push('s.plan_id=?'); params.push(planId); }
  if (upiFilter === 'LINKED') where.push("h.upi_id IS NOT NULL AND h.upi_id<>''");
  if (upiFilter === 'MISSING') where.push("(h.upi_id IS NULL OR h.upi_id='')");

  const orderBy = {
    revenue: 'revenue DESC, h.id DESC',
    expiry: 's.end_date ASC, h.id DESC',
    name: 'h.name ASC',
  }[sort] || 'h.id DESC';

  const rawRows = await q(`SELECT h.id,h.name,h.slug,h.has_bar,h.upi_id,h.upi_name,h.bank_account_name,h.bank_name,h.bank_account_number,h.bank_ifsc,h.gateway_provider,h.brand_color,h.is_active,h.created_at,
      s.plan_id,p.name plan,p.price_monthly plan_price,p.max_tables,p.max_staff,s.start_date,s.end_date,s.status,s.grace_days,
      COALESCE(dt.cnt, 0) tables, COALESCE(br.rev, 0) revenue
    FROM hotels h
    LEFT JOIN subscriptions s ON s.hotel_id=h.id
    LEFT JOIN plans p ON p.id=s.plan_id
    LEFT JOIN (SELECT hotel_id, COUNT(*) cnt FROM dining_tables WHERE is_deleted=0 GROUP BY hotel_id) dt ON dt.hotel_id=h.id
    LEFT JOIN (SELECT hotel_id, SUM(total) rev FROM bills WHERE status='PAID' GROUP BY hotel_id) br ON br.hotel_id=h.id
    WHERE ${where.join(' AND ')}
    ORDER BY ${orderBy}`, params);

  const now = Date.now();
  let rows = rawRows.map(h => enrichHotelRow(h, now));
  if (statusFilter === 'EXPIRING_SOON') rows = rows.filter(h => h.effectiveStatus === 'ACTIVE' && h.daysLeft >= 0 && h.daysLeft <= 14);
  else if (statusFilter !== 'ALL') rows = rows.filter(h => h.effectiveStatus === statusFilter);

  if (req.query.page !== undefined || req.query.limit !== undefined) {
    const page = Math.max(1, +(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, +(req.query.limit || 24)));
    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const items = rows.slice((safePage - 1) * limit, safePage * limit);
    return res.json({ items, total, page: safePage, limit, totalPages });
  }
  res.json(rows);
}));
r.post('/hotels', validate(z.object({ name: z.string().min(1).max(150), slug: z.string().max(80).optional(), plan_id: z.number().int(), months: z.number().int().min(1).max(36).default(1),
  owner_name: z.string().min(1), owner_email: z.string().email(), owner_password: z.string().min(8), amount_paid: z.number().min(0).default(0), initial_tables: z.number().int().min(0).max(50).default(0),
  has_bar: z.boolean().default(true), seed_bar_menu: z.boolean().default(false), table_floor: z.string().min(1).max(40).default('Ground Floor'), table_area: z.string().min(1).max(50).default('Main Hall'),
  upi_id: z.string().max(120).optional(), bank_account_name: z.string().max(120).optional(), bank_name: z.string().max(120).optional(), bank_account_number: z.string().max(40).optional(), bank_ifsc: z.string().max(20).optional(),
  brand_color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#EA580C') })), ah(async (req, res) => {
  const b = req.body; const slug = slugify(b.slug || b.name);
  if (!slug) throw bad('Invalid name');
  const out = await tx(async conn => {
    if (await one('SELECT id FROM hotels WHERE slug=?', [slug], conn)) throw bad('Slug already used');
    const plan = await one('SELECT * FROM plans WHERE id=?', [b.plan_id], conn);
    if (!plan) throw bad('Invalid plan');
    if (b.initial_tables > plan.max_tables) throw bad(`Initial tables (${b.initial_tables}) exceeds ${plan.name} plan limit (${plan.max_tables})`);
    const [h] = await conn.query('INSERT INTO hotels (name,slug,webhook_key,has_bar,upi_id,upi_name,bank_account_name,bank_name,bank_account_number,bank_ifsc,brand_color) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      [b.name, slug, newToken(16), b.has_bar ? 1 : 0, b.upi_id?.trim() || null, b.bank_account_name?.trim() || b.name, b.bank_account_name?.trim() || null, b.bank_name?.trim() || null, b.bank_account_number?.trim() || null, b.bank_ifsc?.trim().toUpperCase() || null, b.brand_color]);
    await conn.query('INSERT INTO subscriptions (hotel_id,plan_id,start_date,end_date) VALUES (?,?,?,?)', [h.insertId, b.plan_id, iso(new Date()), iso(addMonths(new Date(), b.months))]);
    await conn.query('INSERT INTO users (hotel_id,name,email,password_hash,role) VALUES (?,?,?,?,?)', [h.insertId, b.owner_name, b.owner_email.toLowerCase(), await bcrypt.hash(b.owner_password, 10), 'OWNER']);
    for (let i = 1; i <= b.initial_tables; i++) await conn.query('INSERT INTO dining_tables (hotel_id,number,floor,area,qr_token) VALUES (?,?,?,?,?)', [h.insertId, String(i), b.table_floor, b.table_area, newToken()]);
    if (b.has_bar && b.seed_bar_menu) {
      const [c] = await conn.query("INSERT INTO categories (hotel_id,name,name_mr,name_hi,station,sort_order) VALUES (?,'Bar & Alcoholic Drinks','बार आणि पेये','बार और पेय','BAR',0)", [h.insertId]);
      for (const [dn, dp, img] of [['Fresh Lime Soda', 80, '/dishes/lime-soda.svg'], ['Classic Mojito', 180, '/dishes/mojito.svg'], ['Craft Beer (Pint)', 240, '/dishes/beer.svg']]) {
        await conn.query('INSERT INTO menu_items (hotel_id,category_id,name,price,is_veg,image_url) VALUES (?,?,?,?,1,?)', [h.insertId, c.insertId, dn, dp, img]);
      }
      const [wk] = await conn.query('INSERT INTO menu_items (hotel_id,category_id,name,price,is_veg,image_url) VALUES (?,?,?,?,1,?)', [h.insertId, c.insertId, 'Reserve Blended Whisky', 320, '/dishes/whisky.svg']);
      await conn.query("INSERT INTO item_options (hotel_id,item_id,type,name,price_delta) VALUES (?,?,'VARIANT','30 ml',-130),(?,?,'VARIANT','60 ml',0),(?,?,'VARIANT','90 ml',130),(?,?,'VARIANT','180 ml',520)",
        [h.insertId, wk.insertId, h.insertId, wk.insertId, h.insertId, wk.insertId, h.insertId, wk.insertId]);
    }
    if (b.amount_paid > 0) await conn.query('INSERT INTO subscription_payments (hotel_id,plan_id,amount,months,note) VALUES (?,?,?,?,?)', [h.insertId, b.plan_id, b.amount_paid, b.months, 'Initial subscription']);
    await audit(conn, { hotelId: h.insertId, userId: req.user.id, action: 'HOTEL_CREATED', entity: 'hotel', entityId: h.insertId, after: { name: b.name, slug, initial_tables: b.initial_tables, has_bar: b.has_bar } });
    return { id: h.insertId, slug };
  });
  res.status(201).json(out);
}));
r.patch('/hotels/:id', validate(z.object({ is_active: z.boolean().optional(), has_bar: z.boolean().optional(), name: z.string().min(1).optional() })), ah(async (req, res) => {
  const id = +req.params.id; if (!(await one('SELECT id FROM hotels WHERE id=?', [id]))) throw notFound();
  if (req.body.is_active !== undefined) await q('UPDATE hotels SET is_active=? WHERE id=?', [+req.body.is_active, id]);
  if (req.body.has_bar !== undefined) await q('UPDATE hotels SET has_bar=? WHERE id=?', [+req.body.has_bar, id]);
  if (req.body.name) await q('UPDATE hotels SET name=? WHERE id=?', [req.body.name, id]);
  await tx(c => audit(c, { hotelId: id, userId: req.user.id, action: 'HOTEL_UPDATED', entity: 'hotel', entityId: id, after: req.body })); res.json({ ok: true });
}));
// renew: extends from the later of (today, current end date). extend: add free days. suspend / unsuspend. plan change.
r.post('/hotels/:id/subscription', validate(z.object({ action: z.enum(['renew', 'extend', 'suspend', 'unsuspend', 'change_plan']), months: z.number().int().min(1).max(36).optional(), days: z.number().int().min(1).max(365).optional(), plan_id: z.number().int().optional(), amount: z.number().min(0).optional(), note: z.string().max(255).optional(), grace_days: z.number().int().min(0).max(30).optional() })), ah(async (req, res) => {
  const id = +req.params.id, b = req.body;
  await tx(async conn => {
    const s = await one('SELECT * FROM subscriptions WHERE hotel_id=? FOR UPDATE', [id], conn);
    if (!s) throw notFound('Subscription not found');
    const today = new Date(iso(new Date()));
    const base = new Date(s.end_date) > today ? new Date(s.end_date) : today;
    if (b.action === 'renew') {
      const m = b.months || 1;
      await conn.query("UPDATE subscriptions SET end_date=?, status='ACTIVE', last_reminder_days=NULL, plan_id=COALESCE(?,plan_id) WHERE hotel_id=?", [iso(addMonths(base, m)), b.plan_id || null, id]);
      const plan = await one('SELECT * FROM plans WHERE id=?', [b.plan_id || s.plan_id], conn);
      await conn.query('INSERT INTO subscription_payments (hotel_id,plan_id,amount,months,note) VALUES (?,?,?,?,?)', [id, plan.id, b.amount ?? plan.price_monthly * m, m, b.note || 'Renewal']);
    } else if (b.action === 'extend') {
      const d = new Date(base); d.setUTCDate(d.getUTCDate() + (b.days || 7));
      await conn.query("UPDATE subscriptions SET end_date=?, status='ACTIVE', last_reminder_days=NULL WHERE hotel_id=?", [iso(d), id]);
    } else if (b.action === 'suspend') await conn.query("UPDATE subscriptions SET status='SUSPENDED' WHERE hotel_id=?", [id]);
    else if (b.action === 'unsuspend') await conn.query("UPDATE subscriptions SET status='ACTIVE' WHERE hotel_id=?", [id]);
    else if (b.action === 'change_plan') { if (!b.plan_id) throw bad('plan_id required'); await conn.query('UPDATE subscriptions SET plan_id=? WHERE hotel_id=?', [b.plan_id, id]); }
    if (b.grace_days !== undefined) await conn.query('UPDATE subscriptions SET grace_days=? WHERE hotel_id=?', [b.grace_days, id]);
    await audit(conn, { hotelId: id, userId: req.user.id, action: 'SUBSCRIPTION_' + b.action.toUpperCase(), entity: 'subscription', entityId: s.id, before: { end_date: s.end_date, status: s.status }, after: b });
  });
  res.json({ ok: true, access: await getHotelAccess(id) });
}));
r.get('/payments', ah(async (req, res) => {
  const hid = req.query.hotel_id && req.query.hotel_id !== 'ALL' ? +req.query.hotel_id : null;
  const search = String(req.query.q || '').trim();
  const where = ['1=1'];
  const params = [];
  if (hid) { where.push('sp.hotel_id=?'); params.push(hid); }
  if (search) {
    where.push('(h.name LIKE ? OR sp.note LIKE ? OR p.name LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like);
  }
  const whereSql = where.join(' AND ');
  if (req.query.page !== undefined || req.query.limit !== undefined) {
    const page = Math.max(1, +(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, +(req.query.limit || 25)));
    const agg = await one(`SELECT COUNT(*) total, COALESCE(SUM(sp.amount),0) totalAmount FROM subscription_payments sp JOIN hotels h ON h.id=sp.hotel_id LEFT JOIN plans p ON p.id=sp.plan_id WHERE ${whereSql}`, params);
    const total = +agg.total || 0;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const items = await q(`SELECT sp.*, h.name hotel, p.name plan_name FROM subscription_payments sp JOIN hotels h ON h.id=sp.hotel_id LEFT JOIN plans p ON p.id=sp.plan_id WHERE ${whereSql} ORDER BY sp.id DESC LIMIT ? OFFSET ?`, [...params, limit, (safePage - 1) * limit]);
    return res.json({ items, total, page: safePage, limit, totalPages, totalAmount: +agg.totalAmount || 0 });
  }
  res.json(await q(`SELECT sp.*, h.name hotel, p.name plan_name FROM subscription_payments sp JOIN hotels h ON h.id=sp.hotel_id LEFT JOIN plans p ON p.id=sp.plan_id WHERE ${whereSql} ORDER BY sp.id DESC LIMIT 200`, params));
}));
r.get('/stats', ah(async (req, res) => {
  const hotels = await one('SELECT COUNT(*) total, SUM(is_active) active FROM hotels');
  const subs = await q('SELECT status, COUNT(*) n FROM subscriptions GROUP BY status');
  const rev = await one("SELECT COALESCE(SUM(total),0) gmv, COUNT(*) bills FROM bills WHERE status='PAID'");
  const mrr = await one('SELECT COALESCE(SUM(amount),0) s FROM subscription_payments WHERE paid_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY)');
  const subRows = await q(`SELECT h.id, h.name, h.slug, h.upi_id, h.bank_account_name, h.bank_name, h.bank_account_number, h.bank_ifsc, h.is_active,
      s.plan_id, p.name plan, p.price_monthly plan_price, s.end_date, s.status, s.grace_days
    FROM hotels h LEFT JOIN subscriptions s ON s.hotel_id=h.id LEFT JOIN plans p ON p.id=s.plan_id ORDER BY s.end_date ASC`);
  const now = Date.now();
  const enriched = subRows.map(h => enrichHotelRow(h, now));
  const expiringSoon = enriched.filter(h => h.effectiveStatus === 'ACTIVE' && h.daysLeft >= 0 && h.daysLeft <= 14).length;
  const attentionAll = enriched.filter(h => ['GRACE', 'EXPIRED', 'SUSPENDED'].includes(h.effectiveStatus) || !h.upi_id || (h.effectiveStatus === 'ACTIVE' && h.daysLeft <= 14));
  res.json({
    hotels: +hotels.total || 0,
    activeHotels: +hotels.active || 0,
    subscriptions: subs,
    platformGMV: +rev.gmv || 0,
    paidBills: +rev.bills || 0,
    subscriptionRevenue30d: +mrr.s || 0,
    expiringSoon,
    attentionCount: attentionAll.length,
    attentionList: attentionAll.slice(0, 8),
  });
}));
r.put('/hotels/:id/bank', validate(z.object({
  upi_id: z.string().max(120).nullish(),
  upi_name: z.string().max(120).nullish(),
  bank_account_name: z.string().max(120).nullish(),
  bank_name: z.string().max(120).nullish(),
  bank_account_number: z.string().max(40).nullish(),
  bank_ifsc: z.string().max(20).nullish(),
})), ah(async (req, res) => {
  const id = +req.params.id;
  if (!(await one('SELECT id FROM hotels WHERE id=?', [id]))) throw notFound('Hotel not found');
  const b = req.body;
  const upiId = b.upi_id?.trim() || null;
  const upiName = b.upi_name?.trim() || null;
  const accHolder = b.bank_account_name?.trim() || null;
  const bankName = b.bank_name?.trim() || null;
  const accNo = b.bank_account_number?.replace(/\s+/g, '').trim() || null;
  const ifsc = b.bank_ifsc?.trim().toUpperCase() || null;
  if (upiId && !/^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9.-]{2,}$/.test(upiId)) throw bad('Invalid UPI ID format (e.g. hotelname@okaxis)');
  if (accNo && !/^\d{9,18}$/.test(accNo)) throw bad('Bank Account Number must be 9 to 18 digits');
  if (ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) throw bad('Invalid IFSC code (11 chars, e.g. HDFC0001234)');
  if ((accNo && !ifsc) || (ifsc && !accNo)) throw bad('Please provide both Bank Account Number and IFSC Code');
  await q('UPDATE hotels SET upi_id=?,upi_name=?,bank_account_name=?,bank_name=?,bank_account_number=?,bank_ifsc=? WHERE id=?',
    [upiId, upiName, accHolder, bankName, accNo, ifsc, id]);
  await tx(c => audit(c, { hotelId: id, userId: req.user.id, action: 'SUPER_BANK_UPDATED', entity: 'hotel', entityId: id, after: { upi_id: upiId, bank_name: bankName, bank_ifsc: ifsc } }));
  res.json({ ok: true });
}));
r.get('/audit-logs', ah(async (req, res) => {
  const hid = req.query.hotel_id && req.query.hotel_id !== 'ALL' ? +req.query.hotel_id : null;
  const search = String(req.query.q || '').trim();
  const where = ['1=1'];
  const params = [];
  if (hid) { where.push('a.hotel_id=?'); params.push(hid); }
  if (search) {
    where.push('(a.action LIKE ? OR h.name LIKE ? OR u.name LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like);
  }
  const whereSql = where.join(' AND ');
  if (req.query.page !== undefined || req.query.limit !== undefined) {
    const page = Math.max(1, +(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, +(req.query.limit || 25)));
    const total = +(await one(`SELECT COUNT(*) c FROM audit_logs a LEFT JOIN hotels h ON h.id=a.hotel_id LEFT JOIN users u ON u.id=a.user_id WHERE ${whereSql}`, params))?.c || 0;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const items = await q(`SELECT a.*, h.name hotel_name, u.name user_name FROM audit_logs a LEFT JOIN hotels h ON h.id=a.hotel_id LEFT JOIN users u ON u.id=a.user_id WHERE ${whereSql} ORDER BY a.id DESC LIMIT ? OFFSET ?`, [...params, limit, (safePage - 1) * limit]);
    return res.json({ items, total, page: safePage, limit, totalPages });
  }
  const rows = await q(`SELECT a.*, h.name hotel_name, u.name user_name FROM audit_logs a LEFT JOIN hotels h ON h.id=a.hotel_id LEFT JOIN users u ON u.id=a.user_id WHERE ${whereSql} ORDER BY a.id DESC LIMIT 200`, params);
  res.json(rows);
}));
export default r;
