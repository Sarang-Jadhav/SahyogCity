/**
 * SahyogCity Frontend — Complaint Chat Master Component
 *
 * Provides the complete user-facing chat interface for complaint discussions:
 * 1. REST API Initial Load (GET /chat, GET /chat/messages, GET /chat/unread, POST /chat/read)
 * 2. Authenticated Socket.IO Realtime Integration (/realtime namespace, join:complaint)
 * 3. Bidirectional Realtime Messaging with Server Acknowledgment & Deduplication
 * 4. Resilient REST Fallback when socket is unavailable
 * 5. Automatic Read / Unread Synchronization
 * 6. Deterministic Pagination ("Load Older Messages")
 * 7. Strict XSS Prevention & Scoped RBAC error boundary handling
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import ChatHeader from './ChatHeader';
import ChatMessageList from './ChatMessageList';
import ChatMessageInput from './ChatMessageInput';
import {
  createRealtimeSocket,
  joinComplaintRoom,
  leaveComplaintRoom,
  sendChatMessage,
  onChatMessage,
  markChatRead,
  onChatRead,
} from '../../realtime/socket';
import { SOCKET_EVENTS } from '../../realtime/events';

const DEFAULT_API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

/**
 * Extracts user info from JWT access token payload without external libraries.
 */
function parseJwt(token) {
  if (!token || typeof token !== 'string') return null;
  try {
    const base64Url = token.split('.')[1];
    if (!base64Url) return null;
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    const parsed = JSON.parse(jsonPayload);
    return {
      id: parsed.sub || parsed.id,
      email: parsed.email,
      role: parsed.role || parsed.role_id,
      name: parsed.name,
    };
  } catch (_) {
    return null;
  }
}

