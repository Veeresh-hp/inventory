import express from 'express';
import {
  computeStockStatus,
  createNotification,
  execute,
  nowStr,
  queryAll,
  queryOne,
  withTransaction,
} from '../db.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { uploadProductImage } from '../middleware/upload.js';

const router = express.Router();

router.get('/', requireAuth, async (req, res) => {
  const search = String(req.query.search || '').trim();
  const categoryId = req.query.category_id ? Number(req.query.category_id) : null;
  const status = String(req.query.status || '').trim();

  const conditions = [];
  const params = [];

  if (search) {
    params.push(`%${search}%`);
    const idx = params.length;
    conditions.push(`(p.name ILIKE $${idx} OR p.sku ILIKE $${idx} OR p.description ILIKE $${idx})`);
  }
  if (categoryId) {
    params.push(categoryId);
    conditions.push(`p.category_id = $${params.length}`);
  }
  if (status) {
    params.push(status);
    conditions.push(`p.status = $${params.length}`);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const rows = await queryAll(
    `SELECT
       p.*,
       c.name AS category_name,
       COALESCE(i.stock_status, 'Out of Stock') AS stock_status,
       COALESCE(i.stock_inward, 0)::int AS stock_inward,
       COALESCE(i.stock_outward, 0)::int AS stock_outward
     FROM products p
     JOIN categories c ON c.id = p.category_id
     LEFT JOIN inventory i ON i.product_id = p.id
     ${whereClause}
     ORDER BY p.id DESC`,
    params
  );

  res.json(rows);
});

router.get('/:id', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const row = await queryOne(
    `SELECT
       p.*,
       c.name AS category_name,
       COALESCE(i.stock_status, 'Out of Stock') AS stock_status,
       COALESCE(i.total_stock, p.available_quantity)::int AS total_stock,
       COALESCE(i.stock_inward, 0)::int AS stock_inward,
       COALESCE(i.stock_outward, 0)::int AS stock_outward
     FROM products p
     JOIN categories c ON c.id = p.category_id
     LEFT JOIN inventory i ON i.product_id = p.id
     WHERE p.id = $1`,
    [id]
  );

  if (!row) {
    return res.status(404).json({ error: 'Product not found.' });
  }
  res.json(row);
});

router.post('/', requireAuth, requireAdmin, uploadProductImage.single('image'), async (req, res) => {
  const name = String(req.body?.name || '').trim();
  const sku = String(req.body?.sku || '').trim();
  const categoryId = Number(req.body?.category_id);
  const description = String(req.body?.description || '').trim();
  const purchasePrice = Number(req.body?.purchase_price);
  const sellingPrice = Number(req.body?.selling_price);
  const availableQuantity = Number(req.body?.available_quantity ?? 0);
  const minimumStockLevel = Number(req.body?.minimum_stock_level ?? 0);
  const status = req.body?.status === 'Inactive' ? 'Inactive' : 'Active';
  const imageUrl = req.file
    ? `/uploads/products/${req.file.filename}`
    : String(req.body?.image_url || '').trim();

  if (!name || !sku || !categoryId) {
    return res.status(400).json({ error: 'Product name, SKU, and category are required.' });
  }
  if (Number.isNaN(purchasePrice) || purchasePrice < 0 || Number.isNaN(sellingPrice) || sellingPrice < 0) {
    return res.status(400).json({ error: 'Purchase price and selling price must be valid non-negative numbers.' });
  }
  if (!Number.isInteger(availableQuantity) || availableQuantity < 0) {
    return res.status(400).json({ error: 'Available quantity must be a whole number >= 0.' });
  }
  if (!Number.isInteger(minimumStockLevel) || minimumStockLevel < 0) {
    return res.status(400).json({ error: 'Minimum stock level must be a whole number >= 0.' });
  }

  const category = await queryOne('SELECT id FROM categories WHERE id = $1', [categoryId]);
  if (!category) {
    return res.status(400).json({ error: 'Selected category does not exist.' });
  }

  const duplicateSku = await queryOne('SELECT id FROM products WHERE LOWER(sku) = LOWER($1)', [sku]);
  if (duplicateSku) {
    return res.status(409).json({ error: `SKU "${sku}" is already used by another product.` });
  }

  const created = await withTransaction(async () => {
    const ts = nowStr();
    const info = await execute(
      `INSERT INTO products (
         name, sku, category_id, image_url, description,
         purchase_price, selling_price, available_quantity,
         minimum_stock_level, status, created_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11)
       RETURNING id`,
      [
        name,
        sku,
        categoryId,
        imageUrl,
        description,
        purchasePrice,
        sellingPrice,
        availableQuantity,
        minimumStockLevel,
        status,
        ts,
      ]
    );

    const productId = Number(info.lastInsertRowid);
    const stockStatus = computeStockStatus(availableQuantity, minimumStockLevel);

    await execute(
      `INSERT INTO inventory (
         product_id, total_stock, stock_inward, stock_outward,
         available_quantity, minimum_stock_level, stock_status, updated_at
       ) VALUES ($1, $2, 0, 0, $3, $4, $5, $6)`,
      [productId, availableQuantity, availableQuantity, minimumStockLevel, stockStatus, ts]
    );

    if (stockStatus === 'Out of Stock') {
      await createNotification({
        type: 'out_of_stock',
        title: 'Out of Stock Alert',
        message: `${name} (${sku}) was added with 0 units in stock.`,
        product_id: productId,
      });
    } else if (stockStatus === 'Low Stock') {
      await createNotification({
        type: 'low_stock',
        title: 'Low Stock Alert',
        message: `${name} (${sku}) has low stock (${availableQuantity} left, min ${minimumStockLevel}).`,
        product_id: productId,
      });
    }

    return queryOne(
      `SELECT p.*, c.name AS category_name, i.stock_status
       FROM products p
       JOIN categories c ON c.id = p.category_id
       JOIN inventory i ON i.product_id = p.id
       WHERE p.id = $1`,
      [productId]
    );
  });

  res.status(201).json(created);
});

