import { Router } from 'express';
import { z } from 'zod';
import { q, one, tx } from '../db.js';
import { ah, bad, forbidden, notFound, conflict, audit, r2 } from '../utils.js';
import { auth, subscriptionGuard, requirePerm, validate } from '../middleware.js';
import { placeOrder, cancelOrderItem, setItemStatus, sessionSnapshot, refreshOrderStatus } from '../services/orders.js';
import { generateBill, updateBillAdjustments, reopenBill, recordManualPayment, computeTotals, settle } from '../services/billing.js';
import { createOnlinePayment, syncPendingPayments, buildUpiUri } from '../services/payments.js';
import { billPdf, tablePdf, toCsv, tableXlsx } from '../services/pdf.js';
import { loadMenu } from './public.js';

const r = Router();
r.use(auth, subscriptionGuard);
const FLOOR = ['floor_view', 'billing_payments', 'take_orders'];
const MGR = ['void_reopen_transfer'];

r.get('/menu', ah(async (req, res) => res.json(await loadMenu(req.user.hotelId))));

// Live floor map: every table with state, amount due and waiting minutes.
r.get('/tables', requirePerm(...FLOOR), ah(async (req, res) => {
  const hotel = await one('SELECT * FROM hotels WHERE id=?', [req.user.hotelId]);
  const rows = await q(`SELECT t.id,t.number,t.floor,t.area,t.state,t.is_active,t.current_session_id sessionId,t.state_changed_at stateChangedAt, s.opened_at openedAt,
      b.id billId,b.total,b.paid_amount paid,b.generated_at generatedAt,b.status billStatus,
      (SELECT COALESCE(SUM(oi.line_total),0) FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.session_id=t.current_session_id AND oi.status<>'CANCELLED') subtotal,
      (SELECT COUNT(*) FROM waiter_calls w WHERE w.table_id=t.id AND w.status='OPEN') openCalls
    FROM dining_tables t LEFT JOIN table_sessions s ON s.id=t.current_session_id LEFT JOIN bills b ON b.session_id=t.current_session_id
    WHERE t.hotel_id=? AND t.is_deleted=0 ORDER BY LENGTH(t.number), t.number, t.area`, [req.user.hotelId]);
  const now = Date.now();
  res.json(rows.map(t => {
    const hasBill = t.billId && t.billStatus === 'PENDING';
    const running = hasBill ? t.total : computeTotals(hotel, t.subtotal).total;
    return { ...t, state: t.is_active ? t.state : 'DISABLED', running, amountDue: t.sessionId ? r2(running - (hasBill ? t.paid : 0)) : 0,
      waitingMinutes: hasBill ? Math.floor((now - new Date(t.generatedAt).getTime()) / 60000) : null,
      alert: hasBill && Math.floor((now - new Date(t.generatedAt).getTime()) / 60000) >= hotel.pending_alert_minutes };
  }));
}));

r.get('/tables/:id', requirePerm(...FLOOR), ah(async (req, res) => {
  const t = await one('SELECT * FROM dining_tables WHERE id=? AND hotel_id=?', [+req.params.id, req.user.hotelId]);
  if (!t) throw notFound('Table not found');
  const snap = await sessionSnapshot(req.user.hotelId, t.current_session_id);
  let timeline = [];
  if (snap) {
    const bill = snap.bill;
    timeline = [{ at: snap.session.opened_at, text: 'Session opened' }, ...snap.orders.map(o => ({ at: o.created_at, text: `Order #${o.id} (${o.source})` })),
      ...(bill ? [{ at: bill.generated_at, text: `Bill ${bill.bill_number} generated (v${bill.version})` }] : []), ...snap.payments.map(p => ({ at: p.created_at, text: `${p.mode} payment ${p.status} Rs.${p.amount}` }))]
      .sort((a, b) => new Date(a.at) - new Date(b.at));
  }
  const hotel = await one('SELECT * FROM hotels WHERE id=?', [req.user.hotelId]);
  const preview = snap ? computeTotals(hotel, snap.subtotal) : null;
  const due = snap?.bill && snap.bill.status === 'PENDING' ? r2(snap.bill.total - snap.bill.paid_amount) : preview?.total || 0;
  const upiUri = due > 0 ? buildUpiUri(hotel, due, `${snap?.bill ? `Bill ${snap.bill.bill_number} ` : ''}Table ${t.number}`, snap?.bill?.bill_number || null) : null;
  const pendingVerifications = snap?.bill
    ? await q("SELECT id, amount, reference, created_at FROM payments WHERE bill_id=? AND is_manual=1 AND status='PENDING' ORDER BY id DESC", [snap.bill.id])
    : [];
  const hotelBank = {
    upiId: hotel.upi_id || null,
    upiName: hotel.upi_name || hotel.name,
    bankAccountName: hotel.bank_account_name || null,
    bankName: hotel.bank_name || null,
    bankAccountMask: hotel.bank_account_number ? '••••' + hotel.bank_account_number.slice(-4) : null,
    bankIfsc: hotel.bank_ifsc || null,
  };
  res.json({ table: { id: t.id, number: t.number, floor: t.floor, area: t.area, state: t.state, qr_token: t.qr_token, slug: hotel.slug }, ...snap, preview, upiUri, upiId: hotel.upi_id || null, pendingVerifications, hotelBank, timeline });
}));

