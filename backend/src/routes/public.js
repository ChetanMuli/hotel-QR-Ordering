import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { config } from '../config.js';
import { q, one, tx } from '../db.js';
import { ah, notFound, bad, r2 } from '../utils.js';
import { guestAuth, validate, orderLimiter } from '../middleware.js';
import { getHotelAccess } from '../services/subscription.js';
import { placeOrder, cancelOrderItem, sessionSnapshot } from '../services/orders.js';
import { generateBill, computeTotals } from '../services/billing.js';
import { createOnlinePayment, syncPendingPayments, providerFor, buildUpiUri } from '../services/payments.js';
import { billPdf } from '../services/pdf.js';

export async function loadMenu(hotelId) {
  const cats = await q('SELECT id,name,name_mr,name_hi,station FROM categories WHERE hotel_id=? AND is_deleted=0 AND is_active=1 ORDER BY sort_order,id', [hotelId]);
  const items = await q('SELECT id,category_id,name,name_mr,name_hi,description,price,is_veg,is_bestseller,spice_level,image_url,is_available FROM menu_items WHERE hotel_id=? AND is_deleted=0 ORDER BY sort_order,id', [hotelId]);
  const opts = await q('SELECT id,item_id,type,name,price_delta FROM item_options WHERE hotel_id=? AND is_deleted=0', [hotelId]);
  return cats.map(c => ({ ...c, items: items.filter(i => i.category_id === c.id).map(i => ({ ...i, options: opts.filter(o => o.item_id === i.id) })) }));
}
// Running bill preview for a session that has no generated bill yet.
async function summary(hotel, table) {
  if (!table.current_session_id) return null;
  const snap = await sessionSnapshot(hotel.id, table.current_session_id);
  const bill = snap.bill && snap.bill.status !== 'REOPENED' ? snap.bill : null;
  const totals = bill || computeTotals(hotel, snap.subtotal);
  const paid = bill ? bill.paid_amount : 0;
  const amountDue = r2(totals.total - paid);
  const upiUri = amountDue > 0 ? buildUpiUri(hotel, amountDue, `${bill ? `Bill ${bill.bill_number} ` : ''}Table ${table.number}`, bill?.bill_number || `T${table.number}S${snap.session.id}`) : null;
  const pendingUpiVerifications = bill
    ? await q("SELECT id, amount, reference, created_at FROM payments WHERE bill_id=? AND is_manual=1 AND mode='ONLINE' AND status='PENDING' ORDER BY id DESC", [bill.id])
    : [];
  return { sessionId: snap.session.id, status: snap.session.status, locked: snap.session.status !== 'OPEN', billId: bill?.id || null, billNumber: bill?.bill_number || null, billGenerated: !!bill,
    subtotal: totals.subtotal, discount: totals.discount, serviceCharge: totals.service_charge, tax: totals.tax, tip: totals.tip, total: totals.total, paid, amountDue, upiUri, pendingUpiVerifications,
    orders: snap.orders.map(o => ({ id: o.id, createdAt: o.created_at, source: o.source, items: o.items.map(i => ({ id: i.id, name: i.name, qty: i.qty, lineTotal: i.line_total, status: i.status, preparingAt: i.preparing_at, options: i.options, notes: i.notes })) })) };
}
const guestCtx = async g => {
  const hotel = await one('SELECT * FROM hotels WHERE id=?', [g.hotelId]);
  const table = await one('SELECT * FROM dining_tables WHERE id=? AND hotel_id=? AND is_deleted=0', [g.tableId, g.hotelId]);
  if (!hotel || !table) throw notFound('Table not found');
  return { hotel, table };
};

