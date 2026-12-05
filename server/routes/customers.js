import express from 'express';
import { execute, nowStr, queryAll, queryOne } from '../db.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';

const router = express.Router();

router.get('/', requireAuth, async (req, res) => {
  const search = String(req.query.search || '').trim();
  const rows = await queryAll(
    `SELECT * FROM customers
     WHERE ($1 = '' OR customer_name ILIKE $2 OR phone ILIKE $2 OR email ILIKE $2 OR address ILIKE $2)
     ORDER BY id DESC`,
    [search, `%${search}%`]
  );
  res.json(rows);
});

router.post('/', requireAuth, requireAdmin, async (req, res) => {
  const customerName = String(req.body?.customer_name || '').trim();
  const phone = String(req.body?.phone || '').trim();
  const email = String(req.body?.email || '').trim();
  const address = String(req.body?.address || '').trim();

  if (!customerName || !phone) {
    return res.status(400).json({ error: 'Customer name and phone number are required.' });
  }

  const ts = nowStr();
  const info = await execute(
    `INSERT INTO customers (customer_name, phone, email, address, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $5)
     RETURNING id`,
    [customerName, phone, email, address, ts]
  );

  const created = await queryOne('SELECT * FROM customers WHERE id = $1', [info.lastInsertRowid]);
  res.status(201).json(created);
});

router.put('/:id', requireAuth, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const existing = await queryOne('SELECT id FROM customers WHERE id = $1', [id]);
  if (!existing) {
    return res.status(404).json({ error: 'Customer not found.' });
  }

  const customerName = String(req.body?.customer_name || '').trim();
  const phone = String(req.body?.phone || '').trim();
  const email = String(req.body?.email || '').trim();
  const address = String(req.body?.address || '').trim();

  if (!customerName || !phone) {
    return res.status(400).json({ error: 'Customer name and phone number are required.' });
  }

  await execute(
    `UPDATE customers SET
       customer_name = $1, phone = $2, email = $3, address = $4, updated_at = $5
     WHERE id = $6`,
    [customerName, phone, email, address, nowStr(), id]
  );

  const updated = await queryOne('SELECT * FROM customers WHERE id = $1', [id]);
  res.json(updated);
});

router.delete('/:id', requireAuth, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const existing = await queryOne('SELECT id FROM customers WHERE id = $1', [id]);
  if (!existing) {
    return res.status(404).json({ error: 'Customer not found.' });
  }
  await execute('DELETE FROM customers WHERE id = $1', [id]);
  res.json({ message: 'Customer deleted successfully.' });
});

export default router;
