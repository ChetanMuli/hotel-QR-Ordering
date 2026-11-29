// Integration tests: session lifecycle, payment closing, webhook idempotency, tenant isolation, subscription blocking, reports.
// Needs a MySQL/MariaDB test database (default: hotelqr_test). Run: npm test
process.env.DB_NAME = process.env.TEST_DB_NAME || 'hotelqr_test';
process.env.NODE_ENV = 'test';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import http from 'http';

const { createApp } = await import('../src/app.js');
const { seed } = await import('../src/seed.js');
const { pool, q } = await import('../src/db.js');

let base, server;
const call = async (method, path, { token, body, raw } = {}) => {
  const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: raw ?? (body ? JSON.stringify(body) : undefined) });
  const text = await res.text(); let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, body: json };
};
const login = async (email, password = 'Demo@12345') => (await call('POST', '/api/auth/login', { body: { email, password } })).body.accessToken;
const scan = async (slug, token) => (await call('GET', `/api/public/scan/${slug}/${token}`)).body;
let T = {}; // shared state

before(async () => {
  await pool.query('SET FOREIGN_KEY_CHECKS=0');
  for (const t of ['payments', 'bills', 'order_items', 'orders', 'table_sessions', 'item_options', 'menu_items', 'categories', 'dining_tables', 'users', 'subscription_payments', 'subscriptions', 'audit_logs', 'waiter_calls', 'feedback', 'notifications', 'daily_closings', 'hotels', 'plans']) await pool.query(`DROP TABLE IF EXISTS ${t}`);
  await pool.query('SET FOREIGN_KEY_CHECKS=1');
  await seed();
  server = http.createServer(createApp()); await new Promise(r => server.listen(0, r)); base = `http://127.0.0.1:${server.address().port}`;
  T.owner = await login('owner@demo.local'); T.cashier = await login('cashier@demo.local'); T.manager = await login('manager@demo.local'); T.kitchen = await login('kitchen@demo.local'); T.super = await login('super@hotelqr.local', 'Super@12345');
  const tables = (await call('GET', '/api/owner/tables', { token: T.owner })).body;
  T.t1 = tables[0]; T.t2 = tables[1]; T.t3 = tables[2];
});
after(async () => { server.close(); await pool.end(); });

test('scan returns menu, free table has no session', async () => {
  const s = await scan('demo-hotel', T.t1.qr_token);
  assert.equal(s.table.number, '1'); assert.equal(s.session, null); assert.ok(s.menu.length >= 3); assert.ok(s.guestToken);
  T.menu = s.menu; T.g1 = s.guestToken;
  assert.equal((await call('GET', '/api/public/scan/demo-hotel/not-a-token')).status, 404);
});

test('guest order opens session; server computes price; second scan shows Amount Due', async () => {
  const item = T.menu[1].items.find(i => i.name === 'Dal Tadka');
  const r = await call('POST', '/api/guest/orders', { token: T.g1, body: { items: [{ menuItemId: item.id, qty: 2 }], notes: 'less spicy' } });
  assert.equal(r.status, 201);
  const again = await scan('demo-hotel', T.t1.qr_token); // customer closed page and re-scanned
  assert.equal(again.session.subtotal, 320); assert.equal(again.session.total, 336); assert.equal(again.session.amountDue, 336);
  // second guest at same table joins same session
  const g2 = again.guestToken; const bev = T.menu[2].items[0];
  await call('POST', '/api/guest/orders', { token: g2, body: { items: [{ menuItemId: bev.id, qty: 1 }] } });
  const snap = (await call('GET', '/api/guest/session', { token: T.g1 })).body.session;
  assert.equal(snap.orders.length, 2); assert.equal(snap.subtotal, 390);
  const tables = (await call('GET', '/api/staff/tables', { token: T.cashier })).body;
  assert.equal(tables.find(t => t.number === '1').state, 'OCCUPIED');
});

