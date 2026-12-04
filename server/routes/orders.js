import express from 'express';
import {
  db,
  computeStockStatus,
  createNotification,
  logActivity,
  withTransaction,
} from '../db.js';
import { requireAdmin, requireAuth, requirePermission } from '../middleware/auth.js';

const router = express.Router();

function enrichOrder(row) {
  if (!row) return null;
  const comparisons = db
    .prepare(`
      SELECT pc.*, u.name AS submitted_by_name, rev.name AS reviewed_by_name
      FROM price_comparisons pc
      LEFT JOIN users u ON u.id = pc.submitted_by
      LEFT JOIN users rev ON rev.id = pc.reviewed_by
      WHERE pc.order_id = ?
      ORDER BY pc.id DESC
    `)
    .all(row.id)
    .map((pc) => ({
      ...pc,
      options: JSON.parse(pc.options_json || '[]'),
    }));

  return {
    ...row,
    comparisons,
    latest_comparison: comparisons[0] || null,
  };
}

function ensureCanProcessOrder(req, order) {
  if (req.user.role === 'Admin') return true;
  if (order.allocated_to_user_id && order.allocated_to_user_id !== req.user.id) {
    return false;
  }
  return true;
}

router.get('/', requireAuth, (req, res) => {
  const status = String(req.query.status || '').trim();
  const search = String(req.query.search || '').trim();
  const allocatedFilter = String(req.query.allocated || '').trim();

  const conditions = [];
  const params = [];

  if (req.user.role === 'Manager') {
    conditions.push('(o.allocated_to_user_id IS NULL OR o.allocated_to_user_id = ?)');
    params.push(req.user.id);
  } else if (req.user.role !== 'Admin') {
    return res.status(403).json({ error: 'Access denied for product orders.' });
  }

  if (allocatedFilter === 'me') {
    conditions.push('o.allocated_to_user_id = ?');
    params.push(req.user.id);
  } else if (allocatedFilter === 'unallocated') {
    conditions.push('o.allocated_to_user_id IS NULL');
  }

  if (status) {
    conditions.push('o.status = ?');
    params.push(status);
  }
  if (search) {
    conditions.push(
      '(o.order_number LIKE ? OR p.name LIKE ? OR p.sku LIKE ? OR boss.name LIKE ?)'
    );
    params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const rows = db
    .prepare(`
      SELECT
        o.*,
        p.name AS product_name,
        p.sku,
        p.available_quantity AS current_available_quantity,
        p.minimum_stock_level,
        p.purchase_price,
        p.selling_price,
        c.name AS category_name,
        boss.name AS boss_name,
        boss.username AS boss_username,
        mgr.name AS allocated_to_name,
        mgr.username AS allocated_to_username,
        ver.name AS verified_by_name,
        disp.name AS dispatched_by_name
      FROM orders o
      JOIN products p ON p.id = o.product_id
      JOIN categories c ON c.id = p.category_id
      JOIN users boss ON boss.id = o.boss_id
      LEFT JOIN users mgr ON mgr.id = o.allocated_to_user_id
      LEFT JOIN users ver ON ver.id = o.verified_by
      LEFT JOIN users disp ON disp.id = o.dispatched_by
      ${whereClause}
      ORDER BY o.id DESC
    `)
    .all(...params)
    .map(enrichOrder);

  res.json(rows);
});

router.get('/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const row = db
    .prepare(`
      SELECT
        o.*,
        p.name AS product_name,
        p.sku,
        p.available_quantity AS current_available_quantity,
        p.minimum_stock_level,
        p.purchase_price,
        p.selling_price,
        c.name AS category_name,
        boss.name AS boss_name,
        boss.username AS boss_username,
        mgr.name AS allocated_to_name,
        mgr.username AS allocated_to_username
      FROM orders o
      JOIN products p ON p.id = o.product_id
      JOIN categories c ON c.id = p.category_id
      JOIN users boss ON boss.id = o.boss_id
      LEFT JOIN users mgr ON mgr.id = o.allocated_to_user_id
      WHERE o.id = ?
    `)
    .get(id);

  if (!row) return res.status(404).json({ error: 'Order not found.' });
  if (req.user.role === 'Staff') {
    return res.status(403).json({ error: 'Access denied.' });
  }
  res.json(enrichOrder(row));
});

