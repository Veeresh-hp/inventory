import express from 'express';
import { queryAll } from '../db.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';

const router = express.Router();

router.get('/', requireAuth, requireAdmin, async (req, res) => {
  const type = String(req.query.type || 'products');
  const fromDate = String(req.query.from_date || '').trim();
  const toDate = String(req.query.to_date || '').trim();
  const productId = req.query.product_id ? Number(req.query.product_id) : null;
  const search = String(req.query.search || '').trim();

  if (type === 'products') {
    const conditions = [];
    const params = [];
    if (productId) {
      params.push(productId);
      conditions.push(`p.id = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(`(p.name ILIKE $${idx} OR p.sku ILIKE $${idx} OR c.name ILIKE $${idx})`);
    }
    if (fromDate) {
      params.push(fromDate);
      conditions.push(`LEFT(p.created_at, 10) >= $${params.length}`);
    }
    if (toDate) {
      params.push(toDate);
      conditions.push(`LEFT(p.created_at, 10) <= $${params.length}`);
    }
    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = await queryAll(
      `SELECT p.id, p.name, p.sku, c.name AS category_name, p.purchase_price, p.selling_price,
              p.available_quantity, p.minimum_stock_level, p.status, p.created_at
       FROM products p
       JOIN categories c ON c.id = p.category_id
       ${whereClause}
       ORDER BY p.name ASC`,
      params
    );
    return res.json({ type, rows });
  }

  if (type === 'stock') {
    const conditions = [];
    const params = [];
    if (productId) {
      params.push(productId);
      conditions.push(`p.id = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(`(p.name ILIKE $${idx} OR p.sku ILIKE $${idx} OR c.name ILIKE $${idx})`);
    }
    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = await queryAll(
      `SELECT p.name AS product_name, p.sku, c.name AS category_name,
              i.total_stock, i.stock_inward, i.stock_outward,
              i.available_quantity, i.minimum_stock_level, i.stock_status, i.updated_at
       FROM inventory i
       JOIN products p ON p.id = i.product_id
       JOIN categories c ON c.id = p.category_id
       ${whereClause}
       ORDER BY p.name ASC`,
      params
    );
    return res.json({ type, rows });
  }

  if (type === 'inward') {
    const conditions = [];
    const params = [];
    if (productId) {
      params.push(productId);
      conditions.push(`si.product_id = $${params.length}`);
    }
    if (fromDate) {
      params.push(fromDate);
      conditions.push(`si.received_date >= $${params.length}`);
    }
    if (toDate) {
      params.push(toDate);
      conditions.push(`si.received_date <= $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(
        `(p.name ILIKE $${idx} OR p.sku ILIKE $${idx} OR si.supplier_name ILIKE $${idx} OR si.invoice_number ILIKE $${idx})`
      );
    }
    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = await queryAll(
      `SELECT si.id, p.name AS product_name, p.sku, si.quantity, si.supplier_name,
              si.purchase_price, (si.quantity * si.purchase_price) AS total_cost,
              si.received_date, si.invoice_number, si.remarks
       FROM stock_inward si
       JOIN products p ON p.id = si.product_id
       ${whereClause}
       ORDER BY si.received_date DESC, si.id DESC`,
      params
    );
    return res.json({ type, rows });
  }

  if (type === 'outward') {
    const conditions = [];
    const params = [];
    if (productId) {
      params.push(productId);
      conditions.push(`so.product_id = $${params.length}`);
    }
    if (fromDate) {
      params.push(fromDate);
      conditions.push(`so.dispatch_date >= $${params.length}`);
    }
    if (toDate) {
      params.push(toDate);
      conditions.push(`so.dispatch_date <= $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(
        `(p.name ILIKE $${idx} OR p.sku ILIKE $${idx} OR so.customer_name ILIKE $${idx} OR so.reference_number ILIKE $${idx})`
      );
    }
    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = await queryAll(
      `SELECT so.id, p.name AS product_name, p.sku, so.quantity, so.customer_name,
              so.dispatch_date, so.reference_number, so.remarks
       FROM stock_outward so
       JOIN products p ON p.id = so.product_id
       ${whereClause}
       ORDER BY so.dispatch_date DESC, so.id DESC`,
      params
    );
    return res.json({ type, rows });
  }

  if (type === 'low_stock') {
    const conditions = ["i.stock_status IN ('Low Stock', 'Out of Stock')"];
    const params = [];
    if (productId) {
      params.push(productId);
      conditions.push(`p.id = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(`(p.name ILIKE $${idx} OR p.sku ILIKE $${idx} OR c.name ILIKE $${idx})`);
    }
    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const rows = await queryAll(
      `SELECT p.name AS product_name, p.sku, c.name AS category_name,
              i.available_quantity, i.minimum_stock_level, i.stock_status, i.updated_at
       FROM inventory i
       JOIN products p ON p.id = i.product_id
       JOIN categories c ON c.id = p.category_id
       ${whereClause}
       ORDER BY i.available_quantity ASC, p.name ASC`,
      params
    );
    return res.json({ type, rows });
  }

  res.status(400).json({ error: 'Invalid report type.' });
});

export default router;
