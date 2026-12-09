/**
 * SahyogCity Frontend — Chat Message Input Component
 *
 * Provides a responsive, accessible message composition area:
 * - Enter to send, Shift+Enter for newline
 * - Live character counter (0 / 2000) with bounds enforcement
 * - Emptiness & whitespace validation
 * - Clear sending state & visual feedback
 * - REST fallback notification if realtime socket is disconnected
 */

import React, { useState, useRef } from 'react';

const MAX_MESSAGE_LENGTH = 2000;

export default function ChatMessageInput({
  onSendMessage,
  isSending = false,
  disabled = false,
  isRealtimeConnected = true,
}) {
  const [text, setText] = useState('');
  const [validationError, setValidationError] = useState(null);
  const textareaRef = useRef(null);

  const trimmedText = text.trim();
  const charCount = text.length;
  const isOverLimit = charCount > MAX_MESSAGE_LENGTH;
  const canSend = trimmedText.length > 0 && !isOverLimit && !isSending && !disabled;

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  }

  function handleChange(e) {
    const val = e.target.value;
    setText(val);

    if (val.length > MAX_MESSAGE_LENGTH) {
      setValidationError(`Message exceeds the maximum length of ${MAX_MESSAGE_LENGTH} characters.`);
    } else {
      setValidationError(null);
    }
  }

  async function handleSubmit(e) {
    if (e) e.preventDefault();

    if (!trimmedText) {
      setValidationError('Message cannot be empty or whitespace-only.');
      return;
    }

    if (isOverLimit) {
      setValidationError(`Message must not exceed ${MAX_MESSAGE_LENGTH} characters.`);
      return;
    }

    setValidationError(null);

    const success = await onSendMessage(trimmedText);
    if (success) {
      setText('');
      if (textareaRef.current) {
        textareaRef.current.focus();
      }
    }
  }

  return (
    <div style={styles.container}>
      {/* Validation / error alert if any */}
      {validationError && (
        <div style={styles.errorAlert} role="alert">
          <span>⚠️ {validationError}</span>
        </div>
      )}

      {/* Composition form */}
      <form onSubmit={handleSubmit} style={styles.form}>
        <div style={styles.inputWrapper}>
          <textarea
            ref={textareaRef}
            value={text}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            disabled={disabled || isSending}
            placeholder={
              disabled
                ? 'Discussion unavailable or restricted.'
                : 'Type a message... (Press Enter to send, Shift+Enter for new line)'
            }
            rows={2}
            style={{
              ...styles.textarea,
              ...(isOverLimit ? styles.textareaError : {}),
            }}
            aria-label="Chat message input"
          />

          <div style={styles.metaRow}>
            {/* Mode / Transport notice */}
            <span style={styles.transportNotice}>
              {!isRealtimeConnected && (
                <span style={styles.restFallbackTag}>⚠️ Offline — Sending via REST</span>
              )}
            </span>

            {/* Character counter */}
            <span
              style={{
                ...styles.charCounter,
                color: isOverLimit ? '#ef4444' : charCount > 1800 ? '#f59e0b' : '#64748b',
              }}
            >
              {charCount} / {MAX_MESSAGE_LENGTH}
            </span>
          </div>
        </div>

        <button
          type="submit"
          disabled={!canSend}
          style={{
            ...styles.sendBtn,
            ...(!canSend ? styles.sendBtnDisabled : {}),
          }}
          title={!canSend ? 'Enter a valid message to send' : 'Send message (Enter)'}
          aria-label="Send chat message"
        >
          {isSending ? (
            <span style={styles.sendingSpinner} />
          ) : (
            <span style={styles.sendIcon}>➤</span>
          )}
          <span>{isSending ? 'Sending' : 'Send'}</span>
        </button>
      </form>
    </div>
  );
}

const styles = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.5rem',
    padding: '0.85rem 1.15rem',
    background: '#1e293b',
    borderTop: '1px solid #334155',
    borderBottomLeftRadius: '0.75rem',
    borderBottomRightRadius: '0.75rem',
  },
  errorAlert: {
    background: '#450a0a',
    border: '1px solid #991b1b',
    color: '#fca5a5',
    padding: '0.35rem 0.65rem',
    borderRadius: '0.375rem',
    fontSize: '0.75rem',
  },
  form: {
    display: 'flex',
    alignItems: 'flex-end',
    gap: '0.75rem',
  },
  inputWrapper: {
    display: 'flex',
    flexDirection: 'column',
    flex: 1,
    gap: '0.25rem',
  },
  textarea: {
    width: '100%',
    boxSizing: 'border-box',
    background: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '0.5rem',
    color: '#f8fafc',
    padding: '0.55rem 0.75rem',
    fontSize: '0.875rem',
    fontFamily: 'inherit',
    lineHeight: 1.4,
    resize: 'none',
    outline: 'none',
    transition: 'border-color 0.2s',
  },
  textareaError: {
    borderColor: '#ef4444',
    background: '#1f1315',
  },
  metaRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    fontSize: '0.7rem',
  },
  transportNotice: {
    fontSize: '0.7rem',
  },
  restFallbackTag: {
    color: '#f59e0b',
    fontWeight: 500,
  },
  charCounter: {
    fontFamily: 'monospace',
    marginLeft: 'auto',
  },
  sendBtn: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.4rem',
    background: '#2563eb',
    color: '#ffffff',
    border: 'none',
    borderRadius: '0.5rem',
    padding: '0.65rem 1.1rem',
    fontSize: '0.875rem',
    fontWeight: 600,
    cursor: 'pointer',
    height: '42px',
    transition: 'all 0.2s',
    flexShrink: 0,
    alignSelf: 'center',
  },
  sendBtnDisabled: {
    background: '#334155',
    color: '#64748b',
    cursor: 'not-allowed',
  },
  sendIcon: {
    fontSize: '0.9rem',
    transform: 'rotate(0deg)',
  },
  sendingSpinner: {
    width: '14px',
    height: '14px',
    border: '2px solid rgba(255, 255, 255, 0.3)',
    borderTopColor: '#ffffff',
    borderRadius: '50%',
    animation: 'spin 0.8s linear infinite',
  },
};