// Admin places a product order
router.post('/', requireAuth, requirePermission('can_place_orders'), (req, res) => {
  const productId = Number(req.body?.product_id);
  const requestedQuantity = Number(req.body?.requested_quantity);
  const notes = String(req.body?.notes || '').trim();

  // Admin can place an order for themselves or on behalf of another Admin account & optionally allocate to Manager
  const bossId =
    req.user.role === 'Admin' && req.body?.boss_id
      ? Number(req.body.boss_id)
      : req.user.id;
  const allocatedToUserId =
    req.user.role === 'Admin' && req.body?.allocated_to_user_id
      ? Number(req.body.allocated_to_user_id)
      : null;

  if (!productId) {
    return res.status(400).json({ error: 'Please select a product.' });
  }
  if (!Number.isInteger(requestedQuantity) || requestedQuantity <= 0) {
    return res.status(400).json({ error: 'Requested quantity must be a positive whole number.' });
  }

  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
  if (!product) {
    return res.status(404).json({ error: 'Selected product not found.' });
  }

  const bossUser = db.prepare('SELECT id, name, username FROM users WHERE id = ?').get(bossId);
  if (!bossUser) {
    return res.status(404).json({ error: 'Ordering user account not found.' });
  }

  const created = withTransaction(() => {
    const seq = db.prepare('SELECT COALESCE(MAX(id), 0) + 1 AS next_id FROM orders').get().next_id;
    const orderNumber = `ORD-${new Date().getFullYear()}-${String(seq).padStart(4, '0')}`;
    const availableAtOrder = product.available_quantity;
    const shortage = Math.max(0, requestedQuantity - availableAtOrder);

    const info = db
      .prepare(`
        INSERT INTO orders (
          order_number, boss_id, product_id, requested_quantity,
          available_at_order, shortage_quantity,
          allocated_to_user_id, allocated_by_user_id, allocated_at,
          status, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending Verification', ?)
      `)
      .run(
        orderNumber,
        bossId,
        productId,
        requestedQuantity,
        availableAtOrder,
        shortage,
        allocatedToUserId,
        allocatedToUserId ? req.user.id : null,
        allocatedToUserId ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null,
        notes
      );

    const orderId = Number(info.lastInsertRowid);

    // Notify Admins & Managers (or specifically allocated manager)
    if (allocatedToUserId) {
      createNotification({
        type: 'order_allocated',
        title: 'New Order Allocated to You',
        message: `${orderNumber}: ${bossUser.name} requested ${requestedQuantity} unit(s) of ${product.name}.`,
        product_id: productId,
        user_id: allocatedToUserId,
        order_id: orderId,
      });
    } else {
      const handlers = db
        .prepare(`SELECT id FROM users WHERE status = 'Active' AND role IN ('Admin', 'Manager')`)
        .all();
      for (const h of handlers) {
        createNotification({
          type: 'order_created',
          title: 'New Product Order Placed',
          message: `${orderNumber}: ${bossUser.name} requested ${requestedQuantity} unit(s) of ${product.name} (${product.sku}).`,
          product_id: productId,
          user_id: h.id,
          order_id: orderId,
        });
      }
    }

    logActivity({
      user: req.user,
      action: 'Placed Product Order',
      entity_type: 'order',
      entity_id: orderId,
      details: `${orderNumber}: Ordered ${requestedQuantity} unit(s) of ${product.name}`,
    });

    return db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  });

  res.status(201).json(created);
});

