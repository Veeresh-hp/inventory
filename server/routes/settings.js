import express from 'express';
import { db } from '../db.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { uploadCompanyLogo } from '../middleware/upload.js';

const router = express.Router();

router.get('/', (_req, res) => {
  const settings = db.prepare('SELECT * FROM settings WHERE id = 1').get();
  res.json(settings);
});

router.put('/', requireAuth, requireAdmin, uploadCompanyLogo.single('logo'), (req, res) => {
  const current = db.prepare('SELECT * FROM settings WHERE id = 1').get();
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

  db.prepare(`
    UPDATE settings SET
      company_name = ?, company_logo = ?, company_address = ?,
      phone = ?, email = ?, currency = ?, updated_at = datetime('now', 'localtime')
    WHERE id = 1
  `).run(companyName, companyLogo, companyAddress, phone, email, currency);

  const updated = db.prepare('SELECT * FROM settings WHERE id = 1').get();
  res.json(updated);
});

export default router;
