-- Hotel QR Ordering & Billing SaaS - schema (MySQL 8 / MariaDB 10.5+). All times UTC. Money = DECIMAL.
CREATE TABLE IF NOT EXISTS plans (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(50) NOT NULL UNIQUE,
  max_tables INT NOT NULL, max_staff INT NOT NULL,
  online_payments TINYINT(1) NOT NULL DEFAULT 0,
  multi_language TINYINT(1) NOT NULL DEFAULT 0,
  reports TINYINT(1) NOT NULL DEFAULT 1,
  price_monthly DECIMAL(10,2) NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS hotels (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL, slug VARCHAR(80) NOT NULL UNIQUE,
  gstin VARCHAR(20) NULL, address VARCHAR(300) NULL, phone VARCHAR(30) NULL,
  tax_percent DECIMAL(5,2) NOT NULL DEFAULT 5, service_charge_percent DECIMAL(5,2) NOT NULL DEFAULT 0,
  discount_limit_percent DECIMAL(5,2) NOT NULL DEFAULT 10,
  pending_alert_minutes INT NOT NULL DEFAULT 15,
  tz_offset_minutes INT NOT NULL DEFAULT 330,
  brand_color VARCHAR(9) NOT NULL DEFAULT '#EA580C', logo_url VARCHAR(500) NULL,
  bill_prefix VARCHAR(10) NOT NULL DEFAULT 'INV', bill_seq INT NOT NULL DEFAULT 0,
  gateway_provider VARCHAR(20) NULL, gateway_key_id VARCHAR(120) NULL,
  gateway_secret_enc TEXT NULL, gateway_webhook_secret_enc TEXT NULL,
  upi_id VARCHAR(120) NULL, upi_name VARCHAR(120) NULL,
  bank_account_name VARCHAR(120) NULL, bank_name VARCHAR(120) NULL,
  bank_account_number VARCHAR(40) NULL, bank_ifsc VARCHAR(20) NULL,
  google_review_url VARCHAR(500) NULL,
  webhook_key VARCHAR(64) NOT NULL UNIQUE,
  has_bar TINYINT(1) NOT NULL DEFAULT 1,
  is_open TINYINT(1) NOT NULL DEFAULT 1,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_hotels_active (is_active, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS subscriptions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  hotel_id INT NOT NULL UNIQUE, plan_id INT NOT NULL,
  start_date DATE NOT NULL, end_date DATE NOT NULL,
  status VARCHAR(12) NOT NULL DEFAULT 'ACTIVE',
  grace_days INT NOT NULL DEFAULT 3, last_reminder_days INT NULL,
  INDEX idx_sub_status_end (status, end_date),
  FOREIGN KEY (hotel_id) REFERENCES hotels(id), FOREIGN KEY (plan_id) REFERENCES plans(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS subscription_payments (
  id INT AUTO_INCREMENT PRIMARY KEY, hotel_id INT NOT NULL, plan_id INT NULL,
  amount DECIMAL(10,2) NOT NULL, method VARCHAR(20) NOT NULL DEFAULT 'MANUAL', note VARCHAR(255) NULL,
  months INT NOT NULL DEFAULT 1, paid_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_subpay_hotel_paid (hotel_id, paid_at),
  FOREIGN KEY (hotel_id) REFERENCES hotels(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY, hotel_id INT NULL,
  name VARCHAR(100) NOT NULL, email VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(100) NOT NULL, pin_hash VARCHAR(100) NULL,
  role VARCHAR(15) NOT NULL, permissions_json TEXT NULL, is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_users_hotel_role (hotel_id, role, is_active), FOREIGN KEY (hotel_id) REFERENCES hotels(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS dining_tables (
  id INT AUTO_INCREMENT PRIMARY KEY, hotel_id INT NOT NULL,
  number VARCHAR(20) NOT NULL, floor VARCHAR(40) NOT NULL DEFAULT 'Ground Floor', area VARCHAR(50) NOT NULL DEFAULT 'Main Hall', qr_token VARCHAR(64) NOT NULL UNIQUE,
  state VARCHAR(15) NOT NULL DEFAULT 'AVAILABLE',
  current_session_id INT NULL, state_changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  is_active TINYINT(1) NOT NULL DEFAULT 1, is_deleted TINYINT(1) NOT NULL DEFAULT 0,
  UNIQUE KEY uq_hotel_table (hotel_id, number),
  INDEX idx_dt_hotel_del_state (hotel_id, is_deleted, is_active, state),
  FOREIGN KEY (hotel_id) REFERENCES hotels(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS categories (
  id INT AUTO_INCREMENT PRIMARY KEY, hotel_id INT NOT NULL,
  name VARCHAR(100) NOT NULL, name_mr VARCHAR(100) NULL, name_hi VARCHAR(100) NULL,
  station VARCHAR(20) NOT NULL DEFAULT 'KITCHEN', sort_order INT NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1, is_deleted TINYINT(1) NOT NULL DEFAULT 0,
  INDEX idx_cat_hotel_del_sort (hotel_id, is_deleted, is_active, sort_order),
  FOREIGN KEY (hotel_id) REFERENCES hotels(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS menu_items (
  id INT AUTO_INCREMENT PRIMARY KEY, hotel_id INT NOT NULL, category_id INT NOT NULL,
  name VARCHAR(150) NOT NULL, name_mr VARCHAR(150) NULL, name_hi VARCHAR(150) NULL,
  description VARCHAR(500) NULL, price DECIMAL(10,2) NOT NULL,
  is_veg TINYINT(1) NOT NULL DEFAULT 1, is_bestseller TINYINT(1) NOT NULL DEFAULT 0, spice_level VARCHAR(15) NULL,
  image_url VARCHAR(500) NULL,
  is_available TINYINT(1) NOT NULL DEFAULT 1, is_deleted TINYINT(1) NOT NULL DEFAULT 0,
  sort_order INT NOT NULL DEFAULT 0,
  INDEX idx_mi_hotel_del_cat (hotel_id, is_deleted, category_id, sort_order),
  FOREIGN KEY (hotel_id) REFERENCES hotels(id), FOREIGN KEY (category_id) REFERENCES categories(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS item_options (
  id INT AUTO_INCREMENT PRIMARY KEY, hotel_id INT NOT NULL, item_id INT NOT NULL,
  type VARCHAR(10) NOT NULL DEFAULT 'ADDON',
  name VARCHAR(100) NOT NULL, price_delta DECIMAL(10,2) NOT NULL DEFAULT 0,
  is_deleted TINYINT(1) NOT NULL DEFAULT 0,
  INDEX idx_io_hotel_del_item (hotel_id, is_deleted, item_id),
  FOREIGN KEY (item_id) REFERENCES menu_items(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS table_sessions (
  id INT AUTO_INCREMENT PRIMARY KEY, hotel_id INT NOT NULL, table_id INT NOT NULL,
  status VARCHAR(15) NOT NULL DEFAULT 'OPEN',
  source VARCHAR(10) NOT NULL DEFAULT 'CUSTOMER',
  opened_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, closed_at DATETIME NULL,
  INDEX idx_ts_hotel_opened (hotel_id, opened_at), INDEX idx_ts_hotel_status (hotel_id, status, opened_at), INDEX (table_id), FOREIGN KEY (table_id) REFERENCES dining_tables(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS orders (
  id INT AUTO_INCREMENT PRIMARY KEY, hotel_id INT NOT NULL, session_id INT NOT NULL, table_id INT NOT NULL,
  source VARCHAR(10) NOT NULL DEFAULT 'CUSTOMER', order_type VARCHAR(15) NOT NULL DEFAULT 'DINE_IN',
  status VARCHAR(12) NOT NULL DEFAULT 'NEW', notes VARCHAR(300) NULL, created_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_orders_hotel_created (hotel_id, created_at), INDEX idx_orders_hotel_status (hotel_id, status), INDEX idx_orders_created_by (created_by, created_at), INDEX (session_id), FOREIGN KEY (session_id) REFERENCES table_sessions(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS order_items (
  id INT AUTO_INCREMENT PRIMARY KEY, hotel_id INT NOT NULL, order_id INT NOT NULL, menu_item_id INT NOT NULL,
  name VARCHAR(150) NOT NULL, options_json TEXT NULL,
  unit_price DECIMAL(10,2) NOT NULL, qty INT NOT NULL, line_total DECIMAL(10,2) NOT NULL,
  notes VARCHAR(300) NULL, station VARCHAR(20) NOT NULL DEFAULT 'KITCHEN',
  status VARCHAR(12) NOT NULL DEFAULT 'NEW',
  preparing_at DATETIME NULL,
  cancel_reason VARCHAR(255) NULL, cancelled_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (order_id), INDEX idx_oi_hotel_status_created (hotel_id, status, created_at), INDEX idx_oi_menu_item (menu_item_id), FOREIGN KEY (order_id) REFERENCES orders(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS bills (
  id INT AUTO_INCREMENT PRIMARY KEY, hotel_id INT NOT NULL, session_id INT NOT NULL UNIQUE,
  bill_number VARCHAR(30) NOT NULL,
  subtotal DECIMAL(10,2) NOT NULL DEFAULT 0, discount DECIMAL(10,2) NOT NULL DEFAULT 0,
  service_charge DECIMAL(10,2) NOT NULL DEFAULT 0, tax DECIMAL(10,2) NOT NULL DEFAULT 0,
  tip DECIMAL(10,2) NOT NULL DEFAULT 0, total DECIMAL(10,2) NOT NULL DEFAULT 0,
  paid_amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  status VARCHAR(10) NOT NULL DEFAULT 'PENDING',
  version INT NOT NULL DEFAULT 1, generated_by INT NULL,
  generated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, paid_at DATETIME NULL,
  UNIQUE KEY uq_bill_no (hotel_id, bill_number), INDEX (hotel_id, paid_at), INDEX idx_bills_hotel_status_paid (hotel_id, status, paid_at),
  FOREIGN KEY (session_id) REFERENCES table_sessions(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS payments (
  id INT AUTO_INCREMENT PRIMARY KEY, hotel_id INT NOT NULL, bill_id INT NOT NULL,
  mode VARCHAR(10) NOT NULL,
  amount DECIMAL(10,2) NOT NULL, amount_received DECIMAL(10,2) NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'PENDING',
  provider VARCHAR(20) NULL, provider_order_id VARCHAR(80) NULL, provider_payment_id VARCHAR(80) NULL,
  checkout_url VARCHAR(300) NULL,
  reference VARCHAR(100) NULL, expires_at DATETIME NULL,
  confirmed_by VARCHAR(10) NULL,
  confirmed_user_id INT NULL, is_manual TINYINT(1) NOT NULL DEFAULT 0,
  refund_flag TINYINT(1) NOT NULL DEFAULT 0, refund_amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, confirmed_at DATETIME NULL,
  UNIQUE KEY uq_provider_payment (provider_payment_id), INDEX (provider_order_id),
  INDEX idx_pay_hotel_status_conf (hotel_id, status, confirmed_at), INDEX idx_pay_conf_user (confirmed_user_id, status, confirmed_at),
  INDEX idx_pay_bill_manual (bill_id, is_manual, mode, status), INDEX idx_pay_status_exp (status, expires_at),
  FOREIGN KEY (bill_id) REFERENCES bills(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT AUTO_INCREMENT PRIMARY KEY, hotel_id INT NULL, user_id INT NULL,
  action VARCHAR(60) NOT NULL, entity VARCHAR(40) NULL, entity_id INT NULL,
  before_json TEXT NULL, after_json TEXT NULL, reason VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (hotel_id, created_at), INDEX idx_audit_action_created (action, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS waiter_calls (
  id INT AUTO_INCREMENT PRIMARY KEY, hotel_id INT NOT NULL, table_id INT NOT NULL,
  type VARCHAR(15) NOT NULL DEFAULT 'WAITER', status VARCHAR(10) NOT NULL DEFAULT 'OPEN',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, resolved_at DATETIME NULL,
  INDEX idx_wc_hotel_status_type (hotel_id, status, type, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS feedback (
  id INT AUTO_INCREMENT PRIMARY KEY, hotel_id INT NOT NULL, session_id INT NOT NULL UNIQUE,
  rating TINYINT NOT NULL, comment VARCHAR(500) NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (hotel_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY, hotel_id INT NULL, type VARCHAR(30) NOT NULL,
  message VARCHAR(300) NOT NULL, is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX (hotel_id, is_read), INDEX idx_notif_read_created (is_read, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS daily_closings (
  id INT AUTO_INCREMENT PRIMARY KEY, hotel_id INT NOT NULL, closing_date DATE NOT NULL,
  system_cash DECIMAL(10,2) NOT NULL, counted_cash DECIMAL(10,2) NOT NULL, difference DECIMAL(10,2) NOT NULL,
  note VARCHAR(255) NULL, closed_by INT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_closing (hotel_id, closing_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