export default function ComplaintChat({
  complaintId,
  token,
  currentUser: propUser,
  apiBaseUrl = DEFAULT_API_BASE_URL,
  externalSocket = null,
  onUnreadCountChange,
}) {
  const [messages, setMessages] = useState([]);
  const [conversation, setConversation] = useState(null);
  const [participants, setParticipants] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [connectionState, setConnectionState] = useState('DISCONNECTED'); // 'CONNECTED' | 'CONNECTING' | 'DISCONNECTED'
  const [error, setError] = useState(null);
  const [isAccessDenied, setIsAccessDenied] = useState(false);

  const socketRef = useRef(null);
  const internalSocketCreatedRef = useRef(false);
  const activeComplaintIdRef = useRef(complaintId);
  activeComplaintIdRef.current = complaintId;

  // Resolve current user from props or JWT token
  const resolvedUser = propUser || parseJwt(token);
  const currentUserId = resolvedUser?.id;

  // Helper for authenticated fetch
  const authFetch = useCallback(
    async (path, options = {}) => {
      const url = `${apiBaseUrl.replace(/\/$/, '')}${path}`;
      const headers = {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const response = await fetch(url, { ...options, headers });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const err = new Error(data.message || `Request failed with status ${response.status}`);
        err.statusCode = response.status;
        err.code = data.error || 'API_ERROR';
        throw err;
      }

      return data;
    },
    [apiBaseUrl, token]
  );

  // ───────────────────────────────────────────────────────────────────────────
  // 1. REST API: Mark Conversation as Read
  // ───────────────────────────────────────────────────────────────────────────
  const markAsReadRest = useCallback(async () => {
    if (!complaintId || !token) return;
    try {
      await authFetch(`/complaints/${complaintId}/chat/read`, { method: 'POST' });
      setUnreadCount(0);
      if (typeof onUnreadCountChange === 'function') {
        onUnreadCountChange(0);
      }
    } catch (_) {
      // Non-critical; ignore background read-sync failure
    }
  }, [complaintId, token, authFetch, onUnreadCountChange]);

  // ───────────────────────────────────────────────────────────────────────────
  // 2. REST API: Fetch Conversation & Participants
  // ───────────────────────────────────────────────────────────────────────────
  const fetchConversationInfo = useCallback(async () => {
    if (!complaintId || !token) return null;
    try {
      const res = await authFetch(`/complaints/${complaintId}/chat`, { method: 'GET' });
      const convData = res.data || {};
      setConversation(convData);
      if (Array.isArray(convData.participants)) {
        setParticipants(convData.participants);
      }
      if (typeof convData.unread_count === 'number') {
        setUnreadCount(convData.unread_count);
        if (typeof onUnreadCountChange === 'function') {
          onUnreadCountChange(convData.unread_count);
        }
      }
      return convData;
    } catch (err) {
      if (err.statusCode === 403) {
        setIsAccessDenied(true);
        setError(err.message || 'You do not have permission to view this chat.');
        return null;
      }
      if (err.statusCode === 404) {
        // Auto-create or initialize conversation record
        try {
          const createRes = await authFetch(`/complaints/${complaintId}/chat`, { method: 'POST' });
          setConversation(createRes.data || {});
          if (Array.isArray(createRes.data?.participants)) {
            setParticipants(createRes.data.participants);
          }
          return createRes.data;
        } catch (_) {
          return null;
        }
      }
      setError(err.message || 'Failed to load conversation details.');
      return null;
    }
  }, [complaintId, token, authFetch, onUnreadCountChange]);

  // ───────────────────────────────────────────────────────────────────────────
  // 3. REST API: Fetch Paginated Message History
  // ───────────────────────────────────────────────────────────────────────────
  const fetchMessageHistory = useCallback(
    async (pageToFetch = 1, appendOlder = false) => {
      if (!complaintId || !token) return;

      if (appendOlder) {
        setIsLoadingOlder(true);
      } else if (messages.length === 0) {
        setIsLoading(true);
      }

      setError(null);

      try {
        const res = await authFetch(
          `/complaints/${complaintId}/chat/messages?page=${pageToFetch}&limit=50`,
          { method: 'GET' }
        );

        const fetchedMessages = res.data?.messages || [];
        const fetchedTotalPages = res.data?.totalPages || 1;

        setTotalPages(fetchedTotalPages);
        setPage(pageToFetch);

        setMessages((prev) => {
          if (appendOlder) {
            // Deduplicate older messages before prepending
            const existingIds = new Set(prev.map((m) => m.id));
            const newOlder = fetchedMessages.filter((m) => !existingIds.has(m.id));
            return [...newOlder, ...prev];
          } else {
            // Replacing / initializing list
            return fetchedMessages;
          }
        });

        // Mark as read after viewing loaded history
        markAsReadRest();
      } catch (err) {
        if (err.statusCode === 403) {
          setIsAccessDenied(true);
          setError(err.message || 'You do not have permission to view these messages.');
        } else {
          setError(err.message || 'Failed to load messages.');
        }
      } finally {
        setIsLoading(false);
        setIsLoadingOlder(false);
      }
    },
    [complaintId, token, authFetch, markAsReadRest, messages.length]
  );

  // ───────────────────────────────────────────────────────────────────────────
  // 4. Manual Sync / Refresh Handler
  // ───────────────────────────────────────────────────────────────────────────
  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    try {
      await fetchConversationInfo();
      await fetchMessageHistory(1, false);
    } finally {
      setIsRefreshing(false);
    }
  };

  // ───────────────────────────────────────────────────────────────────────────
  // 5. Initial Data Load Trigger
  // ───────────────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!complaintId) {
      setIsLoading(false);
      return;
    }

    setIsAccessDenied(false);
    setError(null);
    setMessages([]);
    setPage(1);

    fetchConversationInfo();
    fetchMessageHistory(1, false);
  }, [complaintId, token]); // Re-fetch on complaint change or token update

  // ───────────────────────────────────────────────────────────────────────────
  // 6. Socket.IO Lifecycle & Realtime Room Management
  // ───────────────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!complaintId || !token) {
      setConnectionState('DISCONNECTED');
      return;
    }

    let socket = externalSocket;

    if (!socket) {
      try {
        setConnectionState('CONNECTING');
        socket = createRealtimeSocket(token);
        socketRef.current = socket;
        internalSocketCreatedRef.current = true;
      } catch (err) {
        setConnectionState('DISCONNECTED');
        return;
      }
    } else {
      socketRef.current = socket;
      internalSocketCreatedRef.current = false;
    }

    const handleConnect = () => {
      setConnectionState('CONNECTED');
      // Join authorized complaint room
      joinComplaintRoom(socket, complaintId).catch((_) => {
        // Room join authorization failure handled by server error event
      });
    };

    const handleDisconnect = () => {
      setConnectionState('DISCONNECTED');
    };

    const handleConnectError = () => {
      setConnectionState('DISCONNECTED');
    };

    // Attach connection listeners
    if (socket.connected) {
      handleConnect();
    } else {
      socket.on(SOCKET_EVENTS.CONNECT, handleConnect);
    }
    socket.on(SOCKET_EVENTS.DISCONNECT, handleDisconnect);
    socket.on(SOCKET_EVENTS.CONNECT_ERROR, handleConnectError);

    // Subscribe to incoming realtime chat messages
    const unsubscribeMessages = onChatMessage(socket, (payload) => {
      const data = payload?.data || {};
      // Verify event belongs to currently open complaint
      if (data.complaintId !== activeComplaintIdRef.current) return;

      const newMsg = {
        id: data.messageId,
        conversation_id: data.conversationId,
        sender_id: data.senderId,
        sender_name: data.senderName,
        sender_role: data.senderRole,
        sender_badge_number: data.senderBadgeNumber,
        sender_designation: data.senderDesignation,
        message: data.message,
        message_type: data.messageType || 'TEXT',
        metadata: data.metadata || {},
        created_at: data.createdAt,
      };

      setMessages((prev) => {
        // Deduplicate against existing message IDs
        if (prev.some((m) => m.id === newMsg.id)) {
          return prev;
        }
        return [...prev, newMsg];
      });

      // Since user is actively viewing this open chat, mark as read
      markChatRead(socket, { complaintId: activeComplaintIdRef.current }).catch(() => {});
    });

    // Subscribe to realtime read receipts
    const unsubscribeReadReceipts = onChatRead(socket, (payload) => {
      const data = payload?.data || {};
      if (data.complaintId !== activeComplaintIdRef.current) return;

      // Update participant's last_read_at in state
      setParticipants((prev) =>
        prev.map((p) =>
          p.user_id === data.userId ? { ...p, last_read_at: data.lastReadAt } : p
        )
      );
    });

    // Cleanup on unmount or complaint change
    return () => {
      unsubscribeMessages();
      unsubscribeReadReceipts();

      if (socket) {
        socket.off(SOCKET_EVENTS.CONNECT, handleConnect);
        socket.off(SOCKET_EVENTS.DISCONNECT, handleDisconnect);
        socket.off(SOCKET_EVENTS.CONNECT_ERROR, handleConnectError);

        leaveComplaintRoom(socket, complaintId).catch(() => {});

        if (internalSocketCreatedRef.current) {
          socket.disconnect();
        }
      }
    };
  }, [complaintId, token, externalSocket]);

  // ───────────────────────────────────────────────────────────────────────────
  // 7. Message Dispatch Flow (Socket with REST fallback)
  // ───────────────────────────────────────────────────────────────────────────
  const handleSendMessage = async (messageText) => {
    if (!messageText || isSending) return false;

    setIsSending(true);
    const activeSocket = socketRef.current;
    const isSocketReady = activeSocket && activeSocket.connected;

    try {
      let createdMessage = null;

      if (isSocketReady) {
        // Attempt Realtime Socket Send with Server Ack
        const responseData = await sendChatMessage(activeSocket, {
          complaintId,
          message: messageText,
          messageType: 'TEXT',
        });
        createdMessage = responseData?.message;
      } else {
        // Fallback to REST API
        const restRes = await authFetch(`/complaints/${complaintId}/chat/messages`, {
          method: 'POST',
          body: JSON.stringify({ message: messageText }),
        });
        createdMessage = restRes.data?.message;
      }

      if (createdMessage) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === createdMessage.id)) {
            return prev;
          }
          return [...prev, createdMessage];
        });
        return true;
      }

      return false;
    } catch (err) {
      alert(`Failed to send message: ${err.message || 'Unknown error'}`);
      return false;
    } finally {
      setIsSending(false);
    }
  };

  // ───────────────────────────────────────────────────────────────────────────
  // 8. Load Older Messages Pagination Action
  // ───────────────────────────────────────────────────────────────────────────
  const handleLoadOlder = () => {
    if (page < totalPages && !isLoadingOlder) {
      fetchMessageHistory(page + 1, true);
    }
  };

  // ───────────────────────────────────────────────────────────────────────────
  // 9. Render Master Chat Layout
  // ───────────────────────────────────────────────────────────────────────────
  return (
    <div style={styles.cardContainer}>
      {/* Chat Header */}
      <ChatHeader
        complaintId={complaintId}
        complaintTitle={conversation?.title || conversation?.complaint_title}
        participants={participants}
        unreadCount={unreadCount}
        connectionState={connectionState}
        onRefresh={handleManualRefresh}
        isRefreshing={isRefreshing}
      />

      {/* Access Denied / Authorization Error State */}
      {isAccessDenied ? (
        <div style={styles.accessDeniedBanner}>
          <span style={styles.lockIcon}>🔒</span>
          <h4 style={styles.accessDeniedTitle}>Discussion Access Restricted</h4>
          <p style={styles.accessDeniedText}>
            {error || 'You do not have authorized access to this complaint discussion.'}
          </p>
        </div>
      ) : (
        <>
          {/* Chronological Message Stream */}
          <ChatMessageList
            messages={messages}
            currentUserId={currentUserId}
            isLoading={isLoading}
            isLoadingOlder={isLoadingOlder}
            hasOlder={page < totalPages}
            onLoadOlder={handleLoadOlder}
            error={error}
          />

          {/* Message Composition Input */}
          <ChatMessageInput
            onSendMessage={handleSendMessage}
            isSending={isSending}
            disabled={!complaintId || isAccessDenied}
            isRealtimeConnected={connectionState === 'CONNECTED'}
          />
        </>
      )}
    </div>
  );
}

const styles = {
  cardContainer: {
    display: 'flex',
    flexDirection: 'column',
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '0.75rem',
    overflow: 'hidden',
    boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.2), 0 2px 4px -1px rgba(0, 0, 0, 0.1)',
    width: '100%',
    maxWidth: '100%',
  },
  accessDeniedBanner: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '3rem 1.5rem',
    background: '#0f172a',
    textAlign: 'center',
    gap: '0.5rem',
  },
  lockIcon: {
    fontSize: '2.5rem',
  },
  accessDeniedTitle: {
    margin: 0,
    fontSize: '1.1rem',
    color: '#f8fafc',
    fontWeight: 600,
  },
  accessDeniedText: {
    margin: 0,
    fontSize: '0.85rem',
    color: '#94a3b8',
    maxWidth: '380px',
    lineHeight: 1.5,
  },
};
