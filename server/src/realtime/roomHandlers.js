/**
 * SahyogCity Realtime — Authorized Room Handlers
 *
 * Manages server-controlled, authorization-aware Socket.IO rooms:
 * 1. Auto-joins user-specific room (`user:<userId>`) upon authenticated connection.
 * 2. Auto-joins department room (`department:<deptId>`) for authorized municipal staff.
 * 3. Handles complaint-specific room subscriptions (`join:complaint`, `leave:complaint`)
 *    reusing backend complaint authorization rules (citizens see own, officers see dept/assigned, admin global).
 *
 * Security:
 * - Prevents unauthorized room enumeration or arbitrary room snooping.
 * - Rejects unauthorized join requests with explicit error codes.
 */

'use strict';

const { SOCKET_EVENTS } = require('./events');
const { revalidateSocketSession } = require('./socketAuth');

function getComplaintService() {
  return require('../services/complaintService');
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Registers authorized room handlers on an authenticated Socket.IO instance.
 *
 * @param {import('socket.io').Socket} socket - Authenticated socket connection.
 */
function registerRoomHandlers(socket) {
  const user = socket.user;

  // 1. Auto-join user-specific private room
  if (user && user.id) {
    const userRoom = `user:${user.id}`;
    socket.join(userRoom);
  }

  // 2. Auto-join department-scoped room for municipal staff
  if (user && user.departmentId) {
    const deptRoom = `department:${user.departmentId}`;
    socket.join(deptRoom);
  }

  // 3. Auto-join administrative broadcast room
  if (user && user.role === 'admin') {
    socket.join('role:admin');
  }

  // 4. Handle complaint-specific room join requests with authorization check
  socket.on(SOCKET_EVENTS.ROOM_JOIN_COMPLAINT, async (payload, callback) => {
    try {
      const complaintId = typeof payload === 'string' ? payload.trim() : payload?.complaintId?.trim();

      if (!complaintId || !UUID_REGEX.test(complaintId)) {
        const errorResponse = {
          status: 'error',
          error: 'VALIDATION_ERROR',
          message: 'A valid complaint UUID is required to join a complaint room.',
        };
        socket.emit(SOCKET_EVENTS.ERROR, errorResponse);
        if (typeof callback === 'function') callback(errorResponse);
        return;
      }

      // Revalidate live user status, role, and department before authorizing room join
      const activeUser = await revalidateSocketSession(socket, callback);
      if (!activeUser) {
        return;
      }

      // Re-use core complaint service authorization logic
      await getComplaintService().getComplaintById(complaintId, activeUser);

      const complaintRoom = `complaint:${complaintId}`;
      socket.join(complaintRoom);

      const successResponse = {
        status: 'success',
        message: `Successfully joined room ${complaintRoom}`,
        data: {
          room: complaintRoom,
          complaintId,
        },
      };

      socket.emit(SOCKET_EVENTS.ROOM_JOINED, successResponse);
      if (typeof callback === 'function') callback(successResponse);
    } catch (err) {
      const errorResponse = {
        status: 'error',
        error: err.code || 'FORBIDDEN',
        message: err.message || 'You do not have permission to access this complaint room.',
      };
      socket.emit(SOCKET_EVENTS.ERROR, errorResponse);
      if (typeof callback === 'function') callback(errorResponse);
    }
  });

  // 5. Handle complaint-specific room leave requests
  socket.on(SOCKET_EVENTS.ROOM_LEAVE_COMPLAINT, (payload, callback) => {
    try {
      const complaintId = typeof payload === 'string' ? payload.trim() : payload?.complaintId?.trim();

      if (complaintId) {
        const complaintRoom = `complaint:${complaintId}`;
        socket.leave(complaintRoom);

        const successResponse = {
          status: 'success',
          message: `Left room ${complaintRoom}`,
          data: {
            room: complaintRoom,
            complaintId,
          },
        };

        socket.emit(SOCKET_EVENTS.ROOM_LEFT, successResponse);
        if (typeof callback === 'function') callback(successResponse);
      }
    } catch (_) {}
  });

  // 6. Handle socket disconnection
  socket.on(SOCKET_EVENTS.DISCONNECT, (reason) => {
    // Log disconnect cleanly without exposing internals
  });
}

module.exports = {
  registerRoomHandlers,
};