test('options priced on server; out-of-stock blocked', async () => {
  const pt = T.menu[0].items.find(i => i.name === 'Paneer Tikka');
  const half = pt.options.find(o => o.name === 'Half'), cheese = pt.options.find(o => o.name === 'Extra cheese');
  const s2 = await scan('demo-hotel', T.t2.qr_token);
  const r = await call('POST', '/api/guest/orders', { token: s2.guestToken, body: { items: [{ menuItemId: pt.id, qty: 1, optionIds: [half.id, cheese.id] }] } });
  assert.equal(r.status, 201);
  const sub = (await call('GET', '/api/guest/session', { token: s2.guestToken })).body.session.subtotal;
  assert.equal(sub, 220 - 60 + 30);
  assert.equal((await call('POST', `/api/staff/menu-items/${pt.id}/availability`, { token: T.kitchen, body: { available: false } })).status, 200);
  assert.equal((await call('POST', '/api/guest/orders', { token: s2.guestToken, body: { items: [{ menuItemId: pt.id, qty: 1 }] } })).status, 400);
  await call('POST', `/api/staff/menu-items/${pt.id}/availability`, { token: T.kitchen, body: { available: true } });
});

test('kitchen sees order with table number and 2-min preparing cancel timer works', async () => {
  const orders = (await call('GET', '/api/staff/kitchen/orders', { token: T.kitchen })).body;
  const o = orders.find(x => x.tableNumber === '1'); assert.ok(o);
  const itemId = o.items[0].id;
  assert.equal((await call('PATCH', `/api/staff/order-items/${itemId}/status`, { token: T.kitchen, body: { status: 'PREPARING' } })).status, 200);
  const sess = (await call('GET', '/api/guest/session', { token: T.g1 })).body.session;
  const prepItem = sess.orders.flatMap(x => x.items).find(i => i.id === itemId);
  assert.equal(prepItem.status, 'PREPARING');
  assert.ok(prepItem.preparingAt);

  // Simulate >2 minutes in PREPARING: guest cannot cancel, but Waiter/Manager can
  await q('UPDATE order_items SET preparing_at=DATE_SUB(UTC_TIMESTAMP(), INTERVAL 3 MINUTE) WHERE id=?', [itemId]);
  const cancel = await call('POST', `/api/guest/order-items/${itemId}/cancel`, { token: T.g1 });
  assert.equal(cancel.status, 403);
  assert.equal(cancel.body.code, 'CANCEL_WINDOW_CLOSED');
});

test('request bill locks ordering; discount limit enforced; reopen needs manager', async () => {
  assert.equal((await call('POST', '/api/guest/request-bill', { token: T.g1 })).status, 200);
  const locked = await call('POST', '/api/guest/orders', { token: T.g1, body: { items: [{ menuItemId: T.menu[1].items[0].id, qty: 1 }] } });
  assert.equal(locked.status, 409); assert.equal(locked.body.code, 'ORDER_LOCKED');
  const row = (await call('GET', '/api/staff/tables', { token: T.cashier })).body.find(t => t.number === '1');
  assert.equal(row.state, 'BILL_PENDING');
  const big = await call('PATCH', `/api/staff/bills/${row.billId}`, { token: T.cashier, body: { discount: 200 } });
  assert.equal(big.status, 403);
  assert.equal((await call('PATCH', `/api/staff/bills/${row.billId}`, { token: T.cashier, body: { discount: 30 } })).status, 200);
  assert.equal((await call('POST', `/api/staff/bills/${row.billId}/reopen`, { token: T.cashier, body: { reason: 'mistake' } })).status, 403);
  assert.equal((await call('POST', `/api/staff/bills/${row.billId}/reopen`, { token: T.manager, body: { reason: 'guest wants more' } })).status, 200);
  assert.equal((await call('GET', '/api/staff/tables', { token: T.cashier })).body.find(t => t.number === '1').state, 'OCCUPIED');
  const regen = await call('POST', `/api/staff/tables/${row.id}/bill`, { token: T.cashier, body: {} });
  assert.equal(regen.status, 200); assert.ok(regen.body.version >= 2); T.bill1 = regen.body;
});

