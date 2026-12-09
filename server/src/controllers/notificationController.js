/**
 * SahyogCity Backend — Notification Controller
 *
 * Exposes endpoints for managing authenticated user in-app notifications.
 */

'use strict';

const notificationService = require('../services/notificationService');

/**
 * GET /api/v1/notifications
 * Lists recent notifications for the authenticated caller.
 */
async function listNotifications(req, res) {
  const userId = req.user.id;
  const { page, limit, is_read } = req.query;

  const data = await notificationService.getUserNotifications(userId, { page, limit, is_read });

  res.status(200).json({
    status: 'success',
    data,
  });
}

/**
 * GET /api/v1/notifications/unread-count
 * Returns total unread notification count for the authenticated caller.
 */
async function getUnreadCount(req, res) {
  const userId = req.user.id;

  const unreadCount = await notificationService.getUnreadNotificationCount(userId);

  res.status(200).json({
    status: 'success',
    data: {
      unreadCount,
    },
  });
}

/**
 * PATCH /api/v1/notifications/:id/read
 * Marks a specific notification as read.
 */
async function markAsRead(req, res) {
  const userId = req.user.id;
  const notificationId = req.params.id;

  const notification = await notificationService.markNotificationAsRead(notificationId, userId);

  if (!notification) {
    return res.status(404).json({
      status: 'error',
      error: 'NOTIFICATION_NOT_FOUND',
      message: 'Notification not found or access denied.',
    });
  }

  res.status(200).json({
    status: 'success',
    message: 'Notification marked as read.',
    data: notification,
  });
}

/**
 * POST /api/v1/notifications/mark-all-read
 * Marks all unread notifications as read.
 */
async function markAllAsRead(req, res) {
  const userId = req.user.id;

  const updatedCount = await notificationService.markAllNotificationsAsRead(userId);

  res.status(200).json({
    status: 'success',
    message: 'All notifications marked as read.',
    data: {
      markedCount: updatedCount,
    },
  });
}

module.exports = {
  listNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
};
