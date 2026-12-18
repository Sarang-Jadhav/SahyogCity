/**
 * SahyogCity Client Realtime — Socket.IO Client Manager
 *
 * Provides connection initialization, authentication payload delivery,
 * and promise-based authorized room management for React components.
 */

import { io } from 'socket.io-client';
import { SOCKET_EVENTS } from './events';

// Canonical browser WebSocket origin: VITE_SOCKET_URL (fallback to legacy VITE_WS_BASE_URL)
const configuredSocketUrl =
  (import.meta.env.VITE_SOCKET_URL || '').trim() ||
  (import.meta.env.VITE_WS_BASE_URL || '').trim();
const DEFAULT_SERVER_URL = configuredSocketUrl || 'http://localhost:3000';

const TERMINAL_AUTH_ERROR_CODES = new Set([
  'UNAUTHORIZED',
  'INVALID_TOKEN',
  'TOKEN_EXPIRED',
  'TOKEN_REVOKED',
  'ACCOUNT_DEACTIVATED',
  'USER_NOT_FOUND',
  'OFFICER_NOT_FOUND',
  'DEPARTMENT_INACTIVE',
  'SESSION_INVALIDATED',
]);

/**
 * Creates an authenticated Socket.IO connection to the /realtime namespace.
 * Disables reconnect loops automatically if the server rejects or terminates the
 * connection due to an expired, revoked, or invalid auth state.
 *
 * @param {string} token - JWT Access Token.
 * @param {string} [serverUrl=DEFAULT_SERVER_URL] - Backend server origin.
 * @param {object} [options={}]
 * @param {Function} [options.onAuthError] - Optional callback invoked once on terminal auth errors.
 * @returns {import('socket.io-client').Socket} Connected socket instance.
 */
export function createRealtimeSocket(token, serverUrl = DEFAULT_SERVER_URL, options = {}) {
  if (!token) {
    throw new Error('Access token is required to initialize realtime socket.');
  }

  const cleanUrl = (serverUrl || DEFAULT_SERVER_URL).replace(/\/api\/v1\/?$/, '').replace(/\/$/, '');
  const realtimeUrl = `${cleanUrl}/realtime`;

  const socket = io(realtimeUrl, {
    auth: {
      token,
    },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: 5,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    autoConnect: true,
  });

  let authErrorHandled = false;
  const handleTerminalAuthError = (errorCode, payload) => {
    if (!errorCode || !TERMINAL_AUTH_ERROR_CODES.has(errorCode)) {
      return;
    }

    if (socket.io && socket.io.opts) {
      socket.io.opts.reconnection = false;
    }

    if (!authErrorHandled) {
      authErrorHandled = true;
      if (typeof options?.onAuthError === 'function') {
        try {
          options.onAuthError(errorCode, payload);
        } catch (_) {}
      }
    }

    if (socket.connected || socket.active) {
      socket.disconnect();
    }
  };

  socket.on(SOCKET_EVENTS.CONNECT_ERROR, (err) => {
    const code = err?.data?.error || err?.error || null;
    handleTerminalAuthError(code, err?.data || err);
  });

  socket.on(SOCKET_EVENTS.ERROR, (payload) => {
    const code = payload?.error || null;
    handleTerminalAuthError(code, payload);
  });

  return socket;
}

/**
 * Sends a request to join an authorized complaint room.
 *
 * @param {import('socket.io-client').Socket} socket - Active socket.
 * @param {string} complaintId - Complaint UUID.
 * @returns {Promise<object>} Server acknowledgment response.
 */
export function joinComplaintRoom(socket, complaintId) {
  return new Promise((resolve, reject) => {
    if (!socket || !socket.connected) {
      return reject(new Error('Socket is not connected.'));
    }

    socket.emit(SOCKET_EVENTS.ROOM_JOIN_COMPLAINT, { complaintId }, (response) => {
      if (response && response.status === 'success') {
        resolve(response.data);
      } else {
        const error = new Error(response?.message || 'Failed to join complaint room.');
        error.code = response?.error || 'ROOM_JOIN_ERROR';
        reject(error);
      }
    });
  });
}

/**
 * Sends a request to leave a complaint room.
 *
 * @param {import('socket.io-client').Socket} socket - Active socket.
 * @param {string} complaintId - Complaint UUID.
 * @returns {Promise<object>} Server acknowledgment response.
 */
export function leaveComplaintRoom(socket, complaintId) {
  return new Promise((resolve) => {
    if (!socket || !socket.connected) {
      return resolve({ status: 'disconnected' });
    }

    socket.emit(SOCKET_EVENTS.ROOM_LEAVE_COMPLAINT, { complaintId }, (response) => {
      resolve(response?.data || response);
    });
  });
}

/**
 * Subscribes to incoming in-app notifications.
 *
 * @param {import('socket.io-client').Socket} socket
 * @param {Function} callback - (payload: { event, timestamp, data }) => void
 * @returns {Function} Unsubscribe cleanup function
 */
export function onNotification(socket, callback) {
  if (!socket || !callback) return () => {};
  socket.on(SOCKET_EVENTS.NOTIFICATION_NEW, callback);
  return () => socket.off(SOCKET_EVENTS.NOTIFICATION_NEW, callback);
}

/**
 * Subscribes to complaint lifecycle status transitions.
 *
 * @param {import('socket.io-client').Socket} socket
 * @param {Function} callback - (payload: { event, timestamp, data }) => void
 * @returns {Function} Unsubscribe cleanup function
 */
export function onComplaintStatusChange(socket, callback) {
  if (!socket || !callback) return () => {};
  socket.on(SOCKET_EVENTS.COMPLAINT_STATUS_CHANGED, callback);
  return () => socket.off(SOCKET_EVENTS.COMPLAINT_STATUS_CHANGED, callback);
}

