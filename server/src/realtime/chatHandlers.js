/**
 * SahyogCity Realtime — Socket.IO Chat Handlers
 *
 * Implements real-time messaging and read-state synchronization over Socket.IO:
 * - Realtime message dispatch: Validates, authorizes, persists in PostgreSQL, then broadcasts to authorized complaint room.
 * - Realtime read-state tracking: Updates authenticated user's last_read_at timestamp and emits read receipt.
 * - Strict anti-spoofing: All sender and participant identities derived from socket.user.id.
 * - Non-throwing, failure-isolated execution.
 */

'use strict';

const { SOCKET_EVENTS } = require('./events');
const emitter = require('./emitter');
const chatService = require('../services/chatService');
const { revalidateSocketSession } = require('./socketAuth');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Registers real-time chat event handlers on an authenticated Socket.IO connection.
 *
 * @param {import('socket.io').Socket} socket - Authenticated socket instance.
 */
function registerChatHandlers(socket) {
  const user = socket.user;

  // 1. Handle incoming chat message dispatch from authenticated client
  const handleSendMessage = async (payload, callback) => {
    try {
      if (!user || !user.id) {
        const errorResponse = {
          status: 'error',
          error: 'UNAUTHORIZED',
          message: 'Authentication context is required to send messages.',
        };
        socket.emit(SOCKET_EVENTS.ERROR, errorResponse);
        if (typeof callback === 'function') callback(errorResponse);
        return;
      }

      const complaintId = payload?.complaintId || payload?.complaint_id;
      const message = payload?.message;
      const messageType = payload?.messageType || payload?.message_type || 'TEXT';

      // Validate complaintId format
      if (!complaintId || typeof complaintId !== 'string' || !UUID_REGEX.test(complaintId.trim())) {
        const errorResponse = {
          status: 'error',
          error: 'VALIDATION_ERROR',
          message: 'A valid complaint UUID is required to send chat messages.',
        };
        socket.emit(SOCKET_EVENTS.ERROR, errorResponse);
        if (typeof callback === 'function') callback(errorResponse);
        return;
      }

      // Validate message content
      if (message === undefined || message === null) {
        const errorResponse = {
          status: 'error',
          error: 'VALIDATION_ERROR',
          message: 'Message content is required.',
        };
        socket.emit(SOCKET_EVENTS.ERROR, errorResponse);
        if (typeof callback === 'function') callback(errorResponse);
        return;
      }

      if (typeof message !== 'string') {
        const errorResponse = {
          status: 'error',
          error: 'VALIDATION_ERROR',
          message: 'Message must be a string.',
        };
        socket.emit(SOCKET_EVENTS.ERROR, errorResponse);
        if (typeof callback === 'function') callback(errorResponse);
        return;
      }

      const trimmedMessage = message.trim();
      if (trimmedMessage.length === 0) {
        const errorResponse = {
          status: 'error',
          error: 'VALIDATION_ERROR',
          message: 'Message cannot be empty or whitespace-only.',
        };
        socket.emit(SOCKET_EVENTS.ERROR, errorResponse);
        if (typeof callback === 'function') callback(errorResponse);
        return;
      }

      if (message.length > 2000) {
        const errorResponse = {
          status: 'error',
          error: 'VALIDATION_ERROR',
          message: 'Message must not exceed 2000 characters.',
        };
        socket.emit(SOCKET_EVENTS.ERROR, errorResponse);
        if (typeof callback === 'function') callback(errorResponse);
        return;
      }

      // Revalidate live user status, role, and department before persisting message
      const activeUser = await revalidateSocketSession(socket, callback);
      if (!activeUser) {
        return;
      }

      // Persist in PostgreSQL (Database is the source of truth, enforcing complaint-level RBAC)
      const persistedMessage = await chatService.sendChatMessage(complaintId.trim(), activeUser, {
        message: trimmedMessage,
        messageType,
      });

      // Broadcast persisted message to authorized complaint room (POST-COMMIT)
      emitter.emitChatMessageReceived(complaintId.trim(), persistedMessage);

      // Acknowledge sending client with full message record
      const successResponse = {
        status: 'success',
        message: 'Message sent successfully.',
        data: {
          message: persistedMessage,
        },
      };

      if (typeof callback === 'function') callback(successResponse);
    } catch (err) {
      const errorResponse = {
        status: 'error',
        error: err.code || 'CHAT_ERROR',
        message: err.message || 'Failed to send chat message.',
      };
      socket.emit(SOCKET_EVENTS.ERROR, errorResponse);
      if (typeof callback === 'function') callback(errorResponse);
    }
  };

  // Register primary event and convenience alias
  socket.on(SOCKET_EVENTS.CHAT_MESSAGE_SENT, handleSendMessage);
  socket.on('chat:send_message', handleSendMessage);

  // 2. Handle conversation read-receipt synchronization
  const handleMarkRead = async (payload, callback) => {
    try {
      if (!user || !user.id) {
        const errorResponse = {
          status: 'error',
          error: 'UNAUTHORIZED',
          message: 'Authentication context is required to update read state.',
        };
        socket.emit(SOCKET_EVENTS.ERROR, errorResponse);
        if (typeof callback === 'function') callback(errorResponse);
        return;
      }

      const complaintId = payload?.complaintId || payload?.complaint_id;

      if (!complaintId || typeof complaintId !== 'string' || !UUID_REGEX.test(complaintId.trim())) {
        const errorResponse = {
          status: 'error',
          error: 'VALIDATION_ERROR',
          message: 'A valid complaint UUID is required to update read state.',
        };
        socket.emit(SOCKET_EVENTS.ERROR, errorResponse);
        if (typeof callback === 'function') callback(errorResponse);
        return;
      }

      // Revalidate live user status, role, and department before updating read receipt
      const activeUser = await revalidateSocketSession(socket, callback);
      if (!activeUser) {
        return;
      }

      // Update caller's last_read_at in PostgreSQL
      const readState = await chatService.markConversationAsRead(complaintId.trim(), activeUser);

      // Broadcast read receipt event to authorized complaint room
      emitter.emitChatMessageRead(complaintId.trim(), {
        ...readState,
        userName: activeUser.name || null,
        userRole: activeUser.role || null,
      });

      const successResponse = {
        status: 'success',
        message: 'Chat marked as read.',
        data: readState,
      };

      if (typeof callback === 'function') callback(successResponse);
    } catch (err) {
      const errorResponse = {
        status: 'error',
        error: err.code || 'CHAT_ERROR',
        message: err.message || 'Failed to update read state.',
      };
      socket.emit(SOCKET_EVENTS.ERROR, errorResponse);
      if (typeof callback === 'function') callback(errorResponse);
    }
  };

  // Register primary event and convenience alias
  socket.on(SOCKET_EVENTS.CHAT_MESSAGE_READ, handleMarkRead);
  socket.on('chat:mark_read', handleMarkRead);
}

module.exports = {
  registerChatHandlers,
};
