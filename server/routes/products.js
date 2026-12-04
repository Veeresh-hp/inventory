import express from 'express';
import { db, computeStockStatus, createNotification, withTransaction } from '../db.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { uploadProductImage } from '../middleware/upload.js';

const router = express.Router();

router.get('/', requireAuth, (req, res) => {
  const search = String(req.query.search || '').trim();
  const categoryId = req.query.category_id ? Number(req.query.category_id) : null;
  const status = String(req.query.status || '').trim();

  const conditions = [];
  const params = [];

  if (search) {
    conditions.push('(p.name LIKE ? OR p.sku LIKE ? OR p.description LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (categoryId) {
    conditions.push('p.category_id = ?');
    params.push(categoryId);
  }
  if (status) {
    conditions.push('p.status = ?');
    params.push(status);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const rows = db
    .prepare(`
      SELECT
        p.*,
        c.name AS category_name,
        COALESCE(i.stock_status, 'Out of Stock') AS stock_status,
        COALESCE(i.stock_inward, 0) AS stock_inward,
        COALESCE(i.stock_outward, 0) AS stock_outward
      FROM products p
      JOIN categories c ON c.id = p.category_id
      LEFT JOIN inventory i ON i.product_id = p.id
      ${whereClause}
      ORDER BY p.id DESC
    `)
    .all(...params);

  res.json(rows);
});

router.get('/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const row = db
    .prepare(`
      SELECT
        p.*,
        c.name AS category_name,
        COALESCE(i.stock_status, 'Out of Stock') AS stock_status,
        COALESCE(i.total_stock, p.available_quantity) AS total_stock,
        COALESCE(i.stock_inward, 0) AS stock_inward,
        COALESCE(i.stock_outward, 0) AS stock_outward
      FROM products p
      JOIN categories c ON c.id = p.category_id
      LEFT JOIN inventory i ON i.product_id = p.id
      WHERE p.id = ?
    `)
    .get(id);

  if (!row) {
    return res.status(404).json({ error: 'Product not found.' });
  }
  res.json(row);
});

router.post('/', requireAuth, requireAdmin, uploadProductImage.single('image'), (req, res) => {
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

  const category = db.prepare('SELECT id FROM categories WHERE id = ?').get(categoryId);
  if (!category) {
    return res.status(400).json({ error: 'Selected category does not exist.' });
  }

  const duplicateSku = db.prepare('SELECT id FROM products WHERE sku = ?').get(sku);
  if (duplicateSku) {
    return res.status(409).json({ error: `SKU "${sku}" is already used by another product.` });
  }

  const created = withTransaction(() => {
    const info = db
      .prepare(`
        INSERT INTO products (
          name, sku, category_id, image_url, description,
          purchase_price, selling_price, available_quantity,
          minimum_stock_level, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        name,
        sku,
        categoryId,
        imageUrl,
        description,
        purchasePrice,
        sellingPrice,
        availableQuantity,
        minimumStockLevel,
        status
      );

    const productId = Number(info.lastInsertRowid);
    const stockStatus = computeStockStatus(availableQuantity, minimumStockLevel);

    db.prepare(`
      INSERT INTO inventory (
        product_id, total_stock, stock_inward, stock_outward,
        available_quantity, minimum_stock_level, stock_status
      ) VALUES (?, ?, 0, 0, ?, ?, ?)
    `).run(productId, availableQuantity, availableQuantity, minimumStockLevel, stockStatus);

    if (stockStatus === 'Out of Stock') {
      createNotification({
        type: 'out_of_stock',
        title: 'Out of Stock Alert',
        message: `${name} (${sku}) was added with 0 units in stock.`,
        product_id: productId,
      });
    } else if (stockStatus === 'Low Stock') {
      createNotification({
        type: 'low_stock',
        title: 'Low Stock Alert',
        message: `${name} (${sku}) has low stock (${availableQuantity} left, min ${minimumStockLevel}).`,
        product_id: productId,
      });
    }

    return db
      .prepare(`
        SELECT p.*, c.name AS category_name, i.stock_status
        FROM products p
        JOIN categories c ON c.id = p.category_id
        JOIN inventory i ON i.product_id = p.id
        WHERE p.id = ?
      `)
      .get(productId);
  });

  res.status(201).json(created);
});

router.put('/:id', requireAuth, requireAdmin, uploadProductImage.single('image'), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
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

  const category = db.prepare('SELECT id FROM categories WHERE id = ?').get(categoryId);
  if (!category) {
    return res.status(400).json({ error: 'Selected category does not exist.' });
  }

  const duplicateSku = db.prepare('SELECT id FROM products WHERE sku = ? AND id != ?').get(sku, id);
  if (duplicateSku) {
    return res.status(409).json({ error: `SKU "${sku}" is already used by another product.` });
  }

  const updated = withTransaction(() => {
    db.prepare(`
      UPDATE products SET
        name = ?, sku = ?, category_id = ?, image_url = ?, description = ?,
        purchase_price = ?, selling_price = ?, available_quantity = ?,
        minimum_stock_level = ?, status = ?, updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(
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
      id
    );

    const inv = db.prepare('SELECT * FROM inventory WHERE product_id = ?').get(id);
    const stockOutward = inv ? inv.stock_outward : 0;
    const totalStock = Math.max(availableQuantity + stockOutward, 0);
    const stockStatus = computeStockStatus(availableQuantity, minimumStockLevel);

    if (inv) {
      db.prepare(`
        UPDATE inventory SET
          total_stock = ?, available_quantity = ?, minimum_stock_level = ?,
          stock_status = ?, updated_at = datetime('now', 'localtime')
        WHERE product_id = ?
      `).run(totalStock, availableQuantity, minimumStockLevel, stockStatus, id);
    } else {
      db.prepare(`
        INSERT INTO inventory (
          product_id, total_stock, stock_inward, stock_outward,
          available_quantity, minimum_stock_level, stock_status
        ) VALUES (?, ?, 0, 0, ?, ?, ?)
      `).run(id, availableQuantity, availableQuantity, minimumStockLevel, stockStatus);
    }

    return db
      .prepare(`
        SELECT p.*, c.name AS category_name, i.stock_status
        FROM products p
        JOIN categories c ON c.id = p.category_id
        JOIN inventory i ON i.product_id = p.id
        WHERE p.id = ?
      `)
      .get(id);
  });

  res.json(updated);
});

router.delete('/:id', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id, name FROM products WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Product not found.' });
  }

  const inwardCount = db.prepare('SELECT COUNT(*) AS c FROM stock_inward WHERE product_id = ?').get(id).c;
  const outwardCount = db.prepare('SELECT COUNT(*) AS c FROM stock_outward WHERE product_id = ?').get(id).c;

  if (inwardCount > 0 || outwardCount > 0) {
    return res.status(400).json({
      error: `Cannot delete "${existing.name}" because it has stock transaction history (${inwardCount} inward, ${outwardCount} outward). Set its status to Inactive instead.`,
    });
  }

  db.prepare('DELETE FROM products WHERE id = ?').run(id);
  res.json({ message: 'Product deleted successfully.' });
});

export default router;
