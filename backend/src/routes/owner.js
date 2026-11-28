import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import ExcelJS from 'exceljs';
import { z } from 'zod';
import { q, one, tx } from '../db.js';
import { ah, bad, notFound, newToken, encrypt, audit, forbidden } from '../utils.js';
import { auth, subscriptionGuard, requireRole, requirePerm, validate } from '../middleware.js';
import { getHotelAccess } from '../services/subscription.js';
import { qrSheetPdf } from '../services/pdf.js';
import { config } from '../config.js';
import { ALL_PERMISSIONS, resolvePermissions } from '../permissions.js';

const uploadDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../uploads');
fs.mkdirSync(uploadDir, { recursive: true });

const r = Router();
r.use(auth, subscriptionGuard);
r.use((req, res, next) => req.user.hotelId ? next() : next(bad('Select a hotel first')));
const OWN = requireRole('OWNER');
const H = req => req.user.hotelId;

r.post('/upload-image', requirePerm('manage_menu', 'settings_access'), validate(z.object({ dataUrl: z.string().min(20) })), ah(async (req, res) => {
  const m = req.body.dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) throw bad('Please upload a PNG, JPG, or WebP image');
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 1_800_000) throw bad('Image must be under 1.5 MB');
  const file = `h${H(req)}-${newToken(10)}.${ext}`;
  fs.writeFileSync(path.join(uploadDir, file), buf);
  res.status(201).json({ url: `/api/uploads/${file}` });
}));

// ---------- Categories ----------
const catS = z.object({ name: z.string().min(1).max(100), name_mr: z.string().max(100).nullish().or(z.literal('')), name_hi: z.string().max(100).nullish().or(z.literal('')), station: z.enum(['KITCHEN', 'BAR']).default('KITCHEN'), sort_order: z.number().int().default(0), is_active: z.boolean().default(true) });
r.get('/categories', requirePerm('manage_menu', 'floor_view', 'take_orders'), ah(async (req, res) => res.json(await q('SELECT * FROM categories WHERE hotel_id=? AND is_deleted=0 ORDER BY sort_order,id', [H(req)]))));
r.post('/categories', requirePerm('manage_menu'), validate(catS), ah(async (req, res) => {
  const b = req.body; const [x] = await (await import('../db.js')).pool.query('INSERT INTO categories (hotel_id,name,name_mr,name_hi,station,sort_order,is_active) VALUES (?,?,?,?,?,?,?)', [H(req), b.name, b.name_mr || null, b.name_hi || null, b.station, b.sort_order, b.is_active ? 1 : 0]);
  res.status(201).json({ id: x.insertId });
}));
r.put('/categories/:id', requirePerm('manage_menu'), validate(catS), ah(async (req, res) => {
  const b = req.body; const [x] = await (await import('../db.js')).pool.query('UPDATE categories SET name=?,name_mr=?,name_hi=?,station=?,sort_order=?,is_active=? WHERE id=? AND hotel_id=?', [b.name, b.name_mr || null, b.name_hi || null, b.station, b.sort_order, b.is_active ? 1 : 0, +req.params.id, H(req)]);
  if (!x.affectedRows) throw notFound(); res.json({ ok: true });
}));
r.delete('/categories/:id', requirePerm('manage_menu'), ah(async (req, res) => { await q('UPDATE categories SET is_deleted=1 WHERE id=? AND hotel_id=?', [+req.params.id, H(req)]); res.json({ ok: true }); }));

// ---------- Items & options ----------
const itemS = z.object({ category_id: z.number().int(), name: z.string().min(1).max(150), name_mr: z.string().max(150).nullish().or(z.literal('')), name_hi: z.string().max(150).nullish().or(z.literal('')), description: z.string().max(500).nullish().or(z.literal('')),
  price: z.number().min(0).max(100000), is_veg: z.boolean().default(true), is_bestseller: z.boolean().default(false), spice_level: z.enum(['', 'Mild', 'Medium', 'Spicy']).nullish(),
  image_url: z.string().max(500).nullish().or(z.literal('')), is_available: z.boolean().default(true), sort_order: z.number().int().default(0) });
