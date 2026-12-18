/**
 * SahyogCity Realtime — Standardized Event Emitter Subsystem
 *
 * Implements server-side event broadcasting helpers:
 * - Scoped room emissions: user private room (user:<id>), department room (department:<id>), complaint room (complaint:<id>), admin room (role:admin)
 * - Predictable standardized event envelope: { event, timestamp, data }
 * - Strict failure isolation: All socket emissions are wrapped in error boundaries and executed post-transaction
 * - Prevents sensitive credential or database leakage
 */

'use strict';

const { SOCKET_EVENTS } = require('./events');
const { getPool } = require('../config/database');
const { AUTHORITY_ROLES, loadLiveAuthUsersBatch } = require('../utils/authorityContext');
const { disconnectSocketSession } = require('./socketAuth');

function getNamespace() {
  try {
    const realtimeIndex = require('./index');
    return realtimeIndex.getRealtimeNamespace ? realtimeIndex.getRealtimeNamespace() : null;
  } catch (_) {
    return null;
  }
}

/**
 * Evaluates room-level authorization for an authenticated live user.
 * Fails closed for unrecognized room prefixes or missing records.
 *
 * @param {string} roomName
 * @param {object} liveUser
 * @param {object|null} complaintRow
 * @returns {boolean}
 */
function isLiveUserAuthorizedForRoom(roomName, liveUser, complaintRow = null) {
  if (!roomName || !liveUser) return false;

  if (roomName.startsWith('user:')) {
    const targetUserId = roomName.slice('user:'.length);
    return liveUser.id === targetUserId;
  }

  if (roomName === 'role:admin') {
    return liveUser.role_id === 'admin';
  }

  if (roomName.startsWith('department:')) {
    const targetDeptId = roomName.slice('department:'.length);
    return (
      liveUser.role_id === 'admin' ||
      (AUTHORITY_ROLES.includes(liveUser.role_id) &&
        liveUser.authority_valid === true &&
        liveUser.department_id === targetDeptId)
    );
  }

  if (roomName.startsWith('complaint:')) {
    if (!complaintRow) return false;
    if (liveUser.role_id === 'admin') return true;
    if (liveUser.role_id === 'citizen') {
      return complaintRow.citizen_id === liveUser.id;
    }
    if (AUTHORITY_ROLES.includes(liveUser.role_id)) {
      if (liveUser.authority_valid !== true) return false;
      const isSameDept =
        Boolean(complaintRow.department_id) &&
        complaintRow.department_id === liveUser.department_id;
      const isAssignedOfficer =
        Boolean(liveUser.officer_id) &&
        complaintRow.assigned_officer_id === liveUser.officer_id;
      return isSameDept || isAssignedOfficer;
    }
    return false;
  }

  return false;
}

/**
 * Batched, fail-closed passive broadcast authorization for a protected Socket.IO room.
 * Verifies token expiration, live account active status, role/department parity,
 * and room-specific authorization before delivering passive broadcasts.
 *
 * Note: Single-instance namespace scope (`ns.sockets` + `ns.adapter.rooms`);
 * multi-replica deployments require distributed invalidation / Redis adapter.
 *
 * @param {string} roomName
 * @param {string} eventType
 * @param {object} data
 * @returns {Promise<number>} Count of authorized sockets that received the event.
 */