test('split payment: cash + manual online closes session and frees table', async () => {
  const total = T.bill1.total;
  const p1 = await call('POST', `/api/staff/bills/${T.bill1.id}/payments`, { token: T.cashier, body: { mode: 'CASH', amount: 100, received: 500 } });
  assert.equal(p1.status, 201); assert.equal(p1.body.change, 400); assert.equal(p1.body.closed, false);
  assert.equal((await call('POST', `/api/staff/bills/${T.bill1.id}/payments`, { token: T.cashier, body: { mode: 'ONLINE', amount: total - 100 } })).status, 400); // reference required
  const p2 = await call('POST', `/api/staff/bills/${T.bill1.id}/payments`, { token: T.cashier, body: { mode: 'ONLINE', amount: total - 100, reference: 'UPI123' } });
  assert.equal(p2.body.closed, true);
  const row = (await call('GET', '/api/staff/tables', { token: T.cashier })).body.find(t => t.number === '1');
  assert.equal(row.state, 'AVAILABLE'); assert.equal(row.sessionId, null);
  assert.equal((await call('POST', `/api/staff/bills/${T.bill1.id}/payments`, { token: T.cashier, body: { mode: 'CASH', amount: 10 } })).status, 409); // no double pay
  assert.equal((await scan('demo-hotel', T.t1.qr_token)).session, null); // next scan = brand new session
});

test('gateway: webhook verifies signature, is idempotent, closes table', async () => {
  // configure mock gateway + webhook secret for demo hotel
  await call('PUT', '/api/owner/gateway', { token: T.owner, body: { provider: 'MOCK', webhook_secret: 'whsec_test' } });
  const settings = (await call('GET', '/api/owner/settings', { token: T.owner })).body;
  const s = await scan('demo-hotel', T.t3.qr_token);
  const item = T.menu[1].items.find(i => i.name === 'Butter Naan');
  await call('POST', '/api/guest/orders', { token: s.guestToken, body: { items: [{ menuItemId: item.id, qty: 4 }] } });
  assert.equal((await call('POST', '/api/guest/pay', { token: s.guestToken })).status, 400); // bill not requested yet
  const bill = (await call('POST', '/api/guest/request-bill', { token: s.guestToken })).body;
  const pay = (await call('POST', '/api/guest/pay', { token: s.guestToken })).body;
  assert.equal(pay.amount, bill.total);
  const evt = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_TEST1', order_id: pay.providerOrderId, amount: Math.round(bill.total * 100), status: 'captured' } } } });
  const url = `/api/webhooks/razorpay/${settings.webhook_key}`;
  assert.equal((await call('POST', url, { raw: evt })).status, 401); // missing signature
  assert.equal((await call('POST', url, { raw: evt })).status, 401);
  const sig = crypto.createHmac('sha256', 'whsec_test').update(evt).digest('hex');
  const post = () => fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': sig }, body: evt }).then(async r => ({ status: r.status, body: await r.json() }));
  const [a, b, c] = await Promise.all([post(), post(), post()]); // concurrent repeats
  assert.deepEqual([a.status, b.status, c.status], [200, 200, 200]);
  const pays = await q("SELECT * FROM payments WHERE bill_id=? AND status='SUCCESS'", [bill.billId]);
  assert.equal(pays.length, 1); assert.equal(pays[0].amount, bill.total); assert.equal(pays[0].confirmed_by, 'SYSTEM');
  assert.equal((await call('GET', '/api/staff/tables', { token: T.cashier })).body.find(t => t.number === '3').state, 'AVAILABLE');
  const after = await call('GET', '/api/guest/session', { token: s.guestToken }); assert.equal(after.body.session, null);
});

