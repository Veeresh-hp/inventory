import express from 'express';
import bcrypt from 'bcryptjs';
import {
  DEFAULT_ROLE_PERMISSIONS,
  createNotification,
  execute,
  logActivity,
  nowStr,
  queryAll,
  queryOne,
  resolvePermissions,
  withTransaction,
} from '../db.js';
import { requireAuth, signToken } from '../middleware/auth.js';

const router = express.Router();
const resetCodes = new Map();

router.post('/login', async (req, res) => {
  const identifier = String(req.body?.identifier || '').trim();
  const password = String(req.body?.password || '');

  if (!identifier || !password) {
    return res.status(400).json({ error: 'Email/Username and password are required.' });
  }

  const user = await queryOne(
    'SELECT * FROM users WHERE LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($1)',
    [identifier]
  );

  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email/username or password.' });
  }

  if (user.status !== 'Active') {
    return res.status(403).json({ error: 'Your account is inactive. Please contact Admin.' });
  }

  const safeUser = {
    id: user.id,
    name: user.name,
    username: user.username,
    email: user.email,
    role: user.role,
    phone: user.phone || '',
    department: user.department || '',
    permissions: resolvePermissions(user.role, user.permissions),
    status: user.status,
  };

  await logActivity({
    user: safeUser,
    action: 'Logged In',
    entity_type: 'auth',
    entity_id: safeUser.id,
    details: `${safeUser.name} (${safeUser.role}) logged into the system`,
  });

  const token = signToken(safeUser);
  res.cookie('token', token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 24 * 60 * 60 * 1000,
  });

  res.json({ user: safeUser, token });
});

router.post('/signup', async (req, res) => {
  const name = String(req.body?.name || '').trim();
  const username = String(req.body?.username || '').trim();
  const email = String(req.body?.email || '').trim();
  const phone = String(req.body?.phone || '').trim();
  const department = String(req.body?.department || 'Warehouse Operations').trim();
  const password = String(req.body?.password || '');

  if (!name || !username || !email || !password) {
    return res.status(400).json({ error: 'Full name, username, email, and password are required.' });
  }
  if (!/^[a-zA-Z0-9._-]{3,32}$/.test(username)) {
    return res.status(400).json({
      error: 'Username must be 3–32 characters (letters, numbers, dot, underscore, or hyphen).',
    });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
  }

  const existing = await queryOne(
    'SELECT id FROM users WHERE LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($2)',
    [username, email]
  );
  if (existing) {
    return res.status(409).json({ error: 'An account with this username or email already exists.' });
  }

  const role = 'Staff';
  const permissions = DEFAULT_ROLE_PERMISSIONS.Staff;

  const safeUser = await withTransaction(async () => {
    const hash = bcrypt.hashSync(password, 10);
    const ts = nowStr();
    const info = await execute(
      `INSERT INTO users (name, username, email, password_hash, role, phone, department, permissions, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Active', $9, $9)
       RETURNING id`,
      [name, username, email, hash, role, phone, department, JSON.stringify(permissions), ts]
    );

    const userId = Number(info.lastInsertRowid);

    await execute(
      `INSERT INTO staff (user_id, full_name, username, email, phone, department, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'Active', $7, $7)`,
      [userId, name, username, email, phone, department, ts]
    );

    const createdUser = {
      id: userId,
      name,
      username,
      email,
      role,
      phone,
      department,
      permissions: resolvePermissions(role, permissions),
      status: 'Active',
    };

    await logActivity({
      user: createdUser,
      action: 'Signed Up',
      entity_type: 'auth',
      entity_id: userId,
      details: `${name} (@${username}) registered a new Staff account`,
    });

    const admins = await queryAll(
      "SELECT id FROM users WHERE status = 'Active' AND role = 'Admin'"
    );
    for (const adm of admins) {
      await createNotification({
        type: 'order_created',
        title: 'New User Registered',
        message: `${name} (@${username}, ${email}) signed up as Staff. Review role or permissions under User Accounts if needed.`,
        user_id: adm.id,
      });
    }

    return createdUser;
  });

  const token = signToken(safeUser);
  res.cookie('token', token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 24 * 60 * 60 * 1000,
  });

  res.status(201).json({ user: safeUser, token });
});

