import express from 'express';
import { queryAll } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

router.get('/', requireAuth, async (req, res) => {
  const search = String(req.query.search || '').trim();
  const categoryId = req.query.category_id ? Number(req.query.category_id) : null;
  const stockStatus = String(req.query.stock_status || '').trim();

  const conditions = [];
  const params = [];

  if (search) {
    params.push(`%${search}%`);
    const idx = params.length;
    conditions.push(`(p.name ILIKE $${idx} OR p.sku ILIKE $${idx} OR c.name ILIKE $${idx})`);
  }
  if (categoryId) {
    params.push(categoryId);
    conditions.push(`p.category_id = $${params.length}`);
  }
  if (stockStatus) {
    params.push(stockStatus);
    conditions.push(`i.stock_status = $${params.length}`);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const rows = await queryAll(
    `SELECT
       i.id,
       i.product_id,
       p.name AS product_name,
       p.sku,
       p.status AS product_status,
       p.purchase_price,
       p.selling_price,
       c.id AS category_id,
       c.name AS category_name,
       i.total_stock,
       i.stock_inward,
       i.stock_outward,
       i.available_quantity,
       i.minimum_stock_level,
       i.stock_status,
       i.updated_at
     FROM inventory i
     JOIN products p ON p.id = i.product_id
     JOIN categories c ON c.id = p.category_id
     ${whereClause}
     ORDER BY p.name ASC`,
    params
  );

  res.json(rows);
});

export default router;