export const publicRouter = Router();
// ONE call: table info + menu + current session summary + guest token
publicRouter.get('/scan/:slug/:token', ah(async (req, res) => {
  const hotel = await one('SELECT * FROM hotels WHERE slug=?', [req.params.slug]);
  const table = hotel && await one('SELECT * FROM dining_tables WHERE hotel_id=? AND qr_token=? AND is_deleted=0', [hotel.id, req.params.token]);
  if (!hotel || !table) throw notFound('This QR code is not valid. Please ask the staff for help.');
  if (!hotel.is_active) return res.status(403).json({ error: 'This restaurant is not accepting orders right now.', code: 'HOTEL_DISABLED' });
  if (!table.is_active) return res.status(403).json({ error: 'This table is currently disabled. Please ask the staff.', code: 'TABLE_DISABLED' });
  const access = await getHotelAccess(hotel.id);
  const sess = await summary(hotel, table);
  // Closed hotel + free table: block ordering (old photo / scan from home protection)
  const closed = !hotel.is_open && !table.current_session_id;
  const guestToken = jwt.sign({ typ: 'guest', hotelId: hotel.id, tableId: table.id }, config.jwtSecret, { expiresIn: '10h' });
  const onlineOk = !!providerFor(hotel) && !!access.limits?.onlinePayments;
  res.json({
    hotel: { name: hotel.name, slug: hotel.slug, address: hotel.address || null, brandColor: hotel.brand_color, logoUrl: hotel.logo_url, taxPercent: hotel.tax_percent, multiLanguage: access.limits?.multiLanguage ?? true, hasBar: !!hotel.has_bar, upiId: hotel.upi_id || null, upiName: hotel.upi_name || hotel.name, bankAccountName: hotel.bank_account_name || null, bankName: hotel.bank_name || null, bankAccountNumber: hotel.bank_account_number || null, bankIfsc: hotel.bank_ifsc || null, googleReviewUrl: hotel.google_review_url || null },
    table: { id: table.id, number: table.number, floor: table.floor, area: table.area },
    orderingEnabled: access.orderingAllowed && !closed,
    orderingMessage: !access.orderingAllowed ? 'Ordering is temporarily unavailable. Please ask the staff.' : closed ? 'We are closed right now.' : '',
    onlinePayments: onlineOk, upiEnabled: !!hotel.upi_id, menu: await loadMenu(hotel.id), session: sess, guestToken,
  });
}));

