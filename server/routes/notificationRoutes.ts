import { Router, Response } from 'express';
import { db } from '../database/db';
import { authenticate, AuthenticatedRequest } from '../middleware/auth';

export const notificationRouter = Router();

// GET /api/notifications
notificationRouter.get('/', authenticate, (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const isStaffOrAdmin = ['STAFF', 'SUB_ADMIN', 'OUTLET_ADMIN', 'MAIN_ADMIN', 'ADMIN'].includes(user.role);
  const userNotifs = db.notifications
    .filter((n) => n.userId === user.id || (isStaffOrAdmin && n.userId === 'ALL_STAFF_AND_ADMIN'))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 40);

  const unreadCount = userNotifs.filter((n) => !n.isRead).length;

  return res.json({
    success: true,
    data: userNotifs,
    unreadCount,
  });
});

// POST /api/notifications/mark-read
notificationRouter.post('/mark-read', authenticate, async (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const isStaffOrAdmin = ['STAFF', 'SUB_ADMIN', 'OUTLET_ADMIN', 'MAIN_ADMIN', 'ADMIN'].includes(user.role);
  const { id } = req.body;

  const canAccessNotif = (userId: string) =>
    userId === user.id || (isStaffOrAdmin && userId === 'ALL_STAFF_AND_ADMIN');

  if (id) {
    const notif = db.notifications.find((n) => n.id === id && canAccessNotif(n.userId));
    if (notif) notif.isRead = true;
  } else {
    // Mark all read
    db.notifications.forEach((n) => {
      if (canAccessNotif(n.userId)) n.isRead = true;
    });
  }

  await db.save();
  return res.json({ success: true });
});