// Staff order on behalf of a table (source = STAFF)
r.post('/tables/:id/orders', requirePerm('take_orders', 'floor_view'), validate(z.object({
  items: z.array(z.object({ menuItemId: z.number().int(), qty: z.number().int().min(1).max(50), optionIds: z.array(z.number().int()).optional(), notes: z.string().max(200).optional() })).min(1), notes: z.string().max(300).optional() })),
  ah(async (req, res) => res.status(201).json(await tx((conn, emit) => placeOrder(conn, emit, { hotelId: req.user.hotelId, tableId: +req.params.id, items: req.body.items, source: 'STAFF', userId: req.user.id, notes: req.body.notes })))));

r.post('/order-items/:id/cancel', requirePerm('take_orders', 'floor_view', 'void_reopen_transfer'), validate(z.object({ reason: z.string().max(255).optional() })),
  ah(async (req, res) => res.json(await tx((conn, emit) => cancelOrderItem(conn, emit, { hotelId: req.user.hotelId, itemId: +req.params.id, user: req.user, reason: req.body.reason })))));

// ---- Kitchen ----
async function loadKitchenHistory(hotelId, { station, from, to }) {
  const h = await one('SELECT name, tz_offset_minutes FROM hotels WHERE id=?', [hotelId]);
  const tz = h?.tz_offset_minutes ?? 330;
  const params = [hotelId];
  let dateSql = 'oi.created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 24 HOUR)';
  if (from && to && /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
    dateSql = 'DATE(DATE_ADD(oi.created_at, INTERVAL ? MINUTE)) BETWEEN ? AND ?';
    params.push(tz, from, to);
  }
  let stSql = '';
  if (station) { stSql = 'AND oi.station=?'; params.push(station); }
  const items = await q(`SELECT oi.id,oi.order_id,oi.name,oi.qty,oi.notes,oi.options_json,oi.status,oi.station,oi.cancel_reason,oi.created_at,o.table_id,t.number tableNumber,t.floor tableFloor,t.area tableArea,o.notes orderNotes
    FROM order_items oi JOIN orders o ON o.id=oi.order_id JOIN dining_tables t ON t.id=o.table_id
    WHERE oi.hotel_id=? AND oi.status IN ('SERVED','CANCELLED') AND ${dateSql} ${stSql}
    ORDER BY oi.created_at DESC, oi.id DESC LIMIT 500`, params);
  const byOrder = new Map();
  let servedQty = 0, cancelledQty = 0, kitchenItems = 0, barItems = 0;
  const flatRows = [];
  for (const i of items) {
    const opts = i.options_json ? JSON.parse(i.options_json) : [];
    if (!byOrder.has(i.order_id)) byOrder.set(i.order_id, { orderId: i.order_id, tableNumber: i.tableNumber, tableFloor: i.tableFloor, tableArea: i.tableArea, tableId: i.table_id, createdAt: i.created_at, notes: i.orderNotes, items: [] });
    byOrder.get(i.order_id).items.push({ ...i, options: opts });
    if (i.status === 'SERVED') servedQty += i.qty;
    else cancelledQty += i.qty;
    if (i.station === 'BAR') barItems += i.qty; else kitchenItems += i.qty;
    const localDt = new Date(new Date(i.created_at).getTime() + tz * 60000);
    flatRows.push({
      date: localDt.toISOString().slice(0, 10),
      time: localDt.toISOString().slice(11, 16),
      order_id: `#${i.order_id}`,
      table: `Table ${i.tableNumber}`,
      floor: i.tableFloor || 'Ground Floor',
      area: i.tableArea || 'Main Hall',
      station: i.station,
      item: i.name + (opts.length ? ` (${opts.map(x => x.name).join(', ')})` : ''),
      qty: i.qty,
      status: i.status,
      reason: i.cancel_reason || '-',
    });
  }
  const orders = [...byOrder.values()];
  return {
    hotelName: h?.name || '',
    orders,
    flatRows,
    summary: { totalOrders: orders.length, totalItems: items.length, servedQty, cancelledQty, kitchenItems, barItems },
  };
}

