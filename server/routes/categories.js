import express from 'express';
import { db } from '../db.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';

const router = express.Router();

router.get('/', requireAuth, (req, res) => {
  const search = String(req.query.search || '').trim();
  const rows = db
    .prepare(`
      SELECT
        c.*,
        COUNT(p.id) AS product_count
      FROM categories c
      LEFT JOIN products p ON p.category_id = c.id
      WHERE (? = '' OR c.name LIKE ? OR c.description LIKE ?)
      GROUP BY c.id
      ORDER BY c.name ASC
    `)
    .all(search, `%${search}%`, `%${search}%`);

  res.json(rows);
});

router.post('/', requireAuth, requireAdmin, (req, res) => {
  const name = String(req.body?.name || '').trim();
  const description = String(req.body?.description || '').trim();

  if (!name) {
    return res.status(400).json({ error: 'Category name is required.' });
  }

  const existing = db.prepare('SELECT id FROM categories WHERE name = ?').get(name);
  if (existing) {
    return res.status(409).json({ error: 'A category with this name already exists.' });
  }

  const info = db
    .prepare('INSERT INTO categories (name, description) VALUES (?, ?)')
    .run(name, description);

  const created = db.prepare('SELECT * FROM categories WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(created);
});

router.put('/:id', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const name = String(req.body?.name || '').trim();
  const description = String(req.body?.description || '').trim();

  if (!name) {
    return res.status(400).json({ error: 'Category name is required.' });
  }

  const existing = db.prepare('SELECT id FROM categories WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Category not found.' });
  }

  const duplicate = db.prepare('SELECT id FROM categories WHERE name = ? AND id != ?').get(name, id);
  if (duplicate) {
    return res.status(409).json({ error: 'Another category with this name already exists.' });
  }

  db.prepare(`UPDATE categories SET name = ?, description = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`).run(
    name,
    description,
    id
  );

  const updated = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
  res.json(updated);
});

router.delete('/:id', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id, name FROM categories WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Category not found.' });
  }

  const productCount = db
    .prepare('SELECT COUNT(*) AS count FROM products WHERE category_id = ?')
    .get(id).count;

  if (productCount > 0) {
    return res.status(400).json({
      error: `Cannot delete "${existing.name}" because ${productCount} product(s) are assigned to it.`,
    });
  }

  db.prepare('DELETE FROM categories WHERE id = ?').run(id);
  res.json({ message: 'Category deleted successfully.' });
});

export default router;
