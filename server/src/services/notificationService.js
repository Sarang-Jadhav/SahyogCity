/**
 * SahyogCity Backend — In-App Notification Service
 *
 * Provides transactional queries and state management for user notifications
 * stored in the PostgreSQL `notifications` table (Migration 004):
 * - User-scoped listing with pagination and read-filtering
 * - Unread count aggregation
 * - Individual and bulk read status transitions
 *
 * Security:
 * - All queries are strictly scoped to the authenticated user's ID
 * - 0 cross-user data leakage
 */

'use strict';

const { getPool } = require('../config/database');

/**
 * Retrieves paginated notifications for the authenticated user.
 *
 * @param {string} userId - Authenticated user UUID.
 * @param {object} options - { page = 1, limit = 20, is_read }
 * @returns {Promise<object>} { notifications, total, page, limit, unreadCount }
 */
async function getUserNotifications(userId, options = {}) {
  const pool = getPool();
  const page = Math.max(1, parseInt(options.page || '1', 10));
  const limit = Math.min(100, Math.max(1, parseInt(options.limit || '20', 10)));
  const offset = (page - 1) * limit;

  const conditions = ['user_id = $1'];
  const params = [userId];

  if (typeof options.is_read === 'boolean') {
    params.push(options.is_read);
    conditions.push(`is_read = $${params.length}`);
  } else if (options.is_read === 'true' || options.is_read === 'false') {
    params.push(options.is_read === 'true');
    conditions.push(`is_read = $${params.length}`);
  }

  const whereClause = conditions.join(' AND ');

  // Query notifications and unread count in parallel
  const [listRes, countRes, unreadRes] = await Promise.all([
    pool.query(
      `SELECT id, user_id, title, message, type, is_read, read_at, metadata, created_at, updated_at
       FROM notifications
       WHERE ${whereClause}
       ORDER BY created_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2};`,
      [...params, limit, offset]
    ),
    pool.query(
      `SELECT COUNT(*) AS total FROM notifications WHERE ${whereClause};`,
      params
    ),
    pool.query(
      `SELECT COUNT(*) AS unread_count FROM notifications WHERE user_id = $1 AND is_read = false;`,
      [userId]
    ),
  ]);

  const total = parseInt(countRes.rows[0]?.total || '0', 10);
  const unreadCount = parseInt(unreadRes.rows[0]?.unread_count || '0', 10);

  return {
    notifications: listRes.rows,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit) || 1,
    unreadCount,
  };
}

/**
 * Marks a single notification as read for the authenticated user.
 *
 * @param {string} notificationId - Notification UUID.
 * @param {string} userId - Authenticated user UUID.
 * @returns {Promise<object|null>} Updated notification record or null if not found.
 */
async function markNotificationAsRead(notificationId, userId) {
  const pool = getPool();

  const res = await pool.query(
    `UPDATE notifications
     SET is_read = true,
         read_at = COALESCE(read_at, NOW()),
         updated_at = NOW()
     WHERE id = $1 AND user_id = $2
     RETURNING id, user_id, title, message, type, is_read, read_at, metadata, created_at, updated_at;`,
    [notificationId, userId]
  );

  return res.rows[0] || null;
}

/**
 * Marks all unread notifications as read for the authenticated user.
 *
 * @param {string} userId - Authenticated user UUID.
 * @returns {Promise<number>} Number of marked notifications.
 */
async function markAllNotificationsAsRead(userId) {
  const pool = getPool();

  const res = await pool.query(
    `UPDATE notifications
     SET is_read = true,
         read_at = COALESCE(read_at, NOW()),
         updated_at = NOW()
     WHERE user_id = $1 AND is_read = false
     RETURNING id;`,
    [userId]
  );

  return res.rowCount || 0;
}

/**
 * Returns the count of unread notifications for the authenticated user.
 *
 * @param {string} userId - Authenticated user UUID.
 * @returns {Promise<number>} Unread count.
 */
async function getUnreadNotificationCount(userId) {
  const pool = getPool();

  const res = await pool.query(
    `SELECT COUNT(*) AS unread_count FROM notifications WHERE user_id = $1 AND is_read = false;`,
    [userId]
  );

  return parseInt(res.rows[0]?.unread_count || '0', 10);
}

module.exports = {
  getUserNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  getUnreadNotificationCount,
};
