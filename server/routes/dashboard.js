import express from 'express';
import { db } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

router.get('/', requireAuth, (req, res) => {
  const totalProducts = db.prepare('SELECT COUNT(*) AS count FROM products').get().count;
  const totalStockAvailable = db
    .prepare('SELECT COALESCE(SUM(available_quantity), 0) AS total FROM inventory')
    .get().total;
  const totalStockInward = db
    .prepare('SELECT COALESCE(SUM(quantity), 0) AS total FROM stock_inward')
    .get().total;
  const totalStockOutward = db
    .prepare('SELECT COALESCE(SUM(quantity), 0) AS total FROM stock_outward')
    .get().total;
  const lowStockProductsCount = db
    .prepare(
      `SELECT COUNT(*) AS count FROM inventory WHERE stock_status IN ('Low Stock', 'Out of Stock')`
    )
    .get().count;
  const totalCategories = db.prepare('SELECT COUNT(*) AS count FROM categories').get().count;

  const recentActivities = db
    .prepare(`
      SELECT * FROM (
        SELECT
          'inward' AS type,
          si.id AS id,
          p.name AS product_name,
          p.sku AS sku,
          si.quantity AS quantity,
          si.supplier_name AS party_name,
          si.invoice_number AS reference_no,
          si.received_date AS activity_date,
          si.created_at AS created_at
        FROM stock_inward si
        JOIN products p ON p.id = si.product_id
        UNION ALL
        SELECT
          'outward' AS type,
          so.id AS id,
          p.name AS product_name,
          p.sku AS sku,
          so.quantity AS quantity,
          so.customer_name AS party_name,
          so.reference_number AS reference_no,
          so.dispatch_date AS activity_date,
          so.created_at AS created_at
        FROM stock_outward so
        JOIN products p ON p.id = so.product_id
      )
      ORDER BY created_at DESC, id DESC
      LIMIT 8
    `)
    .all();

  const inwardByDate = db
    .prepare(`
      SELECT received_date AS date, SUM(quantity) AS total
      FROM stock_inward
      GROUP BY received_date
    `)
    .all();

  const outwardByDate = db
    .prepare(`
      SELECT dispatch_date AS date, SUM(quantity) AS total
      FROM stock_outward
      GROUP BY dispatch_date
    `)
    .all();

  const chartMap = new Map();
  for (const row of inwardByDate) {
    if (!chartMap.has(row.date)) {
      chartMap.set(row.date, { date: row.date, inward: 0, outward: 0 });
    }
    chartMap.get(row.date).inward = Number(row.total) || 0;
  }
  for (const row of outwardByDate) {
    if (!chartMap.has(row.date)) {
      chartMap.set(row.date, { date: row.date, inward: 0, outward: 0 });
    }
    chartMap.get(row.date).outward = Number(row.total) || 0;
  }

  const chartSeries = Array.from(chartMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-12);

  const lowStockList = db
    .prepare(`
      SELECT
        p.id,
        p.name,
        p.sku,
        c.name AS category_name,
        i.available_quantity,
        i.minimum_stock_level,
        i.stock_status
      FROM inventory i
      JOIN products p ON p.id = i.product_id
      JOIN categories c ON c.id = p.category_id
      WHERE i.stock_status IN ('Low Stock', 'Out of Stock')
      ORDER BY i.available_quantity ASC, p.name ASC
      LIMIT 8
    `)
    .all();

  const recentProducts = db
    .prepare(`
      SELECT
        p.id,
        p.name,
        p.sku,
        p.image_url,
        p.selling_price,
        p.available_quantity,
        p.status,
        p.created_at,
        c.name AS category_name
      FROM products p
      JOIN categories c ON c.id = p.category_id
      ORDER BY p.id DESC
      LIMIT 6
    `)
    .all();

  const myActivity = db
    .prepare(`
      SELECT * FROM activity_logs
      WHERE user_id = ?
      ORDER BY id DESC
      LIMIT 8
    `)
    .all(req.user.id);

  let roleSummary = {};
  let roleOrders = [];

  if (req.user.role === 'Manager') {
    const assignedToMe = db
      .prepare("SELECT COUNT(*) AS c FROM orders WHERE allocated_to_user_id = ? AND status != 'Dispatched'")
      .get(req.user.id).c;
    const pendingVerification = db
      .prepare("SELECT COUNT(*) AS c FROM orders WHERE (allocated_to_user_id IS NULL OR allocated_to_user_id = ?) AND status = 'Pending Verification'")
      .get(req.user.id).c;
    const readyToDispatch = db
      .prepare("SELECT COUNT(*) AS c FROM orders WHERE (allocated_to_user_id IS NULL OR allocated_to_user_id = ?) AND status IN ('Stock Sufficient - Ready for Dispatch', 'Stock Received - Ready for Dispatch')")
      .get(req.user.id).c;
    const approvedToReceive = db
      .prepare("SELECT COUNT(*) AS c FROM orders WHERE (allocated_to_user_id IS NULL OR allocated_to_user_id = ?) AND status = 'Approved for Purchase'")
      .get(req.user.id).c;
    roleSummary = { assignedToMe, pendingVerification, readyToDispatch, approvedToReceive };
    roleOrders = db
      .prepare(`
        SELECT o.id, o.order_number, o.requested_quantity, o.status, o.created_at,
               p.name AS product_name, p.sku, boss.name AS boss_name,
               mgr.name AS allocated_to_name
        FROM orders o
        JOIN products p ON p.id = o.product_id
        JOIN users boss ON boss.id = o.boss_id
        LEFT JOIN users mgr ON mgr.id = o.allocated_to_user_id
        WHERE (o.allocated_to_user_id IS NULL OR o.allocated_to_user_id = ?) AND o.status != 'Dispatched'
        ORDER BY o.id DESC
        LIMIT 6
      `)
      .all(req.user.id);
  } else if (req.user.role === 'Admin') {
    const totalOrders = db.prepare('SELECT COUNT(*) AS c FROM orders').get().c;
    const pendingApprovals = db
      .prepare("SELECT COUNT(*) AS c FROM price_comparisons WHERE status = 'Pending Admin Approval'")
      .get().c;
    const unallocatedOrders = db
      .prepare("SELECT COUNT(*) AS c FROM orders WHERE allocated_to_user_id IS NULL AND status != 'Dispatched'")
      .get().c;
    const activeAccounts = db
      .prepare("SELECT COUNT(*) AS c FROM users WHERE status = 'Active'")
      .get().c;
    roleSummary = { totalOrders, pendingApprovals, unallocatedOrders, activeAccounts };
    roleOrders = db
      .prepare(`
        SELECT o.id, o.order_number, o.requested_quantity, o.status, o.created_at,
               p.name AS product_name, p.sku, boss.name AS boss_name,
               mgr.name AS allocated_to_name
        FROM orders o
        JOIN products p ON p.id = o.product_id
        JOIN users boss ON boss.id = o.boss_id
        LEFT JOIN users mgr ON mgr.id = o.allocated_to_user_id
        ORDER BY o.id DESC
        LIMIT 6
      `)
      .all();
  }

  res.json({
    summary: {
      totalProducts,
      totalStockAvailable,
      totalStockInward,
      totalStockOutward,
      lowStockProducts: lowStockProductsCount,
      totalCategories,
    },
    roleSummary,
    roleOrders,
    myActivity,
    recentActivities,
    chartSeries,
    lowStockList,
    recentProducts,
  });
});

export default router;
