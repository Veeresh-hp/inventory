import { AsyncLocalStorage } from 'node:async_hooks';
import pg from 'pg';
import bcrypt from 'bcryptjs';

const txStorage = new AsyncLocalStorage();

let pool = null;

export function getPool() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL environment variable is required to connect to PostgreSQL.');
    }
    pool = new pg.Pool({
      connectionString,
      ssl: { rejectUnauthorized: false },
      max: 10,
      idleTimeoutMillis: 30000,
    });
  }
  return pool;
}

function getClient() {
  return txStorage.getStore() || getPool();
}

export async function queryAll(text, params = []) {
  const res = await getClient().query(text, params);
  return res.rows;
}

export async function queryOne(text, params = []) {
  const res = await getClient().query(text, params);
  return res.rows[0] || null;
}

export async function execute(text, params = []) {
  const res = await getClient().query(text, params);
  return {
    rows: res.rows,
    rowCount: res.rowCount,
    lastInsertRowid: res.rows[0]?.id ?? null,
  };
}

export async function withTransaction(fn) {
  const existing = txStorage.getStore();
  if (existing) {
    return fn(existing);
  }
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await txStorage.run(client, () => fn(client));
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    throw err;
  } finally {
    client.release();
  }
}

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

export function nowStr() {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 19).replace('T', ' ');
}

export async function createNotification({
  type,
  title,
  message,
  product_id = null,
  user_id = null,
  order_id = null,
}) {
  const res = await execute(
    `INSERT INTO notifications (type, title, message, product_id, user_id, order_id, is_read, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, 0, $7)
     RETURNING id`,
    [type, title, message, product_id, user_id, order_id, nowStr()]
  );
  return res.lastInsertRowid;
}

