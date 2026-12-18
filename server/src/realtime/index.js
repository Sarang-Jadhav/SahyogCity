/**
 * SahyogCity Realtime — Socket.IO Realtime Subsystem
 *
 * Initializes Socket.IO attached to Express HTTP server.
 * Provides secure /realtime namespace with JWT authentication,
 * authorized room management, and centralized event dispatching.
 */

'use strict';

const { Server: SocketIOServer } = require('socket.io');
const config = require('../config');
const {
  socketAuthMiddleware,
  scheduleSocketExpiryTimer,
  clearSocketExpiryTimer,
  disconnectSocketSession,
} = require('./socketAuth');
const { registerRoomHandlers } = require('./roomHandlers');
const { registerChatHandlers } = require('./chatHandlers');
const { SOCKET_EVENTS } = require('./events');

let ioInstance = null;
let realtimeNamespaceInstance = null;

/**
 * Initializes the Socket.IO server on top of the existing HTTP server.
 *
 * @param {import('http').Server} httpServer - Node.js HTTP server.
 * @returns {object} { io, realtimeNamespace }
 */
function initRealtime(httpServer) {
  if (ioInstance) {
    return {
      io: ioInstance,
      realtimeNamespace: realtimeNamespaceInstance,
    };
  }

  ioInstance = new SocketIOServer(httpServer, {
    cors: {
      origin: config.CORS_ORIGIN || '*',
      credentials: true,
    },
    pingTimeout: 20000,
    pingInterval: 25000,
    maxHttpBufferSize: 1e6, // 1MB limit for realtime payloads
    transports: ['websocket', 'polling'],
  });

  // Dedicated /realtime namespace as defined in master specification
  realtimeNamespaceInstance = ioInstance.of('/realtime');

  // Apply JWT authentication middleware to /realtime namespace
  realtimeNamespaceInstance.use(socketAuthMiddleware);

  // Connection lifecycle handler
  realtimeNamespaceInstance.on(SOCKET_EVENTS.CONNECT, (socket) => {
    // 0. Schedule automatic disconnect when access token expires
    scheduleSocketExpiryTimer(socket);
    socket.on(SOCKET_EVENTS.DISCONNECT, () => {
      clearSocketExpiryTimer(socket);
    });

    // 1. Register room join/leave handlers
    registerRoomHandlers(socket);

    // 2. Register real-time chat event handlers (Phase 8D)
    registerChatHandlers(socket);

    // 3. Emit welcome authentication confirmation
    socket.emit(SOCKET_EVENTS.AUTHENTICATED, {
      status: 'success',
      message: 'Socket authenticated successfully.',
      user: {
        id: socket.user.id,
        name: socket.user.name,
        role: socket.user.role,
        departmentId: socket.user.departmentId,
        officerId: socket.user.officerId,
      },
    });
  });

  return {
    io: ioInstance,
    realtimeNamespace: realtimeNamespaceInstance,
  };
}

/**
 * Returns the active Socket.IO root instance.
 *
 * @returns {SocketIOServer|null}
 */
function getIO() {
  return ioInstance;
}

/**
 * Returns the active /realtime namespace instance.
 *
 * @returns {import('socket.io').Namespace|null}
 */
function getRealtimeNamespace() {
  return realtimeNamespaceInstance;
}

/**
 * Disconnects all active /realtime sockets belonging to a specific userId
 * (e.g. upon deactivation, role change, or department transfer) without
 * affecting unrelated users.
 *
 * Note: Single-instance Socket.IO server adapter; emits notice, clears rooms,
 * and forces disconnect cleanly.
 *
 * @param {string} userId - UUID of the affected user.
 * @param {string} [reason='Your session permissions changed. Please reconnect.']
 * @returns {number} Count of disconnected sockets.
 */
function invalidateUserSocketSessions(
  userId,
  reason = 'Your session permissions changed. Please reconnect.'
) {
  if (!userId || !realtimeNamespaceInstance || !realtimeNamespaceInstance.sockets) {
    return 0;
  }

  let disconnected = 0;
  try {
    for (const [, socket] of realtimeNamespaceInstance.sockets) {
      if (socket && socket.user && socket.user.id === userId) {
        disconnectSocketSession(socket, 'SESSION_INVALIDATED', reason);
        disconnected += 1;
      }
    }
  } catch (_) {}

  return disconnected;
}

module.exports = {
  initRealtime,
  getIO,
  getRealtimeNamespace,
  invalidateUserSocketSessions,
  SOCKET_EVENTS,
};
