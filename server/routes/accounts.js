import express from 'express';
import bcrypt from 'bcryptjs';
import { db, DEFAULT_ROLE_PERMISSIONS, logActivity, resolvePermissions, withTransaction } from '../db.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';

const router = express.Router();

const VALID_ROLES = ['Admin', 'Manager', 'Staff'];

// Activity logs: Admin sees all (with optional user_id filter); other users see their own activity
router.get('/activity/logs', requireAuth, (req, res) => {
  const userIdFilter = req.query.user_id ? Number(req.query.user_id) : null;
  const search = String(req.query.search || '').trim();

  if (req.user.role !== 'Admin') {
    const rows = db
      .prepare(`
        SELECT * FROM activity_logs
        WHERE user_id = ? AND (? = '' OR action LIKE ? OR details LIKE ?)
        ORDER BY id DESC
        LIMIT 100
      `)
      .all(req.user.id, search, `%${search}%`, `%${search}%`);
    return res.json(rows);
  }

  const conditions = [];
  const params = [];
  if (userIdFilter) {
    conditions.push('user_id = ?');
    params.push(userIdFilter);
  }
  if (search) {
    conditions.push('(user_name LIKE ? OR action LIKE ? OR details LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const rows = db
    .prepare(`SELECT * FROM activity_logs ${whereClause} ORDER BY id DESC LIMIT 150`)
    .all(...params);
  res.json(rows);
});

// List assignable accounts for order allocation (Managers & Admins) and Admin accounts
router.get('/assignable', requireAuth, requireAdmin, (_req, res) => {
  const managers = db
    .prepare(`
      SELECT id, name, username, email, role, department
      FROM users
      WHERE status = 'Active' AND role IN ('Manager', 'Admin')
      ORDER BY role DESC, name ASC
    `)
    .all();

  const admins = db
    .prepare(`
      SELECT id, name, username, email, role, department
      FROM users
      WHERE status = 'Active' AND role = 'Admin'
      ORDER BY name ASC
    `)
    .all();

  res.json({ managers, admins, roleDefaults: DEFAULT_ROLE_PERMISSIONS });
});

router.get('/', requireAuth, requireAdmin, (req, res) => {
  const search = String(req.query.search || '').trim();
  const role = String(req.query.role || '').trim();
  const status = String(req.query.status || '').trim();

  const conditions = [];
  const params = [];
  if (search) {
    conditions.push('(name LIKE ? OR username LIKE ? OR email LIKE ? OR department LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (role) {
    conditions.push('role = ?');
    params.push(role);
  }
  if (status) {
    conditions.push('status = ?');
    params.push(status);
  }
  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const rows = db
    .prepare(`
      SELECT id, name, username, email, role, phone, department, permissions, status, created_at, updated_at
      FROM users
      ${whereClause}
      ORDER BY id DESC
    `)
    .all(...params)
    .map((u) => ({
      ...u,
      permissions: resolvePermissions(u.role, u.permissions),
    }));

  res.json(rows);
});

router.post('/', requireAuth, requireAdmin, (req, res) => {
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

  const dup = db.prepare('SELECT id FROM users WHERE username = ? OR email = ?').get(username, email);
  if (dup) {
    return res.status(409).json({ error: 'Username or email is already in use.' });
  }

  const created = withTransaction(() => {
    const hash = bcrypt.hashSync(password, 10);
    const info = db
      .prepare(`
        INSERT INTO users (name, username, email, password_hash, role, phone, department, permissions, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(name, username, email, hash, role, phone, department, JSON.stringify(permissions), status);

    const userId = Number(info.lastInsertRowid);
    if (role === 'Staff') {
      db.prepare(`
        INSERT INTO staff (user_id, full_name, username, email, phone, department, status)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(userId, name, username, email, phone, department || 'Warehouse Operations', status);
    }

    logActivity({
      user: req.user,
      action: 'Created User Account',
      entity_type: 'user',
      entity_id: userId,
      details: `Created ${role} account for ${name} (@${username})`,
    });

    const row = db
      .prepare('SELECT id, name, username, email, role, phone, department, permissions, status, created_at FROM users WHERE id = ?')
      .get(userId);
    return { ...row, permissions: resolvePermissions(row.role, row.permissions) };
  });

  res.status(201).json(created);
});

router.put('/:id', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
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
    return res.status(400).json({ error: 'You cannot deactivate or demote your own active Admin account.' });
  }

  const dup = db
    .prepare('SELECT id FROM users WHERE (username = ? OR email = ?) AND id != ?')
    .get(username, email, id);
  if (dup) {
    return res.status(409).json({ error: 'Username or email is already used by another account.' });
  }

  const updated = withTransaction(() => {
    if (password) {
      const hash = bcrypt.hashSync(password, 10);
      db.prepare(`
        UPDATE users SET
          name = ?, username = ?, email = ?, password_hash = ?, role = ?,
          phone = ?, department = ?, permissions = ?, status = ?, updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(name, username, email, hash, role, phone, department, JSON.stringify(permissions), status, id);
    } else {
      db.prepare(`
        UPDATE users SET
          name = ?, username = ?, email = ?, role = ?,
          phone = ?, department = ?, permissions = ?, status = ?, updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(name, username, email, role, phone, department, JSON.stringify(permissions), status, id);
    }

    const staffRow = db.prepare('SELECT id FROM staff WHERE user_id = ?').get(id);
    if (role === 'Staff') {
      if (staffRow) {
        db.prepare(`
          UPDATE staff SET full_name = ?, username = ?, email = ?, phone = ?, department = ?, status = ?, updated_at = datetime('now', 'localtime')
          WHERE user_id = ?
        `).run(name, username, email, phone, department || 'Warehouse Operations', status, id);
      } else {
        db.prepare(`
          INSERT INTO staff (user_id, full_name, username, email, phone, department, status)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(id, name, username, email, phone, department || 'Warehouse Operations', status);
      }
    } else if (staffRow) {
      db.prepare('DELETE FROM staff WHERE user_id = ?').run(id);
    }

    logActivity({
      user: req.user,
      action: 'Updated User Account',
      entity_type: 'user',
      entity_id: id,
      details: `Updated account ${name} (@${username}, Role: ${role}, Status: ${status})`,
    });

    const row = db
      .prepare('SELECT id, name, username, email, role, phone, department, permissions, status, created_at FROM users WHERE id = ?')
      .get(id);
    return { ...row, permissions: resolvePermissions(row.role, row.permissions) };
  });

  res.json(updated);
});

router.delete('/:id', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) {
    return res.status(400).json({ error: 'You cannot delete your own account.' });
  }
  const existing = db.prepare('SELECT id, name, username, role FROM users WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Account not found.' });
  }

  const orderCount = db
    .prepare('SELECT COUNT(*) AS c FROM orders WHERE boss_id = ?')
    .get(id).c;
  if (orderCount > 0) {
    return res.status(400).json({
      error: `Cannot delete "${existing.name}" because they have ${orderCount} order(s) in history. Set status to Inactive instead.`,
    });
  }

  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  logActivity({
    user: req.user,
    action: 'Deleted User Account',
    entity_type: 'user',
    entity_id: id,
    details: `Deleted ${existing.role} account ${existing.name} (@${existing.username})`,
  });

  res.json({ message: 'User account deleted successfully.' });
});

export default router;
