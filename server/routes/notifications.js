import express from 'express';
import { db } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

function visibilityCondition(user) {
  return { sql: '(n.user_id IS NULL OR n.user_id = ?)', params: [user.id] };
}

router.get('/', requireAuth, (req, res) => {
  const type = String(req.query.type || '').trim();
  const vis = visibilityCondition(req.user);

  const rows = db
    .prepare(`
      SELECT n.*, p.name AS product_name, p.sku
      FROM notifications n
      LEFT JOIN products p ON p.id = n.product_id
      WHERE ${vis.sql} AND (? = '' OR n.type = ?)
      ORDER BY n.id DESC
      LIMIT 100
    `)
    .all(...vis.params, type, type);

  const unreadCount = db
    .prepare(`SELECT COUNT(*) AS count FROM notifications n WHERE ${vis.sql} AND n.is_read = 0`)
    .get(...vis.params).count;

  res.json({ notifications: rows, unreadCount });
});

router.patch('/read-all', requireAuth, (req, res) => {
  const vis = visibilityCondition(req.user);
  db.prepare(
    `UPDATE notifications SET is_read = 1 WHERE is_read = 0 AND id IN (SELECT n.id FROM notifications n WHERE ${vis.sql})`
  ).run(...vis.params);
  res.json({ message: 'All notifications marked as read.' });
});

router.patch('/:id/read', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const vis = visibilityCondition(req.user);
  db.prepare(
    `UPDATE notifications SET is_read = 1 WHERE id = ? AND id IN (SELECT n.id FROM notifications n WHERE ${vis.sql})`
  ).run(id, ...vis.params);
  res.json({ message: 'Notification marked as read.' });
});

router.delete('/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const vis = visibilityCondition(req.user);
  db.prepare(
    `DELETE FROM notifications WHERE id = ? AND id IN (SELECT n.id FROM notifications n WHERE ${vis.sql})`
  ).run(id, ...vis.params);
  res.json({ message: 'Notification deleted.' });
});

export default router;
