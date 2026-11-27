// Payment provider interface: createOrder / createPaymentLink / fetchOrderPayments / verifyWebhook.
// Razorpay implemented; MOCK provider (non-production) lets you demo & test without a gateway account.
import crypto from 'crypto';
import { one, tx, q } from '../db.js';
import { decrypt, bad, conflict, notFound, r2, audit, newToken } from '../utils.js';
import { config } from '../config.js';
import { settle } from './billing.js';

const paise = n => Math.round(n * 100);
function creds(h) { return { keyId: h.gateway_key_id, secret: decrypt(h.gateway_secret_enc), webhookSecret: decrypt(h.gateway_webhook_secret_enc) }; }

export function buildUpiUri(h, amount, note, tr = null) {
  if (!h?.upi_id) return null;
  const pn = encodeURIComponent(h.upi_name || h.name || 'Hotel');
  const pa = encodeURIComponent(h.upi_id.trim());
  const am = Number(amount || 0).toFixed(2);
  const tn = encodeURIComponent(note || 'Restaurant Bill');
  return `upi://pay?pa=${pa}&pn=${pn}&am=${am}&cu=INR&tn=${tn}${tr ? `&tr=${encodeURIComponent(tr)}` : ''}`;
}

const razorpay = {
  async call(h, method, path, body) {
    const c = creds(h);
    const res = await fetch('https://api.razorpay.com/v1' + path, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(`${c.keyId}:${c.secret}`).toString('base64') }, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json();
    if (!res.ok) throw bad('Payment gateway error: ' + (data?.error?.description || res.status));
    return data;
  },
  async createOrder(h, { amount, receipt }) {
    const o = await this.call(h, 'POST', '/orders', { amount: paise(amount), currency: 'INR', receipt, payment_capture: 1 });
    return { providerOrderId: o.id, keyId: h.gateway_key_id };
  },
  async createPaymentLink(h, { amount, receipt, description }) {
    const l = await this.call(h, 'POST', '/payment_links', { amount: paise(amount), currency: 'INR', reference_id: receipt, description, expire_by: Math.floor(Date.now() / 1000) + 25 * 60, accept_partial: false });
    return { providerOrderId: l.id, url: l.short_url };
  },
  async fetchCaptured(h, providerOrderId) { // polling fallback
    if (providerOrderId.startsWith('plink_')) {
      const l = await this.call(h, 'GET', '/payment_links/' + providerOrderId);
      const p = (l.payments || []).find(x => x.status === 'captured');
      return p ? { paymentId: p.payment_id, amount: p.amount / 100 } : null;
    }
    const r = await this.call(h, 'GET', `/orders/${providerOrderId}/payments`);
    const p = (r.items || []).find(x => x.status === 'captured');
    return p ? { paymentId: p.id, amount: p.amount / 100 } : null;
  },
  verifyWebhook(h, rawBody, signature) {
    const secret = creds(h).webhookSecret;
    if (!secret || !signature) return false;
    const exp = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    const a = Buffer.from(exp), b = Buffer.from(String(signature));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  },
  // normalises provider payloads -> { providerOrderId, paymentId, amount } or null
  parseEvent(body) {
    const pay = body?.payload?.payment?.entity;
    if (body.event === 'payment.captured' && pay) return { providerOrderId: pay.order_id, paymentId: pay.id, amount: pay.amount / 100 };
    if (body.event === 'payment_link.paid') {
      const l = body.payload?.payment_link?.entity;
      if (l && pay) return { providerOrderId: l.id, paymentId: pay.id, amount: pay.amount / 100 };
    }
    return null;
  },
};
const mock = { // same interface, no network. Disabled in production.
  async createOrder() { return { providerOrderId: 'order_mock_' + newToken(6), keyId: 'mock' }; },
  async createPaymentLink() { const id = 'plink_mock_' + newToken(6); return { providerOrderId: id, url: `${config.appUrl}/mock-pay/${id}` }; },
  async fetchCaptured() { return null; },
  verifyWebhook: razorpay.verifyWebhook,
  parseEvent: razorpay.parseEvent,
};
export function providerFor(h) {
  if (h.gateway_provider === 'RAZORPAY' && h.gateway_key_id && h.gateway_secret_enc) return razorpay;
  if (h.gateway_provider === 'MOCK' && !config.isProd) return mock;
  return null;
}