const ensureCat = async (req, id) => { if (!(await one('SELECT id FROM categories WHERE id=? AND hotel_id=? AND is_deleted=0', [id, H(req)]))) throw bad('Invalid category'); };
r.get('/items', requirePerm('manage_menu', 'floor_view', 'take_orders'), ah(async (req, res) => {
  const items = await q('SELECT * FROM menu_items WHERE hotel_id=? AND is_deleted=0 ORDER BY category_id,sort_order,id', [H(req)]);
  const opts = await q('SELECT * FROM item_options WHERE hotel_id=? AND is_deleted=0', [H(req)]);
  res.json(items.map(i => ({ ...i, options: opts.filter(o => o.item_id === i.id) })));
}));
r.post('/items', requirePerm('manage_menu'), validate(itemS), ah(async (req, res) => {
  const b = req.body; await ensureCat(req, b.category_id);
  const [x] = await (await import('../db.js')).pool.query('INSERT INTO menu_items (hotel_id,category_id,name,name_mr,name_hi,description,price,is_veg,is_bestseller,spice_level,image_url,is_available,sort_order) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
    [H(req), b.category_id, b.name, b.name_mr || null, b.name_hi || null, b.description || null, b.price, b.is_veg ? 1 : 0, b.is_bestseller ? 1 : 0, b.spice_level || null, b.image_url || null, b.is_available ? 1 : 0, b.sort_order]);
  res.status(201).json({ id: x.insertId });
}));
r.put('/items/:id', requirePerm('manage_menu'), validate(itemS), ah(async (req, res) => {
  const b = req.body; await ensureCat(req, b.category_id);
  const [x] = await (await import('../db.js')).pool.query('UPDATE menu_items SET category_id=?,name=?,name_mr=?,name_hi=?,description=?,price=?,is_veg=?,is_bestseller=?,spice_level=?,image_url=?,is_available=?,sort_order=? WHERE id=? AND hotel_id=?',
    [b.category_id, b.name, b.name_mr || null, b.name_hi || null, b.description || null, b.price, b.is_veg ? 1 : 0, b.is_bestseller ? 1 : 0, b.spice_level || null, b.image_url || null, b.is_available ? 1 : 0, b.sort_order, +req.params.id, H(req)]);
  if (!x.affectedRows) throw notFound(); res.json({ ok: true });
}));
r.delete('/items/:id', requirePerm('manage_menu'), ah(async (req, res) => { await q('UPDATE menu_items SET is_deleted=1 WHERE id=? AND hotel_id=?', [+req.params.id, H(req)]); res.json({ ok: true }); }));
r.post('/items/:id/options', requirePerm('manage_menu'), validate(z.object({ type: z.enum(['VARIANT', 'ADDON']), name: z.string().min(1).max(100), price_delta: z.number().min(-10000).max(10000).default(0) })), ah(async (req, res) => {
  if (!(await one('SELECT id FROM menu_items WHERE id=? AND hotel_id=?', [+req.params.id, H(req)]))) throw notFound();
  const [x] = await (await import('../db.js')).pool.query('INSERT INTO item_options (hotel_id,item_id,type,name,price_delta) VALUES (?,?,?,?,?)', [H(req), +req.params.id, req.body.type, req.body.name, req.body.price_delta]);
  res.status(201).json({ id: x.insertId });
}));
r.put('/items/:id/half-full', requirePerm('manage_menu'), validate(z.object({ enabled: z.boolean(), half_price: z.number().min(0).max(100000).optional() })), ah(async (req, res) => {
  const item = await one('SELECT * FROM menu_items WHERE id=? AND hotel_id=? AND is_deleted=0', [+req.params.id, H(req)]);
  if (!item) throw notFound();
  await tx(async conn => {
    await conn.query("UPDATE item_options SET is_deleted=1 WHERE hotel_id=? AND item_id=? AND type='VARIANT' AND name IN ('Half','Full')", [H(req), item.id]);
    if (req.body.enabled) {
      const halfPrice = req.body.half_price ?? Math.round(item.price * 0.65);
      const delta = +(halfPrice - item.price).toFixed(2);
      await conn.query("INSERT INTO item_options (hotel_id,item_id,type,name,price_delta) VALUES (?,?,'VARIANT','Half',?),(?,?,'VARIANT','Full',0)", [H(req), item.id, delta, H(req), item.id]);
    }
  });
  res.json({ ok: true });
}));
r.put('/items/:id/variants', requirePerm('manage_menu'), validate(z.object({
  variants: z.array(z.object({ name: z.string().min(1).max(60), price: z.number().min(0).max(100000) })),
})), ah(async (req, res) => {
  const item = await one('SELECT * FROM menu_items WHERE id=? AND hotel_id=? AND is_deleted=0', [+req.params.id, H(req)]);
  if (!item) throw notFound();
  await tx(async conn => {
    await conn.query("UPDATE item_options SET is_deleted=1 WHERE hotel_id=? AND item_id=? AND type='VARIANT'", [H(req), item.id]);
    for (const v of req.body.variants) {
      const delta = +(v.price - item.price).toFixed(2);
      await conn.query("INSERT INTO item_options (hotel_id,item_id,type,name,price_delta) VALUES (?,?,'VARIANT',?,?)", [H(req), item.id, v.name.trim(), delta]);
    }
  });
  res.json({ ok: true });
}));
r.delete('/options/:id', requirePerm('manage_menu'), ah(async (req, res) => { await q('UPDATE item_options SET is_deleted=1 WHERE id=? AND hotel_id=?', [+req.params.id, H(req)]); res.json({ ok: true }); }));

