/**
 * SahyogCity Frontend — Realtime Socket.IO Connection & Room Tester
 *
 * Provides visual status indication and testing tools for Phase 8A:
 * - Displays realtime connection state to /realtime namespace
 * - Displays authenticated socket user context
 * - Provides interactive complaint-room authorization testing (Join / Leave)
 */

import React, { useState, useEffect, useRef } from 'react';
import { createRealtimeSocket, joinComplaintRoom, leaveComplaintRoom } from '../realtime/socket';
import { SOCKET_EVENTS } from '../realtime/events';
import { useAuth } from '../context/AuthContext';

export default function RealtimeStatusIndicator() {
  const { token: authSessionToken } = useAuth();
  const [tokenInput, setTokenInput] = useState(authSessionToken || '');
  const [isConnected, setIsConnected] = useState(false);
  const [authPayload, setAuthPayload] = useState(null);
  const [connectError, setConnectError] = useState(null);
  const [testComplaintId, setTestComplaintId] = useState('fb42161c-d687-4150-b693-2a490db164b4');
  const [joinedRooms, setJoinedRooms] = useState([]);
  const [roomMessage, setRoomMessage] = useState(null);
  const [liveEvents, setLiveEvents] = useState([]);

  useEffect(() => {
    if (authSessionToken && !tokenInput) {
      setTokenInput(authSessionToken);
    }
  }, [authSessionToken]);

  const socketRef = useRef(null);

  function logLiveEvent(eventType, payload) {
    setLiveEvents((prev) => [
      {
        id: Math.random().toString(36).substring(2, 9),
        eventType,
        receivedAt: new Date().toLocaleTimeString(),
        payload,
      },
      ...prev.slice(0, 19), // Keep latest 20 events
    ]);
  }

  function handleConnect() {
    if (!tokenInput.trim()) {
      alert('Please enter a valid JWT access token to test Socket.IO connection.');
      return;
    }

    // Disconnect existing socket if any
    if (socketRef.current) {
      socketRef.current.disconnect();
    }

    setConnectError(null);
    setAuthPayload(null);
    setJoinedRooms([]);

    try {
      const socket = createRealtimeSocket(tokenInput.trim());
      socketRef.current = socket;

      socket.on(SOCKET_EVENTS.CONNECT, () => {
        setIsConnected(true);
        setConnectError(null);
      });

      socket.on(SOCKET_EVENTS.AUTHENTICATED, (data) => {
        setAuthPayload(data.user);
        setJoinedRooms([`user:${data.user.id}`]);
      });

      socket.on(SOCKET_EVENTS.CONNECT_ERROR, (err) => {
        setIsConnected(false);
        setConnectError(err.data?.message || err.message || 'Connection rejected by server.');
      });

      socket.on(SOCKET_EVENTS.DISCONNECT, () => {
        setIsConnected(false);
        setAuthPayload(null);
      });

      socket.on(SOCKET_EVENTS.ERROR, (err) => {
        setRoomMessage({ status: 'error', text: `${err.error}: ${err.message}` });
      });

      socket.on(SOCKET_EVENTS.ROOM_JOINED, (res) => {
        setJoinedRooms((prev) => Array.from(new Set([...prev, res.data.room])));
        setRoomMessage({ status: 'success', text: `Joined room: ${res.data.room}` });
      });

      socket.on(SOCKET_EVENTS.ROOM_LEFT, (res) => {
        setJoinedRooms((prev) => prev.filter((r) => r !== res.data.room));
        setRoomMessage({ status: 'info', text: `Left room: ${res.data.room}` });
      });

      // ── Phase 8B Event Broadcaster Listeners ─────────────────────────────────
      socket.on(SOCKET_EVENTS.NOTIFICATION_NEW, (payload) => {
        logLiveEvent(SOCKET_EVENTS.NOTIFICATION_NEW, payload);
      });

      socket.on(SOCKET_EVENTS.COMPLAINT_STATUS_CHANGED, (payload) => {
        logLiveEvent(SOCKET_EVENTS.COMPLAINT_STATUS_CHANGED, payload);
      });

      socket.on(SOCKET_EVENTS.COMPLAINT_ASSIGNED, (payload) => {
        logLiveEvent(SOCKET_EVENTS.COMPLAINT_ASSIGNED, payload);
      });

      socket.on(SOCKET_EVENTS.COMPLAINT_ESCALATED, (payload) => {
        logLiveEvent(SOCKET_EVENTS.COMPLAINT_ESCALATED, payload);
      });

      socket.on(SOCKET_EVENTS.COMPLAINT_RESOLVED, (payload) => {
        logLiveEvent(SOCKET_EVENTS.COMPLAINT_RESOLVED, payload);
      });

      socket.on(SOCKET_EVENTS.COMPLAINT_CLOSED, (payload) => {
        logLiveEvent(SOCKET_EVENTS.COMPLAINT_CLOSED, payload);
      });

      socket.on(SOCKET_EVENTS.COMPLAINT_REOPENED, (payload) => {
        logLiveEvent(SOCKET_EVENTS.COMPLAINT_REOPENED, payload);
      });
    } catch (err) {
      setConnectError(err.message);
    }
  }

  function handleDisconnect() {
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
    setIsConnected(false);
    setAuthPayload(null);
    setJoinedRooms([]);
    setRoomMessage(null);
  }

  async function handleJoinRoom() {
    if (!socketRef.current || !isConnected) {
      alert('Connect Socket.IO before joining rooms.');
      return;
    }

    if (!testComplaintId.trim()) {
      alert('Please enter a complaint UUID.');
      return;
    }

    setRoomMessage(null);
    try {
      const res = await joinComplaintRoom(socketRef.current, testComplaintId.trim());
      setJoinedRooms((prev) => Array.from(new Set([...prev, res.room])));
      setRoomMessage({ status: 'success', text: `Authorized! Successfully subscribed to ${res.room}` });
    } catch (err) {
      setRoomMessage({ status: 'error', text: `Access Denied: ${err.message}` });
    }
  }

  async function handleLeaveRoom() {
    if (!socketRef.current || !isConnected) return;
    try {
      await leaveComplaintRoom(socketRef.current, testComplaintId.trim());
      const room = `complaint:${testComplaintId.trim()}`;
      setJoinedRooms((prev) => prev.filter((r) => r !== room));
      setRoomMessage({ status: 'info', text: `Left room: ${room}` });
    } catch (_) {}
  }

  useEffect(() => {
    return () => {
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
    };
  }, []);

  return (
    <div style={styles.container}>
      <div style={styles.headerRow}>
        <div>
          <h3 style={styles.title}>⚡ Realtime Socket.IO Infrastructure (Phase 8A / 8B)</h3>
          <p style={styles.subtitle}>
            Authenticated WebSocket connection to <code>/realtime</code> namespace with server-enforced room authorization & live event broadcasting.
          </p>
        </div>

        <div style={styles.connectionPill(isConnected)}>
          <span style={styles.dot(isConnected)} />
          {isConnected ? 'Realtime Connected' : 'Disconnected'}
        </div>
      </div>

      <div style={styles.grid}>
        {/* Left: Connection Controls */}
        <div style={styles.section}>
          <label style={styles.label}>JWT Access Token (Handshake Authentication):</label>
          <div style={styles.inputRow}>
            <input
              style={styles.input}
              type="text"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="Paste Bearer JWT access token..."
            />
            {isConnected ? (
              <button style={styles.disconnectBtn} onClick={handleDisconnect}>
                Disconnect
              </button>
            ) : (
              <button style={styles.connectBtn} onClick={handleConnect}>
                Connect
              </button>
            )}
          </div>

          {connectError && <div style={styles.errorBox}>❌ {connectError}</div>}

          {authPayload && (
            <div style={styles.contextBox}>
              <h5 style={styles.contextTitle}>👤 Authenticated Socket Context:</h5>
              <div style={styles.contextRow}>
                <span>User ID:</span> <code>{authPayload.id}</code>
              </div>
              <div style={styles.contextRow}>
                <span>Name:</span> <strong>{authPayload.name}</strong>
              </div>
              <div style={styles.contextRow}>
                <span>Role:</span> <span style={styles.roleBadge}>{authPayload.role}</span>
              </div>
              {authPayload.departmentId && (
                <div style={styles.contextRow}>
                  <span>Dept ID:</span> <code>{authPayload.departmentId}</code>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Room Authorization Tester */}
        <div style={styles.section}>
          <label style={styles.label}>Complaint Room Subscription (RBAC Authorization):</label>
          <div style={styles.inputRow}>
            <input
              style={styles.input}
              type="text"
              value={testComplaintId}
              onChange={(e) => setTestComplaintId(e.target.value)}
              placeholder="Complaint UUID..."
              disabled={!isConnected}
            />
            <button
              style={styles.joinBtn}
              onClick={handleJoinRoom}
              disabled={!isConnected}
            >
              Join Room
            </button>
            <button
              style={styles.leaveBtn}
              onClick={handleLeaveRoom}
              disabled={!isConnected}
            >
              Leave
            </button>
          </div>

          {roomMessage && (
            <div style={styles.roomMsgBox(roomMessage.status)}>
              {roomMessage.status === 'success' ? '✅' : roomMessage.status === 'error' ? '🚫' : 'ℹ️'} {roomMessage.text}
            </div>
          )}

          <div style={styles.roomsBox}>
            <span style={styles.roomsLabel}>Active Subscribed Rooms:</span>
            <div style={styles.chips}>
              {joinedRooms.length > 0 ? (
                joinedRooms.map((r) => (
                  <span key={r} style={styles.chip}>
                    🔒 {r}
                  </span>
                ))
              ) : (
                <span style={styles.muted}>No active rooms (Connect and join room above)</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Live Realtime Event Stream Box (Phase 8B) */}
      <div style={styles.eventFeedSection}>
        <div style={styles.eventFeedHeader}>
          <h4 style={styles.eventFeedTitle}>📡 Realtime Event Feed (Phase 8B Broadcasts)</h4>
          {liveEvents.length > 0 && (
            <button style={styles.clearBtn} onClick={() => setLiveEvents([])}>
              Clear Stream ({liveEvents.length})
            </button>
          )}
        </div>

        {liveEvents.length === 0 ? (
          <div style={styles.emptyFeed}>
            {isConnected
              ? '🟢 Listening for authorized realtime events (notifications, status changes, assignments, resolutions)...'
              : '⚪ Connect socket above to subscribe to realtime event broadcasts.'}
          </div>
        ) : (
          <div style={styles.eventList}>
            {liveEvents.map((evt) => (
              <div key={evt.id} style={styles.eventCard}>
                <div style={styles.eventCardHeader}>
                  <span style={styles.eventTypeBadge(evt.eventType)}>{evt.eventType}</span>
                  <span style={styles.eventTime}>{evt.receivedAt}</span>
                </div>
                <pre style={styles.eventPayloadJson}>
                  {JSON.stringify(evt.payload, null, 2)}
                </pre>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const styles = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
  },
  headerRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '0.75rem',
  },
  title: {
    margin: 0,
    fontSize: '1.1rem',
    fontWeight: 600,
    color: '#f8fafc',
  },
  subtitle: {
    margin: '0.2rem 0 0 0',
    fontSize: '0.82rem',
    color: '#94a3b8',
  },
  connectionPill: (connected) => ({
    display: 'flex',
    alignItems: 'center',
    gap: '0.4rem',
    background: connected ? '#064e3b' : '#1e293b',
    border: connected ? '1px solid #10b981' : '1px solid #475569',
    color: connected ? '#34d399' : '#94a3b8',
    padding: '0.3rem 0.75rem',
    borderRadius: '9999px',
    fontSize: '0.78rem',
    fontWeight: 600,
  }),
  dot: (connected) => ({
    width: '8px',
    height: '8px',
    borderRadius: '50%',
    background: connected ? '#10b981' : '#ef4444',
  }),
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
    gap: '1rem',
  },
  section: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '8px',
    padding: '1rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.6rem',
  },
  label: {
    fontSize: '0.8rem',
    fontWeight: 600,
    color: '#cbd5e1',
  },
  inputRow: {
    display: 'flex',
    gap: '0.5rem',
  },
  input: {
    flex: 1,
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '6px',
    padding: '0.45rem 0.65rem',
    color: '#f8fafc',
    fontSize: '0.8rem',
  },
  connectBtn: {
    background: '#2563eb',
    color: '#fff',
    border: 'none',
    borderRadius: '6px',
    padding: '0.45rem 0.85rem',
    fontSize: '0.8rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  disconnectBtn: {
    background: '#dc2626',
    color: '#fff',
    border: 'none',
    borderRadius: '6px',
    padding: '0.45rem 0.85rem',
    fontSize: '0.8rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  joinBtn: {
    background: '#059669',
    color: '#fff',
    border: 'none',
    borderRadius: '6px',
    padding: '0.45rem 0.75rem',
    fontSize: '0.8rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  leaveBtn: {
    background: '#475569',
    color: '#fff',
    border: 'none',
    borderRadius: '6px',
    padding: '0.45rem 0.75rem',
    fontSize: '0.8rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  errorBox: {
    background: '#450a0a',
    border: '1px solid #dc2626',
    borderRadius: '6px',
    padding: '0.5rem 0.75rem',
    color: '#fca5a5',
    fontSize: '0.78rem',
  },
  contextBox: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '6px',
    padding: '0.65rem',
    fontSize: '0.78rem',
  },
  contextTitle: {
    margin: '0 0 0.35rem 0',
    color: '#38bdf8',
    fontSize: '0.8rem',
  },
  contextRow: {
    display: 'flex',
    justifyContent: 'space-between',
    padding: '0.15rem 0',
    color: '#cbd5e1',
  },
  roleBadge: {
    background: '#334155',
    color: '#38bdf8',
    padding: '0.05rem 0.35rem',
    borderRadius: '4px',
    fontWeight: 600,
  },
  roomMsgBox: (status) => ({
    background: status === 'success' ? '#064e3b' : status === 'error' ? '#450a0a' : '#1e293b',
    border: status === 'success' ? '1px solid #10b981' : status === 'error' ? '1px solid #dc2626' : '1px solid #334155',
    borderRadius: '6px',
    padding: '0.4rem 0.65rem',
    color: status === 'success' ? '#86efac' : status === 'error' ? '#fca5a5' : '#cbd5e1',
    fontSize: '0.78rem',
  }),
  roomsBox: {
    marginTop: '0.3rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.35rem',
  },
  roomsLabel: {
    fontSize: '0.78rem',
    color: '#94a3b8',
    fontWeight: 600,
  },
  chips: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.35rem',
  },
  chip: {
    background: '#1e293b',
    border: '1px solid #10b981',
    color: '#34d399',
    fontSize: '0.72rem',
    padding: '0.15rem 0.45rem',
    borderRadius: '4px',
    fontFamily: 'monospace',
  },
  muted: {
    fontSize: '0.75rem',
    color: '#64748b',
    fontStyle: 'italic',
  },
  eventFeedSection: {
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '8px',
    padding: '1rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.75rem',
  },
  eventFeedHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottom: '1px solid #1e293b',
    paddingBottom: '0.5rem',
  },
  eventFeedTitle: {
    margin: 0,
    fontSize: '0.9rem',
    fontWeight: 600,
    color: '#38bdf8',
  },
  clearBtn: {
    background: '#334155',
    color: '#cbd5e1',
    border: 'none',
    borderRadius: '4px',
    padding: '0.2rem 0.6rem',
    fontSize: '0.72rem',
    cursor: 'pointer',
  },
  emptyFeed: {
    fontSize: '0.78rem',
    color: '#94a3b8',
    padding: '0.75rem',
    textAlign: 'center',
    background: '#1e293b',
    borderRadius: '6px',
  },
  eventList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.6rem',
    maxHeight: '320px',
    overflowY: 'auto',
  },
  eventCard: {
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '6px',
    padding: '0.6rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.35rem',
  },
  eventCardHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  eventTypeBadge: (type) => {
    let color = '#38bdf8';
    let bg = 'rgba(56, 189, 248, 0.15)';
    if (type.includes('notification')) {
      color = '#fbbf24';
      bg = 'rgba(251, 191, 36, 0.15)';
    } else if (type.includes('resolved') || type.includes('closed')) {
      color = '#34d399';
      bg = 'rgba(52, 211, 153, 0.15)';
    } else if (type.includes('escalated') || type.includes('reopened')) {
      color = '#f87171';
      bg = 'rgba(248, 113, 113, 0.15)';
    }
    return {
      background: bg,
      color,
      border: `1px solid ${color}`,
      padding: '0.1rem 0.4rem',
      borderRadius: '4px',
      fontSize: '0.72rem',
      fontWeight: 600,
      fontFamily: 'monospace',
    };
  },
  eventTime: {
    fontSize: '0.7rem',
    color: '#64748b',
  },
  eventPayloadJson: {
    margin: 0,
    background: '#0b0f19',
    border: '1px solid #1e293b',
    borderRadius: '4px',
    padding: '0.4rem',
    color: '#cbd5e1',
    fontSize: '0.72rem',
    fontFamily: 'monospace',
    maxHeight: '120px',
    overflowY: 'auto',
  },
};

