# Hotel QR Ordering & Billing SaaS

Multi-tenant SaaS: guests scan a table QR → order → see a live bill → pay. Kitchen, cashier and manager screens update in real time.
Stack: **Node.js (Express) + MySQL + React (Vite, Tailwind, Zustand, React Router) + Socket.io**, Razorpay behind a provider interface.

## What is implemented (all 9 phases of your prompt)
| Area | Status |
|---|---|
| Multi-tenancy (`hotel_id` from JWT / QR token only), roles & permission matrix, audit log | ✅ with automated isolation tests |
| Table sessions (AVAILABLE → OCCUPIED → BILL_PENDING → auto-release on full payment, one DB transaction) | ✅ |
| Customer PWA: single scan endpoint, Amount Due card, menu search/veg filter/options/add-ons/notes, EN/मराठी/हिन्दी, live status, bill, Request Bill, Call Waiter, Pay Now, Thank-you + rating + PDF + WhatsApp | ✅ |
| Kitchen: dark live screen, stations (Kitchen/Bar), sound alert, KOT print, out-of-stock toggle | ✅ |
| Cashier: running totals, generate bill, discount limit, GST + service charge, bill-number series, cash/change, manual online, card, split payments, printable PDF bill, payment QR | ✅ |
| Manager Control Center: floor map, pending list + alert threshold, counters, table drawer + timeline, staff orders, void with reason, reopen, transfer, merge, audit log | ✅ |
| Online payments: provider interface, Razorpay, per-hotel encrypted keys (AES-256-GCM), webhook = only source of truth, signature check, idempotent (also under concurrent duplicates), polling fallback, old request cancelled when bill changes, late/duplicate money flagged for refund | ✅ |
| Reports: day/week/month, payment modes (manual vs gateway), top/bottom items, categories, peak hours, table turnover, staff, discounts & cancellations, daily closing; export **CSV and PDF** | ✅ |
| Subscriptions: plans + limits, live status ACTIVE/GRACE/EXPIRED/SUSPENDED, middleware block, nightly job + reminders (7/3/1 days), Super Admin panel | ✅ |
| Ops: Dockerfiles + compose, backup script, pino logging, helmet, CORS, rate limits, zod validation, Nginx/PM2 guide | ✅ |

### Not included / needs your decision (honest list)
* **Excel (.xlsx) export** – CSV opens in Excel; add `exceljs` if you need native .xlsx.
* **Reminder delivery** – reminders are stored as notifications + pushed live; WhatsApp/email sending is a marked hook in `backend/src/jobs.js` (plug Twilio/MSG91/SES).
* **Image upload** – menu images/logo use URLs (no file upload yet).
* **Table PIN / rotating session token** – guest token is signed and expires in 10 h; optional waiter-shown PIN is not built. A hotel "closed" switch blocks orders on free tables.
* **Takeaway / room-service order types, tips UI for guests, split-by-item** – DB has `order_type`; tip & equal splitting work at cashier via split payments.
* **Razorpay live mode is untested** here (no keys). The webhook, signature and idempotency logic is tested using the built-in `MOCK` provider and a real HMAC signature. Test with Razorpay *test keys* before going live.
* Automated tests are backend integration tests (13 passing). The React UI was build-verified, not browser-tested – expect small visual fixes.

## Quick start (local)
Requirements: Node 20+, MySQL 8 (or MariaDB 10.5+).
```sql
CREATE DATABASE hotelqr CHARACTER SET utf8mb4;
CREATE USER 'hotelqr'@'%' IDENTIFIED BY 'hotelqr_pass';
GRANT ALL ON hotelqr.* TO 'hotelqr'@'%';
-- for tests also: CREATE DATABASE hotelqr_test ...; GRANT ALL ON hotelqr_test.* ...
```
```bash
cd backend && cp .env.example .env     # edit secrets
npm install && npm run seed            # creates tables, plans, super admin, demo hotel (prints QR links)
npm run dev                            # API + Socket.io on :4000

cd ../frontend && npm install && npm run dev    # http://localhost:5173
```
Demo logins (after seed): `super@hotelqr.local / Super@12345` · `owner|manager|cashier|kitchen|waiter@demo.local / Demo@12345` · PIN login: slug `demo-hotel`, PIN `1234`.
Open the printed table link on your phone (same Wi-Fi: use your PC IP, set `APP_URL`/`CORS_ORIGINS` accordingly).

Demo flow: scan table link → order → kitchen screen (`/kitchen`) sees it → customer taps *Request Bill* → cashier/manager (`/cashier`, `/manager`) take cash or choose *Show payment QR* → table turns green.
The demo hotel uses the **MOCK** gateway: *Pay Now* asks to simulate a successful payment (dev only; disabled in production).

## Razorpay setup (per hotel)
Owner → Admin → Settings → Online payments: enter Key ID, Key Secret, Webhook secret. In the Razorpay dashboard add webhook URL shown on that screen
(`https://YOUR_API/api/webhooks/razorpay/<hotel-key>`) with events `payment.captured` and `payment.link.paid`, using the same webhook secret. The hotel's plan must include online payments.

## Tests
`cd backend && npm test` (uses database `hotelqr_test`, recreated on every run – never point it at real data).
Covers: session lifecycle, locking, split payments, auto table release, webhook signature + concurrent duplicates + refund flagging, tenant isolation, subscription/grace/suspend blocking, plan limits, report totals = sum of paid bills, transfer/merge, QR PDF, CSV.

## Deploy
**Docker:** `cp .env.docker.example .env` (set strong secrets) → `docker compose up -d --build` → `docker compose exec api node src/seed.js` (then change demo/super passwords, or run seed without demo data by removing the demo hotel).
**VPS (Nginx + PM2 + SSL):** install Node 20, MySQL, Nginx → clone to `/var/www/hotel-qr` → backend `.env` (NODE_ENV=production, strong secrets, `APP_URL=https://yourdomain.com`) → `npm ci --omit=dev && npm run migrate && npm run seed` → `pm2 start docs/ecosystem.config.cjs && pm2 save` → `cd frontend && npm ci && npm run build` → copy `docs/nginx-vps.conf` → `certbot --nginx`. Backups: cron `backend/scripts/backup.sh`.
Production refuses to start with default secrets.

## Structure
```
backend/  sql/schema.sql  src/{routes,services}  tests/  scripts/backup.sh
frontend/ src/pages/{Customer,Kitchen,Floor,Owner,Super,Login}.jsx
docs/     nginx + pm2 configs
```
Key design: `services/billing.js → settle()` is the single closing pipeline used by cash, manual online and gateway webhook.