export async function logActivity({
  user,
  action,
  entity_type = '',
  entity_id = null,
  details = '',
}) {
  if (!user) return;
  await execute(
    `INSERT INTO activity_logs (user_id, user_name, user_role, action, entity_type, entity_id, details, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      user.id || null,
      user.name || 'System',
      user.role || 'System',
      action,
      entity_type,
      entity_id,
      details,
      nowStr(),
    ]
  );
}

export async function initDatabase() {
  const p = getPool();

  await p.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      username TEXT NOT NULL,
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('Admin', 'Manager', 'Staff')),
      phone TEXT DEFAULT '',
      department TEXT DEFAULT '',
      permissions TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active', 'Inactive')),
      created_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS'),
      updated_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower ON users (LOWER(username));
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users (LOWER(email));

    CREATE TABLE IF NOT EXISTS categories (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS'),
      updated_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_name_lower ON categories (LOWER(name));

    CREATE TABLE IF NOT EXISTS products (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      sku TEXT NOT NULL,
      category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
      image_url TEXT DEFAULT '',
      description TEXT DEFAULT '',
      purchase_price DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK(purchase_price >= 0),
      selling_price DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK(selling_price >= 0),
      available_quantity INTEGER NOT NULL DEFAULT 0 CHECK(available_quantity >= 0),
      minimum_stock_level INTEGER NOT NULL DEFAULT 0 CHECK(minimum_stock_level >= 0),
      status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active', 'Inactive')),
      created_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS'),
      updated_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_products_sku_lower ON products (LOWER(sku));

    CREATE TABLE IF NOT EXISTS inventory (
      id SERIAL PRIMARY KEY,
      product_id INTEGER NOT NULL UNIQUE REFERENCES products(id) ON DELETE CASCADE,
      total_stock INTEGER NOT NULL DEFAULT 0 CHECK(total_stock >= 0),
      stock_inward INTEGER NOT NULL DEFAULT 0 CHECK(stock_inward >= 0),
      stock_outward INTEGER NOT NULL DEFAULT 0 CHECK(stock_outward >= 0),
      available_quantity INTEGER NOT NULL DEFAULT 0 CHECK(available_quantity >= 0),
      minimum_stock_level INTEGER NOT NULL DEFAULT 0 CHECK(minimum_stock_level >= 0),
      stock_status TEXT NOT NULL DEFAULT 'Out of Stock' CHECK(stock_status IN ('In Stock', 'Low Stock', 'Out of Stock')),
      updated_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id SERIAL PRIMARY KEY,
      supplier_name TEXT NOT NULL,
      company_name TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL,
      email TEXT DEFAULT '',
      address TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS'),
      updated_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')
    );

    CREATE TABLE IF NOT EXISTS customers (
      id SERIAL PRIMARY KEY,
      customer_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT DEFAULT '',
      address TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS'),
      updated_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')
    );

    CREATE TABLE IF NOT EXISTS stock_inward (
      id SERIAL PRIMARY KEY,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
      quantity INTEGER NOT NULL CHECK(quantity > 0),
      supplier_id INTEGER REFERENCES suppliers(id) ON DELETE SET NULL,
      supplier_name TEXT NOT NULL,
      purchase_price DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK(purchase_price >= 0),
      received_date TEXT NOT NULL,
      invoice_number TEXT NOT NULL,
      remarks TEXT DEFAULT '',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_inward_invoice_lower ON stock_inward (LOWER(invoice_number));

    CREATE TABLE IF NOT EXISTS stock_outward (
      id SERIAL PRIMARY KEY,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
      quantity INTEGER NOT NULL CHECK(quantity > 0),
      customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL,
      dispatch_date TEXT NOT NULL,
      reference_number TEXT NOT NULL,
      remarks TEXT DEFAULT '',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_outward_ref_lower ON stock_outward (LOWER(reference_number));

    CREATE TABLE IF NOT EXISTS staff (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      username TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT DEFAULT '',
      department TEXT DEFAULT 'Warehouse Operations',
      status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active', 'Inactive')),
      created_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS'),
      updated_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_username_lower ON staff (LOWER(username));
    CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_email_lower ON staff (LOWER(email));

    CREATE TABLE IF NOT EXISTS notifications (
      id SERIAL PRIMARY KEY,
      type TEXT NOT NULL CHECK(type IN (
        'low_stock', 'out_of_stock', 'stock_inward', 'stock_outward',
        'order_created', 'order_allocated', 'approval_request', 'approval_decision', 'order_dispatched'
      )),
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      product_id INTEGER REFERENCES products(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      order_id INTEGER,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')
    );

    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      company_name TEXT NOT NULL DEFAULT 'Warehouse Inventory Hub',
      company_logo TEXT DEFAULT '',
      company_address TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      email TEXT DEFAULT '',
      currency TEXT NOT NULL DEFAULT '₹',
      updated_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')
    );

    CREATE TABLE IF NOT EXISTS orders (
      id SERIAL PRIMARY KEY,
      order_number TEXT NOT NULL UNIQUE,
      boss_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
      requested_quantity INTEGER NOT NULL CHECK(requested_quantity > 0),
      available_at_order INTEGER NOT NULL DEFAULT 0,
      shortage_quantity INTEGER NOT NULL DEFAULT 0,
      allocated_to_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      allocated_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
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
      verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      verified_at TEXT,
      dispatched_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      dispatched_to_name TEXT DEFAULT '',
      stock_outward_id INTEGER REFERENCES stock_outward(id) ON DELETE SET NULL,
      dispatched_at TEXT,
      created_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS'),
      updated_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')
    );

    CREATE TABLE IF NOT EXISTS price_comparisons (
      id SERIAL PRIMARY KEY,
      report_number TEXT NOT NULL UNIQUE,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
      shortage_quantity INTEGER NOT NULL CHECK(shortage_quantity > 0),
      submitted_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      recommended_option_index INTEGER NOT NULL DEFAULT 0,
      recommended_source_type TEXT NOT NULL CHECK(recommended_source_type IN ('vendor', 'ecommerce')),
      recommended_vendor_name TEXT NOT NULL,
      recommended_supplier_id INTEGER REFERENCES suppliers(id) ON DELETE SET NULL,
      recommended_unit_price DOUBLE PRECISION NOT NULL CHECK(recommended_unit_price >= 0),
      recommended_delivery_charge DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK(recommended_delivery_charge >= 0),
      recommended_total_price DOUBLE PRECISION NOT NULL CHECK(recommended_total_price >= 0),
      recommended_delivery_time TEXT DEFAULT '',
      recommended_link TEXT DEFAULT '',
      manager_notes TEXT DEFAULT '',
      options_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending Admin Approval' CHECK(status IN ('Pending Admin Approval', 'Approved', 'Rejected')),
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TEXT,
      admin_remarks TEXT DEFAULT '',
      purchased_inward_id INTEGER REFERENCES stock_inward(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS'),
      updated_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      user_name TEXT NOT NULL,
      user_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT DEFAULT '',
      entity_id INTEGER,
      details TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT to_char(CURRENT_TIMESTAMP, 'YYYY-MM-DD HH24:MI:SS')
    );
  `);

  const userCountRow = await queryOne('SELECT COUNT(*)::int AS count FROM users');
  if (userCountRow.count === 0) {
    const insertUserSql = `
      INSERT INTO users (name, username, email, password_hash, role, phone, department, permissions, status, created_at, updated_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Active', $9, $9)
      RETURNING id
    `;
    const ts = nowStr();

    await execute(insertUserSql, [
      'System Administrator',
      'admin',
      'admin@warehouse.in',
      bcrypt.hashSync('admin123', 10),
      'Admin',
      '+91 98765 43210',
      'Administration',
      JSON.stringify(DEFAULT_ROLE_PERMISSIONS.Admin),
      ts,
    ]);

    await execute(insertUserSql, [
      'Procurement Manager',
      'manager',
      'manager@warehouse.in',
      bcrypt.hashSync('manager123', 10),
      'Manager',
      '+91 98000 00003',
      'Procurement & Dispatch',
      JSON.stringify(DEFAULT_ROLE_PERMISSIONS.Manager),
      ts,
    ]);

    const staffRes = await execute(insertUserSql, [
      'Warehouse Staff',
      'staff',
      'staff@warehouse.in',
      bcrypt.hashSync('staff123', 10),
      'Staff',
      '+91 98000 00001',
      'Warehouse Operations',
      JSON.stringify(DEFAULT_ROLE_PERMISSIONS.Staff),
      ts,
    ]);

    await execute(
      `INSERT INTO staff (user_id, full_name, username, email, phone, department, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'Active', $7, $7)`,
      [
        staffRes.lastInsertRowid,
        'Warehouse Staff',
        'staff',
        'staff@warehouse.in',
        '+91 98000 00001',
        'Warehouse Operations',
        ts,
      ]
    );
  }

  const settingsCountRow = await queryOne('SELECT COUNT(*)::int AS count FROM settings');
  if (settingsCountRow.count === 0) {
    await execute(
      `INSERT INTO settings (id, company_name, company_logo, company_address, phone, email, currency, updated_at)
       VALUES (1, $1, '', $2, $3, $4, $5, $6)`,
      [
        'StockFlow Warehouse',
        '12 Industrial Estate, Phase II, Bengaluru, Karnataka 560058',
        '+91 98765 43210',
        'admin@warehouse.in',
        '₹',
        nowStr(),
      ]
    );
  }

  const catCountRow = await queryOne('SELECT COUNT(*)::int AS count FROM categories');
  if (catCountRow.count === 0) {
    const defaultCategories = [
      ['Electronics', 'Electronic devices, gadgets, and hardware'],
      ['Furniture', 'Office and home furniture items'],
      ['Grocery', 'Food grains, beverages, and packaged goods'],
      ['Clothing', 'Apparel, uniforms, and garments'],
      ['Accessories', 'Cables, cases, tools, and add-on items'],
    ];
    for (const [name, desc] of defaultCategories) {
      await execute(
        'INSERT INTO categories (name, description, created_at, updated_at) VALUES ($1, $2, $3, $3)',
        [name, desc, nowStr()]
      );
    }
  }
}
