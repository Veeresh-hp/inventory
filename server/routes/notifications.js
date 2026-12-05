import express from 'express';
import { execute, queryAll, queryOne } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

router.get('/', requireAuth, async (req, res) => {
  const type = String(req.query.type || '').trim();

  const rows = await queryAll(
    `SELECT n.*, p.name AS product_name, p.sku
     FROM notifications n
     LEFT JOIN products p ON p.id = n.product_id
     WHERE (n.user_id IS NULL OR n.user_id = $1) AND ($2 = '' OR n.type = $2)
     ORDER BY n.id DESC
     LIMIT 100`,
    [req.user.id, type]
  );

  const unreadCount = (
    await queryOne(
      'SELECT COUNT(*)::int AS count FROM notifications n WHERE (n.user_id IS NULL OR n.user_id = $1) AND n.is_read = 0',
      [req.user.id]
    )
  ).count;

  res.json({ notifications: rows, unreadCount });
});

router.patch('/read-all', requireAuth, async (req, res) => {
  await execute(
    'UPDATE notifications SET is_read = 1 WHERE is_read = 0 AND (user_id IS NULL OR user_id = $1)',
    [req.user.id]
  );
  res.json({ message: 'All notifications marked as read.' });
});

router.patch('/:id/read', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  await execute(
    'UPDATE notifications SET is_read = 1 WHERE id = $1 AND (user_id IS NULL OR user_id = $2)',
    [id, req.user.id]
  );
  res.json({ message: 'Notification marked as read.' });
});

router.delete('/:id', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  await execute(
    'DELETE FROM notifications WHERE id = $1 AND (user_id IS NULL OR user_id = $2)',
    [id, req.user.id]
  );
  res.json({ message: 'Notification deleted.' });
});

export default router;