// Create a payment request for the exact outstanding amount. Old pending requests are cancelled first.
export async function createOnlinePayment({ hotelId, billId, kind = 'ORDER', user = null }) {
  const h = await one('SELECT * FROM hotels WHERE id=?', [hotelId]);
  const prov = providerFor(h);
  if (!prov) throw bad('Online payments are not set up for this hotel. Please pay at the counter.', 'ONLINE_NOT_AVAILABLE');
  const plan = await one('SELECT p.online_payments FROM subscriptions s JOIN plans p ON p.id=s.plan_id WHERE s.hotel_id=?', [hotelId]);
  if (!plan?.online_payments) throw bad('Online payments are not included in this hotel plan.', 'ONLINE_NOT_AVAILABLE');
  const bill = await one('SELECT * FROM bills WHERE id=? AND hotel_id=?', [billId, hotelId]);
  if (!bill) throw notFound('Bill not found');
  if (bill.status !== 'PENDING') throw conflict('Bill is not payable', 'NOT_PAYABLE');
  const amount = r2(bill.total - bill.paid_amount);
  if (amount <= 0) throw bad('Nothing to pay');
  const receipt = `${bill.bill_number}-v${bill.version}-${Date.now() % 100000}`;
  const out = kind === 'LINK' ? await prov.createPaymentLink(h, { amount, receipt, description: `Bill ${bill.bill_number}` }) : await prov.createOrder(h, { amount, receipt });
  await tx(async conn => {
    await conn.query("UPDATE payments SET status='CANCELLED' WHERE bill_id=? AND status='PENDING' AND mode='ONLINE' AND is_manual=0", [billId]);
    await conn.query(`INSERT INTO payments (hotel_id,bill_id,mode,amount,status,provider,provider_order_id,checkout_url,expires_at) VALUES (?,?,?,?,'PENDING',?,?,?,DATE_ADD(UTC_TIMESTAMP(), INTERVAL 25 MINUTE))`,
      [hotelId, billId, 'ONLINE', amount, h.gateway_provider, out.providerOrderId, out.url || null]);
  });
  return { providerOrderId: out.providerOrderId, keyId: out.keyId, url: out.url, amount, currency: 'INR', billNumber: bill.bill_number, hotelName: h.name };
}

// Webhook confirmation - idempotent. Also used by the polling fallback.
export async function confirmGatewayPayment({ providerOrderId, paymentId, amount }) {
  return tx(async (conn, emit) => {
    const dup = await one('SELECT id FROM payments WHERE provider_payment_id=?', [paymentId], conn);
    if (dup) return { ok: true, duplicate: true };
    const p = await one("SELECT * FROM payments WHERE provider_order_id=? ORDER BY id DESC LIMIT 1 FOR UPDATE", [providerOrderId], conn);
    if (!p) return { ok: true, ignored: true };
    // Re-check AFTER taking the row lock: concurrent duplicate webhooks queue here and must see the first one's result.
    if (p.status === 'SUCCESS' && p.provider_payment_id === paymentId) return { ok: true, duplicate: true };
    if (await one('SELECT id FROM payments WHERE provider_payment_id=?', [paymentId], conn)) return { ok: true, duplicate: true };
    const bill = await one('SELECT * FROM bills WHERE id=? FOR UPDATE', [p.bill_id], conn);
    const paidSoFar = (await one("SELECT COALESCE(SUM(amount),0) s FROM payments WHERE bill_id=? AND status='SUCCESS'", [bill.id], conn)).s;
    const balance = r2(bill.total - paidSoFar);
    // Money really arrived. If the bill is no longer payable (already paid / reopened) flag it for refund; never double count.
    const payable = bill.status === 'PENDING';
    const counted = payable ? Math.min(amount, balance) : 0;
    const refund = r2(amount - counted);
    await conn.query(`UPDATE payments SET status='SUCCESS', provider_payment_id=?, amount=?, refund_flag=?, refund_amount=?, confirmed_by='SYSTEM', confirmed_at=UTC_TIMESTAMP() WHERE id=?`,
      [paymentId, counted, refund > 0 ? 1 : 0, refund, p.id]);
    if (refund > 0) await audit(conn, { hotelId: bill.hotel_id, action: 'PAYMENT_REFUND_FLAGGED', entity: 'payment', entityId: p.id, after: { refund, paymentId } });
    const res = await settle(conn, emit, bill.id, null);
    return { ok: true, closed: res.closed, refund };
  });
}

// Polling fallback: while the customer page is open, ask the gateway if a pending request has been paid.
export async function syncPendingPayments(hotelId, billId) {
  const h = await one('SELECT * FROM hotels WHERE id=?', [hotelId]);
  const prov = providerFor(h);
  if (!prov) return { synced: 0 };
  const pend = await q("SELECT * FROM payments WHERE bill_id=? AND hotel_id=? AND status='PENDING' AND provider_order_id IS NOT NULL", [billId, hotelId]);
  let n = 0;
  for (const p of pend) {
    try { const c = await prov.fetchCaptured(h, p.provider_order_id); if (c) { await confirmGatewayPayment({ providerOrderId: p.provider_order_id, paymentId: c.paymentId, amount: c.amount }); n++; } } catch { /* try again on next poll */ }
  }
  return { synced: n };
}
