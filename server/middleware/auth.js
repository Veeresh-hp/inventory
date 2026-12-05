import jwt from 'jsonwebtoken';
import { queryOne, resolvePermissions } from '../db.js';

const JWT_SECRET = process.env.JWT_SECRET || 'warehouse-inventory-secret-key-2026';

export function signToken(user) {
  return jwt.sign(
    { id: user.id, role: user.role, username: user.username },
    JWT_SECRET,
    { expiresIn: '24h' }
  );
}

export async function requireAuth(req, res, next) {
  try {
    let token = null;
    if (req.headers.authorization?.startsWith('Bearer ')) {
      token = req.headers.authorization.slice(7);
    } else if (req.cookies?.token) {
      token = req.cookies.token;
    }
    if (!token) {
      return res.status(401).json({ error: 'Authentication required. Please log in.' });
    }
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await queryOne(
      'SELECT id, name, username, email, role, phone, department, permissions, status FROM users WHERE id = $1',
      [decoded.id]
    );

    if (!user) {
      return res.status(401).json({ error: 'User account not found.' });
    }
    if (user.status !== 'Active') {
      return res.status(403).json({ error: 'Your account is inactive. Contact administrator.' });
    }
    req.user = {
      ...user,
      permissions: resolvePermissions(user.role, user.permissions),
    };
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session. Please log in again.' });
  }
}

export function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'Admin') {
    return res.status(403).json({ error: 'Access denied. Administrator privileges required.' });
  }
  next();
}

export function requireRoles(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Access denied. Required role: ${roles.join(' or ')}.`,
      });
    }
    next();
  };
}

export function requirePermission(permKey) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (req.user.role === 'Admin' || req.user.permissions?.[permKey]) {
      return next();
    }
    return res.status(403).json({
      error: 'Access denied. You do not have permission for this action.',
    });
  };
}