// Admin allocates/reassigns an order to a specific user account (Manager or Admin)
router.patch('/:id/allocate', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const allocatedToUserId = req.body?.allocated_to_user_id
    ? Number(req.body.allocated_to_user_id)
    : null;

  const order = db
    .prepare(`
      SELECT o.*, p.name AS product_name
      FROM orders o JOIN products p ON p.id = o.product_id
      WHERE o.id = ?
    `)
    .get(id);

  if (!order) return res.status(404).json({ error: 'Order not found.' });

  let assignee = null;
  if (allocatedToUserId) {
    assignee = db
      .prepare("SELECT id, name, username, role FROM users WHERE id = ? AND status = 'Active'")
      .get(allocatedToUserId);
    if (!assignee) {
      return res.status(404).json({ error: 'Target account not found or inactive.' });
    }
  }

  db.prepare(`
    UPDATE orders SET
      allocated_to_user_id = ?,
      allocated_by_user_id = ?,
      allocated_at = CASE WHEN ? IS NOT NULL THEN datetime('now', 'localtime') ELSE NULL END,
      updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(allocatedToUserId, allocatedToUserId ? req.user.id : null, allocatedToUserId, id);

  if (assignee) {
    createNotification({
      type: 'order_allocated',
      title: 'Order Allocated to You',
      message: `Admin assigned ${order.order_number} (${order.requested_quantity} × ${order.product_name}) to your account.`,
      product_id: order.product_id,
      user_id: assignee.id,
      order_id: id,
    });
    createNotification({
      type: 'order_allocated',
      title: 'Order Assigned to Manager',
      message: `Your order ${order.order_number} has been allocated to ${assignee.name}.`,
      product_id: order.product_id,
      user_id: order.boss_id,
      order_id: id,
    });
  }

  logActivity({
    user: req.user,
    action: 'Allocated Order',
    entity_type: 'order',
    entity_id: id,
    details: assignee
      ? `Allocated ${order.order_number} to ${assignee.name} (@${assignee.username})`
      : `Unassigned ${order.order_number}`,
  });

  res.json({ message: 'Order allocation updated.' });
});

// Manager verifies warehouse stock against requested quantity
router.post('/:id/verify', requireAuth, requirePermission('can_verify_orders'), (req, res) => {
  const id = Number(req.params.id);

  try {
    const result = withTransaction(() => {
      const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
      if (!order) {
        const err = new Error('Order not found.');
        err.status = 404;
        throw err;
      }
      if (!ensureCanProcessOrder(req, order)) {
        const err = new Error('This order is allocated to another Manager account.');
        err.status = 403;
        throw err;
      }
      if (order.status === 'Dispatched' || order.status === 'Cancelled') {
        const err = new Error(`Order is already ${order.status}.`);
        err.status = 400;
        throw err;
      }

      const product = db.prepare('SELECT * FROM products WHERE id = ?').get(order.product_id);
      const shortage = Math.max(0, order.requested_quantity - product.available_quantity);
      const nextStatus =
        shortage === 0
          ? 'Stock Sufficient - Ready for Dispatch'
          : 'Shortage Detected - Comparing Prices';

      db.prepare(`
        UPDATE orders SET
          shortage_quantity = ?,
          status = ?,
          verified_by = ?,
          verified_at = datetime('now', 'localtime'),
          updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(shortage, nextStatus, req.user.id, id);

      createNotification({
        type: 'order_created',
        title: shortage === 0 ? 'Stock Verified - Ready to Dispatch' : 'Stock Shortage Detected',
        message:
          shortage === 0
            ? `${order.order_number}: Sufficient stock (${product.available_quantity} available) verified by ${req.user.name}. Ready for dispatch.`
            : `${order.order_number}: Stock shortage of ${shortage} unit(s) for ${product.name}. Manager is comparing vendor & e-commerce prices.`,
        product_id: order.product_id,
        user_id: order.boss_id,
        order_id: id,
      });

      logActivity({
        user: req.user,
        action: 'Verified Order Stock',
        entity_type: 'order',
        entity_id: id,
        details: `${order.order_number}: Available ${product.available_quantity}, Requested ${order.requested_quantity}, Shortage ${shortage}`,
      });

      return db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    });

    res.json(result);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  }
});

