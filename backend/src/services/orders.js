import { q, one } from '../db.js';
import { bad, conflict, notFound, audit, r2, forbidden } from '../utils.js';

// Places an order inside an existing transaction. Creates the table session on the first order of a free table.
export async function placeOrder(conn, emit, { hotelId, tableId, items, source = 'CUSTOMER', userId = null, notes = null }) {
  const table = await one('SELECT * FROM dining_tables WHERE id=? AND hotel_id=? AND is_deleted=0 FOR UPDATE', [tableId, hotelId], conn);
  if (!table || !table.is_active) throw notFound('Table not available');
  let sessionId = table.current_session_id;
  if (sessionId) {
    const s = await one('SELECT * FROM table_sessions WHERE id=? FOR UPDATE', [sessionId], conn);
    if (s.status !== 'OPEN') throw conflict('The bill has been generated for this table. Please ask the staff to reopen it to add more items.', 'ORDER_LOCKED');
  } else {
    const [r] = await conn.query('INSERT INTO table_sessions (hotel_id,table_id,source,opened_at) VALUES (?,?,?,UTC_TIMESTAMP())', [hotelId, tableId, source]);
    sessionId = r.insertId;
    await conn.query("UPDATE dining_tables SET state='OCCUPIED', current_session_id=?, state_changed_at=UTC_TIMESTAMP() WHERE id=?", [sessionId, tableId]);
  }
  const [o] = await conn.query('INSERT INTO orders (hotel_id,session_id,table_id,source,notes,created_by,created_at) VALUES (?,?,?,?,?,?,UTC_TIMESTAMP())', [hotelId, sessionId, tableId, source, notes, userId]);
  const orderId = o.insertId;
  const lines = [];
  for (const it of items) {
    const mi = await one(`SELECT m.*, c.station FROM menu_items m JOIN categories c ON c.id=m.category_id
      WHERE m.id=? AND m.hotel_id=? AND m.is_deleted=0 AND c.is_deleted=0 AND c.is_active=1`, [it.menuItemId, hotelId], conn);
    if (!mi) throw bad('An item in your cart is no longer on the menu');
    if (!mi.is_available) throw bad(`${mi.name} is currently out of stock`, 'OUT_OF_STOCK');
    let opts = [];
    if (it.optionIds?.length) {
      opts = await q('SELECT * FROM item_options WHERE hotel_id=? AND item_id=? AND is_deleted=0 AND id IN (?)', [hotelId, mi.id, it.optionIds], conn);
      if (opts.length !== new Set(it.optionIds).size) throw bad('Invalid item option');
      if (opts.filter(x => x.type === 'VARIANT').length > 1) throw bad('Choose only one variant');
    }
    const unit = r2(mi.price + opts.reduce((s, x) => s + x.price_delta, 0)); // price always computed on the server
    const total = r2(unit * it.qty);
    await conn.query(`INSERT INTO order_items (hotel_id,order_id,menu_item_id,name,options_json,unit_price,qty,line_total,notes,station,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP())`,
      [hotelId, orderId, mi.id, mi.name, opts.length ? JSON.stringify(opts.map(x => ({ id: x.id, name: x.name, delta: x.price_delta }))) : null, unit, it.qty, total, it.notes || null, mi.station]);
    lines.push({ name: mi.name, qty: it.qty });
  }
  if (source === 'STAFF') await audit(conn, { hotelId, userId, action: 'ORDER_ON_BEHALF', entity: 'order', entityId: orderId, after: { table: table.number, lines } });
  emit(hotelId, 'order.created', { orderId, sessionId, tableId, tableNumber: table.number, source }, tableId);
  emit(hotelId, 'table.state_changed', { tableId, state: 'OCCUPIED' }, tableId);
  return { orderId, sessionId };
}

const rank = { NEW: 0, PREPARING: 1, READY: 2, SERVED: 3 };
export async function refreshOrderStatus(conn, orderId) {
  const items = await q("SELECT status FROM order_items WHERE order_id=? AND status<>'CANCELLED'", [orderId], conn);
  let st = items.length ? 'SERVED' : 'CANCELLED';
  for (const i of items) if (rank[i.status] < (rank[st] ?? 9)) st = i.status;
  await conn.query('UPDATE orders SET status=? WHERE id=?', [st, orderId]);
}