function resolveStation(user, requested) {
  if (user.role === 'BAR' || (user.permissions?.bar_access && !user.permissions?.kitchen_access)) return 'BAR';
  if (user.role === 'KITCHEN' || (user.permissions?.kitchen_access && !user.permissions?.bar_access)) return 'KITCHEN';
  return requested === 'BAR' || requested === 'KITCHEN' ? requested : null;
}

r.get('/kitchen/orders', requirePerm('kitchen_access', 'bar_access'), ah(async (req, res) => {
  const station = resolveStation(req.user, req.query.station ? String(req.query.station).toUpperCase() : null);
  const items = await q(`SELECT oi.id,oi.order_id,oi.name,oi.qty,oi.notes,oi.options_json,oi.status,oi.station,oi.created_at,o.table_id,t.number tableNumber,t.floor tableFloor,t.area tableArea,o.notes orderNotes
    FROM order_items oi JOIN orders o ON o.id=oi.order_id JOIN dining_tables t ON t.id=o.table_id
    WHERE oi.hotel_id=? AND oi.status IN ('NEW','PREPARING','READY') ${station ? 'AND oi.station=?' : ''} ORDER BY oi.created_at DESC, oi.id`, station ? [req.user.hotelId, station] : [req.user.hotelId]);
  const byOrder = new Map();
  for (const i of items) {
    if (!byOrder.has(i.order_id)) byOrder.set(i.order_id, { orderId: i.order_id, tableNumber: i.tableNumber, tableFloor: i.tableFloor, tableArea: i.tableArea, tableId: i.table_id, createdAt: i.created_at, notes: i.orderNotes, items: [] });
    byOrder.get(i.order_id).items.push({ ...i, options: i.options_json ? JSON.parse(i.options_json) : [] });
  }
  res.json([...byOrder.values()]);
}));
r.get('/kitchen/history', requirePerm('kitchen_access', 'bar_access'), ah(async (req, res) => {
  const { from, to } = req.query;
  const station = resolveStation(req.user, req.query.station ? String(req.query.station).toUpperCase() : null);
  const data = await loadKitchenHistory(req.user.hotelId, { station, from: from ? String(from) : null, to: to ? String(to) : null });
  res.json({ orders: data.orders, summary: data.summary });
}));
r.get('/kitchen/report.csv', requirePerm('kitchen_access', 'bar_access', 'view_reports'), ah(async (req, res) => {
  const { from, to } = req.query;
  const station = resolveStation(req.user, req.query.station ? String(req.query.station).toUpperCase() : null);
  const fname = station === 'BAR' ? 'bar-history-report.csv' : 'kitchen-history-report.csv';
  const data = await loadKitchenHistory(req.user.hotelId, { station, from: from ? String(from) : null, to: to ? String(to) : null });
  res.setHeader('Content-Disposition', `attachment; filename="${fname}"`);
  res.type('text/csv').send(toCsv(data.flatRows));
}));
r.get('/kitchen/report.xlsx', requirePerm('kitchen_access', 'bar_access', 'view_reports'), ah(async (req, res) => {
  const { from, to } = req.query;
  const station = resolveStation(req.user, req.query.station ? String(req.query.station).toUpperCase() : null);
  const title = station === 'BAR' ? 'Bar Counter Order Report' : station === 'KITCHEN' ? 'Kitchen Order Report' : 'Kitchen & Bar Order Report';
  const fname = station === 'BAR' ? 'bar-history-report.xlsx' : 'kitchen-history-report.xlsx';
  const data = await loadKitchenHistory(req.user.hotelId, { station, from: from ? String(from) : null, to: to ? String(to) : null });
  res.setHeader('Content-Disposition', `attachment; filename="${fname}"`);
  res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  await tableXlsx(title, data.flatRows, res, { hotelName: data.hotelName, period: from && to ? `${from} to ${to}` : 'Last 24 Hours' });
}));
r.get('/kitchen/report.pdf', requirePerm('kitchen_access', 'bar_access', 'view_reports'), ah(async (req, res) => {
  const { from, to } = req.query;
  const station = resolveStation(req.user, req.query.station ? String(req.query.station).toUpperCase() : null);
  const title = station === 'BAR' ? 'Bar Counter Order Report' : station === 'KITCHEN' ? 'Kitchen Order Report' : 'Kitchen & Bar Order Report';
  const data = await loadKitchenHistory(req.user.hotelId, { station, from: from ? String(from) : null, to: to ? String(to) : null });
  res.type('pdf');
  tablePdf(title, data.flatRows, res, { hotelName: data.hotelName, period: from && to ? `${from} to ${to}` : 'Last 24 Hours' });
}));
r.patch('/order-items/:id/status', requirePerm('kitchen_access', 'bar_access'), validate(z.object({ status: z.enum(['NEW', 'PREPARING', 'READY', 'SERVED']) })),
  ah(async (req, res) => {
    if (req.user.role === 'MANAGER') throw forbidden('Managers can view order status only; Kitchen/Bar staff updates status.');
    const forced = resolveStation(req.user, null);
    if (forced) {
      const it = await one('SELECT station FROM order_items WHERE id=? AND hotel_id=?', [+req.params.id, req.user.hotelId]);
      if (it && it.station !== forced) throw forbidden(`This item belongs to ${it.station}, not your ${forced} station.`);
    }
    await tx((conn, emit) => setItemStatus(conn, emit, { hotelId: req.user.hotelId, itemId: +req.params.id, status: req.body.status }));
    res.json({ ok: true });
  }));