router.post('/logout', (_req, res) => {
  res.clearCookie('token');
  res.json({ message: 'Logged out successfully.' });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

router.put('/profile', requireAuth, async (req, res) => {
  const name = String(req.body?.name || '').trim();
  const username = String(req.body?.username || '').trim();
  const email = String(req.body?.email || '').trim();
  const phone = String(req.body?.phone || '').trim();
  const department = String(req.body?.department || '').trim();

  if (!name || !username || !email) {
    return res.status(400).json({ error: 'Name, username, and email are required.' });
  }
  if (!/^[a-zA-Z0-9._-]{3,32}$/.test(username)) {
    return res.status(400).json({
      error: 'Username must be 3–32 characters (letters, numbers, dot, underscore, or hyphen).',
    });
  }

  const dup = await queryOne(
    'SELECT id FROM users WHERE (LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($2)) AND id != $3',
    [username, email, req.user.id]
  );
  if (dup) {
    return res.status(409).json({ error: 'Username or email is already used by another account.' });
  }

  const updatedUser = await withTransaction(async () => {
    const ts = nowStr();
    await execute(
      `UPDATE users SET name = $1, username = $2, email = $3, phone = $4, department = $5, updated_at = $6 WHERE id = $7`,
      [name, username, email, phone, department, ts, req.user.id]
    );

    const staffRow = await queryOne('SELECT id FROM staff WHERE user_id = $1', [req.user.id]);
    if (staffRow) {
      await execute(
        `UPDATE staff SET full_name = $1, username = $2, email = $3, phone = $4, department = $5, updated_at = $6 WHERE user_id = $7`,
        [name, username, email, phone, department || 'Warehouse Operations', ts, req.user.id]
      );
    }

    const row = await queryOne(
      'SELECT id, name, username, email, role, phone, department, permissions, status FROM users WHERE id = $1',
      [req.user.id]
    );
    const safe = {
      ...row,
      permissions: resolvePermissions(row.role, row.permissions),
    };

    await logActivity({
      user: safe,
      action: 'Updated Profile',
      entity_type: 'user',
      entity_id: safe.id,
      details: `${safe.name} (@${safe.username}) updated their profile details`,
    });

    return safe;
  });

  const token = signToken(updatedUser);
  res.cookie('token', token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 24 * 60 * 60 * 1000,
  });

  res.json({ user: updatedUser, token, message: 'Profile updated successfully.' });
});

router.post('/forgot-password', async (req, res) => {
  const identifier = String(req.body?.identifier || '').trim();
  if (!identifier) {
    return res.status(400).json({ error: 'Please enter your registered email or username.' });
  }

  const user = await queryOne(
    'SELECT id, email, username, status FROM users WHERE LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($1)',
    [identifier]
  );

  if (!user) {
    return res.status(404).json({ error: 'No account found with that email or username.' });
  }

  if (user.status !== 'Active') {
    return res.status(403).json({ error: 'Account is inactive. Contact the administrator.' });
  }

  const code = String(Math.floor(100000 + Math.random() * 900000));
  resetCodes.set(user.id, {
    code,
    expiresAt: Date.now() + 10 * 60 * 1000,
  });

  res.json({
    message: `Verification code generated for ${user.email}.`,
    verificationCode: code,
    email: user.email,
  });
});

router.post('/reset-password', async (req, res) => {
  const identifier = String(req.body?.identifier || '').trim();
  const code = String(req.body?.code || '').trim();
  const newPassword = String(req.body?.newPassword || '');

  if (!identifier || !code || !newPassword) {
    return res.status(400).json({ error: 'All fields are required.' });
  }
  if (newPassword.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
  }

  const user = await queryOne(
    'SELECT id FROM users WHERE LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($1)',
    [identifier]
  );

  if (!user) {
    return res.status(404).json({ error: 'Account not found.' });
  }

  const entry = resetCodes.get(user.id);
  if (!entry || entry.expiresAt < Date.now() || entry.code !== code) {
    return res.status(400).json({ error: 'Invalid or expired verification code.' });
  }

  const hash = bcrypt.hashSync(newPassword, 10);
  await execute('UPDATE users SET password_hash = $1, updated_at = $2 WHERE id = $3', [
    hash,
    nowStr(),
    user.id,
  ]);
  resetCodes.delete(user.id);

  res.json({ message: 'Password has been reset successfully. You can now log in.' });
});

router.post('/change-password', requireAuth, async (req, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');

  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: 'Current password and new password are required.' });
  }
  if (newPassword.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  }

  const user = await queryOne('SELECT id, password_hash FROM users WHERE id = $1', [req.user.id]);
  if (!user || !bcrypt.compareSync(currentPassword, user.password_hash)) {
    return res.status(400).json({ error: 'Current password is incorrect.' });
  }

  const hash = bcrypt.hashSync(newPassword, 10);
  await execute('UPDATE users SET password_hash = $1, updated_at = $2 WHERE id = $3', [
    hash,
    nowStr(),
    req.user.id,
  ]);

  await logActivity({
    user: req.user,
    action: 'Changed Password',
    entity_type: 'auth',
    entity_id: req.user.id,
    details: `${req.user.name} updated their account password`,
  });

  res.json({ message: 'Password updated successfully.' });
});

export default router;
