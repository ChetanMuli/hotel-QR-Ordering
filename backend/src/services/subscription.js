import { one } from '../db.js';
const DAY = 86400000;
export function computeStatus(sub, hotelActive, now = Date.now()) {
  if (!hotelActive || sub.status === 'SUSPENDED') return 'SUSPENDED';
  const endMs = new Date(sub.end_date).getTime() + DAY - 1; // end_date inclusive
  if (now <= endMs) return 'ACTIVE';
  if (now <= endMs + sub.grace_days * DAY) return 'GRACE';
  return 'EXPIRED';
}
export async function getHotelAccess(hotelId) {
  const r = await one(`SELECT h.is_active, s.status, s.end_date, s.grace_days, p.name plan, p.max_tables, p.max_staff,
      p.online_payments, p.multi_language, p.reports FROM hotels h
      LEFT JOIN subscriptions s ON s.hotel_id=h.id LEFT JOIN plans p ON p.id=s.plan_id WHERE h.id=?`, [hotelId]);
  if (!r || !r.end_date) return { status: 'EXPIRED', staffAllowed: false, orderingAllowed: false, message: 'No active subscription. Please contact support.' };
  const status = computeStatus(r, r.is_active);
  const ok = status === 'ACTIVE' || status === 'GRACE';
  const daysLeft = Math.ceil((new Date(r.end_date).getTime() + DAY - Date.now()) / DAY);
  const message = status === 'SUSPENDED' ? 'This account is suspended. Please contact support.'
    : status === 'EXPIRED' ? 'Your subscription has expired. Please renew to continue.'
    : status === 'GRACE' ? 'Subscription expired - grace period running. Please renew now.' : '';
  return { status, staffAllowed: ok, orderingAllowed: ok, message, daysLeft, plan: r.plan, limits: { maxTables: r.max_tables, maxStaff: r.max_staff, onlinePayments: !!r.online_payments, multiLanguage: !!r.multi_language, reports: !!r.reports } };
}
