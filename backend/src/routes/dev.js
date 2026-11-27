import { Router } from 'express';
import { z } from 'zod';
import { one, q } from '../db.js';
import { ah, bad } from '../utils.js';
import { validate } from '../middleware.js';
import { confirmGatewayPayment } from '../services/payments.js';

// DEV ONLY: exposes demo hotels/table links and simulates gateway payment webhook for MOCK provider.
const r = Router();

r.get('/demo-info', ah(async (req, res) => {
  const hotels = await q('SELECT id,name,slug,has_bar,brand_color FROM hotels WHERE is_active=1 ORDER BY id LIMIT 6');
  const out = [];
  for (const h of hotels) {
    const owner = await one("SELECT email FROM users WHERE hotel_id=? AND role='OWNER' LIMIT 1", [h.id]);
    const tables = await q('SELECT id,number,area,qr_token,state FROM dining_tables WHERE hotel_id=? AND is_deleted=0 AND is_active=1 ORDER BY area,LENGTH(number),number LIMIT 4', [h.id]);
    out.push({ ...h, ownerEmail: owner?.email || null, tables });
  }
  const primary = out.find(h => h.slug === 'demo-hotel') || out[0] || null;
  res.json({ hotel: primary, tables: primary?.tables || [], hotels: out });
}));

r.post('/mock-pay', validate(z.object({ providerOrderId: z.string().startsWith('order_mock_').or(z.string().startsWith('plink_mock_')) })), ah(async (req, res) => {
  const p = await one("SELECT * FROM payments WHERE provider_order_id=? AND provider='MOCK' ORDER BY id DESC LIMIT 1", [req.body.providerOrderId]);
  if (!p) throw bad('Unknown mock order');
  res.json(await confirmGatewayPayment({ providerOrderId: p.provider_order_id, paymentId: 'pay_mock_' + Date.now() + Math.floor(Math.random() * 1000), amount: p.amount }));
}));

export default r;
