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

### Production Notes & Server Checklist
* **Multi-Tenant Scale (200+ Hotels)**: DB connection pool defaults to `DB_POOL_LIMIT=50` (60 in production), all tenant tables have composite `(hotel_id, ...)` indexes, and Super Admin endpoints (`/api/admin/hotels`, `/payments`, `/audit-logs`) use server-side pagination and aggregate SQL without N+1 queries.
* **Image Uploads**: Stored in `backend/uploads/` (`client_max_body_size 5M;` configured in Nginx). Back up `backend/uploads/` alongside MySQL dumps.
* **Reminder Delivery**: Subscription reminders are stored in `notifications` and pushed live via Socket.io; add WhatsApp/SMS/email dispatch in `backend/src/jobs.js`.
* **Excel (.xlsx) & PDF Exports**: Native `.xlsx`, `.csv`, and `.pdf` reports + GST Tax Invoice PDFs + Printable Table QR sheets are built in.
* **Production Safety**: `NODE_ENV=production` disables `/api/dev/*`, disables the `MOCK` gateway, hides demo shortcuts on `/login`, and refuses startup with default secrets.

## Updating an Existing Production Server (Zero Data Loss)
```bash
cd /var/www/hotel-qr
git pull

# 1. Backend: update packages & safely apply schema/index migrations (keeps all existing data)
cd backend
npm ci --omit=dev
npm run migrate
pm2 reload hotelqr-api   # or: pm2 restart ../docs/ecosystem.config.cjs --update-env

# 2. Frontend: rebuild production bundle
cd ../frontend
npm ci
npm run build
```
If using Docker:
```bash
docker compose up -d --build
docker compose exec api npm run migrate
```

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
