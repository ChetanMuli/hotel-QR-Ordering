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
  await ensureColumn(conn, 'users', 'permissions_json', 'TEXT NULL AFTER role');
  await conn.end();
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { await migrate(); console.log('Migration complete'); process.exit(0); }