r.patch('/orders/:id/status', requirePerm('kitchen_access', 'bar_access'), validate(z.object({ status: z.enum(['PREPARING', 'READY', 'SERVED']), station: z.string().optional() })),
  ah(async (req, res) => {
    if (req.user.role === 'MANAGER') throw forbidden('Managers can view order status only; Kitchen/Bar staff updates status.');
    const station = resolveStation(req.user, req.body.station ? String(req.body.station).toUpperCase() : null);
    await tx(async (conn, emit) => {
      const o = await one('SELECT * FROM orders WHERE id=? AND hotel_id=?', [+req.params.id, req.user.hotelId], conn);
      if (!o) throw notFound('Order not found');
      const rank = { NEW: 0, PREPARING: 1, READY: 2, SERVED: 3 };
      const items = await q("SELECT id,status FROM order_items WHERE order_id=? AND status<>'CANCELLED' " + (station ? 'AND station=?' : ''), station ? [o.id, station] : [o.id], conn);
      for (const i of items) if (rank[i.status] < rank[req.body.status]) {
        await conn.query('UPDATE order_items SET status=?, preparing_at=COALESCE(preparing_at, UTC_TIMESTAMP()) WHERE id=?', [req.body.status, i.id]);
      }
      await refreshOrderStatus(conn, o.id);
      emit(req.user.hotelId, 'order.status_changed', { orderId: o.id, status: req.body.status, tableId: o.table_id }, o.table_id);
    });
    res.json({ ok: true });
  }));
r.post('/menu-items/:id/availability', requirePerm('kitchen_access', 'bar_access', 'manage_menu'), validate(z.object({ available: z.boolean() })), ah(async (req, res) => {
  const [u] = await (await import('../db.js')).pool.query('UPDATE menu_items SET is_available=? WHERE id=? AND hotel_id=?', [req.body.available ? 1 : 0, +req.params.id, req.user.hotelId]);
  if (!u.affectedRows) throw notFound('Item not found');
  const { flush } = await import('../realtime.js');
  flush([{ hotelId: req.user.hotelId, event: 'menu.changed', payload: { itemId: +req.params.id, available: req.body.available } }]);
  res.json({ ok: true });
}));

// ---- Billing ----
r.post('/tables/:id/bill', requirePerm('billing_payments', 'floor_view'), validate(z.object({ discount: z.number().min(0).default(0), tip: z.number().min(0).default(0) })), ah(async (req, res) => {
  const t = await one('SELECT * FROM dining_tables WHERE id=? AND hotel_id=?', [+req.params.id, req.user.hotelId]);
  if (!t?.current_session_id) throw bad('No active session on this table');
  res.json(await tx((conn, emit) => generateBill(conn, emit, { hotelId: req.user.hotelId, sessionId: t.current_session_id, discount: req.body.discount, tip: req.body.tip, user: req.user })));
}));
r.patch('/bills/:id', requirePerm('billing_payments'), validate(z.object({ discount: z.number().min(0).optional(), tip: z.number().min(0).optional() })),
  ah(async (req, res) => res.json(await tx((conn, emit) => updateBillAdjustments(conn, emit, { hotelId: req.user.hotelId, billId: +req.params.id, discount: req.body.discount, tip: req.body.tip, user: req.user })))));
r.post('/bills/:id/payments', requirePerm('billing_payments'), validate(z.object({ mode: z.enum(['CASH', 'ONLINE', 'CARD']), amount: z.number().positive(), received: z.number().positive().optional(), reference: z.string().max(100).optional() })),
  ah(async (req, res) => res.status(201).json(await tx((conn, emit) => recordManualPayment(conn, emit, { hotelId: req.user.hotelId, billId: +req.params.id, ...req.body, user: req.user })))));