async function emitProtectedRoom(roomName, eventType, data) {
  if (!roomName || !eventType) return 0;

  try {
    const ns = getNamespace();
    if (!ns || !ns.sockets || !ns.adapter?.rooms) return 0;

    const roomSocketIds = ns.adapter.rooms.get(roomName);
    if (!roomSocketIds || roomSocketIds.size === 0) return 0;

    const candidates = [];
    const nowMs = Date.now();

    for (const socketId of Array.from(roomSocketIds)) {
      const socket = ns.sockets.get(socketId);
      if (!socket) continue;

      if (!socket.user || !socket.user.id) {
        disconnectSocketSession(socket, 'UNAUTHORIZED', 'Socket authentication context missing.');
        continue;
      }

      const tokenExpiresAtMs = socket?.authContext?.tokenExpiresAtMs;
      if (Number.isFinite(tokenExpiresAtMs) && nowMs >= tokenExpiresAtMs) {
        disconnectSocketSession(
          socket,
          'TOKEN_EXPIRED',
          'Access token has expired. Please refresh your session and reconnect.'
        );
        continue;
      }

      candidates.push(socket);
    }

    if (candidates.length === 0) return 0;

    const uniqueUserIds = Array.from(new Set(candidates.map((s) => s.user.id)));
    const liveUsersMap = await loadLiveAuthUsersBatch(uniqueUserIds);

    let complaintRow = null;
    if (roomName.startsWith('complaint:')) {
      const complaintId = roomName.slice('complaint:'.length);
      const pool = getPool();
      const compRes = await pool.query(
        'SELECT id, citizen_id, department_id, assigned_officer_id FROM complaints WHERE id = $1;',
        [complaintId]
      );
      complaintRow = compRes.rows[0] || null;
    }

    const payload = createEventPayload(eventType, data);
    let delivered = 0;

    for (const socket of candidates) {
      const liveUser = liveUsersMap.get(socket.user.id);

      if (!liveUser || !liveUser.is_active) {
        disconnectSocketSession(
          socket,
          'ACCOUNT_DEACTIVATED',
          'Your account is inactive or no longer exists.'
        );
        continue;
      }

      if (AUTHORITY_ROLES.includes(liveUser.role_id) && !liveUser.authority_valid) {
        disconnectSocketSession(
          socket,
          liveUser.authority_error_code,
          liveUser.authority_error_message
        );
        continue;
      }

      if (
        liveUser.role_id !== socket.user.role ||
        (liveUser.department_id || null) !== (socket.user.departmentId || null)
      ) {
        disconnectSocketSession(
          socket,
          'SESSION_INVALIDATED',
          'Your account role or department changed. Please reconnect.'
        );
        continue;
      }

      if (!isLiveUserAuthorizedForRoom(roomName, liveUser, complaintRow)) {
        try {
          if (typeof socket.leave === 'function') {
            socket.leave(roomName);
          }
        } catch (_) {}
        continue;
      }

      socket.emit(eventType, payload);
      delivered += 1;
    }

    return delivered;
  } catch (err) {
    // Fail closed: never broadcast if recipient authorization could not be verified
    console.error(`[Realtime Emitter] Fail-closed broadcast abort for ${eventType} (${roomName}):`, err.message);
    return 0;
  }
}

/**
 * Creates a standardized predictable payload envelope.
 *
 * @param {string} eventType - The event name.
 * @param {object} [data={}] - Specific event payload data.
 * @returns {object} Standardized envelope { event, timestamp, data }.
 */
function createEventPayload(eventType, data = {}) {
  return {
    event: eventType,
    timestamp: new Date().toISOString(),
    data,
  };
}

/**
 * Emits an event to a user's private room (`user:<userId>`).
 *
 * @param {string} userId - Target user UUID.
 * @param {string} eventType - Event constant.
 * @param {object} data - Event payload.
 */
function emitToUser(userId, eventType, data) {
  if (!userId) return Promise.resolve(0);
  return emitProtectedRoom(`user:${userId}`, eventType, data);
}

/**
 * Emits an event to a department staff room (`department:<departmentId>`).
 *
 * @param {string} departmentId - Target department UUID.
 * @param {string} eventType - Event constant.
 * @param {object} data - Event payload.
 * @returns {Promise<number>}
 */
function emitToDepartment(departmentId, eventType, data) {
  if (!departmentId) return Promise.resolve(0);
  return emitProtectedRoom(`department:${departmentId}`, eventType, data);
}

/**
 * Emits an event to an active complaint room (`complaint:<complaintId>`).
 *
 * @param {string} complaintId - Target complaint UUID.
 * @param {string} eventType - Event constant.
 * @param {object} data - Event payload.
 * @returns {Promise<number>}
 */
function emitToComplaintRoom(complaintId, eventType, data) {
  if (!complaintId) return Promise.resolve(0);
  return emitProtectedRoom(`complaint:${complaintId}`, eventType, data);
}

/**
 * Emits an event to the administrative broadcast room (`role:admin`).
 *
 * @param {string} eventType - Event constant.
 * @param {object} data - Event payload.
 * @returns {Promise<number>}
 */
function emitToAdmin(eventType, data) {
  return emitProtectedRoom('role:admin', eventType, data);
}

