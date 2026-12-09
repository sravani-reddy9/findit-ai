import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  getNotificationById,
  listNotificationsForUser,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/dataStore.js';

export const notificationsRouter = Router();

notificationsRouter.get('/', authenticate, async (req, res, next) => {
  try {
    const notifications = await listNotificationsForUser(req.user.uid);
    const unreadCount = notifications.filter((n) => !n.read).length;
    res.status(200).json({
      notifications,
      unreadCount,
      total: notifications.length,
    });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.patch('/read-all', authenticate, async (req, res, next) => {
  try {
    const updatedCount = await markAllNotificationsRead(req.user.uid);
    res.status(200).json({ updatedCount });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.patch('/:notificationId/read', authenticate, async (req, res, next) => {
  try {
    const existing = await getNotificationById(req.params.notificationId);
    if (!existing) {
      throw new AppError('Notification not found.', 404, 'NOTIFICATION_NOT_FOUND');
    }

    if (existing.userId !== req.user.uid) {
      throw new AppError('You are not authorized to modify this notification.', 403, 'FORBIDDEN');
    }

    const updated = await markNotificationRead(req.params.notificationId);
    res.status(200).json({ notification: updated });
  } catch (err) {
    next(err);
  }
});
