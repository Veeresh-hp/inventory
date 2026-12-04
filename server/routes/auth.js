import express from 'express';
import bcrypt from 'bcryptjs';
import { db, logActivity, resolvePermissions } from '../db.js';
import { requireAuth, signToken } from '../middleware/auth.js';

const router = express.Router();

// In-memory store for forgot-password verification codes (10 min expiry)
const resetCodes = new Map();

router.post('/login', (req, res) => {
  const identifier = String(req.body?.identifier || '').trim();
  const password = String(req.body?.password || '');

  if (!identifier || !password) {
    return res.status(400).json({ error: 'Email/Username and password are required.' });
  }

  const user = db
    .prepare('SELECT * FROM users WHERE email = ? OR username = ?')
    .get(identifier, identifier);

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

  logActivity({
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

router.post('/logout', (_req, res) => {
  res.clearCookie('token');
  res.json({ message: 'Logged out successfully.' });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

router.post('/forgot-password', (req, res) => {
  const identifier = String(req.body?.identifier || '').trim();
  if (!identifier) {
    return res.status(400).json({ error: 'Please enter your registered email or username.' });
  }

  const user = db
    .prepare('SELECT id, email, username, status FROM users WHERE email = ? OR username = ?')
    .get(identifier, identifier);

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

router.post('/reset-password', (req, res) => {
  const identifier = String(req.body?.identifier || '').trim();
  const code = String(req.body?.code || '').trim();
  const newPassword = String(req.body?.newPassword || '');

  if (!identifier || !code || !newPassword) {
    return res.status(400).json({ error: 'All fields are required.' });
  }
  if (newPassword.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
  }

  const user = db
    .prepare('SELECT id FROM users WHERE email = ? OR username = ?')
    .get(identifier, identifier);

  if (!user) {
    return res.status(404).json({ error: 'Account not found.' });
  }

  const entry = resetCodes.get(user.id);
  if (!entry || entry.expiresAt < Date.now() || entry.code !== code) {
    return res.status(400).json({ error: 'Invalid or expired verification code.' });
  }

  const hash = bcrypt.hashSync(newPassword, 10);
  db.prepare(`UPDATE users SET password_hash = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`).run(
    hash,
    user.id
  );
  resetCodes.delete(user.id);

  res.json({ message: 'Password has been reset successfully. You can now log in.' });
});

router.post('/change-password', requireAuth, (req, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');

  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: 'Current password and new password are required.' });
  }
  if (newPassword.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  }

  const user = db.prepare('SELECT id, password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!user || !bcrypt.compareSync(currentPassword, user.password_hash)) {
    return res.status(400).json({ error: 'Current password is incorrect.' });
  }

  const hash = bcrypt.hashSync(newPassword, 10);
  db.prepare(`UPDATE users SET password_hash = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`).run(
    hash,
    req.user.id
  );

  res.json({ message: 'Password updated successfully.' });
});

export default router;
