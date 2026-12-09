/**
 * SahyogCity Realtime — Centralized Socket.IO Event Constants
 *
 * Defines and reserves standardized event names for all realtime features
 * across Phase 8 (Realtime + Chat), Phase 9/10 (AI Processing), and Phase 11 (Governance).
 */

'use strict';

const SOCKET_EVENTS = {
  // ── Connection & Handshake ────────────────────────────────────────────────
  CONNECT: 'connect',
  DISCONNECT: 'disconnect',
  CONNECT_ERROR: 'connect_error',
  AUTHENTICATED: 'authenticated',
  ERROR: 'error',

  // ── Authorized Room Operations ────────────────────────────────────────────
  ROOM_JOIN_COMPLAINT: 'join:complaint',
  ROOM_LEAVE_COMPLAINT: 'leave:complaint',
  ROOM_JOINED: 'room:joined',
  ROOM_LEFT: 'room:left',

  // ── In-App & Push Notifications (Phase 8B) ────────────────────────────────
  NOTIFICATION_NEW: 'notification:new',
  NOTIFICATION_READ: 'notification:read',
  NOTIFICATION_COUNT: 'notification:count',

  // ── Complaint Lifecycle Updates (Phase 8B) ────────────────────────────────
  COMPLAINT_CREATED: 'complaint:created',
  COMPLAINT_STATUS_CHANGED: 'complaint:status_changed',
  COMPLAINT_UPDATED: 'complaint:updated',
  COMPLAINT_VERIFIED: 'complaint:verified',
  COMPLAINT_ASSIGNED: 'complaint:assigned',
  COMPLAINT_IN_PROGRESS: 'complaint:in_progress',
  COMPLAINT_RESOLVED: 'complaint:resolved',
  COMPLAINT_REVIEWED: 'complaint:reviewed',
  COMPLAINT_CLOSED: 'complaint:closed',
  COMPLAINT_REOPENED: 'complaint:reopened',
  COMPLAINT_ESCALATED: 'complaint:escalated',

  // ── AI Processing Events (Phase 9 / 10) ───────────────────────────────────
  AI_PROCESSING_STARTED: 'ai:processing_started',
  AI_PROCESSING_COMPLETED: 'ai:processing_completed',
  AI_PROCESSING_FAILED: 'ai:processing_failed',
  COMPLAINT_AI_STARTED: 'complaint:ai_started',
  COMPLAINT_AI_COMPLETED: 'complaint:ai_completed',
  COMPLAINT_AI_FAILED: 'complaint:ai_failed',

  // ── Chat & Collaboration (Phase 8B) ───────────────────────────────────────
  CHAT_MESSAGE_SENT: 'chat:message_sent',
  CHAT_MESSAGE_RECEIVED: 'chat:message_received',
  CHAT_TYPING_START: 'chat:typing_start',
  CHAT_TYPING_STOP: 'chat:typing_stop',
  CHAT_MESSAGE_READ: 'chat:message_read',
};

module.exports = {
  SOCKET_EVENTS,
};