// Verify or reject guest-submitted UPI/Bank payment claims
r.get('/pending-verifications', requirePerm('billing_payments', 'floor_view'), ah(async (req, res) => {
  const rows = await q(`SELECT p.id paymentId, p.bill_id billId, p.amount, p.reference, p.created_at createdAt,
      b.bill_number billNumber, b.total billTotal, b.paid_amount paidAmount,
      t.id tableId, t.number tableNumber, t.floor tableFloor, t.area tableArea,
      TIMESTAMPDIFF(MINUTE, p.created_at, UTC_TIMESTAMP()) waitingMinutes
    FROM payments p
    JOIN bills b ON b.id=p.bill_id
    JOIN table_sessions s ON s.id=b.session_id
    JOIN dining_tables t ON t.id=s.table_id
    WHERE p.hotel_id=? AND p.status='PENDING' AND p.is_manual=1 AND b.status='PENDING'
    ORDER BY p.created_at ASC`, [req.user.hotelId]);
  res.json(rows);
}));

r.post('/payments/:id/verify', requirePerm('billing_payments'), ah(async (req, res) => {
  const out = await tx(async (conn, emit) => {
    const p = await one('SELECT * FROM payments WHERE id=? AND hotel_id=? FOR UPDATE', [+req.params.id, req.user.hotelId], conn);
    if (!p) throw notFound('Payment claim not found');
    if (p.status !== 'PENDING') throw conflict('This payment claim was already processed');
    const bill = await one('SELECT * FROM bills WHERE id=? FOR UPDATE', [p.bill_id], conn);
    if (!bill || bill.status !== 'PENDING') throw conflict('Bill is not pending');
    const due = r2(bill.total - bill.paid_amount);
    const applyAmt = Math.min(r2(p.amount), due);
    if (applyAmt <= 0) throw bad('Bill already settled');
    await conn.query("UPDATE payments SET status='SUCCESS', amount=?, confirmed_user_id=?, confirmed_at=UTC_TIMESTAMP() WHERE id=?", [applyAmt, req.user.id, p.id]);
    const sess = await one('SELECT table_id FROM table_sessions WHERE id=?', [bill.session_id], conn);
    await conn.query("UPDATE waiter_calls SET status='DONE', resolved_at=UTC_TIMESTAMP() WHERE table_id=? AND type='UPI' AND status='OPEN'", [sess.table_id]);
    await audit(conn, { hotelId: req.user.hotelId, userId: req.user.id, action: 'PAYMENT_VERIFIED', entity: 'payment', entityId: p.id, after: { mode: p.mode, amount: applyAmt, reference: p.reference } });
    return await settle(conn, emit, bill.id, req.user.id);
  });
  res.json({ ok: true, ...out });
}));

r.post('/payments/:id/reject', requirePerm('billing_payments'), validate(z.object({ reason: z.string().max(200).optional() })), ah(async (req, res) => {
  await tx(async (conn, emit) => {
    const p = await one('SELECT * FROM payments WHERE id=? AND hotel_id=? FOR UPDATE', [+req.params.id, req.user.hotelId], conn);
    if (!p) throw notFound('Payment claim not found');
    if (p.status !== 'PENDING') throw conflict('Already processed');
    await conn.query("UPDATE payments SET status='CANCELLED' WHERE id=?", [p.id]);
    const bill = await one('SELECT session_id FROM bills WHERE id=?', [p.bill_id], conn);
    const sess = bill && await one('SELECT table_id FROM table_sessions WHERE id=?', [bill.session_id], conn);
    if (sess) {
      await conn.query("UPDATE waiter_calls SET status='DONE', resolved_at=UTC_TIMESTAMP() WHERE table_id=? AND type='UPI' AND status='OPEN'", [sess.table_id]);
      emit(req.user.hotelId, 'payment.rejected', { paymentId: p.id, tableId: sess.table_id, reason: req.body.reason || 'Payment not credited yet' }, sess.table_id);
    }
    await audit(conn, { hotelId: req.user.hotelId, userId: req.user.id, action: 'PAYMENT_REJECTED', entity: 'payment', entityId: p.id, reason: req.body.reason || 'Not received in bank' });
  });
  res.json({ ok: true });
}));
// Dynamic payment QR (uses payment gateway link if configured, or falls back to hotel's direct UPI QR for exact amount)
r.post('/bills/:id/online-link', requirePerm('billing_payments'), ah(async (req, res) => {
  try {
    const out = await createOnlinePayment({ hotelId: req.user.hotelId, billId: +req.params.id, kind: 'LINK', user: req.user });
    const h = await one('SELECT name, upi_id, upi_name FROM hotels WHERE id=?', [req.user.hotelId]);
    res.json({ ...out, upiId: h?.upi_id || null, upiUri: buildUpiUri(h, out.amount, `Bill ${out.billNumber}`, out.billNumber) });
  } catch (e) {
    if (e.code === 'ONLINE_NOT_AVAILABLE') {
      const h = await one('SELECT * FROM hotels WHERE id=?', [req.user.hotelId]);
      const b = await one("SELECT * FROM bills WHERE id=? AND hotel_id=? AND status='PENDING'", [+req.params.id, req.user.hotelId]);
      if (h?.upi_id && b) {
        const amount = r2(b.total - b.paid_amount);
        const upiUri = buildUpiUri(h, amount, `Bill ${b.bill_number}`, b.bill_number);
        return res.json({ url: upiUri, upiUri, upiId: h.upi_id, amount, billNumber: b.bill_number, directUpi: true });
      }
    }
    throw e;
  }
}));
r.post('/bills/:id/sync', requirePerm('billing_payments'), ah(async (req, res) => res.json(await syncPendingPayments(req.user.hotelId, +req.params.id))));
r.post('/bills/:id/reopen', requirePerm(...MGR), validate(z.object({ reason: z.string().min(3).max(255) })),
  ah(async (req, res) => { await tx((conn, emit) => reopenBill(conn, emit, { hotelId: req.user.hotelId, billId: +req.params.id, user: req.user, reason: req.body.reason })); res.json({ ok: true }); }));
