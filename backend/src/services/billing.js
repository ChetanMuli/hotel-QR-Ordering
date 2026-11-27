import { q, one } from '../db.js';
import { bad, conflict, notFound, forbidden, audit, r2 } from '../utils.js';

export function computeTotals(hotel, subtotal, discount = 0, tip = 0) {
  const sub = r2(subtotal);
  const disc = Math.min(r2(discount), sub);
  const taxable = r2(sub - disc);
  const service = r2(taxable * hotel.service_charge_percent / 100);
  const tax = r2(taxable * hotel.tax_percent / 100);
  return { subtotal: sub, discount: disc, service_charge: service, tax, tip: r2(tip), total: r2(taxable + service + tax + tip) };
}
const sumSession = async (conn, sessionId) => (await one(`SELECT COALESCE(SUM(oi.line_total),0) s FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.session_id=? AND oi.status<>'CANCELLED'`, [sessionId], conn)).s;
const countedPaid = async (conn, billId) => (await one("SELECT COALESCE(SUM(amount),0) s FROM payments WHERE bill_id=? AND status='SUCCESS'", [billId], conn)).s;

// Generate (or regenerate after reopen) the bill for a session. Locks ordering by moving session to BILL_GENERATED.
export async function generateBill(conn, emit, { hotelId, sessionId, discount = 0, tip = 0, user = null }) {
  const hotel = await one('SELECT * FROM hotels WHERE id=? FOR UPDATE', [hotelId], conn);
  const sess = await one('SELECT * FROM table_sessions WHERE id=? AND hotel_id=? FOR UPDATE', [sessionId, hotelId], conn);
  if (!sess) throw notFound('Session not found');
  const existing = await one('SELECT * FROM bills WHERE session_id=? FOR UPDATE', [sessionId], conn);
  if (sess.status === 'BILL_GENERATED' && existing) return existing;           // idempotent (double tap on Request Bill)
  if (sess.status !== 'OPEN') throw conflict('Session is closed', 'SESSION_CLOSED');
  const subtotal = await sumSession(conn, sessionId);
  if (subtotal <= 0) throw bad('No items to bill');
  const isMgr = user && ['OWNER', 'MANAGER'].includes(user.role);
  if (discount > 0) {
    if (!user) throw forbidden('Discount not allowed');
    if (!isMgr && discount > subtotal * hotel.discount_limit_percent / 100) throw forbidden(`Discount above ${hotel.discount_limit_percent}% needs manager approval`, 'DISCOUNT_LIMIT');
  }
  const t = computeTotals(hotel, subtotal, discount, tip);
  let billId, billNo;
  if (existing) { // reopened bill: keep number, new version
    billId = existing.id;
    await conn.query(`UPDATE bills SET subtotal=?,discount=?,service_charge=?,tax=?,tip=?,total=?,status='PENDING',version=version+1,generated_at=UTC_TIMESTAMP(),generated_by=? WHERE id=?`,
      [t.subtotal, t.discount, t.service_charge, t.tax, t.tip, t.total, user?.id || null, billId]);
    billNo = existing.bill_number;
  } else {
    await conn.query('UPDATE hotels SET bill_seq=bill_seq+1 WHERE id=?', [hotelId]);
    const { bill_seq, bill_prefix } = await one('SELECT bill_seq,bill_prefix FROM hotels WHERE id=?', [hotelId], conn);
    billNo = `${bill_prefix}-${new Date().getUTCFullYear()}-${String(bill_seq).padStart(5, '0')}`;
    const [r] = await conn.query(`INSERT INTO bills (hotel_id,session_id,bill_number,subtotal,discount,service_charge,tax,tip,total,generated_by) VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [hotelId, sessionId, billNo, t.subtotal, t.discount, t.service_charge, t.tax, t.tip, t.total, user?.id || null]);
    billId = r.insertId;
  }
  await conn.query("UPDATE table_sessions SET status='BILL_GENERATED' WHERE id=?", [sessionId]);
  await conn.query("UPDATE dining_tables SET state='BILL_PENDING', state_changed_at=UTC_TIMESTAMP() WHERE id=?", [sess.table_id]);
  // a changed amount invalidates any open online payment request
  await conn.query("UPDATE payments SET status='CANCELLED' WHERE bill_id=? AND status='PENDING'", [billId]);
  if (discount > 0) await audit(conn, { hotelId, userId: user?.id, action: 'DISCOUNT_APPLIED', entity: 'bill', entityId: billId, after: { discount: t.discount, subtotal: t.subtotal } });
  await audit(conn, { hotelId, userId: user?.id, action: existing ? 'BILL_REGENERATED' : 'BILL_GENERATED', entity: 'bill', entityId: billId, after: { total: t.total, number: billNo } });
  emit(hotelId, 'bill.generated', { billId, sessionId, tableId: sess.table_id, total: t.total }, sess.table_id);
  emit(hotelId, 'table.state_changed', { tableId: sess.table_id, state: 'BILL_PENDING' }, sess.table_id);
  return await one('SELECT * FROM bills WHERE id=?', [billId], conn);
}

// Change discount/tip on a pending bill (manager rule for large discounts enforced here).
export async function updateBillAdjustments(conn, emit, { hotelId, billId, discount, tip, user }) {
  const hotel = await one('SELECT * FROM hotels WHERE id=?', [hotelId], conn);
  const bill = await one('SELECT * FROM bills WHERE id=? AND hotel_id=? FOR UPDATE', [billId, hotelId], conn);
  if (!bill) throw notFound('Bill not found');
  if (bill.status !== 'PENDING') throw conflict('Bill is not open for changes');
  const d = discount ?? bill.discount, tp = tip ?? bill.tip;
  if (d > bill.subtotal * hotel.discount_limit_percent / 100 && !['OWNER', 'MANAGER'].includes(user.role)) throw forbidden(`Discount above ${hotel.discount_limit_percent}% needs manager approval`, 'DISCOUNT_LIMIT');
  const t = computeTotals(hotel, bill.subtotal, d, tp);
  const paid = await countedPaid(conn, billId);
  if (t.total < paid) throw bad('Total cannot be lower than the amount already paid');
  await conn.query('UPDATE bills SET discount=?,service_charge=?,tax=?,tip=?,total=?,version=version+1 WHERE id=?', [t.discount, t.service_charge, t.tax, t.tip, t.total, billId]);
  await conn.query("UPDATE payments SET status='CANCELLED' WHERE bill_id=? AND status='PENDING'", [billId]);
  await audit(conn, { hotelId, userId: user.id, action: 'BILL_ADJUSTED', entity: 'bill', entityId: billId, before: { discount: bill.discount, tip: bill.tip, total: bill.total }, after: t });
  const sess = await one('SELECT table_id FROM table_sessions WHERE id=?', [bill.session_id], conn);
  emit(hotelId, 'bill.updated', { billId, tableId: sess.table_id, total: t.total }, sess.table_id);
  await settle(conn, emit, billId, user.id); // total may now equal what was already paid
  return one('SELECT * FROM bills WHERE id=?', [billId], conn);
}

export async function reopenBill(conn, emit, { hotelId, billId, user, reason }) {
  const bill = await one('SELECT * FROM bills WHERE id=? AND hotel_id=? FOR UPDATE', [billId, hotelId], conn);
  if (!bill) throw notFound('Bill not found');
  if (bill.status !== 'PENDING') throw conflict('Only a pending bill can be reopened');
  if (!reason) throw bad('A reason is required');
  const sess = await one('SELECT * FROM table_sessions WHERE id=? FOR UPDATE', [bill.session_id], conn);
  await conn.query("UPDATE bills SET status='REOPENED' WHERE id=?", [billId]);
  await conn.query("UPDATE payments SET status='CANCELLED' WHERE bill_id=? AND status='PENDING'", [billId]);
  await conn.query("UPDATE table_sessions SET status='OPEN' WHERE id=?", [sess.id]);
  await conn.query("UPDATE dining_tables SET state='OCCUPIED', state_changed_at=UTC_TIMESTAMP() WHERE id=?", [sess.table_id]);
  await audit(conn, { hotelId, userId: user.id, action: 'BILL_REOPENED', entity: 'bill', entityId: billId, before: { total: bill.total, status: bill.status }, reason });
  emit(hotelId, 'bill.updated', { billId, tableId: sess.table_id, reopened: true }, sess.table_id);
  emit(hotelId, 'table.state_changed', { tableId: sess.table_id, state: 'OCCUPIED' }, sess.table_id);
}

// THE closing pipeline - used by cash, manual online and gateway webhook alike.
// If confirmed payments >= total: bill PAID, session PAID_CLOSED, table AVAILABLE (same transaction).
export async function settle(conn, emit, billId, userId = null) {
  const bill = await one('SELECT * FROM bills WHERE id=? FOR UPDATE', [billId], conn);
  const paid = await countedPaid(conn, billId);
  await conn.query('UPDATE bills SET paid_amount=? WHERE id=?', [paid, billId]);
  const sess = await one('SELECT * FROM table_sessions WHERE id=?', [bill.session_id], conn);
  emit(bill.hotel_id, 'bill.updated', { billId, tableId: sess.table_id, paid, total: bill.total }, sess.table_id);
  if (bill.status !== 'PENDING' || paid < bill.total) return { closed: false, paid };
  await conn.query("UPDATE bills SET status='PAID', paid_at=UTC_TIMESTAMP() WHERE id=?", [billId]);
  await conn.query("UPDATE table_sessions SET status='PAID_CLOSED', closed_at=UTC_TIMESTAMP() WHERE id=?", [sess.id]);
  await conn.query("UPDATE dining_tables SET state='AVAILABLE', current_session_id=NULL, state_changed_at=UTC_TIMESTAMP() WHERE id=?", [sess.table_id]);
  await conn.query("UPDATE payments SET status='CANCELLED' WHERE bill_id=? AND status='PENDING'", [billId]);
  await audit(conn, { hotelId: bill.hotel_id, userId, action: 'SESSION_CLOSED', entity: 'bill', entityId: billId, after: { total: bill.total, paid } });
  emit(bill.hotel_id, 'payment.succeeded', { billId, sessionId: sess.id, tableId: sess.table_id, total: bill.total }, sess.table_id);
  emit(bill.hotel_id, 'session.closed', { sessionId: sess.id, tableId: sess.table_id, billId }, sess.table_id);
  emit(bill.hotel_id, 'table.state_changed', { tableId: sess.table_id, state: 'AVAILABLE' }, sess.table_id);
  return { closed: true, paid };
}

// Manual staff payment (CASH / ONLINE-manual / CARD).
export async function recordManualPayment(conn, emit, { hotelId, billId, mode, amount, received, reference, user }) {
  const bill = await one('SELECT * FROM bills WHERE id=? AND hotel_id=? FOR UPDATE', [billId, hotelId], conn);
  if (!bill) throw notFound('Bill not found');
  if (bill.status !== 'PENDING') throw conflict('Bill is not payable (already paid or reopened)', 'NOT_PAYABLE');
  if (mode === 'ONLINE' && !['OWNER', 'MANAGER'].includes(user.role) && !reference) throw bad('Transaction reference is required');
  if (mode === 'ONLINE' && !reference) throw bad('Transaction reference is required');
  if (mode === 'ONLINE' && !['OWNER', 'MANAGER', 'CASHIER'].includes(user.role)) throw forbidden();
  const balance = r2(bill.total - await countedPaid(conn, billId));
  let applied = r2(amount), change = 0, recv = null;
  if (mode === 'CASH') {
    recv = r2(received ?? amount);
    if (recv < amount) throw bad('Cash received is less than the amount');
    applied = Math.min(r2(amount), balance); change = r2(recv - applied);
  } else if (applied > balance) throw bad(`Amount exceeds balance (${balance})`);
  if (applied <= 0) throw bad('Nothing to pay');
  const [r] = await conn.query(`INSERT INTO payments (hotel_id,bill_id,mode,amount,amount_received,status,reference,confirmed_by,confirmed_user_id,is_manual,confirmed_at)
    VALUES (?,?,?,?,?,'SUCCESS',?,'STAFF',?,1,UTC_TIMESTAMP())`, [hotelId, billId, mode, applied, recv, reference || null, user.id]);
  await audit(conn, { hotelId, userId: user.id, action: `MANUAL_PAYMENT_${mode}`, entity: 'payment', entityId: r.insertId, after: { amount: applied, reference, bill: bill.bill_number } });
  const res = await settle(conn, emit, billId, user.id);
  return { paymentId: r.insertId, change, balance: r2(balance - applied), closed: res.closed };
}

export async function billWithBalance(hotelId, billId, conn) {
  const b = await one('SELECT * FROM bills WHERE id=? AND hotel_id=?', [billId, hotelId], conn);
  if (!b) return null;
  return { ...b, balance: r2(b.total - b.paid_amount) };
}
export { q };
