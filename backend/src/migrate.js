import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import { config } from './config.js';
const dir = path.dirname(fileURLToPath(import.meta.url));

async function ensureColumn(conn, table, column, def) {
  const [rows] = await conn.query(
    'SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
    [table, column]
  );
  if (!rows.length) await conn.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${def}`);
}

async function ensureIndex(conn, table, indexName, colsSql) {
  const [rows] = await conn.query(
    'SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?',
    [table, indexName]
  );
  if (!rows.length) await conn.query(`ALTER TABLE \`${table}\` ADD INDEX \`${indexName}\` (${colsSql})`);
}

export async function migrate() {
  const conn = await mysql.createConnection({ ...config.db, multipleStatements: true });
  await conn.query(fs.readFileSync(path.join(dir, '../sql/schema.sql'), 'utf8'));
  await ensureColumn(conn, 'hotels', 'has_bar', 'TINYINT(1) NOT NULL DEFAULT 1 AFTER webhook_key');
  await ensureColumn(conn, 'hotels', 'upi_id', 'VARCHAR(120) NULL AFTER gateway_webhook_secret_enc');
  await ensureColumn(conn, 'hotels', 'upi_name', 'VARCHAR(120) NULL AFTER upi_id');
  await ensureColumn(conn, 'hotels', 'bank_account_name', 'VARCHAR(120) NULL AFTER upi_name');
  await ensureColumn(conn, 'hotels', 'bank_name', 'VARCHAR(120) NULL AFTER bank_account_name');
  await ensureColumn(conn, 'hotels', 'bank_account_number', 'VARCHAR(40) NULL AFTER bank_name');
  await ensureColumn(conn, 'hotels', 'bank_ifsc', 'VARCHAR(20) NULL AFTER bank_account_number');
  await ensureColumn(conn, 'hotels', 'google_review_url', 'VARCHAR(500) NULL AFTER bank_ifsc');
  await ensureColumn(conn, 'dining_tables', 'floor', "VARCHAR(40) NOT NULL DEFAULT 'Ground Floor' AFTER number");
  await ensureColumn(conn, 'dining_tables', 'area', "VARCHAR(50) NOT NULL DEFAULT 'Main Hall' AFTER floor");
  await ensureColumn(conn, 'menu_items', 'is_bestseller', 'TINYINT(1) NOT NULL DEFAULT 0 AFTER is_veg');
  await ensureColumn(conn, 'menu_items', 'spice_level', 'VARCHAR(15) NULL AFTER is_bestseller');
  await ensureColumn(conn, 'order_items', 'preparing_at', 'DATETIME NULL AFTER status');
  await ensureColumn(conn, 'users', 'permissions_json', 'TEXT NULL AFTER role');

  // Scaling indexes for 200+ multi-tenant hotels
  await ensureIndex(conn, 'hotels', 'idx_hotels_active', 'is_active, id');
  await ensureIndex(conn, 'subscriptions', 'idx_sub_status_end', 'status, end_date');
  await ensureIndex(conn, 'subscription_payments', 'idx_subpay_hotel_paid', 'hotel_id, paid_at');
  await ensureIndex(conn, 'users', 'idx_users_hotel_role', 'hotel_id, role, is_active');
  await ensureIndex(conn, 'dining_tables', 'idx_dt_hotel_del_state', 'hotel_id, is_deleted, is_active, state');
  await ensureIndex(conn, 'categories', 'idx_cat_hotel_del_sort', 'hotel_id, is_deleted, is_active, sort_order');
  await ensureIndex(conn, 'menu_items', 'idx_mi_hotel_del_cat', 'hotel_id, is_deleted, category_id, sort_order');
  await ensureIndex(conn, 'item_options', 'idx_io_hotel_del_item', 'hotel_id, is_deleted, item_id');
  await ensureIndex(conn, 'table_sessions', 'idx_ts_hotel_status', 'hotel_id, status, opened_at');
  await ensureIndex(conn, 'orders', 'idx_orders_hotel_status', 'hotel_id, status');
  await ensureIndex(conn, 'orders', 'idx_orders_created_by', 'created_by, created_at');
  await ensureIndex(conn, 'order_items', 'idx_oi_hotel_status_created', 'hotel_id, status, created_at');
  await ensureIndex(conn, 'order_items', 'idx_oi_menu_item', 'menu_item_id');
  await ensureIndex(conn, 'bills', 'idx_bills_hotel_status_paid', 'hotel_id, status, paid_at');
  await ensureIndex(conn, 'payments', 'idx_pay_hotel_status_conf', 'hotel_id, status, confirmed_at');
  await ensureIndex(conn, 'payments', 'idx_pay_conf_user', 'confirmed_user_id, status, confirmed_at');
  await ensureIndex(conn, 'payments', 'idx_pay_bill_manual', 'bill_id, is_manual, mode, status');
  await ensureIndex(conn, 'payments', 'idx_pay_status_exp', 'status, expires_at');
  await ensureIndex(conn, 'waiter_calls', 'idx_wc_hotel_status_type', 'hotel_id, status, type, created_at');
  await ensureIndex(conn, 'audit_logs', 'idx_audit_action_created', 'action, created_at');
  await ensureIndex(conn, 'notifications', 'idx_notif_read_created', 'is_read, created_at');

  // Ensure existing demo bar hotels also have their Bar Counter login after upgrades
  const demoBars = [
    { slug: 'demo-hotel', email: 'bar@demo.local', name: 'Neha (Bar)', pin: '5555' },
    { slug: 'sahyadri-bar', email: 'bar@sahyadri-bar.local', name: 'Rohan (Bar)', pin: '6666' },
    { slug: 'coastal-bay', email: 'bar@coastal-bay.local', name: 'Vikram (Bar)', pin: '8888' },
  ];
  for (const d of demoBars) {
    const [hotels] = await conn.query('SELECT id FROM hotels WHERE slug = ? LIMIT 1', [d.slug]);
    if (!hotels.length) continue;
    const hotelId = hotels[0].id;
    const [existing] = await conn.query('SELECT id FROM users WHERE email = ? LIMIT 1', [d.email]);
    if (!existing.length) {
      const pwHash = await bcrypt.hash('Demo@12345', 10);
      const pinHash = await bcrypt.hash(d.pin, 10);
      await conn.query(
        'INSERT INTO users (hotel_id,name,email,password_hash,pin_hash,role,permissions_json,is_active) VALUES (?,?,?,?,?,?,NULL,1)',
        [hotelId, d.name, d.email, pwHash, pinHash, 'BAR']
      );
    }
  }

  await conn.end();
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { await migrate(); console.log('Migration complete'); process.exit(0); }
