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
      `(p.name ILIKE $${idx} OR p.sku ILIKE $${idx} OR si.supplier_name ILIKE $${idx} OR si.invoice_number ILIKE $${idx})`
    );
  }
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

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const rows = await queryAll(
    `SELECT
       si.*,
       p.name AS product_name,
       p.sku,
       u.name AS created_by_name
     FROM stock_inward si
     JOIN products p ON p.id = si.product_id
     LEFT JOIN users u ON u.id = si.created_by
     ${whereClause}
     ORDER BY si.received_date DESC, si.id DESC`,
    params
  );

  res.json(rows);
});

router.post('/', requireAuth, async (req, res) => {
  const productId = Number(req.body?.product_id);
  const quantity = Number(req.body?.quantity);
  const supplierId = req.body?.supplier_id ? Number(req.body.supplier_id) : null;
  let supplierName = String(req.body?.supplier_name || '').trim();
  const purchasePrice = Number(req.body?.purchase_price);
  const receivedDate = String(req.body?.received_date || '').trim();
  const invoiceNumber = String(req.body?.invoice_number || '').trim();
  const remarks = String(req.body?.remarks || '').trim();

  if (!productId) {
    return res.status(400).json({ error: 'Please select a product.' });
  }
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return res.status(400).json({ error: 'Quantity must be a positive whole number.' });
  }
  if (Number.isNaN(purchasePrice) || purchasePrice < 0) {
    return res.status(400).json({ error: 'Purchase price must be a valid non-negative number.' });
  }
  if (!receivedDate) {
    return res.status(400).json({ error: 'Received date is required.' });
  }
  if (!invoiceNumber) {
    return res.status(400).json({ error: 'Invoice number is required.' });
  }

  if (supplierId && !supplierName) {
    const sup = await queryOne('SELECT supplier_name, company_name FROM suppliers WHERE id = $1', [
      supplierId,
    ]);
    if (sup) {
      supplierName = sup.company_name ? `${sup.supplier_name} (${sup.company_name})` : sup.supplier_name;
    }
  }
  if (!supplierName) {
    return res.status(400).json({ error: 'Supplier name is required.' });
  }

  const dupInvoice = await queryOne(
    'SELECT id FROM stock_inward WHERE LOWER(invoice_number) = LOWER($1)',
    [invoiceNumber]
  );
  if (dupInvoice) {
    return res.status(409).json({
      error: `Duplicate transaction prevented: Invoice number "${invoiceNumber}" has already been recorded.`,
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

      const ts = nowStr();
      const info = await execute(
        `INSERT INTO stock_inward (
           product_id, quantity, supplier_id, supplier_name,
           purchase_price, received_date, invoice_number, remarks, created_by, created_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id`,
        [
          productId,
          quantity,
          supplierId,
          supplierName,
          purchasePrice,
          receivedDate,
          invoiceNumber,
          remarks,
          req.user.id,
          ts,
        ]
      );

      const newAvailable = product.available_quantity + quantity;

      await execute(
        'UPDATE products SET available_quantity = $1, purchase_price = $2, updated_at = $3 WHERE id = $4',
        [newAvailable, purchasePrice, ts, productId]
      );

      const inv = await queryOne('SELECT * FROM inventory WHERE product_id = $1 FOR UPDATE', [
        productId,
      ]);
      const minLevel = inv ? inv.minimum_stock_level : product.minimum_stock_level;
      const newStatus = computeStockStatus(newAvailable, minLevel);

      if (inv) {
        await execute(
          `UPDATE inventory
           SET
             total_stock = total_stock + $1,
             stock_inward = stock_inward + $1,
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
           ) VALUES ($1, $2, $3, 0, $4, $5, $6, $7)`,
          [productId, newAvailable, quantity, newAvailable, minLevel, newStatus, ts]
        );
      }

      await createNotification({
        type: 'stock_inward',
        title: 'New Stock Inward',
        message: `Received ${quantity} unit(s) of ${product.name} (${product.sku}) from ${supplierName} [Invoice: ${invoiceNumber}].`,
        product_id: productId,
      });

      return queryOne(
        `SELECT si.*, p.name AS product_name, p.sku, u.name AS created_by_name
         FROM stock_inward si
         JOIN products p ON p.id = si.product_id
         LEFT JOIN users u ON u.id = si.created_by
         WHERE si.id = $1`,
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