export const guestRouter = Router();
guestRouter.use(guestAuth);
guestRouter.get('/session', ah(async (req, res) => {
  const { hotel, table } = await guestCtx(req.guest);
  res.json({ session: await summary(hotel, table), tableState: table.state });
}));
const orderSchema = z.object({
  items: z.array(z.object({ menuItemId: z.number().int(), qty: z.number().int().min(1).max(50), optionIds: z.array(z.number().int()).max(10).optional(), notes: z.string().max(200).optional() })).min(1).max(40),
  notes: z.string().max(300).optional(),
});
guestRouter.post('/orders', orderLimiter, validate(orderSchema), ah(async (req, res) => {
  const { hotel } = await guestCtx(req.guest);
  const access = await getHotelAccess(hotel.id);
  if (!access.orderingAllowed) throw bad('Ordering is temporarily unavailable.', 'SUBSCRIPTION_BLOCKED');
  if (!hotel.is_open) { const t = await one('SELECT current_session_id FROM dining_tables WHERE id=?', [req.guest.tableId]); if (!t.current_session_id) throw bad('We are closed right now.', 'CLOSED'); }
  const out = await tx((conn, emit) => placeOrder(conn, emit, { hotelId: hotel.id, tableId: req.guest.tableId, items: req.body.items, notes: req.body.notes }));
  res.status(201).json(out);
}));
guestRouter.post('/order-items/:id/cancel', orderLimiter, ah(async (req, res) => {
  res.json(await tx((conn, emit) => cancelOrderItem(conn, emit, { hotelId: req.guest.hotelId, itemId: +req.params.id, byGuest: true, guestTableId: req.guest.tableId })));
}));
guestRouter.post('/request-bill', orderLimiter, ah(async (req, res) => {
  const { table } = await guestCtx(req.guest);
  if (!table.current_session_id) throw bad('Nothing to bill yet');
  const tip = Math.max(0, Math.min(5000, Number(req.body?.tip || 0))) || 0;
  const bill = await tx(async (conn, emit) => {
    const b = await generateBill(conn, emit, { hotelId: req.guest.hotelId, sessionId: table.current_session_id, tip });
    await conn.query("INSERT INTO waiter_calls (hotel_id,table_id,type) VALUES (?,?,'BILL')", [req.guest.hotelId, table.id]);
    emit(req.guest.hotelId, 'waiter.called', { tableId: table.id, tableNumber: table.number, tableArea: table.area, type: 'BILL', at: Date.now() });
    return b;
  });
  res.json({ billId: bill.id, total: bill.total });
}));
guestRouter.post('/pay-cash', orderLimiter, ah(async (req, res) => {
  const { table } = await guestCtx(req.guest);
  if (!table.current_session_id) throw bad('Nothing to bill yet');
  const tip = Math.max(0, Math.min(5000, Number(req.body?.tip || 0))) || 0;
  const bill = await tx(async (conn, emit) => {
    const b = await generateBill(conn, emit, { hotelId: req.guest.hotelId, sessionId: table.current_session_id, tip });
    const open = await one("SELECT id FROM waiter_calls WHERE table_id=? AND type='CASH' AND status='OPEN' AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 20 SECOND)", [table.id], conn);
    if (!open) await conn.query("INSERT INTO waiter_calls (hotel_id,table_id,type) VALUES (?,?,'CASH')", [req.guest.hotelId, table.id]);
    emit(req.guest.hotelId, 'waiter.called', { tableId: table.id, tableNumber: table.number, tableArea: table.area, type: 'CASH', amount: b.total, at: Date.now() });
    return b;
  });
  res.json({ billId: bill.id, total: bill.total, cashRequested: true });
}));
guestRouter.post('/pay-card', orderLimiter, ah(async (req, res) => {
  const { table } = await guestCtx(req.guest);
  if (!table.current_session_id) throw bad('Nothing to bill yet');
  const tip = Math.max(0, Math.min(5000, Number(req.body?.tip || 0))) || 0;
  const bill = await tx(async (conn, emit) => {
    const b = await generateBill(conn, emit, { hotelId: req.guest.hotelId, sessionId: table.current_session_id, tip });
    const open = await one("SELECT id FROM waiter_calls WHERE table_id=? AND type='CARD' AND status='OPEN' AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 20 SECOND)", [table.id], conn);
    if (!open) await conn.query("INSERT INTO waiter_calls (hotel_id,table_id,type) VALUES (?,?,'CARD')", [req.guest.hotelId, table.id]);
    emit(req.guest.hotelId, 'waiter.called', { tableId: table.id, tableNumber: table.number, tableArea: table.area, type: 'CARD', amount: b.total, at: Date.now() });
    return b;
  });
  res.json({ billId: bill.id, total: bill.total, cardRequested: true });
}));
guestRouter.post('/upi-notify', orderLimiter, ah(async (req, res) => {
  const { table } = await guestCtx(req.guest);
  if (!table.current_session_id) throw bad('Nothing to bill yet');
  const tip = Math.max(0, Math.min(5000, Number(req.body?.tip || 0))) || 0;
  const ref = typeof req.body?.reference === 'string' ? req.body.reference.trim().slice(0, 60) : '';
  const out = await tx(async (conn, emit) => {
    const b = await generateBill(conn, emit, { hotelId: req.guest.hotelId, sessionId: table.current_session_id, tip });
    const due = r2(b.total - b.paid_amount);
    if (due <= 0 || b.status === 'PAID') throw bad('Bill is already paid in full');
    await conn.query("UPDATE payments SET status='CANCELLED' WHERE bill_id=? AND is_manual=1 AND mode='ONLINE' AND status='PENDING'", [b.id]);
    const [pRes] = await conn.query(
      "INSERT INTO payments (hotel_id,bill_id,mode,is_manual,amount,reference,status) VALUES (?,?,'ONLINE',1,?,?,'PENDING')",
      [req.guest.hotelId, b.id, due, ref || 'Guest UPI Claim']
    );
    const open = await one("SELECT id FROM waiter_calls WHERE table_id=? AND type='UPI' AND status='OPEN' AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 20 SECOND)", [table.id], conn);
    if (!open) await conn.query("INSERT INTO waiter_calls (hotel_id,table_id,type) VALUES (?,?,'UPI')", [req.guest.hotelId, table.id]);
    emit(req.guest.hotelId, 'payment.verification_requested', { paymentId: pRes.insertId, billId: b.id, tableId: table.id, tableNumber: table.number, amount: due, reference: ref || 'Guest UPI Claim' }, table.id);
    emit(req.guest.hotelId, 'waiter.called', { tableId: table.id, tableNumber: table.number, tableArea: table.area, type: 'UPI', amount: due, reference: ref, at: Date.now() });
    return { billId: b.id, paymentId: pRes.insertId, total: b.total, due, reference: ref || null, upiNotified: true };
  });
  res.json(out);
}));
guestRouter.post('/call-waiter', orderLimiter, ah(async (req, res) => {
  const { table } = await guestCtx(req.guest);
  await tx(async (conn, emit) => {
    const open = await one("SELECT id FROM waiter_calls WHERE table_id=? AND type='WAITER' AND status='OPEN' AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 20 SECOND)", [table.id], conn);
    if (!open) await conn.query("INSERT INTO waiter_calls (hotel_id,table_id,type) VALUES (?,?,'WAITER')", [req.guest.hotelId, table.id]);
    emit(req.guest.hotelId, 'waiter.called', { tableId: table.id, tableNumber: table.number, tableArea: table.area, type: 'WAITER', at: Date.now() });
  });
  res.json({ ok: true });
}));
// Creates a Razorpay checkout order for the exact outstanding amount. Confirmation happens ONLY via webhook.
guestRouter.post('/pay', orderLimiter, ah(async (req, res) => {
  const { table } = await guestCtx(req.guest);
  const bill = table.current_session_id && await one("SELECT id FROM bills WHERE session_id=? AND status='PENDING'", [table.current_session_id]);
  if (!bill) throw bad('Please request the bill first', 'NO_BILL');
  res.json(await createOnlinePayment({ hotelId: req.guest.hotelId, billId: bill.id, kind: 'ORDER' }));
}));
// Polling fallback if the webhook is delayed
guestRouter.post('/pay/sync', ah(async (req, res) => {
  const { table } = await guestCtx(req.guest);
  const bill = table.current_session_id && await one("SELECT id FROM bills WHERE session_id=? AND status='PENDING'", [table.current_session_id]);
  res.json(bill ? await syncPendingPayments(req.guest.hotelId, bill.id) : { synced: 0 });
}));
guestRouter.post('/feedback', validate(z.object({ sessionId: z.number().int(), rating: z.number().int().min(1).max(5), comment: z.string().max(500).optional() })), ah(async (req, res) => {
  const s = await one("SELECT id FROM table_sessions WHERE id=? AND hotel_id=? AND table_id=? AND status='PAID_CLOSED'", [req.body.sessionId, req.guest.hotelId, req.guest.tableId]);
  if (!s) throw notFound('Session not found');
  await tx(async (conn, emit) => {
    await conn.query('INSERT INTO feedback (hotel_id,session_id,rating,comment) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE rating=VALUES(rating), comment=VALUES(comment)', [req.guest.hotelId, s.id, req.body.rating, req.body.comment || null]);
    if (req.body.rating <= 2) {
      await conn.query("INSERT INTO notifications (hotel_id,type,message) VALUES (?,?,?)", [req.guest.hotelId, 'LOW_RATING', `Low rating (${req.body.rating}/5) from a guest. ${req.body.comment || ''}`.slice(0, 300)]);
      emit(req.guest.hotelId, 'notification', { type: 'LOW_RATING', rating: req.body.rating });
    }
  });
  res.json({ ok: true });
}));
guestRouter.get('/bills/:id/pdf', ah(async (req, res) => {
  const { hotel, table } = await guestCtx(req.guest);
  const bill = await one('SELECT b.* FROM bills b JOIN table_sessions s ON s.id=b.session_id WHERE b.id=? AND b.hotel_id=? AND s.table_id=?', [+req.params.id, hotel.id, table.id]);
  if (!bill) throw notFound('Bill not found');
  const items = await q("SELECT oi.* FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.session_id=? AND oi.status<>'CANCELLED'", [bill.session_id]);
  const payments = await q('SELECT * FROM payments WHERE bill_id=?', [bill.id]);
  res.type('pdf'); await billPdf({ hotel, table, bill, items, payments }, res);
}));
