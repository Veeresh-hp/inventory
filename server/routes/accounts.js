import express from 'express';
import bcrypt from 'bcryptjs';
import {
  DEFAULT_ROLE_PERMISSIONS,
  execute,
  logActivity,
  nowStr,
  queryAll,
  queryOne,
  resolvePermissions,
  withTransaction,
} from '../db.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';

const router = express.Router();

const VALID_ROLES = ['Admin', 'Manager', 'Staff'];

router.get('/activity/logs', requireAuth, async (req, res) => {
  const userIdFilter = req.query.user_id ? Number(req.query.user_id) : null;
  const search = String(req.query.search || '').trim();

  if (req.user.role !== 'Admin') {
    const rows = await queryAll(
      `SELECT * FROM activity_logs
       WHERE user_id = $1 AND ($2 = '' OR action ILIKE $3 OR details ILIKE $3)
       ORDER BY id DESC
       LIMIT 100`,
      [req.user.id, search, `%${search}%`]
    );
    return res.json(rows);
  }

  const conditions = [];
  const params = [];
  if (userIdFilter) {
    params.push(userIdFilter);
    conditions.push(`user_id = $${params.length}`);
  }
  if (search) {
    params.push(`%${search}%`);
    const idx = params.length;
    conditions.push(`(user_name ILIKE $${idx} OR action ILIKE $${idx} OR details ILIKE $${idx})`);
  }
  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const rows = await queryAll(
    `SELECT * FROM activity_logs ${whereClause} ORDER BY id DESC LIMIT 150`,
    params
  );
  res.json(rows);
});

router.get('/assignable', requireAuth, requireAdmin, async (_req, res) => {
  const managers = await queryAll(`
    SELECT id, name, username, email, role, department
    FROM users
    WHERE status = 'Active' AND role IN ('Manager', 'Admin')
    ORDER BY role DESC, name ASC
  `);

  const admins = await queryAll(`
    SELECT id, name, username, email, role, department
    FROM users
    WHERE status = 'Active' AND role = 'Admin'
    ORDER BY name ASC
  `);

  res.json({ managers, admins, roleDefaults: DEFAULT_ROLE_PERMISSIONS });
});

router.get('/', requireAuth, requireAdmin, async (req, res) => {
  const search = String(req.query.search || '').trim();
  const role = String(req.query.role || '').trim();
  const status = String(req.query.status || '').trim();

  const conditions = [];
  const params = [];
  if (search) {
    params.push(`%${search}%`);
    const idx = params.length;
    conditions.push(
      `(name ILIKE $${idx} OR username ILIKE $${idx} OR email ILIKE $${idx} OR department ILIKE $${idx})`
    );
  }
  if (role) {
    params.push(role);
    conditions.push(`role = $${params.length}`);
  }
  if (status) {
    params.push(status);
    conditions.push(`status = $${params.length}`);
  }
  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const rows = (
    await queryAll(
      `SELECT id, name, username, email, role, phone, department, permissions, status, created_at, updated_at
       FROM users
       ${whereClause}
       ORDER BY id DESC`,
      params
    )
  ).map((u) => ({
    ...u,
    permissions: resolvePermissions(u.role, u.permissions),
  }));

  res.json(rows);
});