// ---------- Bulk Menu Import & Templates ----------
const SAMPLE_ROWS = [
  ['Starters', 'KITCHEN', 'Paneer Tikka', 'Y', 240, 150, 'Medium', 'Y', 'Chargrilled cottage cheese'],
  ['Starters', 'KITCHEN', 'Chicken Tandoori', 'N', 340, 200, 'Spicy', 'Y', 'Smoky tandoor spiced chicken'],
  ['Main Course', 'KITCHEN', 'Dal Makhani', 'Y', 210, '', 'Mild', 'N', 'Creamy black lentils'],
  ['Bar & Alcoholic Drinks', 'BAR', 'Kingfisher Ultra Beer', 'Y', 280, '', '', 'Y', 'Chilled 650ml bottle'],
  ['Bar & Alcoholic Drinks', 'BAR', 'Classic Mojito', 'Y', 160, '', '', 'N', 'Mint & fresh lime cooler'],
];
function parseCsvLines(text) {
  const rows = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const cols = [];
    let cur = '', inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') { if (inQ && line[i + 1] === '"') { cur += '"'; i++; } else inQ = !inQ; }
      else if (ch === ',' && !inQ) { cols.push(cur.trim()); cur = ''; }
      else cur += ch;
    }
    cols.push(cur.trim());
    rows.push(cols);
  }
  return rows;
}
r.get('/menu/template.csv', requirePerm('manage_menu'), ah(async (req, res) => {
  const hdr = 'Category,Station,Item Name,Veg (Y/N),Price,Half Price,Spice Level,Bestseller (Y/N),Description';
  const lines = [hdr, ...SAMPLE_ROWS.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))];
  res.setHeader('Content-Disposition', 'attachment; filename="menu-import-template.csv"');
  res.type('text/csv').send(lines.join('\n'));
}));
r.get('/menu/template.xlsx', requirePerm('manage_menu'), ah(async (req, res) => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Menu Import');
  ws.addRow(['Category', 'Station', 'Item Name', 'Veg (Y/N)', 'Price', 'Half Price', 'Spice Level', 'Bestseller (Y/N)', 'Description']);
  ws.getRow(1).font = { bold: true };
  SAMPLE_ROWS.forEach(r => ws.addRow(r));
  res.setHeader('Content-Disposition', 'attachment; filename="menu-import-template.xlsx"');
  res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  await wb.xlsx.write(res);
  res.end();
}));
r.post('/menu/import', requirePerm('manage_menu'), validate(z.object({
  csvText: z.string().optional(),
  base64Xlsx: z.string().optional(),
  rows: z.array(z.object({
    category: z.string().min(1), station: z.enum(['KITCHEN', 'BAR']).optional(),
    name: z.string().min(1), veg: z.boolean().optional(), price: z.number().min(0),
    halfPrice: z.number().min(0).nullish(), spiceLevel: z.string().nullish(),
    bestseller: z.boolean().optional(), description: z.string().nullish(),
  })).optional(),
})), ah(async (req, res) => {
  let parsed = [];
  if (req.body.rows?.length) {
    parsed = req.body.rows;
  } else {
    let rawRows = [];
    if (req.body.base64Xlsx) {
      const wb = new ExcelJS.Workbook();
      const b64 = req.body.base64Xlsx.replace(/^data:[^;]+;base64,/, '');
      await wb.xlsx.load(Buffer.from(b64, 'base64'));
      const ws = wb.worksheets[0];
      if (!ws) throw bad('Empty workbook');
      ws.eachRow(row => rawRows.push(row.values.slice(1).map(v => (v == null ? '' : String(v).trim()))));
    } else if (req.body.csvText) {
      rawRows = parseCsvLines(req.body.csvText);
    } else throw bad('Upload a CSV/Excel file or paste rows');
    if (rawRows.length && /category/i.test(rawRows[0][0] || '') && /name/i.test(rawRows[0][2] || '')) rawRows = rawRows.slice(1);
    for (const c of rawRows) {
      if (!c[0] || !c[2]) continue;
      const price = Number(c[4]);
      if (!Number.isFinite(price) || price < 0) continue;
      const hp = c[5] !== '' && c[5] != null && Number.isFinite(Number(c[5])) ? Number(c[5]) : null;
      const st = String(c[1] || 'KITCHEN').toUpperCase() === 'BAR' ? 'BAR' : 'KITCHEN';
      const vegStr = String(c[3] ?? 'Y').trim().toUpperCase();
      const veg = !['N', 'NO', '0', 'FALSE', 'NON-VEG', 'NONVEG'].includes(vegStr);
      const sp = ['Mild', 'Medium', 'Spicy'].find(x => x.toLowerCase() === String(c[6] || '').trim().toLowerCase()) || null;
      const best = ['Y', 'YES', '1', 'TRUE'].includes(String(c[7] || '').trim().toUpperCase());
      parsed.push({ category: c[0], station: st, name: c[2], veg, price, halfPrice: hp, spiceLevel: sp, bestseller: best, description: c[8] || null });
    }
  }
  if (!parsed.length) throw bad('No valid menu items found to import');
  let categoriesCreated = 0, itemsCreated = 0;
  await tx(async conn => {
    const existingCats = await q('SELECT id, name FROM categories WHERE hotel_id=? AND is_deleted=0', [H(req)], conn);
    const catMap = new Map(existingCats.map(c => [c.name.toLowerCase(), c.id]));
    for (const item of parsed) {
      const key = item.category.trim().toLowerCase();
      let cid = catMap.get(key);
      if (!cid) {
        const [cr] = await conn.query('INSERT INTO categories (hotel_id,name,station) VALUES (?,?,?)', [H(req), item.category.trim(), item.station || 'KITCHEN']);
        cid = cr.insertId;
        catMap.set(key, cid);
        categoriesCreated++;
      }
      const img = (item.station === 'BAR') ? '/dishes/default-bar.svg' : '/dishes/default-food.svg';
      const [mr] = await conn.query(
        'INSERT INTO menu_items (hotel_id,category_id,name,description,price,is_veg,is_bestseller,spice_level,image_url) VALUES (?,?,?,?,?,?,?,?,?)',
        [H(req), cid, item.name.trim(), item.description || null, item.price, item.veg === false ? 0 : 1, item.bestseller ? 1 : 0, item.spiceLevel || null, img]
      );
      if (item.halfPrice != null && item.halfPrice >= 0) {
        const delta = +(item.halfPrice - item.price).toFixed(2);
        await conn.query("INSERT INTO item_options (hotel_id,item_id,type,name,price_delta) VALUES (?,?,'VARIANT','Half',?),(?,?,'VARIANT','Full',0)", [H(req), mr.insertId, delta, H(req), mr.insertId]);
      }
      itemsCreated++;
    }
    await audit(conn, { hotelId: H(req), userId: req.user.id, action: 'MENU_BULK_IMPORTED', entity: 'menu_items', after: { categoriesCreated, itemsCreated } });
  });
  res.status(201).json({ ok: true, categoriesCreated, itemsCreated });
}));

