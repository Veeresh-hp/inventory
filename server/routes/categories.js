import express from 'express';
import { execute, nowStr, queryAll, queryOne } from '../db.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';

const router = express.Router();

router.get('/', requireAuth, async (req, res) => {
  const search = String(req.query.search || '').trim();
  const rows = await queryAll(
    `SELECT
       c.*,
       COUNT(p.id)::int AS product_count
     FROM categories c
     LEFT JOIN products p ON p.category_id = c.id
     WHERE ($1 = '' OR c.name ILIKE $2 OR c.description ILIKE $2)
     GROUP BY c.id
     ORDER BY c.name ASC`,
    [search, `%${search}%`]
  );
  res.json(rows);
});

router.post('/', requireAuth, requireAdmin, async (req, res) => {
  const name = String(req.body?.name || '').trim();
  const description = String(req.body?.description || '').trim();

  if (!name) {
    return res.status(400).json({ error: 'Category name is required.' });
  }

  const existing = await queryOne('SELECT id FROM categories WHERE LOWER(name) = LOWER($1)', [name]);
  if (existing) {
    return res.status(409).json({ error: 'A category with this name already exists.' });
  }

  const ts = nowStr();
  const info = await execute(
    'INSERT INTO categories (name, description, created_at, updated_at) VALUES ($1, $2, $3, $3) RETURNING id',
    [name, description, ts]
  );

  const created = await queryOne('SELECT * FROM categories WHERE id = $1', [info.lastInsertRowid]);
  res.status(201).json(created);
});

router.put('/:id', requireAuth, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const name = String(req.body?.name || '').trim();
  const description = String(req.body?.description || '').trim();

  if (!name) {
    return res.status(400).json({ error: 'Category name is required.' });
  }

  const existing = await queryOne('SELECT id FROM categories WHERE id = $1', [id]);
  if (!existing) {
    return res.status(404).json({ error: 'Category not found.' });
  }

  const duplicate = await queryOne(
    'SELECT id FROM categories WHERE LOWER(name) = LOWER($1) AND id != $2',
    [name, id]
  );
  if (duplicate) {
    return res.status(409).json({ error: 'Another category with this name already exists.' });
  }

  await execute('UPDATE categories SET name = $1, description = $2, updated_at = $3 WHERE id = $4', [
    name,
    description,
    nowStr(),
    id,
  ]);

  const updated = await queryOne('SELECT * FROM categories WHERE id = $1', [id]);
  res.json(updated);
});

router.delete('/:id', requireAuth, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const existing = await queryOne('SELECT id, name FROM categories WHERE id = $1', [id]);
  if (!existing) {
    return res.status(404).json({ error: 'Category not found.' });
  }

  const { count } = await queryOne(
    'SELECT COUNT(*)::int AS count FROM products WHERE category_id = $1',
    [id]
  );
  if (count > 0) {
    return res.status(400).json({
      error: `Cannot delete "${existing.name}" because ${count} product(s) are assigned to it.`,
    });
  }

  await execute('DELETE FROM categories WHERE id = $1', [id]);
  res.json({ message: 'Category deleted successfully.' });
});

export default router;
