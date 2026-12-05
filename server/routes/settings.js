import express from 'express';
import { execute, nowStr, queryOne } from '../db.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { uploadCompanyLogo } from '../middleware/upload.js';

const router = express.Router();

router.get('/', async (_req, res) => {
  const settings = await queryOne('SELECT * FROM settings WHERE id = 1');
  res.json(settings);
});

router.put('/', requireAuth, requireAdmin, uploadCompanyLogo.single('logo'), async (req, res) => {
  const current = await queryOne('SELECT * FROM settings WHERE id = 1');
  const companyName = String(req.body?.company_name || '').trim();
  const companyAddress = String(req.body?.company_address || '').trim();
  const phone = String(req.body?.phone || '').trim();
  const email = String(req.body?.email || '').trim();
  const currency = String(req.body?.currency || '₹').trim() || '₹';
  const companyLogo = req.file
    ? `/uploads/company/${req.file.filename}`
    : req.body?.company_logo !== undefined
    ? String(req.body.company_logo).trim()
    : current?.company_logo || '';

  if (!companyName) {
    return res.status(400).json({ error: 'Company name is required.' });
  }

  await execute(
    `UPDATE settings SET
       company_name = $1, company_logo = $2, company_address = $3,
       phone = $4, email = $5, currency = $6, updated_at = $7
     WHERE id = 1`,
    [companyName, companyLogo, companyAddress, phone, email, currency, nowStr()]
  );

  const updated = await queryOne('SELECT * FROM settings WHERE id = 1');
  res.json(updated);
});

export default router;