// ---------- Tables & QR ----------
r.get('/tables', requirePerm('manage_tables_qr', 'floor_view'), ah(async (req, res) => {
  const hotel = await one('SELECT slug FROM hotels WHERE id=?', [H(req)]);
  const t = await q('SELECT id,number,floor,area,qr_token,state,is_active FROM dining_tables WHERE hotel_id=? AND is_deleted=0 ORDER BY LENGTH(number),number,floor,area', [H(req)]);
  res.json(t.map(x => ({ ...x, slug: hotel.slug, url: `${config.appUrl}/t/${hotel.slug}/${x.qr_token}` })));
}));
r.post('/tables', requirePerm('manage_tables_qr'), validate(z.object({ numbers: z.array(z.string().min(1).max(20)).min(1).max(100), floor: z.string().min(1).max(40).default('Ground Floor'), area: z.string().min(1).max(50).default('Main Hall') })), ah(async (req, res) => {
  const clean = [...new Set(req.body.numbers.map(n => n.trim()).filter(Boolean))];
  if (!clean.length) throw bad('Provide at least one valid table number');
  const floor = req.body.floor.trim() || 'Ground Floor';
  const area = req.body.area.trim() || 'Main Hall';
  const access = await getHotelAccess(H(req));
  const cnt = (await one('SELECT COUNT(*) c FROM dining_tables WHERE hotel_id=? AND is_deleted=0', [H(req)])).c;
  if (access.limits && cnt + clean.length > access.limits.maxTables) throw forbidden(`Your ${access.plan} plan allows ${access.limits.maxTables} tables. Upgrade to add more.`, 'PLAN_LIMIT');
  await tx(async conn => {
    const existing = await q('SELECT number FROM dining_tables WHERE hotel_id=? AND is_deleted=0 AND number IN (?)', [H(req), clean], conn);
    if (existing.length) throw bad(`Table(s) already exist: ${existing.map(e => e.number).join(', ')}`);
    for (const n of clean) await conn.query('INSERT INTO dining_tables (hotel_id,number,floor,area,qr_token) VALUES (?,?,?,?,?)', [H(req), n, floor, area, newToken()]);
    await audit(conn, { hotelId: H(req), userId: req.user.id, action: 'TABLES_CREATED', entity: 'table', after: { numbers: clean, floor, area } });
  });
  res.status(201).json({ ok: true, count: clean.length });
}));
r.patch('/tables/:id', requirePerm('manage_tables_qr'), validate(z.object({ is_active: z.boolean().optional(), number: z.string().min(1).max(20).optional(), floor: z.string().min(1).max(40).optional(), area: z.string().min(1).max(50).optional() })), ah(async (req, res) => {
  const t = await one('SELECT * FROM dining_tables WHERE id=? AND hotel_id=? AND is_deleted=0', [+req.params.id, H(req)]);
  if (!t) throw notFound();
  if (t.current_session_id && req.body.is_active === false) throw bad('Table has an active session');
  if (req.body.number !== undefined) {
    const num = req.body.number.trim();
    if (!num) throw bad('Table number cannot be empty');
    const dup = await one('SELECT id FROM dining_tables WHERE hotel_id=? AND is_deleted=0 AND number=? AND id<>?', [H(req), num, t.id]);
    if (dup) throw bad(`Table ${num} already exists`);
    await q('UPDATE dining_tables SET number=? WHERE id=?', [num, t.id]);
  }
  if (req.body.floor !== undefined) await q('UPDATE dining_tables SET floor=? WHERE id=?', [req.body.floor.trim() || 'Ground Floor', t.id]);
  if (req.body.area !== undefined) await q('UPDATE dining_tables SET area=? WHERE id=?', [req.body.area.trim() || 'Main Hall', t.id]);
  if (req.body.is_active !== undefined) await q('UPDATE dining_tables SET is_active=? WHERE id=?', [req.body.is_active ? 1 : 0, t.id]);
  res.json({ ok: true });
}));
r.delete('/tables/:id', requirePerm('manage_tables_qr'), ah(async (req, res) => {
  const t = await one('SELECT * FROM dining_tables WHERE id=? AND hotel_id=?', [+req.params.id, H(req)]);
  if (!t) throw notFound(); if (t.current_session_id) throw bad('Table has an active session');
  await q('UPDATE dining_tables SET is_deleted=1, number=CONCAT(number,"~",id) WHERE id=?', [t.id]); res.json({ ok: true });
}));
r.post('/tables/:id/regenerate-token', requirePerm('manage_tables_qr'), ah(async (req, res) => {
  const [x] = await (await import('../db.js')).pool.query('UPDATE dining_tables SET qr_token=? WHERE id=? AND hotel_id=?', [newToken(), +req.params.id, H(req)]);
  if (!x.affectedRows) throw notFound();
  await tx(c => audit(c, { hotelId: H(req), userId: req.user.id, action: 'QR_TOKEN_REGENERATED', entity: 'table', entityId: +req.params.id }));
  res.json({ ok: true });
}));
r.get('/tables-qr.pdf', requirePerm('manage_tables_qr'), ah(async (req, res) => {
  const hotel = await one('SELECT * FROM hotels WHERE id=?', [H(req)]);
  const tables = await q('SELECT number,floor,area,qr_token FROM dining_tables WHERE hotel_id=? AND is_deleted=0 AND is_active=1 ORDER BY floor,area,LENGTH(number),number', [H(req)]);
  const reqOrigin = typeof req.query.origin === 'string' && config.corsOrigins.includes(req.query.origin) ? req.query.origin : config.appUrl;
  res.type('pdf'); await qrSheetPdf({ hotel, tables, baseUrl: reqOrigin }, res);
}));