r.get('/bills/:id/pdf', requirePerm('billing_payments', 'floor_view'), ah(async (req, res) => {
  const hotel = await one('SELECT * FROM hotels WHERE id=?', [req.user.hotelId]);
  const bill = await one('SELECT * FROM bills WHERE id=? AND hotel_id=?', [+req.params.id, req.user.hotelId]);
  if (!bill) throw notFound('Bill not found');
  const s = await one('SELECT table_id FROM table_sessions WHERE id=?', [bill.session_id]);
  const table = await one('SELECT * FROM dining_tables WHERE id=?', [s.table_id]);
  const items = await q("SELECT oi.* FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.session_id=? AND oi.status<>'CANCELLED'", [bill.session_id]);
  res.type('pdf'); await billPdf({ hotel, table, bill, items, payments: await q('SELECT * FROM payments WHERE bill_id=?', [bill.id]) }, res);
}));

// ---- Manager actions ----
r.post('/tables/:id/transfer', requirePerm(...MGR), validate(z.object({ toTableId: z.number().int() })), ah(async (req, res) => {
  await tx(async (conn, emit) => {
    const hid = req.user.hotelId;
    const from = await one('SELECT * FROM dining_tables WHERE id=? AND hotel_id=? FOR UPDATE', [+req.params.id, hid], conn);
    const to = await one('SELECT * FROM dining_tables WHERE id=? AND hotel_id=? AND is_deleted=0 AND is_active=1 FOR UPDATE', [req.body.toTableId, hid], conn);
    if (!from?.current_session_id || !to) throw bad('Invalid tables');
    if (to.state !== 'AVAILABLE') throw conflict('Destination table is not free');
    await conn.query('UPDATE table_sessions SET table_id=? WHERE id=?', [to.id, from.current_session_id]);
    await conn.query('UPDATE orders SET table_id=? WHERE session_id=?', [to.id, from.current_session_id]);
    await conn.query('UPDATE dining_tables SET state=?, current_session_id=?, state_changed_at=UTC_TIMESTAMP() WHERE id=?', [from.state, from.current_session_id, to.id]);
    await conn.query("UPDATE dining_tables SET state='AVAILABLE', current_session_id=NULL, state_changed_at=UTC_TIMESTAMP() WHERE id=?", [from.id]);
    await audit(conn, { hotelId: hid, userId: req.user.id, action: 'TABLE_TRANSFER', entity: 'table', entityId: from.id, before: { table: from.number }, after: { table: to.number } });
    emit(hid, 'table.state_changed', { tableId: from.id, state: 'AVAILABLE' }, from.id);
    emit(hid, 'table.state_changed', { tableId: to.id, state: from.state }, to.id);
  });
  res.json({ ok: true });
}));
r.post('/tables/:id/merge', requirePerm(...MGR), validate(z.object({ intoTableId: z.number().int() })), ah(async (req, res) => {
  await tx(async (conn, emit) => {
    const hid = req.user.hotelId;
    const a = await one('SELECT * FROM dining_tables WHERE id=? AND hotel_id=? FOR UPDATE', [+req.params.id, hid], conn);
    const b = await one('SELECT * FROM dining_tables WHERE id=? AND hotel_id=? FOR UPDATE', [req.body.intoTableId, hid], conn);
    if (!a?.current_session_id || !b?.current_session_id || a.id === b.id) throw bad('Both tables need an active session');
    if (a.state !== 'OCCUPIED' || b.state !== 'OCCUPIED') throw conflict('Reopen any generated bill before merging');
    await conn.query('UPDATE orders SET session_id=?, table_id=? WHERE session_id=?', [b.current_session_id, b.id, a.current_session_id]);
    await conn.query("UPDATE table_sessions SET status='VOID', closed_at=UTC_TIMESTAMP() WHERE id=?", [a.current_session_id]);
    await conn.query("UPDATE dining_tables SET state='AVAILABLE', current_session_id=NULL, state_changed_at=UTC_TIMESTAMP() WHERE id=?", [a.id]);
    await audit(conn, { hotelId: hid, userId: req.user.id, action: 'TABLE_MERGE', entity: 'table', entityId: a.id, after: { from: a.number, into: b.number } });
    emit(hid, 'table.state_changed', { tableId: a.id, state: 'AVAILABLE' }, a.id);
    emit(hid, 'order.created', { tableId: b.id, merged: true }, b.id);
  });
  res.json({ ok: true });
}));
// Force-release / clear an occupied table (e.g. guest walked out or accidental order)
r.post('/tables/:id/release', requirePerm('void_reopen_transfer', 'billing_payments'), validate(z.object({ reason: z.string().min(2).max(255) })), ah(async (req, res) => {
  await tx(async (conn, emit) => {
    const hid = req.user.hotelId;
    const t = await one('SELECT * FROM dining_tables WHERE id=? AND hotel_id=? FOR UPDATE', [+req.params.id, hid], conn);
    if (!t) throw notFound('Table not found');
    if (!t.current_session_id) {
      await conn.query("UPDATE dining_tables SET state='AVAILABLE', state_changed_at=UTC_TIMESTAMP() WHERE id=?", [t.id]);
      return;
    }
    const bill = await one('SELECT * FROM bills WHERE session_id=? FOR UPDATE', [t.current_session_id], conn);
    if (bill && bill.paid_amount > 0 && !['OWNER', 'MANAGER'].includes(req.user.role)) {
      throw conflict('Partial payment exists on this table. Only Manager/Owner can release it.');
    }
    if (bill && bill.status === 'PAID') throw conflict('Bill is already paid');
    await conn.query("UPDATE table_sessions SET status='VOID', closed_at=UTC_TIMESTAMP() WHERE id=?", [t.current_session_id]);
    if (bill) {
      await conn.query("UPDATE bills SET status='VOID' WHERE id=?", [bill.id]);
      await conn.query("UPDATE payments SET status='CANCELLED' WHERE bill_id=? AND status='PENDING'", [bill.id]);
    }
    await conn.query("UPDATE waiter_calls SET status='DONE', resolved_at=UTC_TIMESTAMP() WHERE table_id=? AND status='OPEN'", [t.id]);
    await conn.query("UPDATE dining_tables SET state='AVAILABLE', current_session_id=NULL, state_changed_at=UTC_TIMESTAMP() WHERE id=?", [t.id]);
    await audit(conn, { hotelId: hid, userId: req.user.id, action: 'TABLE_FORCE_RELEASED', entity: 'table', entityId: t.id, before: { state: t.state, sessionId: t.current_session_id }, reason: req.body.reason });
    emit(hid, 'session.closed', { sessionId: t.current_session_id, tableId: t.id, voided: true }, t.id);
    emit(hid, 'table.state_changed', { tableId: t.id, state: 'AVAILABLE' }, t.id);
  });
  res.json({ ok: true });
}));