router.post('/', requireAuth, requireAdmin, async (req, res) => {
  const name = String(req.body?.name || '').trim();
  const username = String(req.body?.username || '').trim();
  const email = String(req.body?.email || '').trim();
  const phone = String(req.body?.phone || '').trim();
  const department = String(req.body?.department || '').trim();
  const role = VALID_ROLES.includes(req.body?.role) ? req.body.role : 'Staff';
  const password = String(req.body?.password || '');
  const status = req.body?.status === 'Inactive' ? 'Inactive' : 'Active';
  const permissions = resolvePermissions(role, req.body?.permissions);

  if (!name || !username || !email || !password) {
    return res.status(400).json({ error: 'Name, username, email, and password are required.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  const dup = await queryOne(
    'SELECT id FROM users WHERE LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($2)',
    [username, email]
  );
  if (dup) {
    return res.status(409).json({ error: 'Username or email is already in use.' });
  }

  const created = await withTransaction(async () => {
    const hash = bcrypt.hashSync(password, 10);
    const ts = nowStr();
    const info = await execute(
      `INSERT INTO users (name, username, email, password_hash, role, phone, department, permissions, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10)
       RETURNING id`,
      [name, username, email, hash, role, phone, department, JSON.stringify(permissions), status, ts]
    );

    const userId = Number(info.lastInsertRowid);
    if (role === 'Staff') {
      await execute(
        `INSERT INTO staff (user_id, full_name, username, email, phone, department, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)`,
        [userId, name, username, email, phone, department || 'Warehouse Operations', status, ts]
      );
    }

    await logActivity({
      user: req.user,
      action: 'Created User Account',
      entity_type: 'user',
      entity_id: userId,
      details: `Created ${role} account for ${name} (@${username})`,
    });

    const row = await queryOne(
      'SELECT id, name, username, email, role, phone, department, permissions, status, created_at FROM users WHERE id = $1',
      [userId]
    );
    return { ...row, permissions: resolvePermissions(row.role, row.permissions) };
  });

  res.status(201).json(created);
});

router.put('/:id', requireAuth, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const existing = await queryOne('SELECT * FROM users WHERE id = $1', [id]);
  if (!existing) {
    return res.status(404).json({ error: 'Account not found.' });
  }

  const name = String(req.body?.name || '').trim();
  const username = String(req.body?.username || '').trim();
  const email = String(req.body?.email || '').trim();
  const phone = String(req.body?.phone || '').trim();
  const department = String(req.body?.department || '').trim();
  const role = VALID_ROLES.includes(req.body?.role) ? req.body.role : existing.role;
  const password = String(req.body?.password || '');
  const status = req.body?.status === 'Inactive' ? 'Inactive' : 'Active';
  const permissions = resolvePermissions(
    role,
    req.body?.permissions !== undefined ? req.body.permissions : existing.permissions
  );

  if (!name || !username || !email) {
    return res.status(400).json({ error: 'Name, username, and email are required.' });
  }
  if (password && password.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  }
  if (id === req.user.id && (status !== 'Active' || role !== 'Admin')) {
    return res
      .status(400)
      .json({ error: 'You cannot deactivate or demote your own active Admin account.' });
  }

  const dup = await queryOne(
    'SELECT id FROM users WHERE (LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($2)) AND id != $3',
    [username, email, id]
  );
  if (dup) {
    return res.status(409).json({ error: 'Username or email is already used by another account.' });
  }

  const updated = await withTransaction(async () => {
    const ts = nowStr();
    if (password) {
      const hash = bcrypt.hashSync(password, 10);
      await execute(
        `UPDATE users SET
           name = $1, username = $2, email = $3, password_hash = $4, role = $5,
           phone = $6, department = $7, permissions = $8, status = $9, updated_at = $10
         WHERE id = $11`,
        [name, username, email, hash, role, phone, department, JSON.stringify(permissions), status, ts, id]
      );
    } else {
      await execute(
        `UPDATE users SET
           name = $1, username = $2, email = $3, role = $4,
           phone = $5, department = $6, permissions = $7, status = $8, updated_at = $9
         WHERE id = $10`,
        [name, username, email, role, phone, department, JSON.stringify(permissions), status, ts, id]
      );
    }

    const staffRow = await queryOne('SELECT id FROM staff WHERE user_id = $1', [id]);
    if (role === 'Staff') {
      if (staffRow) {
        await execute(
          `UPDATE staff SET full_name = $1, username = $2, email = $3, phone = $4, department = $5, status = $6, updated_at = $7
           WHERE user_id = $8`,
          [name, username, email, phone, department || 'Warehouse Operations', status, ts, id]
        );
      } else {
        await execute(
          `INSERT INTO staff (user_id, full_name, username, email, phone, department, status, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)`,
          [id, name, username, email, phone, department || 'Warehouse Operations', status, ts]
        );
      }
    } else if (staffRow) {
      await execute('DELETE FROM staff WHERE user_id = $1', [id]);
    }

    await logActivity({
      user: req.user,
      action: 'Updated User Account',
      entity_type: 'user',
      entity_id: id,
      details: `Updated account ${name} (@${username}, Role: ${role}, Status: ${status})`,
    });

    const row = await queryOne(
      'SELECT id, name, username, email, role, phone, department, permissions, status, created_at FROM users WHERE id = $1',
      [id]
    );
    return { ...row, permissions: resolvePermissions(row.role, row.permissions) };
  });

  res.json(updated);
});

router.delete('/:id', requireAuth, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) {
    return res.status(400).json({ error: 'You cannot delete your own account.' });
  }
  const existing = await queryOne('SELECT id, name, username, role FROM users WHERE id = $1', [id]);
  if (!existing) {
    return res.status(404).json({ error: 'Account not found.' });
  }

  const orderCount = (
    await queryOne('SELECT COUNT(*)::int AS c FROM orders WHERE boss_id = $1', [id])
  ).c;
  if (orderCount > 0) {
    return res.status(400).json({
      error: `Cannot delete "${existing.name}" because they have ${orderCount} order(s) in history. Set status to Inactive instead.`,
    });
  }

  await execute('DELETE FROM users WHERE id = $1', [id]);
  await logActivity({
    user: req.user,
    action: 'Deleted User Account',
    entity_type: 'user',
    entity_id: id,
    details: `Deleted ${existing.role} account ${existing.name} (@${existing.username})`,
  });

  res.json({ message: 'User account deleted successfully.' });
});

export default router;
