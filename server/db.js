import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import bcrypt from 'bcryptjs';

const DATA_DIR = path.resolve('data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'warehouse.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

export const DEFAULT_ROLE_PERMISSIONS = {
  Admin: {
    can_place_orders: true,
    can_verify_orders: true,
    can_compare_prices: true,
    can_approve_purchases: true,
    can_dispatch_orders: true,
    can_allocate_orders: true,
    can_manage_products: true,
    can_manage_categories: true,
    can_manage_inward: true,
    can_manage_outward: true,
    can_manage_suppliers: true,
    can_manage_customers: true,
    can_manage_accounts: true,
    can_view_reports: true,
    can_manage_settings: true,
  },
  Manager: {
    can_place_orders: false,
    can_verify_orders: true,
    can_compare_prices: true,
    can_approve_purchases: false,
    can_dispatch_orders: true,
    can_allocate_orders: false,
    can_manage_products: false,
    can_manage_categories: false,
    can_manage_inward: true,
    can_manage_outward: true,
    can_manage_suppliers: true,
    can_manage_customers: false,
    can_manage_accounts: false,
    can_view_reports: false,
    can_manage_settings: false,
  },
  Staff: {
    can_place_orders: false,
    can_verify_orders: false,
    can_compare_prices: false,
    can_approve_purchases: false,
    can_dispatch_orders: false,
    can_allocate_orders: false,
    can_manage_products: false,
    can_manage_categories: false,
    can_manage_inward: true,
    can_manage_outward: true,
    can_manage_suppliers: false,
    can_manage_customers: false,
    can_manage_accounts: false,
    can_view_reports: false,
    can_manage_settings: false,
  },
};

export function resolvePermissions(role, rawPermissions) {
  const defaults = DEFAULT_ROLE_PERMISSIONS[role] || DEFAULT_ROLE_PERMISSIONS.Staff;
  if (!rawPermissions) return { ...defaults };
  try {
    const parsed = typeof rawPermissions === 'string' ? JSON.parse(rawPermissions) : rawPermissions;
    return { ...defaults, ...parsed };
  } catch {
    return { ...defaults };
  }
}

export function computeStockStatus(availableQty, minLevel) {
  const qty = Number(availableQty) || 0;
  const min = Number(minLevel) || 0;
  if (qty <= 0) return 'Out of Stock';
  if (qty <= min) return 'Low Stock';
  return 'In Stock';
}

export function withTransaction(fn) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore
    }
    throw err;
  }
}

export function createNotification({
  type,
  title,
  message,
  product_id = null,
  user_id = null,
  order_id = null,
}) {
  const stmt = db.prepare(`
    INSERT INTO notifications (type, title, message, product_id, user_id, order_id, is_read)
    VALUES (?, ?, ?, ?, ?, ?, 0)
  `);
  const info = stmt.run(type, title, message, product_id, user_id, order_id);
  return info.lastInsertRowid;
}