export async function cancelOrderItem(conn, emit, { hotelId, itemId, user, reason, byGuest = false, guestTableId = null }) {
  const it = await one(`SELECT oi.*, o.session_id, o.table_id FROM order_items oi JOIN orders o ON o.id=oi.order_id
      WHERE oi.id=? AND oi.hotel_id=? FOR UPDATE`, [itemId, hotelId], conn);
  if (!it) throw notFound('Item not found');
  if (byGuest && it.table_id !== guestTableId) throw notFound('Item not found');
  if (it.status === 'CANCELLED') throw bad('Already cancelled');
  const sess = await one('SELECT status FROM table_sessions WHERE id=?', [it.session_id], conn);
  if (sess.status !== 'OPEN') throw conflict('Bill already generated. Ask a manager to reopen the bill first.', 'ORDER_LOCKED');
  const isStaffCanceller = user && ['OWNER', 'MANAGER', 'CASHIER', 'WAITER', 'SUPER_ADMIN'].includes(user.role);
  if (byGuest || !isStaffCanceller) {
    if (it.status === 'PREPARING') {
      const prepAt = new Date(it.preparing_at || it.created_at).getTime();
      if (Date.now() - prepAt > 120_000) {
        throw forbidden('2-minute cancel timer ended. Please ask Waiter or Manager to cancel this item.', 'CANCEL_WINDOW_CLOSED');
      }
    } else if (it.status !== 'NEW') {
      throw forbidden('Kitchen has prepared this item. Please ask Waiter or Manager to cancel.', 'KITCHEN_STARTED');
    }
  }
  if (!byGuest && it.status !== 'NEW' && !reason) throw bad('A reason is required');
  await conn.query("UPDATE order_items SET status='CANCELLED', cancel_reason=?, cancelled_by=? WHERE id=?", [reason || (byGuest ? 'Cancelled by guest' : null), user?.id || null, itemId]);
  await refreshOrderStatus(conn, it.order_id);
  await audit(conn, { hotelId, userId: user?.id, action: 'ITEM_CANCELLED', entity: 'order_item', entityId: itemId, before: { status: it.status, name: it.name, total: it.line_total }, reason: reason || (byGuest ? 'guest' : null) });
  emit(hotelId, 'order.status_changed', { orderId: it.order_id, itemId, status: 'CANCELLED', tableId: it.table_id }, it.table_id);
  return { ok: true };
}

export async function setItemStatus(conn, emit, { hotelId, itemId, status }) {
  const it = await one('SELECT oi.*, o.table_id FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE oi.id=? AND oi.hotel_id=? FOR UPDATE', [itemId, hotelId], conn);
  if (!it) throw notFound('Item not found');
  if (it.status === 'CANCELLED') throw bad('Item is cancelled');
  if (status === 'PREPARING' || status === 'READY' || status === 'SERVED') {
    await conn.query('UPDATE order_items SET status=?, preparing_at=COALESCE(preparing_at, UTC_TIMESTAMP()) WHERE id=?', [status, itemId]);
  } else {
    await conn.query('UPDATE order_items SET status=? WHERE id=?', [status, itemId]);
  }
  await refreshOrderStatus(conn, it.order_id);
  emit(hotelId, 'order.status_changed', { orderId: it.order_id, itemId, status, tableId: it.table_id }, it.table_id);
}

// Full session snapshot used by customer page, drawer and cashier.
export async function sessionSnapshot(hotelId, sessionId, conn) {
  if (!sessionId) return null;
  const s = await one('SELECT * FROM table_sessions WHERE id=? AND hotel_id=?', [sessionId, hotelId], conn);
  if (!s) return null;
  const orders = await q('SELECT * FROM orders WHERE session_id=? ORDER BY id', [sessionId], conn);
  const items = orders.length ? await q('SELECT * FROM order_items WHERE order_id IN (?) ORDER BY id', [orders.map(o => o.id)], conn) : [];
  for (const o of orders) o.items = items.filter(i => i.order_id === o.id).map(i => ({ ...i, options: i.options_json ? JSON.parse(i.options_json) : [] }));
  const bill = await one('SELECT * FROM bills WHERE session_id=?', [sessionId], conn);
  const payments = bill ? await q('SELECT id,mode,amount,status,is_manual,confirmed_by,reference,refund_flag,created_at FROM payments WHERE bill_id=? ORDER BY id', [bill.id], conn) : [];
  const subtotal = r2(items.filter(i => i.status !== 'CANCELLED').reduce((a, i) => a + i.line_total, 0));
  return { session: s, orders, bill, payments, subtotal };
}
