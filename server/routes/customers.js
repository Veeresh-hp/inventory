import express from 'express';
import { db } from '../db.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';

const router = express.Router();

router.get('/', requireAuth, (req, res) => {
  const search = String(req.query.search || '').trim();
  const rows = db
    .prepare(`
      SELECT * FROM customers
      WHERE (? = '' OR customer_name LIKE ? OR phone LIKE ? OR email LIKE ? OR address LIKE ?)
      ORDER BY id DESC
    `)
    .all(search, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  res.json(rows);
});

router.post('/', requireAuth, requireAdmin, (req, res) => {
  const customerName = String(req.body?.customer_name || '').trim();
  const phone = String(req.body?.phone || '').trim();
  const email = String(req.body?.email || '').trim();
  const address = String(req.body?.address || '').trim();

  if (!customerName || !phone) {
    return res.status(400).json({ error: 'Customer name and phone number are required.' });
  }

  const info = db
    .prepare(`
      INSERT INTO customers (customer_name, phone, email, address)
      VALUES (?, ?, ?, ?)
    `)
    .run(customerName, phone, email, address);

  const created = db.prepare('SELECT * FROM customers WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(created);
});

router.put('/:id', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id FROM customers WHERE id = ?').get(id);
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

  db.prepare(`
    UPDATE customers SET
      customer_name = ?, phone = ?, email = ?, address = ?,
      updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(customerName, phone, email, address, id);

  const updated = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  res.json(updated);
});

router.delete('/:id', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id FROM customers WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Customer not found.' });
  }
  db.prepare('DELETE FROM customers WHERE id = ?').run(id);
  res.json({ message: 'Customer deleted successfully.' });
});

export default router;