/**
 * Emits a newly created in-app notification to the recipient user's private room.
 *
 * @param {object} notification - Database notification record { id, user_id, title, message, type, metadata, created_at }.
 */
function emitNotificationNew(notification) {
  if (!notification || !notification.user_id) return;
  try {
    let parsedMetadata = notification.metadata;
    if (typeof parsedMetadata === 'string') {
      try {
        parsedMetadata = JSON.parse(parsedMetadata);
      } catch (_) {
        parsedMetadata = {};
      }
    }

    const data = {
      id: notification.id,
      userId: notification.user_id,
      title: notification.title,
      message: notification.message,
      type: notification.type,
      metadata: parsedMetadata || {},
      createdAt: notification.created_at || new Date().toISOString(),
    };

    emitToUser(notification.user_id, SOCKET_EVENTS.NOTIFICATION_NEW, data);
  } catch (err) {
    console.error('[Realtime Emitter] Failed to emit new notification:', err.message);
  }
}

/**
 * Emits a complaint lifecycle status transition event to authorized recipients:
 * - Active complaint room subscribers
 * - Citizen owner
 * - Assigned officer (if present)
 * - Assigned department staff
 * - Administrators
 *
 * @param {object} params
 */
function emitComplaintStatusChange({
  complaintId,
  citizenId,
  departmentId,
  assignedOfficerUserId,
  previousStatus,
  newStatus,
  title,
  changedBy,
  remarks,
  metadata,
}) {
  if (!complaintId) return;
  try {
    const statusData = {
      complaintId,
      previousStatus: previousStatus || null,
      newStatus,
      title: title || null,
      departmentId: departmentId || null,
      assignedOfficerUserId: assignedOfficerUserId || null,
      changedBy: changedBy || null,
      remarks: remarks || null,
      metadata: metadata || null,
    };

    // 1. Emit to complaint room
    emitToComplaintRoom(complaintId, SOCKET_EVENTS.COMPLAINT_STATUS_CHANGED, statusData);

    // 2. Emit to citizen owner
    if (citizenId) {
      emitToUser(citizenId, SOCKET_EVENTS.COMPLAINT_STATUS_CHANGED, statusData);
    }

    // 3. Emit to assigned officer
    if (assignedOfficerUserId) {
      emitToUser(assignedOfficerUserId, SOCKET_EVENTS.COMPLAINT_STATUS_CHANGED, statusData);
    }

    // 4. Emit to department staff
    if (departmentId) {
      emitToDepartment(departmentId, SOCKET_EVENTS.COMPLAINT_STATUS_CHANGED, statusData);
    }

    // 5. Emit to admin broadcast
    emitToAdmin(SOCKET_EVENTS.COMPLAINT_STATUS_CHANGED, statusData);
  } catch (err) {
    console.error('[Realtime Emitter] Failed to emit complaint status change:', err.message);
  }
}

/**
 * Emits an officer assignment/reassignment event to authorized parties.
 *
 * @param {object} params
 */
function emitComplaintAssignment({
  complaintId,
  citizenId,
  departmentId,
  officerId,
  officerUserId,
  previousOfficerId,
  previousOfficerUserId,
  title,
  isReassignment,
  assignedBy,
}) {
  if (!complaintId) return;
  try {
    const assignData = {
      complaintId,
      title: title || null,
      departmentId: departmentId || null,
      officerId: officerId || null,
      officerUserId: officerUserId || null,
      isReassignment: Boolean(isReassignment),
      assignedBy: assignedBy || null,
    };

    emitToComplaintRoom(complaintId, SOCKET_EVENTS.COMPLAINT_ASSIGNED, assignData);
    if (citizenId) emitToUser(citizenId, SOCKET_EVENTS.COMPLAINT_ASSIGNED, assignData);
    if (officerUserId) emitToUser(officerUserId, SOCKET_EVENTS.COMPLAINT_ASSIGNED, assignData);
    if (previousOfficerUserId) {
      emitToUser(previousOfficerUserId, SOCKET_EVENTS.COMPLAINT_ASSIGNED, { ...assignData, isPreviousOfficer: true });
    }
    if (departmentId) emitToDepartment(departmentId, SOCKET_EVENTS.COMPLAINT_ASSIGNED, assignData);
    emitToAdmin(SOCKET_EVENTS.COMPLAINT_ASSIGNED, assignData);
  } catch (err) {
    console.error('[Realtime Emitter] Failed to emit assignment event:', err.message);
  }
}

