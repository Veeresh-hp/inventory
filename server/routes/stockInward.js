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
      '(p.name LIKE ? OR p.sku LIKE ? OR si.supplier_name LIKE ? OR si.invoice_number LIKE ?)'
    );
    params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (productId) {
    conditions.push('si.product_id = ?');
    params.push(productId);
  }
  if (fromDate) {
    conditions.push('si.received_date >= ?');
    params.push(fromDate);
  }
  if (toDate) {
    conditions.push('si.received_date <= ?');
    params.push(toDate);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const rows = db
    .prepare(`
      SELECT
        si.*,
        p.name AS product_name,
        p.sku,
        u.name AS created_by_name
      FROM stock_inward si
      JOIN products p ON p.id = si.product_id
      LEFT JOIN users u ON u.id = si.created_by
      ${whereClause}
      ORDER BY si.received_date DESC, si.id DESC
    `)
    .all(...params);

  res.json(rows);
});

router.post('/', requireAuth, (req, res) => {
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
    const sup = db.prepare('SELECT supplier_name, company_name FROM suppliers WHERE id = ?').get(supplierId);
    if (sup) {
      supplierName = sup.company_name ? `${sup.supplier_name} (${sup.company_name})` : sup.supplier_name;
    }
  }
  if (!supplierName) {
    return res.status(400).json({ error: 'Supplier name is required.' });
  }

  const dupInvoice = db
    .prepare('SELECT id FROM stock_inward WHERE invoice_number = ?')
    .get(invoiceNumber);
  if (dupInvoice) {
    return res.status(409).json({
      error: `Duplicate transaction prevented: Invoice number "${invoiceNumber}" has already been recorded.`,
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

      const info = db
        .prepare(`
          INSERT INTO stock_inward (
            product_id, quantity, supplier_id, supplier_name,
            purchase_price, received_date, invoice_number, remarks, created_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          productId,
          quantity,
          supplierId,
          supplierName,
          purchasePrice,
          receivedDate,
          invoiceNumber,
          remarks,
          req.user.id
        );

      const newAvailable = product.available_quantity + quantity;

      db.prepare(`
        UPDATE products
        SET available_quantity = ?, purchase_price = ?, updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(newAvailable, purchasePrice, productId);

      const inv = db.prepare('SELECT * FROM inventory WHERE product_id = ?').get(productId);
      const minLevel = inv ? inv.minimum_stock_level : product.minimum_stock_level;
      const newStatus = computeStockStatus(newAvailable, minLevel);

      if (inv) {
        db.prepare(`
          UPDATE inventory
          SET
            total_stock = total_stock + ?,
            stock_inward = stock_inward + ?,
            available_quantity = ?,
            stock_status = ?,
            updated_at = datetime('now', 'localtime')
          WHERE product_id = ?
        `).run(quantity, quantity, newAvailable, newStatus, productId);
      } else {
        db.prepare(`
          INSERT INTO inventory (
            product_id, total_stock, stock_inward, stock_outward,
            available_quantity, minimum_stock_level, stock_status
          ) VALUES (?, ?, ?, 0, ?, ?, ?)
        `).run(productId, newAvailable, quantity, newAvailable, minLevel, newStatus);
      }

      createNotification({
        type: 'stock_inward',
        title: 'New Stock Inward',
        message: `Received ${quantity} unit(s) of ${product.name} (${product.sku}) from ${supplierName} [Invoice: ${invoiceNumber}].`,
        product_id: productId,
      });

      return db
        .prepare(`
          SELECT si.*, p.name AS product_name, p.sku, u.name AS created_by_name
          FROM stock_inward si
          JOIN products p ON p.id = si.product_id
          LEFT JOIN users u ON u.id = si.created_by
          WHERE si.id = ?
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
