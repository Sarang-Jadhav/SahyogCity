/**
 * SahyogCity Backend — Notification Routes
 *
 * Base Route: /api/v1/notifications
 *
 * Endpoints:
 * - GET   /                 -> List paginated notifications for caller
 * - GET   /unread-count     -> Get total unread count for caller
 * - PATCH /:id/read         -> Mark single notification as read
 * - POST  /mark-all-read    -> Mark all notifications as read for caller
 */

'use strict';

const express = require('express');
const router = express.Router();

const notificationController = require('../controllers/notificationController');
const {
  validateListNotifications,
  validateNotificationId,
} = require('../validators/notificationValidator');
const { authenticate } = require('../middleware/auth');

// All notification endpoints strictly require authentication
router.use(authenticate);

router.get('/', validateListNotifications, notificationController.listNotifications);
router.get('/unread-count', notificationController.getUnreadCount);
router.patch('/:id/read', validateNotificationId, notificationController.markAsRead);
router.post('/mark-all-read', notificationController.markAllAsRead);

module.exports = router;
