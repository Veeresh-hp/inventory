import express from 'express';
import bcrypt from 'bcryptjs';
import {
  DEFAULT_ROLE_PERMISSIONS,
  execute,
  nowStr,
  queryAll,
  queryOne,
  withTransaction,
} from '../db.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';

const router = express.Router();

router.get('/', requireAuth, requireAdmin, async (req, res) => {
  const search = String(req.query.search || '').trim();
  const rows = await queryAll(
    `SELECT s.*, u.role
     FROM staff s
     JOIN users u ON u.id = s.user_id
     WHERE ($1 = '' OR s.full_name ILIKE $2 OR s.username ILIKE $2 OR s.email ILIKE $2 OR s.department ILIKE $2)
     ORDER BY s.id DESC`,
    [search, `%${search}%`]
  );
  res.json(rows);
});

router.post('/', requireAuth, requireAdmin, async (req, res) => {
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

  const dupUser = await queryOne(
    'SELECT id FROM users WHERE LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($2)',
    [username, email]
  );
  if (dupUser) {
    return res.status(409).json({ error: 'Username or email is already in use.' });
  }

  const created = await withTransaction(async () => {
    const hash = bcrypt.hashSync(password, 10);
    const ts = nowStr();
    const userInfo = await execute(
      `INSERT INTO users (name, username, email, password_hash, role, phone, department, permissions, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, 'Staff', $5, $6, $7, $8, $9, $9)
       RETURNING id`,
      [fullName, username, email, hash, phone, department, JSON.stringify(DEFAULT_ROLE_PERMISSIONS.Staff), status, ts]
    );

    const staffInfo = await execute(
      `INSERT INTO staff (user_id, full_name, username, email, phone, department, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)
       RETURNING id`,
      [userInfo.lastInsertRowid, fullName, username, email, phone, department, status, ts]
    );

    return queryOne(
      `SELECT s.*, u.role FROM staff s JOIN users u ON u.id = s.user_id WHERE s.id = $1`,
      [staffInfo.lastInsertRowid]
    );
  });

  res.status(201).json(created);
});

router.put('/:id', requireAuth, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const existing = await queryOne('SELECT * FROM staff WHERE id = $1', [id]);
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

  const dupUser = await queryOne(
    'SELECT id FROM users WHERE (LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($2)) AND id != $3',
    [username, email, existing.user_id]
  );
  if (dupUser) {
    return res.status(409).json({ error: 'Username or email is already used by another account.' });
  }

  const updated = await withTransaction(async () => {
    const ts = nowStr();
    if (password) {
      const hash = bcrypt.hashSync(password, 10);
      await execute(
        `UPDATE users SET name = $1, username = $2, email = $3, password_hash = $4, phone = $5, department = $6, status = $7, updated_at = $8 WHERE id = $9`,
        [fullName, username, email, hash, phone, department, status, ts, existing.user_id]
      );
    } else {
      await execute(
        `UPDATE users SET name = $1, username = $2, email = $3, phone = $4, department = $5, status = $6, updated_at = $7 WHERE id = $8`,
        [fullName, username, email, phone, department, status, ts, existing.user_id]
      );
    }

    await execute(
      `UPDATE staff SET full_name = $1, username = $2, email = $3, phone = $4, department = $5, status = $6, updated_at = $7 WHERE id = $8`,
      [fullName, username, email, phone, department, status, ts, id]
    );

    return queryOne(
      `SELECT s.*, u.role FROM staff s JOIN users u ON u.id = s.user_id WHERE s.id = $1`,
      [id]
    );
  });

  res.json(updated);
});

router.delete('/:id', requireAuth, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const existing = await queryOne('SELECT * FROM staff WHERE id = $1', [id]);
  if (!existing) {
    return res.status(404).json({ error: 'Staff member not found.' });
  }

  await execute('DELETE FROM users WHERE id = $1', [existing.user_id]);
  res.json({ message: 'Staff member deleted successfully.' });
});

export default router;
