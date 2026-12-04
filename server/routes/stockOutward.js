import express from 'express';
import { db, computeStockStatus, createNotification, withTransaction } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

router.get('/', requireAuth, (req, res) => {
  const search = String(req.query.search || '').trim();
  const productId = req.query.product_id ? Number(req.query.product_id) : null;
  const fromDate = String(req.query.from_date || '').trim();
  const toDate = String(req.query.to_date || '').trim();

  const conditions = [];
  const params = [];

  if (search) {
    conditions.push(
      '(p.name LIKE ? OR p.sku LIKE ? OR so.customer_name LIKE ? OR so.reference_number LIKE ?)'
    );
    params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (productId) {
    conditions.push('so.product_id = ?');
    params.push(productId);
  }
  if (fromDate) {
    conditions.push('so.dispatch_date >= ?');
    params.push(fromDate);
  }
  if (toDate) {
    conditions.push('so.dispatch_date <= ?');
    params.push(toDate);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const rows = db
    .prepare(`
      SELECT
        so.*,
        p.name AS product_name,
        p.sku,
        u.name AS created_by_name
      FROM stock_outward so
      JOIN products p ON p.id = so.product_id
      LEFT JOIN users u ON u.id = so.created_by
      ${whereClause}
      ORDER BY so.dispatch_date DESC, so.id DESC
    `)
    .all(...params);

  res.json(rows);
});

router.post('/', requireAuth, (req, res) => {
  const productId = Number(req.body?.product_id);
  const quantity = Number(req.body?.quantity);
  const customerId = req.body?.customer_id ? Number(req.body.customer_id) : null;
  let customerName = String(req.body?.customer_name || '').trim();
  const dispatchDate = String(req.body?.dispatch_date || '').trim();
  const referenceNumber = String(req.body?.reference_number || '').trim();
  const remarks = String(req.body?.remarks || '').trim();

  if (!productId) {
    return res.status(400).json({ error: 'Please select a product.' });
  }
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return res.status(400).json({ error: 'Outgoing quantity must be a positive whole number.' });
  }
  if (!dispatchDate) {
    return res.status(400).json({ error: 'Dispatch date is required.' });
  }
  if (!referenceNumber) {
    return res.status(400).json({ error: 'Reference number is required.' });
  }

  if (customerId && !customerName) {
    const cust = db.prepare('SELECT customer_name FROM customers WHERE id = ?').get(customerId);
    if (cust) {
      customerName = cust.customer_name;
    }
  }
  if (!customerName) {
    return res.status(400).json({ error: 'Customer name is required.' });
  }

  const dupRef = db
    .prepare('SELECT id FROM stock_outward WHERE reference_number = ?')
    .get(referenceNumber);
  if (dupRef) {
    return res.status(409).json({
      error: `Duplicate transaction prevented: Reference number "${referenceNumber}" already exists.`,
    });
  }

  try {
    const record = withTransaction(() => {
      const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
      if (!product) {
        const err = new Error('Selected product does not exist.');
        err.status = 404;
        throw err;
      }

      if (product.available_quantity <= 0) {
        const err = new Error(`"${product.name}" is out of stock (0 available). Cannot dispatch.`);
        err.status = 400;
        throw err;
      }

      if (quantity > product.available_quantity) {
        const err = new Error(
          `Insufficient stock for "${product.name}". Available: ${product.available_quantity}, Requested: ${quantity}. Negative inventory is not allowed.`
        );
        err.status = 400;
        throw err;
      }

      const info = db
        .prepare(`
          INSERT INTO stock_outward (
            product_id, quantity, customer_id, customer_name,
            dispatch_date, reference_number, remarks, created_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          productId,
          quantity,
          customerId,
          customerName,
          dispatchDate,
          referenceNumber,
          remarks,
          req.user.id
        );

      const newAvailable = product.available_quantity - quantity;

      db.prepare(`
        UPDATE products
        SET available_quantity = ?, updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(newAvailable, productId);

      const inv = db.prepare('SELECT * FROM inventory WHERE product_id = ?').get(productId);
      const minLevel = inv ? inv.minimum_stock_level : product.minimum_stock_level;
      const newStatus = computeStockStatus(newAvailable, minLevel);

      if (inv) {
        db.prepare(`
          UPDATE inventory
          SET
            stock_outward = stock_outward + ?,
            available_quantity = ?,
            stock_status = ?,
            updated_at = datetime('now', 'localtime')
          WHERE product_id = ?
        `).run(quantity, newAvailable, newStatus, productId);
      } else {
        db.prepare(`
          INSERT INTO inventory (
            product_id, total_stock, stock_inward, stock_outward,
            available_quantity, minimum_stock_level, stock_status
          ) VALUES (?, ?, 0, ?, ?, ?, ?)
        `).run(productId, product.available_quantity, quantity, newAvailable, minLevel, newStatus);
      }

      createNotification({
        type: 'stock_outward',
        title: 'New Stock Outward',
        message: `Dispatched ${quantity} unit(s) of ${product.name} (${product.sku}) to ${customerName} [Ref: ${referenceNumber}].`,
        product_id: productId,
      });

      if (newStatus === 'Out of Stock') {
        createNotification({
          type: 'out_of_stock',
          title: 'Out of Stock Alert',
          message: `${product.name} (${product.sku}) is now out of stock (0 remaining).`,
          product_id: productId,
        });
      } else if (newStatus === 'Low Stock') {
        createNotification({
          type: 'low_stock',
          title: 'Low Stock Alert',
          message: `${product.name} (${product.sku}) dropped to ${newAvailable} unit(s) (min level: ${minLevel}).`,
          product_id: productId,
        });
      }

      return db
        .prepare(`
          SELECT so.*, p.name AS product_name, p.sku, u.name AS created_by_name
          FROM stock_outward so
          JOIN products p ON p.id = so.product_id
          LEFT JOIN users u ON u.id = so.created_by
          WHERE so.id = ?
        `)
        .get(info.lastInsertRowid);
    });

    res.status(201).json(record);
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ error: err.message });
    }
    throw err;
  }
});

export default router;
