import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';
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

  await conn.end();
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { await migrate(); console.log('Migration complete'); process.exit(0); }