export function logActivity({ user, action, entity_type = '', entity_id = null, details = '' }) {
  if (!user) return;
  db.prepare(`
    INSERT INTO activity_logs (user_id, user_name, user_role, action, entity_type, entity_id, details)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(user.id || null, user.name || 'System', user.role || 'System', action, entity_type, entity_id, details);
}

function migrateLegacyTables() {
  const usersMeta = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type='table' AND name='users'`)
    .get();
  if (usersMeta && (usersMeta.sql.includes("'Boss'") || !usersMeta.sql.includes('permissions'))) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec(`
      CREATE TABLE users_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('Admin', 'Manager', 'Staff')),
        phone TEXT DEFAULT '',
        department TEXT DEFAULT '',
        permissions TEXT NOT NULL DEFAULT '{}',
        status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active', 'Inactive')),
        created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
      );
      INSERT INTO users_new (id, name, username, email, password_hash, role, phone, department, permissions, status, created_at, updated_at)
      SELECT id, name, username, email, password_hash,
        CASE WHEN role = 'Boss' THEN 'Admin' ELSE role END,
        COALESCE(phone, ''), COALESCE(department, ''), COALESCE(permissions, '{}'),
        status, created_at, updated_at
      FROM users;
      DROP TABLE users;
      ALTER TABLE users_new RENAME TO users;
    `);
    db.exec('PRAGMA foreign_keys = ON;');
  }

  const notifMeta = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type='table' AND name='notifications'`)
    .get();
  if (notifMeta && (!notifMeta.sql.includes("'order_created'") || !notifMeta.sql.includes('user_id'))) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec(`
      CREATE TABLE notifications_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        type TEXT NOT NULL CHECK(type IN (
          'low_stock', 'out_of_stock', 'stock_inward', 'stock_outward',
          'order_created', 'order_allocated', 'approval_request', 'approval_decision', 'order_dispatched'
        )),
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        product_id INTEGER,
        user_id INTEGER,
        order_id INTEGER,
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      INSERT INTO notifications_new (id, type, title, message, product_id, is_read, created_at)
      SELECT id, type, title, message, product_id, is_read, created_at FROM notifications;
      DROP TABLE notifications;
      ALTER TABLE notifications_new RENAME TO notifications;
    `);
    db.exec('PRAGMA foreign_keys = ON;');
  }
}

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('Admin', 'Manager', 'Staff')),
      phone TEXT DEFAULT '',
      department TEXT DEFAULT '',
      permissions TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active', 'Inactive')),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE COLLATE NOCASE,
      description TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      sku TEXT NOT NULL UNIQUE COLLATE NOCASE,
      category_id INTEGER NOT NULL,
      image_url TEXT DEFAULT '',
      description TEXT DEFAULT '',
      purchase_price REAL NOT NULL DEFAULT 0 CHECK(purchase_price >= 0),
      selling_price REAL NOT NULL DEFAULT 0 CHECK(selling_price >= 0),
      available_quantity INTEGER NOT NULL DEFAULT 0 CHECK(available_quantity >= 0),
      minimum_stock_level INTEGER NOT NULL DEFAULT 0 CHECK(minimum_stock_level >= 0),
      status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active', 'Inactive')),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS inventory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL UNIQUE,
      total_stock INTEGER NOT NULL DEFAULT 0 CHECK(total_stock >= 0),
      stock_inward INTEGER NOT NULL DEFAULT 0 CHECK(stock_inward >= 0),
      stock_outward INTEGER NOT NULL DEFAULT 0 CHECK(stock_outward >= 0),
      available_quantity INTEGER NOT NULL DEFAULT 0 CHECK(available_quantity >= 0),
      minimum_stock_level INTEGER NOT NULL DEFAULT 0 CHECK(minimum_stock_level >= 0),
      stock_status TEXT NOT NULL DEFAULT 'Out of Stock' CHECK(stock_status IN ('In Stock', 'Low Stock', 'Out of Stock')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      supplier_name TEXT NOT NULL,
      company_name TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL,
      email TEXT DEFAULT '',
      address TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT DEFAULT '',
      address TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS stock_inward (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      quantity INTEGER NOT NULL CHECK(quantity > 0),
      supplier_id INTEGER,
      supplier_name TEXT NOT NULL,
      purchase_price REAL NOT NULL DEFAULT 0 CHECK(purchase_price >= 0),
      received_date TEXT NOT NULL,
      invoice_number TEXT NOT NULL UNIQUE COLLATE NOCASE,
      remarks TEXT DEFAULT '',
      created_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
      FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL,
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS stock_outward (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      quantity INTEGER NOT NULL CHECK(quantity > 0),
      customer_id INTEGER,
      customer_name TEXT NOT NULL,
      dispatch_date TEXT NOT NULL,
      reference_number TEXT NOT NULL UNIQUE COLLATE NOCASE,
      remarks TEXT DEFAULT '',
      created_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL,
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS staff (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      phone TEXT DEFAULT '',
      department TEXT DEFAULT 'Warehouse Operations',
      status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active', 'Inactive')),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL CHECK(type IN (
        'low_stock', 'out_of_stock', 'stock_inward', 'stock_outward',
        'order_created', 'order_allocated', 'approval_request', 'approval_decision', 'order_dispatched'
      )),
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      product_id INTEGER,
      user_id INTEGER,
      order_id INTEGER,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      company_name TEXT NOT NULL DEFAULT 'Warehouse Inventory Hub',
      company_logo TEXT DEFAULT '',
      company_address TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      email TEXT DEFAULT '',
      currency TEXT NOT NULL DEFAULT '₹',
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL UNIQUE,
      boss_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      requested_quantity INTEGER NOT NULL CHECK(requested_quantity > 0),
      available_at_order INTEGER NOT NULL DEFAULT 0,
      shortage_quantity INTEGER NOT NULL DEFAULT 0,
      allocated_to_user_id INTEGER,
      allocated_by_user_id INTEGER,
      allocated_at TEXT,
      status TEXT NOT NULL DEFAULT 'Pending Verification' CHECK(status IN (
        'Pending Verification',
        'Stock Sufficient - Ready for Dispatch',
        'Shortage Detected - Comparing Prices',
        'Pending Admin Approval',
        'Approved for Purchase',
        'Purchase Rejected',
        'Stock Received - Ready for Dispatch',
        'Dispatched',
        'Cancelled'
      )),
      notes TEXT DEFAULT '',
      verified_by INTEGER,
      verified_at TEXT,
      dispatched_by INTEGER,
      dispatched_to_name TEXT DEFAULT '',
      stock_outward_id INTEGER,
      dispatched_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (boss_id) REFERENCES users(id) ON DELETE RESTRICT,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
      FOREIGN KEY (allocated_to_user_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (allocated_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (dispatched_by) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (stock_outward_id) REFERENCES stock_outward(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS price_comparisons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_number TEXT NOT NULL UNIQUE,
      order_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      shortage_quantity INTEGER NOT NULL CHECK(shortage_quantity > 0),
      submitted_by INTEGER NOT NULL,
      recommended_option_index INTEGER NOT NULL DEFAULT 0,
      recommended_source_type TEXT NOT NULL CHECK(recommended_source_type IN ('vendor', 'ecommerce')),
      recommended_vendor_name TEXT NOT NULL,
      recommended_supplier_id INTEGER,
      recommended_unit_price REAL NOT NULL CHECK(recommended_unit_price >= 0),
      recommended_delivery_charge REAL NOT NULL DEFAULT 0 CHECK(recommended_delivery_charge >= 0),
      recommended_total_price REAL NOT NULL CHECK(recommended_total_price >= 0),
      recommended_delivery_time TEXT DEFAULT '',
      recommended_link TEXT DEFAULT '',
      manager_notes TEXT DEFAULT '',
      options_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending Admin Approval' CHECK(status IN ('Pending Admin Approval', 'Approved', 'Rejected')),
      reviewed_by INTEGER,
      reviewed_at TEXT,
      admin_remarks TEXT DEFAULT '',
      purchased_inward_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
      FOREIGN KEY (submitted_by) REFERENCES users(id) ON DELETE RESTRICT,
      FOREIGN KEY (recommended_supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL,
      FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (purchased_inward_id) REFERENCES stock_inward(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      user_name TEXT NOT NULL,
      user_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT DEFAULT '',
      entity_id INTEGER,
      details TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );
  `);

  migrateLegacyTables();

  // Seed starter accounts only when users table is empty
  const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  if (userCount === 0) {
    const insertUser = db.prepare(`
      INSERT INTO users (name, username, email, password_hash, role, phone, department, permissions, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Active')
    `);

    insertUser.run(
      'System Administrator',
      'admin',
      'admin@warehouse.in',
      bcrypt.hashSync('admin123', 10),
      'Admin',
      '+91 98765 43210',
      'Administration',
      JSON.stringify(DEFAULT_ROLE_PERMISSIONS.Admin)
    );

    insertUser.run(
      'Procurement Manager',
      'manager',
      'manager@warehouse.in',
      bcrypt.hashSync('manager123', 10),
      'Manager',
      '+91 98000 00003',
      'Procurement & Dispatch',
      JSON.stringify(DEFAULT_ROLE_PERMISSIONS.Manager)
    );

    const staffUser = insertUser.run(
      'Warehouse Staff',
      'staff',
      'staff@warehouse.in',
      bcrypt.hashSync('staff123', 10),
      'Staff',
      '+91 98000 00001',
      'Warehouse Operations',
      JSON.stringify(DEFAULT_ROLE_PERMISSIONS.Staff)
    );

    db.prepare(`
      INSERT INTO staff (user_id, full_name, username, email, phone, department, status)
      VALUES (?, ?, ?, ?, ?, ?, 'Active')
    `).run(
      staffUser.lastInsertRowid,
      'Warehouse Staff',
      'staff',
      'staff@warehouse.in',
      '+91 98000 00001',
      'Warehouse Operations'
    );
  } else {
    // Ensure existing users have valid default permissions populated if '{}'
    const existingUsers = db.prepare('SELECT id, role, permissions FROM users').all();
    const updatePerms = db.prepare('UPDATE users SET permissions = ? WHERE id = ?');
    for (const u of existingUsers) {
      if (!u.permissions || u.permissions === '{}') {
        updatePerms.run(
          JSON.stringify(DEFAULT_ROLE_PERMISSIONS[u.role] || DEFAULT_ROLE_PERMISSIONS.Staff),
          u.id
        );
      }
    }
  }

  // Seed default Settings row if empty
  const settingsCount = db.prepare('SELECT COUNT(*) AS count FROM settings').get().count;
  if (settingsCount === 0) {
    db.prepare(`
      INSERT INTO settings (id, company_name, company_logo, company_address, phone, email, currency)
      VALUES (1, ?, '', ?, ?, ?, ?)
    `).run(
      'StockFlow Warehouse',
      '12 Industrial Estate, Phase II, Bengaluru, Karnataka 560058',
      '+91 98765 43210',
      'admin@warehouse.in',
      '₹'
    );
  }

  // Seed default categories if empty
  const categoryCount = db.prepare('SELECT COUNT(*) AS count FROM categories').get().count;
  if (categoryCount === 0) {
    const defaultCategories = [
      ['Electronics', 'Electronic devices, gadgets, and hardware'],
      ['Furniture', 'Office and home furniture items'],
      ['Grocery', 'Food grains, beverages, and packaged goods'],
      ['Clothing', 'Apparel, uniforms, and garments'],
      ['Accessories', 'Cables, cases, tools, and add-on items'],
    ];
    const insertCat = db.prepare('INSERT INTO categories (name, description) VALUES (?, ?)');
    for (const [name, desc] of defaultCategories) {
      insertCat.run(name, desc);
    }
  }
}