// ---------- Staff & Permissions ----------
r.get('/permissions-schema', ah(async (req, res) => res.json(ALL_PERMISSIONS)));
r.get('/users', requirePerm('manage_staff', 'view_reports'), ah(async (req, res) => {
  const rows = await q('SELECT id,name,email,role,permissions_json,is_active,(pin_hash IS NOT NULL) has_pin FROM users WHERE hotel_id=? ORDER BY id', [H(req)]);
  res.json(rows.map(u => ({ ...u, permissions: resolvePermissions(u.role, u.permissions_json) })));
}));
r.post('/users', requirePerm('manage_staff'), validate(z.object({
  name: z.string().min(1).max(100), email: z.string().email(), password: z.string().min(8).max(100),
  pin: z.string().regex(/^\d{4,6}$/).optional(), role: z.enum(['MANAGER', 'CASHIER', 'KITCHEN', 'WAITER']),
  permissions: z.record(z.boolean()).optional(),
})), ah(async (req, res) => {
  const access = await getHotelAccess(H(req));
  const cnt = (await one("SELECT COUNT(*) c FROM users WHERE hotel_id=? AND is_active=1 AND role<>'OWNER'", [H(req)])).c;
  if (access.limits && cnt >= access.limits.maxStaff) throw forbidden(`Your ${access.plan} plan allows ${access.limits.maxStaff} staff users.`, 'PLAN_LIMIT');
  if (req.body.role === 'MANAGER' && !['OWNER', 'SUPER_ADMIN'].includes(req.user.role)) throw forbidden('Only the owner or super admin can add managers');
  const permsJson = req.body.permissions ? JSON.stringify(req.body.permissions) : null;
  const [x] = await (await import('../db.js')).pool.query('INSERT INTO users (hotel_id,name,email,password_hash,pin_hash,role,permissions_json) VALUES (?,?,?,?,?,?,?)',
    [H(req), req.body.name, req.body.email.toLowerCase(), await bcrypt.hash(req.body.password, 10), req.body.pin ? await bcrypt.hash(req.body.pin, 10) : null, req.body.role, permsJson]);
  res.status(201).json({ id: x.insertId });
}));
r.patch('/users/:id', requirePerm('manage_staff'), validate(z.object({
  is_active: z.boolean().optional(), password: z.string().min(8).optional(),
  pin: z.string().regex(/^\d{4,6}$/).optional(), role: z.enum(['MANAGER', 'CASHIER', 'KITCHEN', 'WAITER']).optional(),
  permissions: z.record(z.boolean()).optional(),
})), ah(async (req, res) => {
  const u = await one("SELECT * FROM users WHERE id=? AND hotel_id=? AND role<>'OWNER'", [+req.params.id, H(req)]);
  if (!u) throw notFound();
  if (req.body.is_active !== undefined) await q('UPDATE users SET is_active=? WHERE id=?', [req.body.is_active ? 1 : 0, u.id]);
  if (req.body.password) await q('UPDATE users SET password_hash=? WHERE id=?', [await bcrypt.hash(req.body.password, 10), u.id]);
  if (req.body.pin) await q('UPDATE users SET pin_hash=? WHERE id=?', [await bcrypt.hash(req.body.pin, 10), u.id]);
  if (req.body.role) {
    if (req.body.role === 'MANAGER' && !['OWNER', 'SUPER_ADMIN'].includes(req.user.role)) throw forbidden('Only the owner or super admin can assign manager role');
    await q('UPDATE users SET role=? WHERE id=?', [req.body.role, u.id]);
  }
  if (req.body.permissions) await q('UPDATE users SET permissions_json=? WHERE id=?', [JSON.stringify(req.body.permissions), u.id]);
  res.json({ ok: true });
}));

