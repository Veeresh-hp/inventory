import express from 'express';
import { execute, nowStr, queryAll, queryOne } from '../db.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';

const router = express.Router();

router.get('/', requireAuth, async (req, res) => {
  const search = String(req.query.search || '').trim();
  const rows = await queryAll(
    `SELECT * FROM suppliers
     WHERE ($1 = '' OR supplier_name ILIKE $2 OR company_name ILIKE $2 OR phone ILIKE $2 OR email ILIKE $2)
     ORDER BY id DESC`,
    [search, `%${search}%`]
  );
  res.json(rows);
});

router.post('/', requireAuth, requirePermission('can_manage_suppliers'), async (req, res) => {
  const supplierName = String(req.body?.supplier_name || '').trim();
  const companyName = String(req.body?.company_name || '').trim();
  const phone = String(req.body?.phone || '').trim();
  const email = String(req.body?.email || '').trim();
  const address = String(req.body?.address || '').trim();

  if (!supplierName || !phone) {
    return res.status(400).json({ error: 'Supplier name and phone number are required.' });
  }

  const ts = nowStr();
  const info = await execute(
    `INSERT INTO suppliers (supplier_name, company_name, phone, email, address, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $6)
     RETURNING id`,
    [supplierName, companyName, phone, email, address, ts]
  );

  const created = await queryOne('SELECT * FROM suppliers WHERE id = $1', [info.lastInsertRowid]);
  res.status(201).json(created);
});

router.put('/:id', requireAuth, requirePermission('can_manage_suppliers'), async (req, res) => {
  const id = Number(req.params.id);
  const existing = await queryOne('SELECT id FROM suppliers WHERE id = $1', [id]);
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

  await execute(
    `UPDATE suppliers SET
       supplier_name = $1, company_name = $2, phone = $3, email = $4, address = $5, updated_at = $6
     WHERE id = $7`,
    [supplierName, companyName, phone, email, address, nowStr(), id]
  );

  const updated = await queryOne('SELECT * FROM suppliers WHERE id = $1', [id]);
  res.json(updated);
});

router.delete('/:id', requireAuth, requirePermission('can_manage_suppliers'), async (req, res) => {
  const id = Number(req.params.id);
  const existing = await queryOne('SELECT id FROM suppliers WHERE id = $1', [id]);
  if (!existing) {
    return res.status(404).json({ error: 'Supplier not found.' });
  }
  await execute('DELETE FROM suppliers WHERE id = $1', [id]);
  res.json({ message: 'Supplier deleted successfully.' });
});

export default router;
