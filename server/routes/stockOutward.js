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
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

router.get('/', requireAuth, async (req, res) => {
  const search = String(req.query.search || '').trim();
  const productId = req.query.product_id ? Number(req.query.product_id) : null;
  const fromDate = String(req.query.from_date || '').trim();
  const toDate = String(req.query.to_date || '').trim();

  const conditions = [];
  const params = [];

  if (search) {
    params.push(`%${search}%`);
    const idx = params.length;
    conditions.push(
      `(p.name ILIKE $${idx} OR p.sku ILIKE $${idx} OR so.customer_name ILIKE $${idx} OR so.reference_number ILIKE $${idx})`
    );
  }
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

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const rows = await queryAll(
    `SELECT
       so.*,
       p.name AS product_name,
       p.sku,
       u.name AS created_by_name
     FROM stock_outward so
     JOIN products p ON p.id = so.product_id
     LEFT JOIN users u ON u.id = so.created_by
     ${whereClause}
     ORDER BY so.dispatch_date DESC, so.id DESC`,
    params
  );

  res.json(rows);
});

router.post('/', requireAuth, async (req, res) => {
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
    const cust = await queryOne('SELECT customer_name FROM customers WHERE id = $1', [customerId]);
    if (cust) {
      customerName = cust.customer_name;
    }
  }
  if (!customerName) {
    return res.status(400).json({ error: 'Customer name is required.' });
  }

  const dupRef = await queryOne(
    'SELECT id FROM stock_outward WHERE LOWER(reference_number) = LOWER($1)',
    [referenceNumber]
  );
  if (dupRef) {
    return res.status(409).json({
      error: `Duplicate transaction prevented: Reference number "${referenceNumber}" already exists.`,
    });
  }

  try {
    const record = await withTransaction(async () => {
      const product = await queryOne('SELECT * FROM products WHERE id = $1 FOR UPDATE', [productId]);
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

      const ts = nowStr();
      const info = await execute(
        `INSERT INTO stock_outward (
           product_id, quantity, customer_id, customer_name,
           dispatch_date, reference_number, remarks, created_by, created_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id`,
        [
          productId,
          quantity,
          customerId,
          customerName,
          dispatchDate,
          referenceNumber,
          remarks,
          req.user.id,
          ts,
        ]
      );

      const newAvailable = product.available_quantity - quantity;

      await execute('UPDATE products SET available_quantity = $1, updated_at = $2 WHERE id = $3', [
        newAvailable,
        ts,
        productId,
      ]);

      const inv = await queryOne('SELECT * FROM inventory WHERE product_id = $1 FOR UPDATE', [
        productId,
      ]);
      const minLevel = inv ? inv.minimum_stock_level : product.minimum_stock_level;
      const newStatus = computeStockStatus(newAvailable, minLevel);

      if (inv) {
        await execute(
          `UPDATE inventory
           SET
             stock_outward = stock_outward + $1,
             available_quantity = $2,
             stock_status = $3,
             updated_at = $4
           WHERE product_id = $5`,
          [quantity, newAvailable, newStatus, ts, productId]
        );
      } else {
        await execute(
          `INSERT INTO inventory (
             product_id, total_stock, stock_inward, stock_outward,
             available_quantity, minimum_stock_level, stock_status, updated_at
           ) VALUES ($1, $2, 0, $3, $4, $5, $6, $7)`,
          [productId, product.available_quantity, quantity, newAvailable, minLevel, newStatus, ts]
        );
      }

      await createNotification({
        type: 'stock_outward',
        title: 'New Stock Outward',
        message: `Dispatched ${quantity} unit(s) of ${product.name} (${product.sku}) to ${customerName} [Ref: ${referenceNumber}].`,
        product_id: productId,
      });

      if (newStatus === 'Out of Stock') {
        await createNotification({
          type: 'out_of_stock',
          title: 'Out of Stock Alert',
          message: `${product.name} (${product.sku}) is now out of stock (0 remaining).`,
          product_id: productId,
        });
      } else if (newStatus === 'Low Stock') {
        await createNotification({
          type: 'low_stock',
          title: 'Low Stock Alert',
          message: `${product.name} (${product.sku}) dropped to ${newAvailable} unit(s) (min level: ${minLevel}).`,
          product_id: productId,
        });
      }

      return queryOne(
        `SELECT so.*, p.name AS product_name, p.sku, u.name AS created_by_name
         FROM stock_outward so
         JOIN products p ON p.id = so.product_id
         LEFT JOIN users u ON u.id = so.created_by
         WHERE so.id = $1`,
        [info.lastInsertRowid]
      );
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