/**
 * Emits an escalation event to authorized parties.
 *
 * @param {object} params
 */
function emitComplaintEscalation({
  complaintId,
  citizenId,
  departmentId,
  assignedOfficerUserId,
  title,
  reason,
  escalatedBy,
}) {
  if (!complaintId) return;
  try {
    const escData = {
      complaintId,
      title: title || null,
      departmentId: departmentId || null,
      reason: reason || null,
      escalatedBy: escalatedBy || null,
    };

    emitToComplaintRoom(complaintId, SOCKET_EVENTS.COMPLAINT_ESCALATED, escData);
    if (citizenId) emitToUser(citizenId, SOCKET_EVENTS.COMPLAINT_ESCALATED, escData);
    if (assignedOfficerUserId) emitToUser(assignedOfficerUserId, SOCKET_EVENTS.COMPLAINT_ESCALATED, escData);
    if (departmentId) emitToDepartment(departmentId, SOCKET_EVENTS.COMPLAINT_ESCALATED, escData);
    emitToAdmin(SOCKET_EVENTS.COMPLAINT_ESCALATED, escData);
  } catch (err) {
    console.error('[Realtime Emitter] Failed to emit escalation event:', err.message);
  }
}

/**
 * Emits a resolution event to authorized parties.
 *
 * @param {object} params
 */
function emitComplaintResolution({
  complaintId,
  citizenId,
  departmentId,
  assignedOfficerUserId,
  resolutionId,
  resolutionNotes,
  actionTaken,
  resolvedBy,
}) {
  if (!complaintId) return;
  try {
    const resData = {
      complaintId,
      resolutionId: resolutionId || null,
      resolutionNotes: resolutionNotes || null,
      actionTaken: actionTaken || null,
      resolvedBy: resolvedBy || null,
    };

    emitToComplaintRoom(complaintId, SOCKET_EVENTS.COMPLAINT_RESOLVED, resData);
    if (citizenId) emitToUser(citizenId, SOCKET_EVENTS.COMPLAINT_RESOLVED, resData);
    if (assignedOfficerUserId) emitToUser(assignedOfficerUserId, SOCKET_EVENTS.COMPLAINT_RESOLVED, resData);
    if (departmentId) emitToDepartment(departmentId, SOCKET_EVENTS.COMPLAINT_RESOLVED, resData);
    emitToAdmin(SOCKET_EVENTS.COMPLAINT_RESOLVED, resData);
  } catch (err) {
    console.error('[Realtime Emitter] Failed to emit resolution event:', err.message);
  }
}

/**
 * Emits a citizen review event (CLOSED or REOPENED) to authorized parties.
 *
 * @param {object} params
 */
function emitComplaintReviewOutcome({
  complaintId,
  citizenId,
  departmentId,
  assignedOfficerUserId,
  isSatisfied,
  rating,
  feedback,
  rejectionReason,
  reopenCount,
  reviewedBy,
}) {
  if (!complaintId) return;
  try {
    const eventType = isSatisfied ? SOCKET_EVENTS.COMPLAINT_CLOSED : SOCKET_EVENTS.COMPLAINT_REOPENED;
    const reviewData = {
      complaintId,
      isSatisfied: Boolean(isSatisfied),
      rating: rating || null,
      feedback: feedback || null,
      rejectionReason: rejectionReason || null,
      reopenCount: reopenCount || 0,
      reviewedBy: reviewedBy || null,
    };

    emitToComplaintRoom(complaintId, eventType, reviewData);
    if (citizenId) emitToUser(citizenId, eventType, reviewData);
    if (assignedOfficerUserId) emitToUser(assignedOfficerUserId, eventType, reviewData);
    if (departmentId) emitToDepartment(departmentId, eventType, reviewData);
    emitToAdmin(eventType, reviewData);
  } catch (err) {
    console.error('[Realtime Emitter] Failed to emit review outcome event:', err.message);
  }
}

/**
 * Emits a newly persisted chat message to the authorized complaint room.
 *
 * @param {string} complaintId - Complaint UUID.
 * @param {object} messageRecord - Persisted message object with sender details.
 */
