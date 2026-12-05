import express from 'express';
import { queryAll, queryOne } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

router.get('/', requireAuth, async (req, res) => {
  const totalProducts = (await queryOne('SELECT COUNT(*)::int AS count FROM products')).count;
  const totalStockAvailable = (
    await queryOne('SELECT COALESCE(SUM(available_quantity), 0)::int AS total FROM inventory')
  ).total;
  const totalStockInward = (
    await queryOne('SELECT COALESCE(SUM(quantity), 0)::int AS total FROM stock_inward')
  ).total;
  const totalStockOutward = (
    await queryOne('SELECT COALESCE(SUM(quantity), 0)::int AS total FROM stock_outward')
  ).total;
  const lowStockProductsCount = (
    await queryOne(
      "SELECT COUNT(*)::int AS count FROM inventory WHERE stock_status IN ('Low Stock', 'Out of Stock')"
    )
  ).count;
  const totalCategories = (await queryOne('SELECT COUNT(*)::int AS count FROM categories')).count;

  const recentActivities = await queryAll(`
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
    ) sub
    ORDER BY created_at DESC, id DESC
    LIMIT 8
  `);

  const inwardByDate = await queryAll(`
    SELECT received_date AS date, SUM(quantity)::int AS total
    FROM stock_inward
    GROUP BY received_date
  `);

  const outwardByDate = await queryAll(`
    SELECT dispatch_date AS date, SUM(quantity)::int AS total
    FROM stock_outward
    GROUP BY dispatch_date
  `);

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

  const lowStockList = await queryAll(`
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
  `);

  const recentProducts = await queryAll(`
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
  `);

  const myActivity = await queryAll(
    `SELECT * FROM activity_logs WHERE user_id = $1 ORDER BY id DESC LIMIT 8`,
    [req.user.id]
  );

  let roleSummary = {};
  let roleOrders = [];

  if (req.user.role === 'Manager') {
    const assignedToMe = (
      await queryOne(
        "SELECT COUNT(*)::int AS c FROM orders WHERE allocated_to_user_id = $1 AND status != 'Dispatched'",
        [req.user.id]
      )
    ).c;
    const pendingVerification = (
      await queryOne(
        "SELECT COUNT(*)::int AS c FROM orders WHERE (allocated_to_user_id IS NULL OR allocated_to_user_id = $1) AND status = 'Pending Verification'",
        [req.user.id]
      )
    ).c;
    const readyToDispatch = (
      await queryOne(
        "SELECT COUNT(*)::int AS c FROM orders WHERE (allocated_to_user_id IS NULL OR allocated_to_user_id = $1) AND status IN ('Stock Sufficient - Ready for Dispatch', 'Stock Received - Ready for Dispatch')",
        [req.user.id]
      )
    ).c;
    const approvedToReceive = (
      await queryOne(
        "SELECT COUNT(*)::int AS c FROM orders WHERE (allocated_to_user_id IS NULL OR allocated_to_user_id = $1) AND status = 'Approved for Purchase'",
        [req.user.id]
      )
    ).c;
    roleSummary = { assignedToMe, pendingVerification, readyToDispatch, approvedToReceive };
    roleOrders = await queryAll(
      `SELECT o.id, o.order_number, o.requested_quantity, o.status, o.created_at,
              p.name AS product_name, p.sku, boss.name AS boss_name,
              mgr.name AS allocated_to_name
       FROM orders o
       JOIN products p ON p.id = o.product_id
       JOIN users boss ON boss.id = o.boss_id
       LEFT JOIN users mgr ON mgr.id = o.allocated_to_user_id
       WHERE (o.allocated_to_user_id IS NULL OR o.allocated_to_user_id = $1) AND o.status != 'Dispatched'
       ORDER BY o.id DESC
       LIMIT 6`,
      [req.user.id]
    );
  } else if (req.user.role === 'Admin') {
    const totalOrders = (await queryOne('SELECT COUNT(*)::int AS c FROM orders')).c;
    const pendingApprovals = (
      await queryOne(
        "SELECT COUNT(*)::int AS c FROM price_comparisons WHERE status = 'Pending Admin Approval'"
      )
    ).c;
    const unallocatedOrders = (
      await queryOne(
        "SELECT COUNT(*)::int AS c FROM orders WHERE allocated_to_user_id IS NULL AND status != 'Dispatched'"
      )
    ).c;
    const activeAccounts = (
      await queryOne("SELECT COUNT(*)::int AS c FROM users WHERE status = 'Active'")
    ).c;
    roleSummary = { totalOrders, pendingApprovals, unallocatedOrders, activeAccounts };
    roleOrders = await queryAll(`
      SELECT o.id, o.order_number, o.requested_quantity, o.status, o.created_at,
             p.name AS product_name, p.sku, boss.name AS boss_name,
             mgr.name AS allocated_to_name
      FROM orders o
      JOIN products p ON p.id = o.product_id
      JOIN users boss ON boss.id = o.boss_id
      LEFT JOIN users mgr ON mgr.id = o.allocated_to_user_id
      ORDER BY o.id DESC
      LIMIT 6
    `);
  }

  const stockStatusBreakdown = await queryAll(`
    SELECT stock_status AS status, COUNT(*)::int AS count, COALESCE(SUM(available_quantity), 0)::int AS units
    FROM inventory
    GROUP BY stock_status
  `);

  const categoryStockChart = await queryAll(`
    SELECT
      c.name AS category_name,
      COUNT(p.id)::int AS product_count,
      COALESCE(SUM(i.available_quantity), 0)::int AS available_units,
      COALESCE(SUM(i.stock_inward), 0)::int AS inward_units,
      COALESCE(SUM(i.stock_outward), 0)::int AS outward_units
    FROM categories c
    LEFT JOIN products p ON p.category_id = c.id
    LEFT JOIN inventory i ON i.product_id = p.id
    GROUP BY c.id, c.name
    ORDER BY available_units DESC, product_count DESC, c.name ASC
  `);

  const productStockChart = await queryAll(`
    SELECT
      p.name,
      p.sku,
      i.available_quantity,
      i.minimum_stock_level,
      i.stock_inward,
      i.stock_outward,
      i.stock_status
    FROM inventory i
    JOIN products p ON p.id = i.product_id
    ORDER BY i.available_quantity ASC, p.name ASC
    LIMIT 8
  `);

  const orderStatusChart = await queryAll(`
    SELECT status, COUNT(*)::int AS count
    FROM orders
    GROUP BY status
    ORDER BY count DESC
  `);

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
    stockStatusBreakdown,
    categoryStockChart,
    productStockChart,
    orderStatusChart,
    lowStockList,
    recentProducts,
  });
});

export default router;