router.put('/:id', requireAuth, requireAdmin, uploadProductImage.single('image'), async (req, res) => {
  const id = Number(req.params.id);
  const existing = await queryOne('SELECT * FROM products WHERE id = $1', [id]);
  if (!existing) {
    return res.status(404).json({ error: 'Product not found.' });
  }

  const name = String(req.body?.name || '').trim();
  const sku = String(req.body?.sku || '').trim();
  const categoryId = Number(req.body?.category_id);
  const description = String(req.body?.description || '').trim();
  const purchasePrice = Number(req.body?.purchase_price);
  const sellingPrice = Number(req.body?.selling_price);
  const availableQuantity =
    req.body?.available_quantity !== undefined && req.body?.available_quantity !== ''
      ? Number(req.body.available_quantity)
      : existing.available_quantity;
  const minimumStockLevel = Number(req.body?.minimum_stock_level ?? existing.minimum_stock_level);
  const status = req.body?.status === 'Inactive' ? 'Inactive' : 'Active';
  const imageUrl = req.file
    ? `/uploads/products/${req.file.filename}`
    : req.body?.image_url !== undefined
    ? String(req.body.image_url).trim()
    : existing.image_url;

  if (!name || !sku || !categoryId) {
    return res.status(400).json({ error: 'Product name, SKU, and category are required.' });
  }
  if (Number.isNaN(purchasePrice) || purchasePrice < 0 || Number.isNaN(sellingPrice) || sellingPrice < 0) {
    return res.status(400).json({ error: 'Purchase price and selling price must be valid non-negative numbers.' });
  }
  if (!Number.isInteger(availableQuantity) || availableQuantity < 0) {
    return res.status(400).json({ error: 'Available quantity must be a whole number >= 0.' });
  }
  if (!Number.isInteger(minimumStockLevel) || minimumStockLevel < 0) {
    return res.status(400).json({ error: 'Minimum stock level must be a whole number >= 0.' });
  }

  const category = await queryOne('SELECT id FROM categories WHERE id = $1', [categoryId]);
  if (!category) {
    return res.status(400).json({ error: 'Selected category does not exist.' });
  }

  const duplicateSku = await queryOne(
    'SELECT id FROM products WHERE LOWER(sku) = LOWER($1) AND id != $2',
    [sku, id]
  );
  if (duplicateSku) {
    return res.status(409).json({ error: `SKU "${sku}" is already used by another product.` });
  }

  const updated = await withTransaction(async () => {
    const ts = nowStr();
    await execute(
      `UPDATE products SET
         name = $1, sku = $2, category_id = $3, image_url = $4, description = $5,
         purchase_price = $6, selling_price = $7, available_quantity = $8,
         minimum_stock_level = $9, status = $10, updated_at = $11
       WHERE id = $12`,
      [
        name,
        sku,
        categoryId,
        imageUrl,
        description,
        purchasePrice,
        sellingPrice,
        availableQuantity,
        minimumStockLevel,
        status,
        ts,
        id,
      ]
    );

    const inv = await queryOne('SELECT * FROM inventory WHERE product_id = $1', [id]);
    const stockOutward = inv ? inv.stock_outward : 0;
    const totalStock = Math.max(availableQuantity + stockOutward, 0);
    const stockStatus = computeStockStatus(availableQuantity, minimumStockLevel);

    if (inv) {
      await execute(
        `UPDATE inventory SET
           total_stock = $1, available_quantity = $2, minimum_stock_level = $3,
           stock_status = $4, updated_at = $5
         WHERE product_id = $6`,
        [totalStock, availableQuantity, minimumStockLevel, stockStatus, ts, id]
      );
    } else {
      await execute(
        `INSERT INTO inventory (
           product_id, total_stock, stock_inward, stock_outward,
           available_quantity, minimum_stock_level, stock_status, updated_at
         ) VALUES ($1, $2, 0, 0, $3, $4, $5, $6)`,
        [id, availableQuantity, availableQuantity, minimumStockLevel, stockStatus, ts]
      );
    }

    return queryOne(
      `SELECT p.*, c.name AS category_name, i.stock_status
       FROM products p
       JOIN categories c ON c.id = p.category_id
       JOIN inventory i ON i.product_id = p.id
       WHERE p.id = $1`,
      [id]
    );
  });

  res.json(updated);
});

router.delete('/:id', requireAuth, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const existing = await queryOne('SELECT id, name FROM products WHERE id = $1', [id]);
  if (!existing) {
    return res.status(404).json({ error: 'Product not found.' });
  }

  const inwardCount = (
    await queryOne('SELECT COUNT(*)::int AS c FROM stock_inward WHERE product_id = $1', [id])
  ).c;
  const outwardCount = (
    await queryOne('SELECT COUNT(*)::int AS c FROM stock_outward WHERE product_id = $1', [id])
  ).c;

  if (inwardCount > 0 || outwardCount > 0) {
    return res.status(400).json({
      error: `Cannot delete "${existing.name}" because it has stock transaction history (${inwardCount} inward, ${outwardCount} outward). Set its status to Inactive instead.`,
    });
  }

  await execute('DELETE FROM products WHERE id = $1', [id]);
  res.json({ message: 'Product deleted successfully.' });
});

export default router;