/**
 * Subscribes to officer assignment/reassignment events.
 *
 * @param {import('socket.io-client').Socket} socket
 * @param {Function} callback - (payload: { event, timestamp, data }) => void
 * @returns {Function} Unsubscribe cleanup function
 */
export function onComplaintAssigned(socket, callback) {
  if (!socket || !callback) return () => {};
  socket.on(SOCKET_EVENTS.COMPLAINT_ASSIGNED, callback);
  return () => socket.off(SOCKET_EVENTS.COMPLAINT_ASSIGNED, callback);
}

/**
 * Subscribes to complaint escalation events.
 *
 * @param {import('socket.io-client').Socket} socket
 * @param {Function} callback - (payload: { event, timestamp, data }) => void
 * @returns {Function} Unsubscribe cleanup function
 */
export function onComplaintEscalated(socket, callback) {
  if (!socket || !callback) return () => {};
  socket.on(SOCKET_EVENTS.COMPLAINT_ESCALATED, callback);
  return () => socket.off(SOCKET_EVENTS.COMPLAINT_ESCALATED, callback);
}

/**
 * Subscribes to complaint resolution events.
 *
 * @param {import('socket.io-client').Socket} socket
 * @param {Function} callback - (payload: { event, timestamp, data }) => void
 * @returns {Function} Unsubscribe cleanup function
 */
export function onComplaintResolved(socket, callback) {
  if (!socket || !callback) return () => {};
  socket.on(SOCKET_EVENTS.COMPLAINT_RESOLVED, callback);
  return () => socket.off(SOCKET_EVENTS.COMPLAINT_RESOLVED, callback);
}

/**
 * Subscribes to complaint closed events.
 *
 * @param {import('socket.io-client').Socket} socket
 * @param {Function} callback - (payload: { event, timestamp, data }) => void
 * @returns {Function} Unsubscribe cleanup function
 */
export function onComplaintClosed(socket, callback) {
  if (!socket || !callback) return () => {};
  socket.on(SOCKET_EVENTS.COMPLAINT_CLOSED, callback);
  return () => socket.off(SOCKET_EVENTS.COMPLAINT_CLOSED, callback);
}

/**
 * Subscribes to complaint reopened events.
 *
 * @param {import('socket.io-client').Socket} socket
 * @param {Function} callback - (payload: { event, timestamp, data }) => void
 * @returns {Function} Unsubscribe cleanup function
 */
export function onComplaintReopened(socket, callback) {
  if (!socket || !callback) return () => {};
  socket.on(SOCKET_EVENTS.COMPLAINT_REOPENED, callback);
  return () => socket.off(SOCKET_EVENTS.COMPLAINT_REOPENED, callback);
}

/**
 * Sends a real-time chat message via Socket.IO.
 *
 * @param {import('socket.io-client').Socket} socket
 * @param {object} params
 * @param {string} params.complaintId - Complaint UUID.
 * @param {string} params.message - Message content.
 * @param {string} [params.messageType='TEXT']
 * @returns {Promise<object>} Server acknowledgment response.
 */
export function sendChatMessage(socket, { complaintId, message, messageType = 'TEXT' }) {
  return new Promise((resolve, reject) => {
    if (!socket || !socket.connected) {
      return reject(new Error('Socket is not connected.'));
    }

    socket.emit(
      SOCKET_EVENTS.CHAT_MESSAGE_SENT,
      { complaintId, message, messageType },
      (response) => {
        if (response && response.status === 'success') {
          resolve(response.data);
        } else {
          const error = new Error(response?.message || 'Failed to send chat message.');
          error.code = response?.error || 'CHAT_ERROR';
          reject(error);
        }
      }
    );
  });
}

/**
 * Subscribes to incoming real-time chat messages for joined complaint rooms.
 *
 * @param {import('socket.io-client').Socket} socket
 * @param {Function} callback - (payload: { event, timestamp, data }) => void
 * @returns {Function} Unsubscribe cleanup function
 */
export function onChatMessage(socket, callback) {
  if (!socket || !callback) return () => {};
  socket.on(SOCKET_EVENTS.CHAT_MESSAGE_RECEIVED, callback);
  return () => socket.off(SOCKET_EVENTS.CHAT_MESSAGE_RECEIVED, callback);
}

/**
 * Sends a real-time mark-as-read request for a complaint conversation.
 *
 * @param {import('socket.io-client').Socket} socket
 * @param {object} params
 * @param {string} params.complaintId - Complaint UUID.
 * @returns {Promise<object>} Server acknowledgment response.
 */
export function markChatRead(socket, { complaintId }) {
  return new Promise((resolve, reject) => {
    if (!socket || !socket.connected) {
      return reject(new Error('Socket is not connected.'));
    }

    socket.emit(SOCKET_EVENTS.CHAT_MESSAGE_READ, { complaintId }, (response) => {
      if (response && response.status === 'success') {
        resolve(response.data);
      } else {
        const error = new Error(response?.message || 'Failed to mark chat as read.');
        error.code = response?.error || 'CHAT_ERROR';
        reject(error);
      }
    });
  });
}

/**
 * Subscribes to real-time chat message read receipt events.
 *
 * @param {import('socket.io-client').Socket} socket
 * @param {Function} callback - (payload: { event, timestamp, data }) => void
 * @returns {Function} Unsubscribe cleanup function
 */
export function onChatRead(socket, callback) {
  if (!socket || !callback) return () => {};
  socket.on(SOCKET_EVENTS.CHAT_MESSAGE_READ, callback);
  return () => socket.off(SOCKET_EVENTS.CHAT_MESSAGE_READ, callback);
}


