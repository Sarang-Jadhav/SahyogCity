/**
 * SahyogCity Backend — Complaint Chat Controller
 *
 * Handles HTTP requests for complaint-related chat conversations and messages:
 * - GET  /api/v1/complaints/:id/chat          -> Get conversation & participants
 * - POST /api/v1/complaints/:id/chat          -> Create or get conversation
 * - GET  /api/v1/complaints/:id/chat/messages -> Paginated message history
 * - POST /api/v1/complaints/:id/chat/messages -> Post a persistent message
 */

'use strict';

const chatService = require('../services/chatService');
const emitter = require('../realtime/emitter');

/**
 * Retrieves the chat conversation and participants for a complaint (GET /:id/chat).
 */
async function getComplaintConversation(req, res) {
  const complaintId = req.params.id;
  const user = req.user;

  const conversation = await chatService.getConversation(complaintId, user);

  res.status(200).json({
    status: 'success',
    data: conversation,
  });
}

/**
 * Creates or retrieves the chat conversation for a complaint (POST /:id/chat).
 */
async function createComplaintConversation(req, res) {
  const complaintId = req.params.id;
  const user = req.user;

  const conversation = await chatService.getOrCreateConversation(complaintId, user);

  res.status(200).json({
    status: 'success',
    data: conversation,
  });
}

/**
 * Retrieves paginated messages for a complaint's chat conversation (GET /:id/chat/messages).
 */
async function getChatMessages(req, res) {
  const complaintId = req.params.id;
  const user = req.user;
  const { page, limit } = req.query;

  const result = await chatService.getChatMessages(complaintId, user, { page, limit });

  res.status(200).json({
    status: 'success',
    data: result,
  });
}

/**
 * Posts a new persistent message in a complaint's chat conversation (POST /:id/chat/messages).
 */
async function sendChatMessage(req, res) {
  const complaintId = req.params.id;
  const user = req.user;
  const { message, message_type } = req.body || {};

  const createdMessage = await chatService.sendChatMessage(complaintId, user, {
    message,
    messageType: message_type,
  });

  // Broadcast to authorized complaint room in real-time (post-commit)
  emitter.emitChatMessageReceived(complaintId, createdMessage);

  res.status(201).json({
    status: 'success',
    message: 'Message sent successfully.',
    data: {
      message: createdMessage,
    },
  });
}

/**
 * Marks a complaint conversation as read for the authenticated caller (POST /:id/chat/read).
 */
async function markChatRead(req, res) {
  const complaintId = req.params.id;
  const user = req.user;

  const readState = await chatService.markConversationAsRead(complaintId, user);

  // Broadcast read-state receipt event to complaint room
  emitter.emitChatMessageRead(complaintId, {
    ...readState,
    userName: user.name || null,
    userRole: user.role || null,
  });

  res.status(200).json({
    status: 'success',
    message: 'Chat marked as read.',
    data: readState,
  });
}

/**
 * Retrieves unread message count for the authenticated caller (GET /:id/chat/unread).
 */
async function getChatUnreadCount(req, res) {
  const complaintId = req.params.id;
  const user = req.user;

  const unreadData = await chatService.getUnreadMessageCount(complaintId, user);

  res.status(200).json({
    status: 'success',
    data: unreadData,
  });
}

module.exports = {
  getComplaintConversation,
  createComplaintConversation,
  getChatMessages,
  sendChatMessage,
  markChatRead,
  getChatUnreadCount,
};
