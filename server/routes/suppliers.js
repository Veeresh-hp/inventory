import express from 'express';
import { db } from '../db.js';
import { requirePermission, requireAuth } from '../middleware/auth.js';

const router = express.Router();

router.get('/', requireAuth, (req, res) => {
  const search = String(req.query.search || '').trim();
  const rows = db
    .prepare(`
      SELECT * FROM suppliers
      WHERE (? = '' OR supplier_name LIKE ? OR company_name LIKE ? OR phone LIKE ? OR email LIKE ?)
      ORDER BY id DESC
    `)
    .all(search, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  res.json(rows);
});

router.post('/', requireAuth, requirePermission('can_manage_suppliers'), (req, res) => {
  const supplierName = String(req.body?.supplier_name || '').trim();
  const companyName = String(req.body?.company_name || '').trim();
  const phone = String(req.body?.phone || '').trim();
  const email = String(req.body?.email || '').trim();
  const address = String(req.body?.address || '').trim();

  if (!supplierName || !phone) {
    return res.status(400).json({ error: 'Supplier name and phone number are required.' });
  }

  const info = db
    .prepare(`
      INSERT INTO suppliers (supplier_name, company_name, phone, email, address)
      VALUES (?, ?, ?, ?, ?)
    `)
    .run(supplierName, companyName, phone, email, address);

  const created = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(created);
});

router.put('/:id', requireAuth, requirePermission('can_manage_suppliers'), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id FROM suppliers WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Supplier not found.' });
  }

  const supplierName = String(req.body?.supplier_name || '').trim();
  const companyName = String(req.body?.company_name || '').trim();
  const phone = String(req.body?.phone || '').trim();
  const email = String(req.body?.email || '').trim();
  const address = String(req.body?.address || '').trim();

  if (!supplierName || !phone) {
    return res.status(400).json({ error: 'Supplier name and phone number are required.' });
  }

  db.prepare(`
    UPDATE suppliers SET
      supplier_name = ?, company_name = ?, phone = ?, email = ?, address = ?,
      updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(supplierName, companyName, phone, email, address, id);

  const updated = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id);
  res.json(updated);
});

router.delete('/:id', requireAuth, requirePermission('can_manage_suppliers'), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id FROM suppliers WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Supplier not found.' });
  }
  db.prepare('DELETE FROM suppliers WHERE id = ?').run(id);
  res.json({ message: 'Supplier deleted successfully.' });
});

export default router;
