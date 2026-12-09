/**
 * SahyogCity Backend — Chat Service
 *
 * Implements persistent complaint-related conversation and messaging operations:
 * - Conversation creation and retrieval with automatic participant management
 * - Strict complaint-scoped RBAC authorization (Citizen, Officer, Head, Admin)
 * - Deterministic paginated message retrieval
 * - Transactional, sanitized message dispatching
 *
 * All queries are strictly parameterized for PostgreSQL and SQL-injection safe.
 */

'use strict';

const { getPool } = require('../config/database');
const complaintService = require('./complaintService');

function createError(message, statusCode = 400, code = 'CHAT_ERROR') {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

/**
 * Normalizes user context object to ensure id and role properties are present.
 */
function normalizeUser(user) {
  if (!user) {
    throw createError('Authentication context is required.', 401, 'UNAUTHORIZED');
  }
  return {
    id: user.id || user.sub,
    role: user.role || user.role_id,
    email: user.email,
  };
}

/**
 * Standard SELECT projection for chat messages with sender joins.
 */
const CHAT_MESSAGE_SELECT = `
  m.id,
  m.conversation_id,
  m.sender_id,
  u.name AS sender_name,
  u.email AS sender_email,
  u.role_id AS sender_role,
  o.badge_number AS sender_badge_number,
  o.designation AS sender_designation,
  m.message,
  m.message_type,
  m.metadata,
  m.created_at,
  m.updated_at
`;

/**
 * Helper to fetch participants of a conversation.
 *
 * @param {import('pg').PoolClient|import('pg').Pool} client - Database client or pool.
 * @param {string} conversationId - Conversation UUID.
 * @returns {Promise<Array>} List of participants.
 */
async function fetchConversationParticipants(client, conversationId) {
  const query = `
    SELECT 
      cp.id,
      cp.conversation_id,
      cp.user_id,
      u.name AS user_name,
      u.email AS user_email,
      u.role_id AS user_role,
      o.badge_number AS officer_badge_number,
      o.designation AS officer_designation,
      cp.role AS participant_role,
      cp.joined_at,
      cp.last_read_at
    FROM conversation_participants cp
    JOIN users u ON u.id = cp.user_id
    LEFT JOIN officers o ON o.user_id = u.id
    WHERE cp.conversation_id = $1
    ORDER BY cp.joined_at ASC;
  `;
  const res = await client.query(query, [conversationId]);
  return res.rows;
}

/**
 * Retrieves the authorized conversation for a complaint, or creates it if not yet existing.
 *
 * @param {string} complaintId - Complaint UUID.
 * @param {object} user - Authenticated user context { id, role }.
 * @returns {Promise<object>} Complete conversation record with participants.
 */
async function getOrCreateConversation(complaintId, user) {
  const u = normalizeUser(user);
  // 1. Enforce Complaint Authorization
  const complaint = await complaintService.getComplaintById(complaintId, u);

  const pool = getPool();
  const checkRes = await pool.query(
    'SELECT id, complaint_id, title, is_active, created_at, updated_at FROM complaint_conversations WHERE complaint_id = $1;',
    [complaintId]
  );

  if (checkRes.rows.length > 0) {
    const conv = checkRes.rows[0];

    // Ensure current caller is enrolled as a participant if not yet present
    await pool.query(`
      INSERT INTO conversation_participants (conversation_id, user_id, role)
      VALUES ($1, $2, $3)
      ON CONFLICT (conversation_id, user_id) DO NOTHING;
    `, [conv.id, u.id, u.role]);

    const participants = await fetchConversationParticipants(pool, conv.id);
    return {
      ...conv,
      complaint_title: complaint.title,
      complaint_status: complaint.status,
      participants,
    };
  }

  // Conversation does not exist; create it in a transaction with initial participants
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const insertConvQuery = `
      INSERT INTO complaint_conversations (complaint_id, title)
      VALUES ($1, $2)
      RETURNING id, complaint_id, title, is_active, created_at, updated_at;
    `;
    const convRes = await client.query(insertConvQuery, [complaintId, complaint.title]);
    const newConv = convRes.rows[0];

    // 1. Add citizen owner
    await client.query(`
      INSERT INTO conversation_participants (conversation_id, user_id, role)
      VALUES ($1, $2, 'citizen')
      ON CONFLICT (conversation_id, user_id) DO NOTHING;
    `, [newConv.id, complaint.citizen_id]);

    // 2. Add assigned officer if present
    if (complaint.assigned_officer_id) {
      const offRes = await client.query('SELECT user_id FROM officers WHERE id = $1;', [complaint.assigned_officer_id]);
      if (offRes.rows.length > 0) {
        await client.query(`
          INSERT INTO conversation_participants (conversation_id, user_id, role)
          VALUES ($1, $2, 'officer')
          ON CONFLICT (conversation_id, user_id) DO NOTHING;
        `, [newConv.id, offRes.rows[0].user_id]);
      }
    }

    // 3. Add caller if staff/admin and not already added
    if (u.id !== complaint.citizen_id) {
      await client.query(`
        INSERT INTO conversation_participants (conversation_id, user_id, role)
        VALUES ($1, $2, $3)
        ON CONFLICT (conversation_id, user_id) DO NOTHING;
      `, [newConv.id, u.id, u.role]);
    }

    await client.query('COMMIT');

    const participants = await fetchConversationParticipants(pool, newConv.id);
    return {
      ...newConv,
      complaint_title: complaint.title,
      complaint_status: complaint.status,
      participants,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Retrieves the conversation for a complaint without automatically creating it if missing.
 *
 * @param {string} complaintId - Complaint UUID.
 * @param {object} user - Authenticated user context { id, role }.
 * @returns {Promise<object>} Conversation record with participants.
 */
async function getConversation(complaintId, user) {
  const u = normalizeUser(user);
  const complaint = await complaintService.getComplaintById(complaintId, u);
  const pool = getPool();

  const convRes = await pool.query(
    'SELECT id, complaint_id, title, is_active, created_at, updated_at FROM complaint_conversations WHERE complaint_id = $1;',
    [complaintId]
  );

  if (convRes.rows.length === 0) {
    throw createError('No chat conversation found for this complaint.', 404, 'CONVERSATION_NOT_FOUND');
  }

  const conv = convRes.rows[0];
  const participants = await fetchConversationParticipants(pool, conv.id);

  const unreadRes = await pool.query(`
    SELECT COUNT(*)::INTEGER AS unread_count
    FROM chat_messages m
    LEFT JOIN conversation_participants cp ON cp.conversation_id = m.conversation_id AND cp.user_id = $2
    WHERE m.conversation_id = $1
      AND m.sender_id != $2
      AND (cp.last_read_at IS NULL OR m.created_at > cp.last_read_at);
  `, [conv.id, u.id]);
  const unreadCount = unreadRes.rows[0]?.unread_count || 0;

  return {
    ...conv,
    complaint_title: complaint.title,
    complaint_status: complaint.status,
    unread_count: unreadCount,
    participants,
  };
}

/**
 * Retrieves paginated messages for an authorized complaint conversation.
 *
 * @param {string} complaintId - Complaint UUID.
 * @param {object} user - Authenticated caller { id, role }.
 * @param {object} options - Pagination filters { page, limit }.
 * @returns {Promise<object>} Paginated messages list.
 */
async function getChatMessages(complaintId, user, { page = 1, limit = 20 } = {}) {
  const u = normalizeUser(user);
  const complaint = await complaintService.getComplaintById(complaintId, u);
  const pool = getPool();

  const convRes = await pool.query(
    'SELECT id FROM complaint_conversations WHERE complaint_id = $1;',
    [complaintId]
  );

  if (convRes.rows.length === 0) {
    return {
      conversationId: null,
      complaintId,
      total: 0,
      page,
      limit,
      totalPages: 0,
      messages: [],
    };
  }

  const conversationId = convRes.rows[0].id;

  // 1. Count total messages
  const countRes = await pool.query(
    'SELECT COUNT(*)::INTEGER AS total FROM chat_messages WHERE conversation_id = $1;',
    [conversationId]
  );
  const total = countRes.rows[0]?.total || 0;
  const totalPages = Math.ceil(total / limit);
  const offset = (page - 1) * limit;

  // 2. Fetch page of messages (Deterministic chronological order)
  const messagesQuery = `
    SELECT ${CHAT_MESSAGE_SELECT}
    FROM chat_messages m
    JOIN users u ON u.id = m.sender_id
    LEFT JOIN officers o ON o.user_id = u.id
    WHERE m.conversation_id = $1
    ORDER BY m.created_at ASC
    LIMIT $2 OFFSET $3;
  `;

  const messagesRes = await pool.query(messagesQuery, [conversationId, limit, offset]);

  return {
    conversationId,
    complaintId,
    total,
    page,
    limit,
    totalPages,
    messages: messagesRes.rows,
  };
}

/**
 * Sends a new persistent message in the complaint conversation.
 *
 * @param {string} complaintId - Complaint UUID.
 * @param {object} user - Authenticated sender { id, role }.
 * @param {object} params
 * @param {string} params.message - Message text.
 * @param {string} [params.messageType='TEXT']
 * @returns {Promise<object>} Created message record with sender details.
 */
async function sendChatMessage(complaintId, user, { message, messageType = 'TEXT' } = {}) {
  if (!message || typeof message !== 'string' || message.trim().length === 0) {
    throw createError('Message content is required and cannot be empty.', 400, 'VALIDATION_ERROR');
  }

  const trimmedMessage = message.trim();
  if (trimmedMessage.length > 2000) {
    throw createError('Message must not exceed 2000 characters.', 400, 'VALIDATION_ERROR');
  }

  const u = normalizeUser(user);

  // 1. Enforce complaint authorization
  await complaintService.getComplaintById(complaintId, u);

  // 2. Get or create conversation
  const conv = await getOrCreateConversation(complaintId, u);
  const conversationId = conv.id;

  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Ensure sender is a recorded participant
    await client.query(`
      INSERT INTO conversation_participants (conversation_id, user_id, role)
      VALUES ($1, $2, $3)
      ON CONFLICT (conversation_id, user_id) DO NOTHING;
    `, [conversationId, u.id, u.role]);

    // Insert chat message
    const insertMsgQuery = `
      INSERT INTO chat_messages (conversation_id, sender_id, message, message_type)
      VALUES ($1, $2, $3, $4)
      RETURNING id;
    `;
    const insertRes = await client.query(insertMsgQuery, [
      conversationId,
      u.id,
      trimmedMessage,
      messageType || 'TEXT',
    ]);
    const messageId = insertRes.rows[0].id;

    // Touch conversation updated_at
    await client.query(
      'UPDATE complaint_conversations SET updated_at = NOW() WHERE id = $1;',
      [conversationId]
    );

    await client.query('COMMIT');

    // Retrieve complete message with joined sender projection
    const fullMsgQuery = `
      SELECT ${CHAT_MESSAGE_SELECT}
      FROM chat_messages m
      JOIN users u ON u.id = m.sender_id
      LEFT JOIN officers o ON o.user_id = u.id
      WHERE m.id = $1;
    `;
    const fullMsgRes = await pool.query(fullMsgQuery, [messageId]);

    return fullMsgRes.rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Updates the calling user's last_read_at timestamp for a complaint's conversation.
 *
 * @param {string} complaintId - Complaint UUID.
 * @param {object} user - Authenticated caller { id, role }.
 * @returns {Promise<object>} Read state record { conversationId, complaintId, userId, role, lastReadAt }.
 */
async function markConversationAsRead(complaintId, user) {
  const u = normalizeUser(user);
  await complaintService.getComplaintById(complaintId, u);

  const pool = getPool();
  const conv = await getOrCreateConversation(complaintId, u);
  const conversationId = conv.id;

  const updateQuery = `
    INSERT INTO conversation_participants (conversation_id, user_id, role, last_read_at)
    VALUES ($1, $2, $3, NOW())
    ON CONFLICT (conversation_id, user_id)
    DO UPDATE SET last_read_at = NOW(), updated_at = NOW()
    RETURNING id, conversation_id, user_id, role, last_read_at;
  `;

  const res = await pool.query(updateQuery, [conversationId, u.id, u.role]);
  const participant = res.rows[0];

  return {
    conversationId,
    complaintId,
    userId: u.id,
    role: u.role,
    lastReadAt: participant.last_read_at,
  };
}

/**
 * Calculates unread message count for the calling user in a complaint's conversation.
 *
 * @param {string} complaintId - Complaint UUID.
 * @param {object} user - Authenticated caller { id, role }.
 * @returns {Promise<object>} Unread count details { conversationId, complaintId, unreadCount, lastReadAt }.
 */
async function getUnreadMessageCount(complaintId, user) {
  const u = normalizeUser(user);
  await complaintService.getComplaintById(complaintId, u);

  const pool = getPool();
  const convRes = await pool.query(
    'SELECT id FROM complaint_conversations WHERE complaint_id = $1;',
    [complaintId]
  );

  if (convRes.rows.length === 0) {
    return {
      conversationId: null,
      complaintId,
      unreadCount: 0,
      lastReadAt: null,
    };
  }

  const conversationId = convRes.rows[0].id;

  // Fetch participant's last_read_at
  const partRes = await pool.query(
    'SELECT last_read_at FROM conversation_participants WHERE conversation_id = $1 AND user_id = $2;',
    [conversationId, u.id]
  );

  const lastReadAt = partRes.rows[0]?.last_read_at || null;

  // Count unread messages sent by others after last_read_at (or all messages if never read)
  const countQuery = `
    SELECT COUNT(*)::INTEGER AS unread_count
    FROM chat_messages
    WHERE conversation_id = $1
      AND sender_id != $2
      AND ($3::TIMESTAMPTZ IS NULL OR created_at > $3);
  `;

  const countRes = await pool.query(countQuery, [conversationId, u.id, lastReadAt]);
  const unreadCount = countRes.rows[0]?.unread_count || 0;

  return {
    conversationId,
    complaintId,
    unreadCount,
    lastReadAt,
  };
}

module.exports = {
  getOrCreateConversation,
  getConversation,
  getChatMessages,
  sendChatMessage,
  markConversationAsRead,
  getUnreadMessageCount,
};
