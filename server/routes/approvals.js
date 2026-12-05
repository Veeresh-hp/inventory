import express from 'express';
import { createNotification, execute, logActivity, nowStr, queryAll, queryOne, withTransaction } from '../db.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';

const router = express.Router();

router.get('/', requireAuth, async (req, res) => {
  const status = String(req.query.status || '').trim();

  if (req.user.role !== 'Admin' && req.user.role !== 'Manager') {
    return res.status(403).json({ error: 'Access denied.' });
  }

  const conditions = [];
  const params = [];

  if (req.user.role === 'Manager') {
    params.push(req.user.id);
    conditions.push(`pc.submitted_by = $${params.length}`);
  }
  if (status) {
    params.push(status);
    conditions.push(`pc.status = $${params.length}`);
  }
  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const rows = (
    await queryAll(
      `SELECT
         pc.*,
         o.order_number,
         o.requested_quantity,
         o.status AS order_status,
         o.boss_id,
         boss.name AS boss_name,
         p.name AS product_name,
         p.sku,
         p.available_quantity AS current_available_quantity,
         p.purchase_price AS current_purchase_price,
         sub.name AS submitted_by_name,
         rev.name AS reviewed_by_name
       FROM price_comparisons pc
       JOIN orders o ON o.id = pc.order_id
       JOIN users boss ON boss.id = o.boss_id
       JOIN products p ON p.id = pc.product_id
       JOIN users sub ON sub.id = pc.submitted_by
       LEFT JOIN users rev ON rev.id = pc.reviewed_by
       ${whereClause}
       ORDER BY pc.id DESC`,
      params
    )
  ).map((r) => ({
    ...r,
    options: JSON.parse(r.options_json || '[]'),
  }));

  res.json(rows);
});

router.post('/:id/decision', requireAuth, requirePermission('can_approve_purchases'), async (req, res) => {
  const id = Number(req.params.id);
  const decision =
    req.body?.decision === 'Approved'
      ? 'Approved'
      : req.body?.decision === 'Rejected'
      ? 'Rejected'
      : null;
  const adminRemarks = String(req.body?.admin_remarks || '').trim();

  if (!decision) {
    return res.status(400).json({ error: 'Decision must be Approved or Rejected.' });
  }

  try {
    const updated = await withTransaction(async () => {
      const comp = await queryOne('SELECT * FROM price_comparisons WHERE id = $1 FOR UPDATE', [id]);
      if (!comp) {
        const err = new Error('Price comparison report not found.');
        err.status = 404;
        throw err;
      }
      if (comp.status !== 'Pending Admin Approval') {
        const err = new Error(`This report has already been ${comp.status}.`);
        err.status = 400;
        throw err;
      }

      const order = await queryOne('SELECT * FROM orders WHERE id = $1', [comp.order_id]);
      const product = await queryOne('SELECT name FROM products WHERE id = $1', [comp.product_id]);
      const ts = nowStr();

      await execute(
        `UPDATE price_comparisons SET
           status = $1,
           reviewed_by = $2,
           reviewed_at = $3,
           admin_remarks = $4,
           updated_at = $3
         WHERE id = $5`,
        [decision, req.user.id, ts, adminRemarks, id]
      );

      const nextOrderStatus =
        decision === 'Approved' ? 'Approved for Purchase' : 'Purchase Rejected';

      await execute('UPDATE orders SET status = $1, updated_at = $2 WHERE id = $3', [
        nextOrderStatus,
        ts,
        comp.order_id,
      ]);

      await createNotification({
        type: 'approval_decision',
        title: `Purchase ${decision}`,
        message: `${comp.report_number} (${order.order_number}) for ${product.name} from ${comp.recommended_vendor_name} was ${decision.toLowerCase()} by ${req.user.name}.${adminRemarks ? ` Remarks: ${adminRemarks}` : ''}`,
        product_id: comp.product_id,
        user_id: comp.submitted_by,
        order_id: comp.order_id,
      });

      await createNotification({
        type: 'approval_decision',
        title: `Order Purchase ${decision}`,
        message: `${order.order_number}: Proposed procurement of ${comp.shortage_quantity} unit(s) of ${product.name} was ${decision.toLowerCase()} by Admin.`,
        product_id: comp.product_id,
        user_id: order.boss_id,
        order_id: comp.order_id,
      });

      await logActivity({
        user: req.user,
        action: `${decision} Purchase Report`,
        entity_type: 'price_comparison',
        entity_id: id,
        details: `${comp.report_number} (${order.order_number}): ${decision} ${comp.recommended_vendor_name}`,
      });

      return queryOne('SELECT * FROM price_comparisons WHERE id = $1', [id]);
    });

    res.json(updated);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  }
});

export default router;