function emitChatMessageReceived(complaintId, messageRecord) {
  if (!complaintId || !messageRecord) return;
  try {
    let parsedMetadata = messageRecord.metadata;
    if (typeof parsedMetadata === 'string') {
      try {
        parsedMetadata = JSON.parse(parsedMetadata);
      } catch (_) {
        parsedMetadata = {};
      }
    }

    const messageData = {
      messageId: messageRecord.id,
      conversationId: messageRecord.conversation_id,
      complaintId,
      senderId: messageRecord.sender_id,
      senderName: messageRecord.sender_name || null,
      senderRole: messageRecord.sender_role || null,
      senderBadgeNumber: messageRecord.sender_badge_number || null,
      senderDesignation: messageRecord.sender_designation || null,
      message: messageRecord.message,
      messageType: messageRecord.message_type || 'TEXT',
      metadata: parsedMetadata || {},
      createdAt: messageRecord.created_at || new Date().toISOString(),
    };

    emitToComplaintRoom(complaintId, SOCKET_EVENTS.CHAT_MESSAGE_RECEIVED, messageData);
  } catch (err) {
    console.error('[Realtime Emitter] Failed to emit chat message received:', err.message);
  }
}

/**
 * Emits a chat message read receipt event to the authorized complaint room.
 *
 * @param {string} complaintId - Complaint UUID.
 * @param {object} readRecord - Read event details { conversationId, userId, userName, userRole, lastReadAt }.
 */
function emitChatMessageRead(complaintId, readRecord) {
  if (!complaintId || !readRecord) return;
  try {
    const readData = {
      conversationId: readRecord.conversationId,
      complaintId,
      userId: readRecord.userId,
      userName: readRecord.userName || null,
      userRole: readRecord.userRole || null,
      lastReadAt: readRecord.lastReadAt || new Date().toISOString(),
    };

    emitToComplaintRoom(complaintId, SOCKET_EVENTS.CHAT_MESSAGE_READ, readData);
  } catch (err) {
    console.error('[Realtime Emitter] Failed to emit chat message read event:', err.message);
  }
}

/**
 * Emits an AI processing started event across authorized rooms.
 *
 * @param {object} params
 * @param {string} params.complaintId - Complaint UUID.
 * @param {string} params.jobId - AI Job ID.
 * @param {string} [params.citizenId] - Citizen UUID.
 * @param {string} [params.departmentId] - Department UUID.
 */
function emitAIProcessingStarted({ complaintId, jobId, citizenId = null, departmentId = null }) {
  if (!complaintId) return;
  try {
    const payload = {
      complaintId,
      jobId,
      status: 'AI_PROCESSING',
      timestamp: new Date().toISOString(),
    };

    emitToComplaintRoom(complaintId, SOCKET_EVENTS.AI_PROCESSING_STARTED, payload);
    emitToComplaintRoom(complaintId, SOCKET_EVENTS.COMPLAINT_AI_STARTED, payload);
    if (citizenId) {
      emitToUser(citizenId, SOCKET_EVENTS.AI_PROCESSING_STARTED, payload);
      emitToUser(citizenId, SOCKET_EVENTS.COMPLAINT_AI_STARTED, payload);
    }
    if (departmentId) {
      emitToDepartment(departmentId, SOCKET_EVENTS.AI_PROCESSING_STARTED, payload);
      emitToDepartment(departmentId, SOCKET_EVENTS.COMPLAINT_AI_STARTED, payload);
    }
    emitToAdmin(SOCKET_EVENTS.AI_PROCESSING_STARTED, payload);
    emitToAdmin(SOCKET_EVENTS.COMPLAINT_AI_STARTED, payload);
  } catch (err) {
    console.error('[Realtime Emitter] Failed to emit AI processing started event:', err.message);
  }
}

/**
 * Emits an AI processing completed event across authorized rooms.
 *
 * @param {object} params
 * @param {string} params.complaintId - Complaint UUID.
 * @param {string} params.jobId - AI Job ID.
 * @param {string} params.analysisId - AI Analysis UUID.
 * @param {number} params.priorityScore - Computed score (0-100).
 * @param {string} params.recommendedPriority - Recommended tier (LOW, MEDIUM, HIGH, CRITICAL).
 * @param {string} [params.recommendedDepartment] - Recommended department code/UUID.
 * @param {string} [params.citizenId] - Citizen UUID.
 * @param {string} [params.departmentId] - Department UUID.
 */
