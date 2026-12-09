/**
 * SahyogCity Frontend — Officer Resolution Modal (Phase 12E)
 *
 * Allows Field Officers (and authorized authority staff) to submit resolution details
 * and upload photographic/video evidence directly to MinIO's resolution-media bucket.
 *
 * Backed by:
 * - POST /api/v1/complaints/:id/resolution/media (Multipart evidence upload)
 * - POST /api/v1/complaints/:id/resolve (Lifecycle transition to RESOLVED & workload decrement)
 */

import React, { useState, useRef } from 'react';
import { useAuth } from '../context/AuthContext';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-matroska',
  'video/mpeg',
];

const MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10MB
const MAX_VIDEO_SIZE = 50 * 1024 * 1024; // 50MB

export default function OfficerResolutionModal({ complaint, onClose, onSuccess }) {
  const { token } = useAuth();
  const fileInputRef = useRef(null);

  const [resolutionNotes, setResolutionNotes] = useState('');
  const [actionTaken, setActionTaken] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [uploadProgressText, setUploadProgressText] = useState('');
  const [error, setError] = useState(null);

  // File selection & validation
  function handleFileSelect(file) {
    if (!file) return;
    setError(null);

    // Validate MIME type
    if (!ALLOWED_MIME_TYPES.includes(file.type.toLowerCase())) {
      setError(`Unsupported file type (${file.type}). Allowed: JPG, PNG, WebP, HEIC, MP4, MOV, WebM.`);
      return;
    }

    // Validate file size based on media category
    const isVideo = file.type.startsWith('video/');
    const maxSize = isVideo ? MAX_VIDEO_SIZE : MAX_IMAGE_SIZE;
    const limitName = isVideo ? '50 MB' : '10 MB';

    if (file.size > maxSize) {
      setError(`File is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Maximum allowed for ${isVideo ? 'videos' : 'images'} is ${limitName}.`);
      return;
    }

    setSelectedFile(file);
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = (e) => setPreviewUrl(e.target.result);
      reader.readAsDataURL(file);
    } else {
      setPreviewUrl(null);
    }
  }

  function handleFileDrop(e) {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelect(e.dataTransfer.files[0]);
    }
  }

  function clearSelectedFile() {
    setSelectedFile(null);
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  // Two-step submission: Evidence upload + Resolution execution
  async function handleSubmit(e) {
    e.preventDefault();
    if (!resolutionNotes.trim()) {
      setError('Please provide resolution notes describing the corrective action taken.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const authHeader = token ? { Authorization: `Bearer ${token}` } : {};

      // 1. Upload Resolution Evidence if attached
      if (selectedFile) {
        setUploadProgressText('Uploading resolution evidence to MinIO storage…');
        const formData = new FormData();
        formData.append('media', selectedFile);

        const uploadRes = await fetch(`${API_BASE_URL}/complaints/${complaint.id}/resolution/media`, {
          method: 'POST',
          headers: { ...authHeader },
          body: formData,
        });

        const uploadJson = await uploadRes.json();
        if (!uploadRes.ok) {
          throw new Error(uploadJson.message || 'Failed to upload resolution evidence media.');
        }
      }

      // 2. Resolve Complaint & Update Lifecycle
      setUploadProgressText('Finalizing complaint resolution and notifying citizen…');
      const resolveRes = await fetch(`${API_BASE_URL}/complaints/${complaint.id}/resolve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeader,
        },
        body: JSON.stringify({
          resolution_notes: resolutionNotes.trim(),
          action_taken: actionTaken.trim() || undefined,
        }),
      });

      const resolveJson = await resolveRes.json();
      if (!resolveRes.ok) {
        throw new Error(resolveJson.message || 'Failed to resolve complaint.');
      }

      if (onSuccess) {
        onSuccess(resolveJson.data?.complaint, resolveJson.data?.resolution);
      }
      if (onClose) onClose();
    } catch (err) {
      console.error('[OfficerResolutionModal] Error:', err.message);
      setError(err.message);
    } finally {
      setSubmitting(false);
      setUploadProgressText('');
    }
  }

  return (
    <div style={s.overlay} role="dialog" aria-modal="true" aria-label="Resolve Complaint Dialog">
      <div style={s.modalBox}>
        {/* Header */}
        <div style={s.header}>
          <div style={s.headerTitleWrap}>
            <span style={s.headerIcon} aria-hidden="true">✓</span>
            <div>
              <h3 style={s.headerTitle}>Resolve Complaint</h3>
              <p style={s.headerSubtitle}>
                Document corrective field actions and attach completion evidence for citizen review.
              </p>
            </div>
          </div>
          <button style={s.closeBtn} onClick={onClose} aria-label="Close dialog" disabled={submitting}>
            ✕
          </button>
        </div>

        {/* Complaint Preview Banner */}
        <div style={s.previewCard}>
          <div style={s.previewRow}>
            <span style={s.previewLabel}>Complaint:</span>
            <span style={s.previewValue}>{complaint.title}</span>
          </div>
          <div style={s.previewMeta}>
            <span>ID: <code style={s.code}>{complaint.id ? complaint.id.slice(0, 8) : '—'}</code></span>
            <span>Category: <strong>{complaint.category_name || 'Civic Issue'}</strong></span>
            <span>Ward: <strong>{complaint.ward_name || 'Assigned'}</strong></span>
            {complaint.address && <span>📍 {complaint.address}</span>}
          </div>
        </div>

        {/* Error Box */}
        {error && (
          <div style={s.errorBox} role="alert">
            <span>❌</span> {error}
          </div>
        )}

        {/* Form Body */}
        <form onSubmit={handleSubmit} style={s.form}>
          {/* Resolution Notes */}
          <div style={s.fieldGroup}>
            <label style={s.label} htmlFor="resolution-notes">
              Resolution Notes &amp; Findings <span style={s.req}>*</span>
            </label>
            <textarea
              id="resolution-notes"
              rows={3}
              placeholder="Describe the corrective actions taken, site inspection findings, or root causes resolved..."
              value={resolutionNotes}
              onChange={(e) => setResolutionNotes(e.target.value)}
              style={s.textarea}
              required
              disabled={submitting}
            />
          </div>

          {/* Action Taken */}
          <div style={s.fieldGroup}>
            <label style={s.label} htmlFor="action-taken">
              Specific Action Taken <span style={s.opt}>(Recommended summary)</span>
            </label>
            <input
              id="action-taken"
              type="text"
              placeholder="e.g., Pothole filled with asphalt, garbage cleared, manhole sealed"
              value={actionTaken}
              onChange={(e) => setActionTaken(e.target.value)}
              style={s.input}
              maxLength={255}
              disabled={submitting}
            />
          </div>

          {/* Resolution Evidence File Picker */}
          <div style={s.fieldGroup}>
            <label style={s.label}>
              Resolution Evidence <span style={s.opt}>(Photo/Video proof from site)</span>
            </label>

            {!selectedFile ? (
              <div
                style={isDragOver ? { ...s.dropZone, ...s.dropZoneActive } : s.dropZone}
                onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={handleFileDrop}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && fileInputRef.current?.click()}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/*"
                  style={{ display: 'none' }}
                  onChange={(e) => handleFileSelect(e.target.files?.[0])}
                  disabled={submitting}
                />
                <span style={s.dropIcon} aria-hidden="true">📸</span>
                <p style={s.dropText}>
                  <strong>Click to upload</strong> or drag and drop resolution photo/video
                </p>
                <p style={s.dropHint}>
                  JPG, PNG, WebP (max 10MB) or MP4, WebM (max 50MB)
                </p>
              </div>
            ) : (
              <div style={s.selectedFileCard}>
                <div style={s.fileInfoRow}>
                  {previewUrl ? (
                    <img src={previewUrl} alt="Evidence preview" style={s.thumbPreview} />
                  ) : (
                    <span style={s.fileTypeIcon}>
                      {selectedFile.type.startsWith('video/') ? '🎥' : '📄'}
                    </span>
                  )}
                  <div style={s.fileDetails}>
                    <span style={s.fileName}>{selectedFile.name}</span>
                    <span style={s.fileSize}>
                      {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB • {selectedFile.type}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  style={s.removeFileBtn}
                  onClick={clearSelectedFile}
                  disabled={submitting}
                  aria-label="Remove attached evidence"
                >
                  ✕ Remove
                </button>
              </div>
            )}
          </div>

          {/* Progress Indicator */}
          {submitting && (
            <div style={s.progressBox}>
              <span style={s.spinner}>🔄</span>
              <span>{uploadProgressText || 'Processing resolution…'}</span>
            </div>
          )}

          {/* Footer Actions */}
          <div style={s.actionRow}>
            <button
              type="button"
              style={s.cancelBtn}
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              style={s.submitBtn}
              disabled={submitting || !resolutionNotes.trim()}
            >
              {submitting ? 'Submitting…' : '✓ Mark as Resolved'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const s = {
  overlay: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    backdropFilter: 'blur(4px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1100,
    padding: '1rem',
  },
  modalBox: {
    backgroundColor: '#1e293b',
    border: '1px solid #334155',
    borderRadius: '16px',
    maxWidth: '580px',
    width: '100%',
    maxHeight: '90vh',
    overflowY: 'auto',
    boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
    display: 'flex',
    flexDirection: 'column',
  },
  header: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    padding: '1.25rem 1.5rem',
    borderBottom: '1px solid #334155',
    backgroundColor: 'rgba(30, 41, 59, 0.5)',
  },
  headerTitleWrap: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '0.75rem',
  },
  headerIcon: {
    fontSize: '1.25rem',
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
    color: '#10b981',
    width: '32px',
    height: '32px',
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontWeight: 700,
  },
  headerTitle: {
    margin: 0,
    fontSize: '1.125rem',
    fontWeight: 600,
    color: '#f8fafc',
  },
  headerSubtitle: {
    margin: '0.25rem 0 0',
    fontSize: '0.8125rem',
    color: '#94a3b8',
    lineHeight: 1.4,
  },
  closeBtn: {
    background: 'none',
    border: 'none',
    color: '#94a3b8',
    fontSize: '1.25rem',
    cursor: 'pointer',
    padding: '0.25rem',
    lineHeight: 1,
  },
  previewCard: {
    margin: '1.25rem 1.5rem 0',
    padding: '0.875rem 1rem',
    backgroundColor: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '8px',
  },
  previewRow: {
    display: 'flex',
    gap: '0.5rem',
    alignItems: 'baseline',
    marginBottom: '0.5rem',
  },
  previewLabel: {
    fontSize: '0.75rem',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    color: '#64748b',
    fontWeight: 600,
  },
  previewValue: {
    fontSize: '0.9375rem',
    fontWeight: 600,
    color: '#f1f5f9',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  previewMeta: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.875rem',
    fontSize: '0.75rem',
    color: '#94a3b8',
  },
  code: {
    backgroundColor: '#1e293b',
    padding: '0.125rem 0.375rem',
    borderRadius: '4px',
    fontFamily: 'monospace',
    color: '#cbd5e1',
  },
  errorBox: {
    margin: '1rem 1.5rem 0',
    padding: '0.75rem 1rem',
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    border: '1px solid rgba(239, 68, 68, 0.3)',
    borderRadius: '8px',
    color: '#f87171',
    fontSize: '0.875rem',
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  form: {
    padding: '1.25rem 1.5rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
  },
  fieldGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.375rem',
  },
  label: {
    fontSize: '0.8125rem',
    fontWeight: 500,
    color: '#cbd5e1',
  },
  req: {
    color: '#ef4444',
  },
  opt: {
    color: '#64748b',
    fontWeight: 400,
  },
  input: {
    backgroundColor: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '8px',
    color: '#f8fafc',
    padding: '0.625rem 0.875rem',
    fontSize: '0.875rem',
    outline: 'none',
  },
  textarea: {
    backgroundColor: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '8px',
    color: '#f8fafc',
    padding: '0.625rem 0.875rem',
    fontSize: '0.875rem',
    outline: 'none',
    resize: 'vertical',
    fontFamily: 'inherit',
  },
  dropZone: {
    border: '2px dashed #475569',
    borderRadius: '10px',
    padding: '1.25rem',
    textAlign: 'center',
    cursor: 'pointer',
    backgroundColor: '#0f172a',
    transition: 'border-color 0.2s, background-color 0.2s',
  },
  dropZoneActive: {
    borderColor: '#3b82f6',
    backgroundColor: 'rgba(59, 130, 246, 0.05)',
  },
  dropIcon: {
    fontSize: '1.75rem',
    display: 'block',
    marginBottom: '0.375rem',
  },
  dropText: {
    margin: '0 0 0.25rem',
    fontSize: '0.8125rem',
    color: '#cbd5e1',
  },
  dropHint: {
    margin: 0,
    fontSize: '0.75rem',
    color: '#64748b',
  },
  selectedFileCard: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '0.75rem 1rem',
    backgroundColor: '#0f172a',
    border: '1px solid #334155',
    borderRadius: '8px',
  },
  fileInfoRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.75rem',
    overflow: 'hidden',
  },
  thumbPreview: {
    width: '48px',
    height: '48px',
    borderRadius: '6px',
    objectFit: 'cover',
    border: '1px solid #475569',
  },
  fileTypeIcon: {
    fontSize: '1.75rem',
  },
  fileDetails: {
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
  },
  fileName: {
    fontSize: '0.8125rem',
    fontWeight: 500,
    color: '#f8fafc',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    maxWidth: '280px',
  },
  fileSize: {
    fontSize: '0.75rem',
    color: '#94a3b8',
  },
  removeFileBtn: {
    background: 'none',
    border: '1px solid #475569',
    color: '#f87171',
    borderRadius: '6px',
    padding: '0.25rem 0.625rem',
    fontSize: '0.75rem',
    cursor: 'pointer',
    flexShrink: 0,
  },
  progressBox: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    padding: '0.625rem 0.875rem',
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
    borderRadius: '8px',
    color: '#60a5fa',
    fontSize: '0.8125rem',
  },
  spinner: {
    animation: 'spin 1s linear infinite',
  },
  actionRow: {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: '0.75rem',
    marginTop: '0.5rem',
  },
  cancelBtn: {
    backgroundColor: 'transparent',
    border: '1px solid #475569',
    color: '#cbd5e1',
    padding: '0.625rem 1.25rem',
    borderRadius: '8px',
    fontSize: '0.875rem',
    fontWeight: 500,
    cursor: 'pointer',
  },
  submitBtn: {
    backgroundColor: '#059669',
    border: 'none',
    color: '#ffffff',
    padding: '0.625rem 1.25rem',
    borderRadius: '8px',
    fontSize: '0.875rem',
    fontWeight: 600,
    cursor: 'pointer',
    boxShadow: '0 4px 6px -1px rgba(5, 150, 105, 0.3)',
  },
};
