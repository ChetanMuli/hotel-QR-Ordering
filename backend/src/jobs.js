import cron from 'node-cron';
import { q } from './db.js';
import { computeStatus } from './services/subscription.js';
import { flush } from './realtime.js';

// Nightly: refresh subscription statuses and send reminders at 7, 3 and 1 day before expiry.
export async function runSubscriptionJob(logger = console) {
  const rows = await q('SELECT s.*, h.is_active, h.name FROM subscriptions s JOIN hotels h ON h.id=s.hotel_id');
  const today = new Date(new Date().toISOString().slice(0, 10)).getTime();
  const statusUpdates = [];
  for (const s of rows) {
    const status = computeStatus(s, s.is_active);
    if (status !== s.status && s.status !== 'SUSPENDED') statusUpdates.push([status, s.id]);
    const daysLeft = Math.round((new Date(s.end_date).getTime() - today) / 86400000);
    if ([7, 3, 1].includes(daysLeft) && s.last_reminder_days !== daysLeft) {
      const msg = `Your subscription expires in ${daysLeft} day(s) (${new Date(s.end_date).toISOString().slice(0, 10)}). Please renew.`;
      await q('INSERT INTO notifications (hotel_id,type,message) VALUES (?,?,?)', [s.hotel_id, 'SUBSCRIPTION_REMINDER', msg]);
      await q('UPDATE subscriptions SET last_reminder_days=? WHERE id=?', [daysLeft, s.id]);
      flush([{ hotelId: s.hotel_id, event: 'notification', payload: { type: 'SUBSCRIPTION_REMINDER', message: msg } }]);
      logger.info?.({ hotel: s.name, daysLeft }, 'subscription reminder queued');
    }
  }
  for (const [status, id] of statusUpdates) {
    await q('UPDATE subscriptions SET status=? WHERE id=?', [status, id]);
  }
}
// Nightly cleanup: expire stale pending online payment requests & prune old read notifications
export function startJobs(logger) {
  cron.schedule('5 0 * * *', () => runSubscriptionJob(logger).catch(e => logger.error(e)), { timezone: 'Asia/Kolkata' });
  cron.schedule('*/5 * * * *', () => q("UPDATE payments SET status='CANCELLED' WHERE status='PENDING' AND expires_at < UTC_TIMESTAMP()").catch(e => logger.error(e)));
  cron.schedule('30 2 * * *', () => q('DELETE FROM notifications WHERE is_read=1 AND created_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 60 DAY)').catch(e => logger.error(e)), { timezone: 'Asia/Kolkata' });
  runSubscriptionJob(logger).catch(e => logger.error(e));
}