// ---------- Settings & Bank Payouts (hotel row is always the token's hotel) ----------
r.get('/settings', requirePerm('settings_access', 'billing_payments', 'manage_tables_qr', 'manage_menu', 'view_reports'), ah(async (req, res) => {
  const h = await one('SELECT name,slug,gstin,address,phone,tax_percent,service_charge_percent,discount_limit_percent,pending_alert_minutes,tz_offset_minutes,brand_color,logo_url,bill_prefix,is_open,has_bar,upi_id,upi_name,bank_account_name,bank_name,bank_account_number,bank_ifsc,google_review_url,gateway_provider,gateway_key_id,(gateway_secret_enc IS NOT NULL) has_secret,(gateway_webhook_secret_enc IS NOT NULL) has_webhook_secret,webhook_key FROM hotels WHERE id=?', [H(req)]);
  res.json({ ...h, webhookUrl: `<YOUR_API_URL>/api/webhooks/razorpay/${h.webhook_key}`, access: await getHotelAccess(H(req)) });
}));
r.put('/settings', OWN, validate(z.object({ name: z.string().min(1).max(150), gstin: z.string().max(20).nullish(), address: z.string().max(300).nullish(), phone: z.string().max(30).nullish(),
  tax_percent: z.number().min(0).max(40), service_charge_percent: z.number().min(0).max(30), discount_limit_percent: z.number().min(0).max(100), pending_alert_minutes: z.number().int().min(1).max(240),
  brand_color: z.string().regex(/^#[0-9a-fA-F]{6}$/), logo_url: z.string().max(500).nullish().or(z.literal('')), bill_prefix: z.string().min(1).max(10), is_open: z.boolean(), has_bar: z.boolean().optional(),
  upi_id: z.string().max(120).nullish(), upi_name: z.string().max(120).nullish(), google_review_url: z.string().max(500).nullish().or(z.literal('')) })), ah(async (req, res) => {
  const b = req.body;
  await q('UPDATE hotels SET name=?,gstin=?,address=?,phone=?,tax_percent=?,service_charge_percent=?,discount_limit_percent=?,pending_alert_minutes=?,brand_color=?,logo_url=?,bill_prefix=?,is_open=?,has_bar=COALESCE(?,has_bar),upi_id=COALESCE(?,upi_id),upi_name=COALESCE(?,upi_name),google_review_url=? WHERE id=?',
    [b.name, b.gstin || null, b.address || null, b.phone || null, b.tax_percent, b.service_charge_percent, b.discount_limit_percent, b.pending_alert_minutes, b.brand_color, b.logo_url || null, b.bill_prefix, b.is_open ? 1 : 0, b.has_bar !== undefined ? (b.has_bar ? 1 : 0) : null, b.upi_id !== undefined ? (b.upi_id?.trim() || null) : null, b.upi_name !== undefined ? (b.upi_name?.trim() || null) : null, b.google_review_url?.trim() || null, H(req)]);
  res.json({ ok: true });
}));
r.put('/bank', OWN, validate(z.object({
  upi_id: z.string().max(120).nullish(),
  upi_name: z.string().max(120).nullish(),
  bank_account_name: z.string().max(120).nullish(),
  bank_name: z.string().max(120).nullish(),
  bank_account_number: z.string().max(40).nullish(),
  bank_ifsc: z.string().max(20).nullish(),
})), ah(async (req, res) => {
  const b = req.body;
  const upiId = b.upi_id?.trim() || null;
  const upiName = b.upi_name?.trim() || null;
  const accHolder = b.bank_account_name?.trim() || null;
  const bankName = b.bank_name?.trim() || null;
  const accNo = b.bank_account_number?.replace(/\s+/g, '').trim() || null;
  const ifsc = b.bank_ifsc?.trim().toUpperCase() || null;

  if (upiId && !/^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9.-]{2,}$/.test(upiId)) {
    throw bad('Invalid UPI ID format (e.g. hotelname@okaxis or 9876543210@ybl)');
  }
  if (accNo && !/^\d{9,18}$/.test(accNo)) {
    throw bad('Bank Account Number must be 9 to 18 digits');
  }
  if (ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) {
    throw bad('Invalid IFSC code (must be 11 characters, e.g. HDFC0001234)');
  }
  if ((accNo && !ifsc) || (ifsc && !accNo)) {
    throw bad('Please provide both Bank Account Number and IFSC Code together');
  }

  await q('UPDATE hotels SET upi_id=?,upi_name=?,bank_account_name=?,bank_name=?,bank_account_number=?,bank_ifsc=? WHERE id=?',
    [upiId, upiName, accHolder, bankName, accNo, ifsc, H(req)]);
  await tx(c => audit(c, { hotelId: H(req), userId: req.user.id, action: 'BANK_DETAILS_UPDATED', entity: 'hotel', entityId: H(req), after: { upi_id: upiId, bank_name: bankName, bank_ifsc: ifsc } }));
  res.json({ ok: true });
}));
r.put('/gateway', OWN, validate(z.object({ provider: z.enum(['RAZORPAY', 'MOCK', 'NONE']), key_id: z.string().max(120).optional(), key_secret: z.string().max(200).optional(), webhook_secret: z.string().max(200).optional(), upi_id: z.string().max(120).nullish(), upi_name: z.string().max(120).nullish() })), ah(async (req, res) => {
  const b = req.body;
  if (b.provider === 'MOCK' && config.isProd) throw bad('Mock gateway is disabled in production');
  if (b.upi_id !== undefined || b.upi_name !== undefined) {
    await q('UPDATE hotels SET upi_id=?, upi_name=? WHERE id=?', [b.upi_id?.trim() || null, b.upi_name?.trim() || null, H(req)]);
  }
  if (b.provider === 'NONE') await q('UPDATE hotels SET gateway_provider=NULL WHERE id=?', [H(req)]);
  else {
    await q('UPDATE hotels SET gateway_provider=?, gateway_key_id=COALESCE(?,gateway_key_id), gateway_secret_enc=COALESCE(?,gateway_secret_enc), gateway_webhook_secret_enc=COALESCE(?,gateway_webhook_secret_enc) WHERE id=?',
      [b.provider, b.key_id || null, encrypt(b.key_secret), encrypt(b.webhook_secret), H(req)]);
  }
  await tx(c => audit(c, { hotelId: H(req), userId: req.user.id, action: 'GATEWAY_SETTINGS_CHANGED', entity: 'hotel', entityId: H(req), after: { provider: b.provider } }));
  res.json({ ok: true });
}));
export default r;