test('late/duplicate gateway money on a closed bill is flagged for refund, not double counted', async () => {
  const s = await scan('demo-hotel', T.t3.qr_token);
  await call('POST', '/api/guest/orders', { token: s.guestToken, body: { items: [{ menuItemId: T.menu[1].items[3].id, qty: 1 }] } });
  const bill = (await call('POST', '/api/guest/request-bill', { token: s.guestToken })).body;
  const pay = (await call('POST', '/api/guest/pay', { token: s.guestToken })).body;
  await call('POST', `/api/staff/bills/${bill.billId}/payments`, { token: T.cashier, body: { mode: 'CASH', amount: bill.total } }); // paid at counter first
  const settings = (await call('GET', '/api/owner/settings', { token: T.owner })).body;
  const evt = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_LATE1', order_id: pay.providerOrderId, amount: Math.round(bill.total * 100) } } } });
  const sig = crypto.createHmac('sha256', 'whsec_test').update(evt).digest('hex');
  await fetch(base + `/api/webhooks/razorpay/${settings.webhook_key}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': sig }, body: evt });
  const rows = await q("SELECT * FROM payments WHERE bill_id=? AND provider_payment_id='pay_LATE1'", [bill.billId]);
  assert.equal(rows[0].refund_flag, 1); assert.equal(rows[0].refund_amount, bill.total);
  const b = (await q('SELECT paid_amount,total FROM bills WHERE id=?', [bill.billId]))[0]; assert.equal(b.paid_amount, b.total);
});

test('tenant isolation: hotel B cannot see or touch hotel A data', async () => {
  const mk = await call('POST', '/api/admin/hotels', { token: T.super, body: { name: 'Other Hotel', plan_id: 2, owner_name: 'B Owner', owner_email: 'owner@other.local', owner_password: 'Other@12345', months: 1 } });
  assert.equal(mk.status, 201);
  const ob = await login('owner@other.local', 'Other@12345');
  assert.deepEqual((await call('GET', '/api/owner/items', { token: ob })).body, []);
  assert.deepEqual((await call('GET', '/api/staff/tables', { token: ob })).body, []);
  const aItem = T.menu[1].items[0].id;
  assert.equal((await call('DELETE', `/api/owner/items/${aItem}`, { token: ob })).status, 200); // no-op, scoped by hotel_id
  assert.equal((await q('SELECT is_deleted FROM menu_items WHERE id=?', [aItem]))[0].is_deleted, 0);
  assert.equal((await call('PUT', `/api/owner/items/${aItem}`, { token: ob, body: { category_id: 1, name: 'hack', price: 1 } })).status, 400);
  assert.equal((await call('GET', `/api/staff/tables/${T.t1.id}`, { token: ob })).status, 404);
  assert.equal((await call('POST', `/api/staff/tables/${T.t1.id}/orders`, { token: ob, body: { items: [{ menuItemId: aItem, qty: 1 }] } })).status, 404);
  // hotel_id in body is ignored
  const cat = await call('POST', '/api/owner/categories', { token: ob, body: { name: 'B cat', hotel_id: 1 } });
  assert.equal((await q('SELECT hotel_id FROM categories WHERE id=?', [cat.body.id]))[0].hotel_id, mk.body.id);
  // guest token of hotel A cannot reach B's bills
  assert.equal((await call('GET', '/api/staff/audit', { token: ob })).body.every(a => a.userName !== 'Cashier Demo'), true);
  assert.equal((await call('GET', '/api/admin/hotels', { token: ob })).status, 403);
});

test('subscription: expired beyond grace blocks staff APIs and guest ordering, renewal restores', async () => {
  const hid = (await q("SELECT id FROM hotels WHERE slug='demo-hotel'"))[0].id;
  await q('UPDATE subscriptions SET end_date=DATE_SUB(CURDATE(), INTERVAL 1 DAY) WHERE hotel_id=?', [hid]); // inside grace (3d)
  assert.equal((await call('GET', '/api/staff/tables', { token: T.cashier })).status, 200);
  await q('UPDATE subscriptions SET end_date=DATE_SUB(CURDATE(), INTERVAL 10 DAY) WHERE hotel_id=?', [hid]);
  const blocked = await call('GET', '/api/staff/tables', { token: T.cashier });
  assert.equal(blocked.status, 402); assert.equal(blocked.body.code, 'SUBSCRIPTION_EXPIRED');
  const s = await scan('demo-hotel', T.t2.qr_token); // guests can still view the menu
  assert.ok(s.menu.length); assert.equal(s.orderingEnabled, false);
  assert.equal((await call('POST', '/api/guest/orders', { token: s.guestToken, body: { items: [{ menuItemId: T.menu[1].items[0].id, qty: 1 }] } })).status, 400);
  assert.equal((await call('POST', `/api/admin/hotels/${hid}/subscription`, { token: T.super, body: { action: 'renew', months: 1 } })).status, 200);
  assert.equal((await call('GET', '/api/staff/tables', { token: T.cashier })).status, 200);
  await call('POST', `/api/admin/hotels/${hid}/subscription`, { token: T.super, body: { action: 'suspend' } });
  assert.equal((await call('GET', '/api/staff/tables', { token: T.cashier })).status, 402);
  await call('POST', `/api/admin/hotels/${hid}/subscription`, { token: T.super, body: { action: 'unsuspend' } });
});

test('plan limits: Basic plan blocks extra tables', async () => {
  const hid = (await q("SELECT id FROM hotels WHERE slug='demo-hotel'"))[0].id;
  await call('POST', `/api/admin/hotels/${hid}/subscription`, { token: T.super, body: { action: 'change_plan', plan_id: 1 } });
  const r = await call('POST', '/api/owner/tables', { token: T.owner, body: { numbers: ['11', '12', '13'] } });
  assert.equal(r.status, 403); assert.equal(r.body.code, 'PLAN_LIMIT');
  await call('POST', `/api/admin/hotels/${hid}/subscription`, { token: T.super, body: { action: 'change_plan', plan_id: 2 } });
});

test('reports match the sum of paid bills; QR pdf and csv export work', async () => {
  const paid = (await q("SELECT COALESCE(SUM(total),0) s, COUNT(*) n FROM bills WHERE status='PAID'"))[0];
  for (const g of ['day', 'week', 'month']) {
    const r = (await call('GET', `/api/reports/summary?group=${g}`, { token: T.owner })).body;
    assert.equal(r.totals.revenue, Math.round(paid.s * 100) / 100, g); assert.equal(r.totals.bills, paid.n);
  }
  const csv = await call('GET', '/api/reports/summary?group=day&format=csv', { token: T.owner }); assert.match(csv.body, /period,bills,revenue/);
  const modes = (await call('GET', '/api/reports/payment-modes', { token: T.owner })).body.rows;
  assert.ok(modes.length >= 2);
  const pdf = await fetch(base + '/api/owner/tables-qr.pdf', { headers: { Authorization: 'Bearer ' + T.owner } });
  assert.equal(pdf.headers.get('content-type'), 'application/pdf'); assert.ok((await pdf.arrayBuffer()).byteLength > 1000);
  const aud = (await call('GET', '/api/staff/audit', { token: T.manager })).body; assert.ok(aud.some(a => a.action === 'BILL_REOPENED'));
});

test('transfer and merge tables', async () => {
  const mgr = T.manager;
  const sA = await scan('demo-hotel', T.t1.qr_token), sB = await scan('demo-hotel', T.t2.qr_token);
  const it = T.menu[1].items[3].id;
  await call('POST', '/api/guest/orders', { token: sA.guestToken, body: { items: [{ menuItemId: it, qty: 1 }] } });
  await call('POST', `/api/staff/tables/${T.t1.id}/transfer`, { token: mgr, body: { toTableId: (await call('GET', '/api/owner/tables', { token: T.owner })).body[3].id } });
  const tabs = (await call('GET', '/api/staff/tables', { token: mgr })).body;
  assert.equal(tabs.find(t => t.number === '1').state, 'AVAILABLE'); assert.equal(tabs.find(t => t.number === '4').state, 'OCCUPIED');
  const t4 = tabs.find(t => t.number === '4'), t2 = tabs.find(t => t.number === '2');
  assert.ok(t2.sessionId);
  assert.equal((await call('POST', `/api/staff/tables/${t4.id}/merge`, { token: T.cashier, body: { intoTableId: t2.id } })).status, 403);
  assert.equal((await call('POST', `/api/staff/tables/${t4.id}/merge`, { token: mgr, body: { intoTableId: t2.id } })).status, 200);
  const d = (await call('GET', `/api/staff/tables/${t2.id}`, { token: mgr })).body; assert.equal(d.orders.length, 2);
});

test('bank validation & guest UPI claim -> staff reject -> re-claim -> staff verify settles table', async () => {
  const badBank = await call('PUT', '/api/owner/bank', { token: T.owner, body: { upi_id: 'invalid-no-at', bank_ifsc: 'BAD', bank_account_number: '123' } });
  assert.equal(badBank.status, 400);
  const okBank = await call('PUT', '/api/owner/bank', { token: T.owner, body: { upi_id: 'hotel@okaxis', upi_name: 'Demo Hotel', bank_account_name: 'Demo Hotel', bank_name: 'HDFC Bank', bank_account_number: '50200019283746', bank_ifsc: 'HDFC0001234' } });
  assert.equal(okBank.status, 200);

  const tables = (await call('GET', '/api/owner/tables', { token: T.owner })).body;
  const free = tables.find(x => x.id !== T.t2.id);
  const s = await scan('demo-hotel', free.qr_token);
  assert.equal(s.hotel.bankIfsc, 'HDFC0001234');
  await call('POST', '/api/guest/orders', { token: s.guestToken, body: { items: [{ menuItemId: T.menu[0].items[0].id, qty: 1 }] } });

  const claim1 = await call('POST', '/api/guest/upi-notify', { token: s.guestToken, body: { reference: 'UTR1111' } });
  assert.equal(claim1.status, 200);
  assert.equal(claim1.body.upiNotified, true);

  const pv1 = (await call('GET', '/api/staff/pending-verifications', { token: T.cashier })).body;
  assert.ok(pv1.some(v => v.paymentId === claim1.body.paymentId && v.reference === 'UTR1111'));

  const rej = await call('POST', `/api/staff/payments/${claim1.body.paymentId}/reject`, { token: T.cashier, body: { reason: 'Not credited' } });
  assert.equal(rej.status, 200);

  const claim2 = await call('POST', '/api/guest/upi-notify', { token: s.guestToken, body: { reference: 'UTR2222' } });
  assert.equal(claim2.status, 200);
  const sAfter = await scan('demo-hotel', free.qr_token);
  assert.equal(sAfter.session.pendingUpiVerifications.length, 1);
  assert.equal(sAfter.session.pendingUpiVerifications[0].reference, 'UTR2222');

  const ver = await call('POST', `/api/staff/payments/${claim2.body.paymentId}/verify`, { token: T.cashier });
  assert.equal(ver.status, 200);
  assert.equal(ver.body.closed, true);

  const afterTables = (await call('GET', '/api/staff/tables', { token: T.cashier })).body;
  assert.equal(afterTables.find(x => x.id === free.id).state, 'AVAILABLE');
});

test('super admin scalable pagination + bar alcohol 30/60/90/180 ml options', async () => {
  const stats = (await call('GET', '/api/admin/stats', { token: T.super })).body;
  assert.ok(stats.hotels >= 4);
  assert.equal(typeof stats.attentionCount, 'number');

  const paged = (await call('GET', '/api/admin/hotels?page=1&limit=2', { token: T.super })).body;
  assert.equal(paged.items.length, 2);
  assert.ok(paged.total >= 4);
  assert.ok(paged.totalPages >= 2);

  const opts = (await call('GET', '/api/admin/hotels/options', { token: T.super })).body;
  assert.ok(opts.length >= 4);

  const pays = (await call('GET', '/api/admin/payments?page=1&limit=10', { token: T.super })).body;
  assert.ok(Array.isArray(pays.items));

  const logs = (await call('GET', '/api/admin/audit-logs?page=1&limit=10', { token: T.super })).body;
  assert.ok(logs.items.length >= 1);

  const barCat = T.menu.find(c => c.station === 'BAR' && /alcohol/i.test(c.name));
  const whisky = barCat.items.find(i => /whisky/i.test(i.name));
  for (const ml of ['30 ml', '60 ml', '90 ml', '180 ml']) {
    assert.ok(whisky.options.some(o => o.type === 'VARIANT' && o.name === ml), `missing ${ml}`);
  }
  const tables = (await call('GET', '/api/owner/tables', { token: T.owner })).body;
  const free = tables.find(x => x.state === 'AVAILABLE');
  const s = await scan('demo-hotel', free.qr_token);
  const ml180 = whisky.options.find(o => o.name === '180 ml');
  const ord = await call('POST', '/api/guest/orders', { token: s.guestToken, body: { items: [{ menuItemId: whisky.id, qty: 1, optionIds: [ml180.id] }] } });
  assert.equal(ord.status, 201);
  const sess = (await call('GET', '/api/guest/session', { token: s.guestToken })).body.session;
  assert.equal(sess.subtotal, 1020);
});

test('separate bar login & kitchen vs bar station isolation', async () => {
  const barToken = await login('bar@demo.local');
  assert.ok(barToken);

  const tables = (await call('GET', '/api/owner/tables', { token: T.owner })).body;
  const free = tables.find(x => x.state === 'AVAILABLE') || T.t1;
  const s = await scan('demo-hotel', free.qr_token);
  const foodItem = T.menu[0].items[0];
  const barItem = T.menu.find(c => c.station === 'BAR').items[0];
  await call('POST', '/api/guest/orders', { token: s.guestToken, body: { items: [{ menuItemId: foodItem.id, qty: 1 }, { menuItemId: barItem.id, qty: 1 }] } });

  const barOrders = (await call('GET', '/api/staff/kitchen/orders', { token: barToken })).body;
  assert.ok(barOrders.length >= 1);
  assert.ok(barOrders.every(o => o.items.every(i => i.station === 'BAR')));

  const kitchenOrders = (await call('GET', '/api/staff/kitchen/orders', { token: T.kitchen })).body;
  assert.ok(kitchenOrders.every(o => o.items.every(i => i.station === 'KITCHEN')));

  const mixedKitchenItem = kitchenOrders.flatMap(o => o.items).find(i => i.station === 'KITCHEN');
  const mixedBarItem = barOrders.flatMap(o => o.items).find(i => i.station === 'BAR');
  assert.equal((await call('PATCH', `/api/staff/order-items/${mixedKitchenItem.id}/status`, { token: barToken, body: { status: 'PREPARING' } })).status, 403);
  assert.equal((await call('PATCH', `/api/staff/order-items/${mixedBarItem.id}/status`, { token: barToken, body: { status: 'PREPARING' } })).status, 200);

  // Guest can request Card machine at table & waiter can cancel PREPARING item after 2-min window
  await q('UPDATE order_items SET preparing_at=DATE_SUB(UTC_TIMESTAMP(), INTERVAL 3 MINUTE) WHERE id=?', [mixedBarItem.id]);
  const waiterToken = await login('waiter@demo.local');
  assert.equal((await call('POST', `/api/staff/order-items/${mixedBarItem.id}/cancel`, { token: waiterToken, body: { reason: 'Guest changed mind' } })).status, 200);
  const cardReq = await call('POST', '/api/guest/pay-card', { token: s.guestToken, body: { tip: 20 } });
  assert.equal(cardReq.status, 200);
  assert.equal(cardReq.body.cardRequested, true);
});