// Manager submits price comparison report to Admin
router.post('/:id/comparison', requireAuth, requirePermission('can_compare_prices'), (req, res) => {
  const id = Number(req.params.id);
  const options = Array.isArray(req.body?.options) ? req.body.options : [];
  const recommendedIndex = Number(req.body?.recommended_option_index ?? 0);
  const managerNotes = String(req.body?.manager_notes || '').trim();

  if (options.length === 0) {
    return res.status(400).json({ error: 'Please include at least one vendor or e-commerce option to compare.' });
  }
  if (recommendedIndex < 0 || recommendedIndex >= options.length) {
    return res.status(400).json({ error: 'Invalid recommended option selected.' });
  }

  try {
    const report = withTransaction(() => {
      const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
      if (!order) {
        const err = new Error('Order not found.');
        err.status = 404;
        throw err;
      }
      if (!ensureCanProcessOrder(req, order)) {
        const err = new Error('This order is allocated to another Manager account.');
        err.status = 403;
        throw err;
      }
      if (
        !['Shortage Detected - Comparing Prices', 'Purchase Rejected', 'Pending Verification'].includes(
          order.status
        )
      ) {
        const err = new Error(`Cannot submit comparison report while order status is "${order.status}".`);
        err.status = 400;
        throw err;
      }

      const product = db.prepare('SELECT * FROM products WHERE id = ?').get(order.product_id);
      const shortage = Math.max(1, order.requested_quantity - product.available_quantity);

      const normalizedOptions = options.map((opt) => {
        const unitPrice = Math.max(0, Number(opt.unit_price) || 0);
        const deliveryCharge = Math.max(0, Number(opt.delivery_charge) || 0);
        const totalPrice = Number((unitPrice * shortage + deliveryCharge).toFixed(2));
        return {
          source_type: opt.source_type === 'ecommerce' ? 'ecommerce' : 'vendor',
          vendor_name: String(opt.vendor_name || 'Vendor').trim(),
          supplier_id: opt.supplier_id ? Number(opt.supplier_id) : null,
          product_name: String(opt.product_name || product.name).trim(),
          available_quantity:
            opt.available_quantity !== undefined && opt.available_quantity !== ''
              ? Number(opt.available_quantity)
              : shortage,
          unit_price: unitPrice,
          delivery_charge: deliveryCharge,
          total_price: totalPrice,
          delivery_time: String(opt.delivery_time || 'Standard delivery').trim(),
          link: String(opt.link || '').trim(),
          notes: String(opt.notes || '').trim(),
        };
      });

      const rec = normalizedOptions[recommendedIndex];
      const seq = db
        .prepare('SELECT COALESCE(MAX(id), 0) + 1 AS next_id FROM price_comparisons')
        .get().next_id;
      const reportNumber = `PCR-${new Date().getFullYear()}-${String(seq).padStart(4, '0')}`;

      const info = db
        .prepare(`
          INSERT INTO price_comparisons (
            report_number, order_id, product_id, shortage_quantity, submitted_by,
            recommended_option_index, recommended_source_type, recommended_vendor_name,
            recommended_supplier_id, recommended_unit_price, recommended_delivery_charge,
            recommended_total_price, recommended_delivery_time, recommended_link,
            manager_notes, options_json, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending Admin Approval')
        `)
        .run(
          reportNumber,
          id,
          order.product_id,
          shortage,
          req.user.id,
          recommendedIndex,
          rec.source_type,
          rec.vendor_name,
          rec.supplier_id,
          rec.unit_price,
          rec.delivery_charge,
          rec.total_price,
          rec.delivery_time,
          rec.link,
          managerNotes,
          JSON.stringify(normalizedOptions)
        );

      db.prepare(`
        UPDATE orders SET
          shortage_quantity = ?,
          status = 'Pending Admin Approval',
          updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(shortage, id);

      const admins = db
        .prepare("SELECT id FROM users WHERE status = 'Active' AND role = 'Admin'")
        .all();
      for (const adm of admins) {
        createNotification({
          type: 'approval_request',
          title: 'Purchase Approval Required',
          message: `${reportNumber} for ${order.order_number}: ${req.user.name} recommends ${rec.vendor_name} (${rec.source_type}) at total ${rec.total_price}.`,
          product_id: order.product_id,
          user_id: adm.id,
          order_id: id,
        });
      }

      createNotification({
        type: 'approval_request',
        title: 'Price Comparison Sent to Admin',
        message: `${order.order_number}: Price comparison report ${reportNumber} submitted for Admin approval.`,
        product_id: order.product_id,
        user_id: order.boss_id,
        order_id: id,
      });

      logActivity({
        user: req.user,
        action: 'Submitted Price Comparison Report',
        entity_type: 'price_comparison',
        entity_id: Number(info.lastInsertRowid),
        details: `${reportNumber} for ${order.order_number}: Recommended ${rec.vendor_name} (${rec.total_price})`,
      });

      return db.prepare('SELECT * FROM price_comparisons WHERE id = ?').get(info.lastInsertRowid);
    });

    res.status(201).json(report);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  }
});

// Manager receives purchased stock after Admin approval
router.post('/:id/receive-stock', requireAuth, requirePermission('can_manage_inward'), (req, res) => {
  const id = Number(req.params.id);
  const quantity = Number(req.body?.quantity);
  const unitPrice = Number(req.body?.unit_price);
  const invoiceNumber = String(req.body?.invoice_number || '').trim();
  const receivedDate = String(req.body?.received_date || new Date().toISOString().slice(0, 10)).trim();
  const supplierName = String(req.body?.supplier_name || '').trim();
  const supplierId = req.body?.supplier_id ? Number(req.body.supplier_id) : null;
  const remarks = String(req.body?.remarks || '').trim();

  if (!Number.isInteger(quantity) || quantity <= 0) {
    return res.status(400).json({ error: 'Received quantity must be a positive whole number.' });
  }
  if (Number.isNaN(unitPrice) || unitPrice < 0) {
    return res.status(400).json({ error: 'Unit price must be valid and non-negative.' });
  }
  if (!invoiceNumber) {
    return res.status(400).json({ error: 'Invoice number is required.' });
  }

  const dupInv = db.prepare('SELECT id FROM stock_inward WHERE invoice_number = ?').get(invoiceNumber);
  if (dupInv) {
    return res.status(409).json({
      error: `Duplicate transaction prevented: Invoice "${invoiceNumber}" already exists.`,
    });
  }

  try {
    const result = withTransaction(() => {
      const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
      if (!order) {
        const err = new Error('Order not found.');
        err.status = 404;
        throw err;
      }
      if (!ensureCanProcessOrder(req, order)) {
        const err = new Error('This order is allocated to another Manager account.');
        err.status = 403;
        throw err;
      }
      if (order.status !== 'Approved for Purchase') {
        const err = new Error(
          'Admin approval is required before purchasing and receiving stock for this order.'
        );
        err.status = 400;
        throw err;
      }

      const approvedComp = db
        .prepare(`
          SELECT * FROM price_comparisons
          WHERE order_id = ? AND status = 'Approved'
          ORDER BY id DESC LIMIT 1
        `)
        .get(id);

      if (!approvedComp) {
        const err = new Error('No approved price comparison found for this order.');
        err.status = 400;
        throw err;
      }

      const finalSupplierName = supplierName || approvedComp.recommended_vendor_name;
      const finalSupplierId = supplierId || approvedComp.recommended_supplier_id || null;
      const product = db.prepare('SELECT * FROM products WHERE id = ?').get(order.product_id);

      const inwardInfo = db
        .prepare(`
          INSERT INTO stock_inward (
            product_id, quantity, supplier_id, supplier_name,
            purchase_price, received_date, invoice_number, remarks, created_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          order.product_id,
          quantity,
          finalSupplierId,
          finalSupplierName,
          unitPrice,
          receivedDate,
          invoiceNumber,
          remarks || `Procured for ${order.order_number} (${approvedComp.report_number})`,
          req.user.id
        );

      const inwardId = Number(inwardInfo.lastInsertRowid);
      const newAvailable = product.available_quantity + quantity;

      db.prepare(`
        UPDATE products SET available_quantity = ?, purchase_price = ?, updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(newAvailable, unitPrice, order.product_id);

      const inv = db.prepare('SELECT * FROM inventory WHERE product_id = ?').get(order.product_id);
      const minLevel = inv ? inv.minimum_stock_level : product.minimum_stock_level;
      const stockStatus = computeStockStatus(newAvailable, minLevel);

      if (inv) {
        db.prepare(`
          UPDATE inventory SET
            total_stock = total_stock + ?,
            stock_inward = stock_inward + ?,
            available_quantity = ?,
            stock_status = ?,
            updated_at = datetime('now', 'localtime')
          WHERE product_id = ?
        `).run(quantity, quantity, newAvailable, stockStatus, order.product_id);
      } else {
        db.prepare(`
          INSERT INTO inventory (
            product_id, total_stock, stock_inward, stock_outward,
            available_quantity, minimum_stock_level, stock_status
          ) VALUES (?, ?, ?, 0, ?, ?, ?)
        `).run(order.product_id, newAvailable, quantity, newAvailable, minLevel, stockStatus);
      }

      db.prepare(`UPDATE price_comparisons SET purchased_inward_id = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`).run(
        inwardId,
        approvedComp.id
      );

      const remainingShortage = Math.max(0, order.requested_quantity - newAvailable);
      const nextOrderStatus =
        remainingShortage === 0 ? 'Stock Received - Ready for Dispatch' : 'Approved for Purchase';

      db.prepare(`
        UPDATE orders SET
          shortage_quantity = ?,
          status = ?,
          updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(remainingShortage, nextOrderStatus, id);

      createNotification({
        type: 'stock_inward',
        title: 'Procured Stock Received',
        message: `${order.order_number}: Received ${quantity} unit(s) of ${product.name} from ${finalSupplierName} [Invoice: ${invoiceNumber}].`,
        product_id: order.product_id,
        user_id: order.boss_id,
        order_id: id,
      });

      logActivity({
        user: req.user,
        action: 'Received Procured Stock',
        entity_type: 'order',
        entity_id: id,
        details: `${order.order_number}: Received ${quantity} unit(s) from ${finalSupplierName} (${invoiceNumber})`,
      });

      return db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    });

    res.json(result);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  }
});

// Manager dispatches the exact requested quantity to the Boss
router.post('/:id/dispatch', requireAuth, requirePermission('can_dispatch_orders'), (req, res) => {
  const id = Number(req.params.id);
  const referenceNumber = String(req.body?.reference_number || '').trim();
  const dispatchDate = String(req.body?.dispatch_date || new Date().toISOString().slice(0, 10)).trim();
  const remarks = String(req.body?.remarks || '').trim();

  if (!referenceNumber) {
    return res.status(400).json({ error: 'Dispatch reference number is required.' });
  }

  const dupRef = db
    .prepare('SELECT id FROM stock_outward WHERE reference_number = ?')
    .get(referenceNumber);
  if (dupRef) {
    return res.status(409).json({
      error: `Duplicate transaction prevented: Reference "${referenceNumber}" already exists.`,
    });
  }

  try {
    const result = withTransaction(() => {
      const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
      if (!order) {
        const err = new Error('Order not found.');
        err.status = 404;
        throw err;
      }
      if (!ensureCanProcessOrder(req, order)) {
        const err = new Error('This order is allocated to another Manager account.');
        err.status = 403;
        throw err;
      }
      if (
        !['Stock Sufficient - Ready for Dispatch', 'Stock Received - Ready for Dispatch'].includes(
          order.status
        )
      ) {
        const err = new Error(
          `Order cannot be dispatched in current status "${order.status}". Verify stock or complete procurement first.`
        );
        err.status = 400;
        throw err;
      }

      const product = db.prepare('SELECT * FROM products WHERE id = ?').get(order.product_id);
      if (product.available_quantity < order.requested_quantity) {
        const err = new Error(
          `Cannot dispatch: Available stock (${product.available_quantity}) is less than exact requested quantity (${order.requested_quantity}).`
        );
        err.status = 400;
        throw err;
      }

      const boss = db.prepare('SELECT id, name, username FROM users WHERE id = ?').get(order.boss_id);
      const recipientLabel = boss ? `${boss.name} (@${boss.username})` : `User #${order.boss_id}`;
      const qty = order.requested_quantity;

      const outwardInfo = db
        .prepare(`
          INSERT INTO stock_outward (
            product_id, quantity, customer_id, customer_name,
            dispatch_date, reference_number, remarks, created_by
          ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?)
        `)
        .run(
          order.product_id,
          qty,
          recipientLabel,
          dispatchDate,
          referenceNumber,
          remarks || `Dispatched for ${order.order_number}`,
          req.user.id
        );

      const outwardId = Number(outwardInfo.lastInsertRowid);
      const newAvailable = product.available_quantity - qty;

      db.prepare(`
        UPDATE products SET available_quantity = ?, updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(newAvailable, order.product_id);

      const inv = db.prepare('SELECT * FROM inventory WHERE product_id = ?').get(order.product_id);
      const minLevel = inv ? inv.minimum_stock_level : product.minimum_stock_level;
      const stockStatus = computeStockStatus(newAvailable, minLevel);

      if (inv) {
        db.prepare(`
          UPDATE inventory SET
            stock_outward = stock_outward + ?,
            available_quantity = ?,
            stock_status = ?,
            updated_at = datetime('now', 'localtime')
          WHERE product_id = ?
        `).run(qty, newAvailable, stockStatus, order.product_id);
      }

      db.prepare(`
        UPDATE orders SET
          status = 'Dispatched',
          shortage_quantity = 0,
          dispatched_by = ?,
          dispatched_to_name = ?,
          stock_outward_id = ?,
          dispatched_at = datetime('now', 'localtime'),
          updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(req.user.id, recipientLabel, outwardId, id);

      createNotification({
        type: 'order_dispatched',
        title: 'Order Dispatched',
        message: `${order.order_number}: Exact quantity of ${qty} unit(s) of ${product.name} dispatched to ${recipientLabel} [Ref: ${referenceNumber}].`,
        product_id: order.product_id,
        user_id: order.boss_id,
        order_id: id,
      });

      if (stockStatus === 'Out of Stock') {
        createNotification({
          type: 'out_of_stock',
          title: 'Out of Stock Alert',
          message: `${product.name} (${product.sku}) is now out of stock (0 remaining).`,
          product_id: order.product_id,
        });
      } else if (stockStatus === 'Low Stock') {
        createNotification({
          type: 'low_stock',
          title: 'Low Stock Alert',
          message: `${product.name} (${product.sku}) dropped to ${newAvailable} unit(s) (min level: ${minLevel}).`,
          product_id: order.product_id,
        });
      }

      logActivity({
        user: req.user,
        action: 'Dispatched Order',
        entity_type: 'order',
        entity_id: id,
        details: `${order.order_number}: Dispatched ${qty} unit(s) of ${product.name} to ${recipientLabel} (${referenceNumber})`,
      });

      return db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    });

    res.json(result);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  }
});

export default router;
