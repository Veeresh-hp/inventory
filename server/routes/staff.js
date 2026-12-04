import express from 'express';
import bcrypt from 'bcryptjs';
import { db, withTransaction } from '../db.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';

const router = express.Router();

router.get('/', requireAuth, requireAdmin, (req, res) => {
  const search = String(req.query.search || '').trim();
  const rows = db
    .prepare(`
      SELECT s.*, u.role
      FROM staff s
      JOIN users u ON u.id = s.user_id
      WHERE (? = '' OR s.full_name LIKE ? OR s.username LIKE ? OR s.email LIKE ? OR s.department LIKE ?)
      ORDER BY s.id DESC
    `)
    .all(search, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  res.json(rows);
});

router.post('/', requireAuth, requireAdmin, (req, res) => {
  const fullName = String(req.body?.full_name || '').trim();
  const username = String(req.body?.username || '').trim();
  const email = String(req.body?.email || '').trim();
  const phone = String(req.body?.phone || '').trim();
  const department = String(req.body?.department || 'Warehouse Operations').trim();
  const password = String(req.body?.password || '');
  const status = req.body?.status === 'Inactive' ? 'Inactive' : 'Active';

  if (!fullName || !username || !email || !password) {
    return res.status(400).json({ error: 'Full name, username, email, and password are required.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
  }

  const dupUser = db
    .prepare('SELECT id FROM users WHERE username = ? OR email = ?')
    .get(username, email);
  if (dupUser) {
    return res.status(409).json({ error: 'Username or email is already in use.' });
  }

  const created = withTransaction(() => {
    const hash = bcrypt.hashSync(password, 10);
    const userInfo = db
      .prepare(`
        INSERT INTO users (name, username, email, password_hash, role, status)
        VALUES (?, ?, ?, ?, 'Staff', ?)
      `)
      .run(fullName, username, email, hash, status);

    const staffInfo = db
      .prepare(`
        INSERT INTO staff (user_id, full_name, username, email, phone, department, status)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      .run(userInfo.lastInsertRowid, fullName, username, email, phone, department, status);

    return db
      .prepare(`
        SELECT s.*, u.role
        FROM staff s
        JOIN users u ON u.id = s.user_id
        WHERE s.id = ?
      `)
      .get(staffInfo.lastInsertRowid);
  });

  res.status(201).json(created);
});

router.put('/:id', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM staff WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Staff member not found.' });
  }

  const fullName = String(req.body?.full_name || '').trim();
  const username = String(req.body?.username || '').trim();
  const email = String(req.body?.email || '').trim();
  const phone = String(req.body?.phone || '').trim();
  const department = String(req.body?.department || 'Warehouse Operations').trim();
  const password = String(req.body?.password || '');
  const status = req.body?.status === 'Inactive' ? 'Inactive' : 'Active';

  if (!fullName || !username || !email) {
    return res.status(400).json({ error: 'Full name, username, and email are required.' });
  }
  if (password && password.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
  }

  const dupUser = db
    .prepare('SELECT id FROM users WHERE (username = ? OR email = ?) AND id != ?')
    .get(username, email, existing.user_id);
  if (dupUser) {
    return res.status(409).json({ error: 'Username or email is already used by another account.' });
  }

  const updated = withTransaction(() => {
    if (password) {
      const hash = bcrypt.hashSync(password, 10);
      db.prepare(`
        UPDATE users SET
          name = ?, username = ?, email = ?, password_hash = ?, status = ?,
          updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(fullName, username, email, hash, status, existing.user_id);
    } else {
      db.prepare(`
        UPDATE users SET
          name = ?, username = ?, email = ?, status = ?,
          updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(fullName, username, email, status, existing.user_id);
    }

    db.prepare(`
      UPDATE staff SET
        full_name = ?, username = ?, email = ?, phone = ?, department = ?, status = ?,
        updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(fullName, username, email, phone, department, status, id);

    return db
      .prepare(`
        SELECT s.*, u.role
        FROM staff s
        JOIN users u ON u.id = s.user_id
        WHERE s.id = ?
      `)
      .get(id);
  });

  res.json(updated);
});

router.delete('/:id', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM staff WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Staff member not found.' });
  }

  // Deleting user cascades to staff row; created_by on transactions becomes NULL
  db.prepare('DELETE FROM users WHERE id = ?').run(existing.user_id);
  res.json({ message: 'Staff member deleted successfully.' });
});

export default router;
