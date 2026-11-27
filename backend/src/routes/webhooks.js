import { Router } from 'express';
import { one } from '../db.js';
import { ah } from '../utils.js';
import { providerFor, confirmGatewayPayment } from '../services/payments.js';
// Provider calls /api/webhooks/razorpay/<hotel webhook_key>. Hotel is resolved from this secret key, not from client input.
const r = Router();
r.post('/razorpay/:key', ah(async (req, res) => {
  const hotel = await one('SELECT * FROM hotels WHERE webhook_key=?', [req.params.key]);
  if (!hotel) return res.status(404).end();
  const prov = providerFor(hotel);
  if (!prov || !prov.verifyWebhook(hotel, req.rawBody, req.headers['x-razorpay-signature'])) return res.status(401).json({ error: 'bad signature' });
  const ev = prov.parseEvent(req.body);
  if (!ev) return res.json({ ok: true, ignored: true });
  // Safety: the gateway order must belong to this hotel
  const p = await one('SELECT hotel_id FROM payments WHERE provider_order_id=? ORDER BY id DESC LIMIT 1', [ev.providerOrderId]);
  if (p && p.hotel_id !== hotel.id) return res.status(403).json({ error: 'mismatch' });
  res.json(await confirmGatewayPayment(ev));
}));
export default r;