function emitAIProcessingCompleted({
  complaintId,
  jobId,
  analysisId,
  priorityScore,
  recommendedPriority,
  recommendedDepartment,
  citizenId = null,
  departmentId = null,
}) {
  if (!complaintId) return;
  try {
    const payload = {
      complaintId,
      jobId,
      analysisId,
      priorityScore,
      recommendedPriority,
      recommendedDepartment,
      status: 'VERIFICATION_REQUIRED',
      timestamp: new Date().toISOString(),
    };

    emitToComplaintRoom(complaintId, SOCKET_EVENTS.AI_PROCESSING_COMPLETED, payload);
    emitToComplaintRoom(complaintId, SOCKET_EVENTS.COMPLAINT_AI_COMPLETED, payload);
    if (citizenId) {
      emitToUser(citizenId, SOCKET_EVENTS.AI_PROCESSING_COMPLETED, payload);
      emitToUser(citizenId, SOCKET_EVENTS.COMPLAINT_AI_COMPLETED, payload);
    }
    if (departmentId) {
      emitToDepartment(departmentId, SOCKET_EVENTS.AI_PROCESSING_COMPLETED, payload);
      emitToDepartment(departmentId, SOCKET_EVENTS.COMPLAINT_AI_COMPLETED, payload);
    }
    emitToAdmin(SOCKET_EVENTS.AI_PROCESSING_COMPLETED, payload);
    emitToAdmin(SOCKET_EVENTS.COMPLAINT_AI_COMPLETED, payload);
  } catch (err) {
    console.error('[Realtime Emitter] Failed to emit AI processing completed event:', err.message);
  }
}

/**
 * Emits an AI processing failed event across authorized rooms.
 *
 * @param {object} params
 * @param {string} params.complaintId - Complaint UUID.
 * @param {string} params.jobId - AI Job ID.
 * @param {string} params.error - Error description.
 * @param {string} [params.citizenId] - Citizen UUID.
 * @param {string} [params.departmentId] - Department UUID.
 */
function emitAIProcessingFailed({ complaintId, jobId, error, citizenId = null, departmentId = null }) {
  if (!complaintId) return;
  try {
    const payload = {
      complaintId,
      jobId,
      error,
      status: 'VERIFICATION_REQUIRED',
      timestamp: new Date().toISOString(),
    };

    emitToComplaintRoom(complaintId, SOCKET_EVENTS.AI_PROCESSING_FAILED, payload);
    emitToComplaintRoom(complaintId, SOCKET_EVENTS.COMPLAINT_AI_FAILED, payload);
    if (citizenId) {
      emitToUser(citizenId, SOCKET_EVENTS.AI_PROCESSING_FAILED, payload);
      emitToUser(citizenId, SOCKET_EVENTS.COMPLAINT_AI_FAILED, payload);
    }
    if (departmentId) {
      emitToDepartment(departmentId, SOCKET_EVENTS.AI_PROCESSING_FAILED, payload);
      emitToDepartment(departmentId, SOCKET_EVENTS.COMPLAINT_AI_FAILED, payload);
    }
    emitToAdmin(SOCKET_EVENTS.AI_PROCESSING_FAILED, payload);
    emitToAdmin(SOCKET_EVENTS.COMPLAINT_AI_FAILED, payload);
  } catch (err) {
    console.error('[Realtime Emitter] Failed to emit AI processing failed event:', err.message);
  }
}

module.exports = {
  createEventPayload,
  isLiveUserAuthorizedForRoom,
  emitProtectedRoom,
  emitToUser,
  emitToDepartment,
  emitToComplaintRoom,
  emitToAdmin,
  emitNotificationNew,
  emitComplaintStatusChange,
  emitComplaintAssignment,
  emitComplaintEscalation,
  emitComplaintResolution,
  emitComplaintReviewOutcome,
  emitChatMessageReceived,
  emitChatMessageRead,
  emitAIProcessingStarted,
  emitAIProcessingCompleted,
  emitAIProcessingFailed,
};