// ---- Dashboard ----
r.get('/pending', requirePerm(...FLOOR), ah(async (req, res) => {
  const h = await one('SELECT pending_alert_minutes,tz_offset_minutes FROM hotels WHERE id=?', [req.user.hotelId]);
  const rows = await q(`SELECT b.id billId,b.bill_number billNumber,b.total,b.paid_amount paid,b.generated_at generatedAt,t.id tableId,t.number tableNumber,t.area tableArea,
      TIMESTAMPDIFF(MINUTE,b.generated_at,UTC_TIMESTAMP()) waitingMinutes FROM bills b JOIN table_sessions s ON s.id=b.session_id JOIN dining_tables t ON t.id=s.table_id
      WHERE b.hotel_id=? AND b.status='PENDING' ORDER BY b.generated_at ASC`, [req.user.hotelId]);
  res.json(rows.map(x => ({ ...x, due: r2(x.total - x.paid), alert: x.waitingMinutes >= h.pending_alert_minutes })));
}));
r.get('/counters', requirePerm(...FLOOR), ah(async (req, res) => {
  const h = await one('SELECT tz_offset_minutes FROM hotels WHERE id=?', [req.user.hotelId]);
  const day = `DATE(DATE_ADD(?, INTERVAL ? MINUTE)) = DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE))`;
  const sales = await one(`SELECT COALESCE(SUM(total),0) sales, COUNT(*) bills FROM bills WHERE hotel_id=? AND status='PAID' AND DATE(DATE_ADD(paid_at, INTERVAL ? MINUTE)) = DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE))`, [req.user.hotelId, h.tz_offset_minutes, h.tz_offset_minutes]);
  const split = await q(`SELECT mode, COALESCE(SUM(amount),0) amount FROM payments WHERE hotel_id=? AND status='SUCCESS' AND DATE(DATE_ADD(confirmed_at, INTERVAL ? MINUTE)) = DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE)) GROUP BY mode`, [req.user.hotelId, h.tz_offset_minutes, h.tz_offset_minutes]);
  const open = await one("SELECT SUM(state<>'AVAILABLE') open, COUNT(*) total FROM dining_tables WHERE hotel_id=? AND is_deleted=0 AND is_active=1", [req.user.hotelId]);
  const pend = await one("SELECT COALESCE(SUM(total-paid_amount),0) pending, COUNT(*) n FROM bills WHERE hotel_id=? AND status='PENDING'", [req.user.hotelId]);
  const avg = await one("SELECT COALESCE(AVG(GREATEST(0, TIMESTAMPDIFF(MINUTE,opened_at,closed_at))),0) m FROM table_sessions WHERE hotel_id=? AND status='PAID_CLOSED' AND closed_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY)", [req.user.hotelId]);
  const refunds = await one('SELECT COALESCE(SUM(refund_amount),0) s FROM payments WHERE hotel_id=? AND refund_flag=1', [req.user.hotelId]);
  const by = m => split.find(s => s.mode === m)?.amount || 0;
  res.json({ todaySales: sales.sales, todayBills: sales.bills, cash: by('CASH'), online: by('ONLINE'), card: by('CARD'), openTables: +open.open || 0, totalTables: open.total, pendingAmount: pend.pending, pendingBills: pend.n, avgTurnoverMin: Math.round(avg.m), refundsToProcess: refunds.s });
}));
r.get('/staff-activity', requirePerm(...FLOOR, 'view_reports'), ah(async (req, res) => {
  const h = await one('SELECT tz_offset_minutes FROM hotels WHERE id=?', [req.user.hotelId]);
  const tz = h?.tz_offset_minutes || 330;
  const rows = await q(`SELECT u.id,u.name,u.role,u.is_active,
      (SELECT COUNT(*) FROM orders o WHERE o.created_by=u.id AND DATE(DATE_ADD(o.created_at, INTERVAL ? MINUTE))=DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE))) ordersToday,
      (SELECT COUNT(*) FROM payments p WHERE p.confirmed_user_id=u.id AND p.status='SUCCESS' AND DATE(DATE_ADD(p.confirmed_at, INTERVAL ? MINUTE))=DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE))) paymentsToday,
      (SELECT COALESCE(SUM(p.amount),0) FROM payments p WHERE p.confirmed_user_id=u.id AND p.status='SUCCESS' AND DATE(DATE_ADD(p.confirmed_at, INTERVAL ? MINUTE))=DATE(DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE))) collectedToday
    FROM users u WHERE u.hotel_id=? ORDER BY collectedToday DESC, ordersToday DESC, u.id`, [tz, tz, tz, tz, tz, tz, req.user.hotelId]);
  res.json(rows);
}));
r.get('/waiter-calls', requirePerm(...FLOOR, 'kitchen_access'), ah(async (req, res) => res.json(await q("SELECT w.id,w.type,w.created_at createdAt,t.number tableNumber,t.area tableArea,t.id tableId FROM waiter_calls w JOIN dining_tables t ON t.id=w.table_id WHERE w.hotel_id=? AND w.status='OPEN' ORDER BY w.id DESC", [req.user.hotelId]))));
r.post('/waiter-calls/:id/resolve', requirePerm(...FLOOR, 'kitchen_access'), ah(async (req, res) => {
  await q("UPDATE waiter_calls SET status='DONE', resolved_at=UTC_TIMESTAMP() WHERE id=? AND hotel_id=?", [+req.params.id, req.user.hotelId]); res.json({ ok: true });
}));
r.get('/audit', requirePerm('void_reopen_transfer', 'view_reports', 'manage_staff'), ah(async (req, res) => {
  res.json(await q(`SELECT a.id,a.action,a.entity,a.entity_id entityId,a.before_json before_json,a.after_json after_json,a.reason,a.created_at createdAt,u.name userName
    FROM audit_logs a LEFT JOIN users u ON u.id=a.user_id WHERE a.hotel_id=? ORDER BY a.id DESC LIMIT 200`, [req.user.hotelId]));
}));
r.get('/notifications', requirePerm('void_reopen_transfer', 'view_reports', 'manage_staff'), ah(async (req, res) => res.json(await q('SELECT * FROM notifications WHERE hotel_id=? ORDER BY id DESC LIMIT 30', [req.user.hotelId]))));
export default r;
