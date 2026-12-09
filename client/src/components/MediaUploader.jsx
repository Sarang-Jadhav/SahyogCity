/**
 * SahyogCity Frontend — Media Uploader & Preview Component
 *
 * Supports multi-format civic attachments:
 * - Images (JPEG, PNG, WebP, HEIC) up to 10MB
 * - Audio (MP3, WAV, OGG, M4A) up to 20MB
 * - Video (MP4, QuickTime, WebM) up to 50MB
 *
 * Features:
 * - Drag-and-drop zone and click-to-upload
 * - Immediate client-side validation for MIME types and category size limits
 * - Live image thumbnail previews, audio playback, and video player preview
 * - Attachment list with file size badges, media type tags, and delete actions
 */

import React, { useState, useRef } from 'react';

const SIZE_LIMITS = {
  IMAGE: 10 * 1024 * 1024, // 10MB
  AUDIO: 20 * 1024 * 1024, // 20MB
  VIDEO: 50 * 1024 * 1024, // 50MB
};

const ALLOWED_MIME_TYPES = {
  IMAGE: ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif'],
  VIDEO: ['video/mp4', 'video/quicktime', 'video/webm', 'video/x-matroska', 'video/mpeg'],
  AUDIO: ['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/ogg', 'audio/webm', 'audio/m4a', 'audio/x-m4a', 'audio/aac'],
};

function formatBytes(bytes, decimals = 2) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

function detectMediaType(file) {
  const mime = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();

  for (const [type, mimes] of Object.entries(ALLOWED_MIME_TYPES)) {
    if (mimes.includes(mime)) return type;
  }

  if (name.match(/\.(jpg|jpeg|png|webp|heic|heif)$/)) return 'IMAGE';
  if (name.match(/\.(mp4|mov|webm|mkv|mpeg)$/)) return 'VIDEO';
  if (name.match(/\.(mp3|wav|ogg|m4a|aac)$/)) return 'AUDIO';

  return null;
}

export default function MediaUploader({
  complaintId,
  authToken,
  apiBaseUrl = 'http://localhost:3000/api/v1',
  onUploadSuccess,
}) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [mediaType, setMediaType] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [uploadedList, setUploadedList] = useState([]);

  const fileInputRef = useRef(null);

  function handleFileSelection(file) {
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!file) return;

    const detected = detectMediaType(file);
    if (!detected) {
      setErrorMessage(
        `Unsupported file type (${file.type || 'unknown'}). Allowed: Images (JPG, PNG, WebP), Videos (MP4, WebM, MOV), Audio (MP3, WAV, OGG, M4A).`
      );
      return;
    }

    const limit = SIZE_LIMITS[detected];
    if (file.size > limit) {
      setErrorMessage(
        `File exceeds maximum allowed size for ${detected} (${formatBytes(limit)}). Selected file is ${formatBytes(file.size)}.`
      );
      return;
    }

    setSelectedFile(file);
    setMediaType(detected);
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
  }

  function handleDrop(e) {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelection(e.dataTransfer.files[0]);
    }
  }

  function handleDragOver(e) {
    e.preventDefault();
    setIsDragOver(true);
  }

  function handleDragLeave(e) {
    e.preventDefault();
    setIsDragOver(false);
  }

  function handleClearSelection() {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setSelectedFile(null);
    setPreviewUrl(null);
    setMediaType(null);
    setErrorMessage(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function handleUpload() {
    if (!selectedFile) return;

    setUploading(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);

      const targetUrl = complaintId
        ? `${apiBaseUrl}/complaints/${complaintId}/media`
        : null;

      if (!targetUrl) {
        // Standalone preview mode
        setTimeout(() => {
          setUploadedList((prev) => [
            ...prev,
            {
              id: crypto.randomUUID(),
              file_name: selectedFile.name,
              file_size: selectedFile.size,
              media_type: mediaType,
              mime_type: selectedFile.type,
              created_at: new Date().toISOString(),
              previewUrl,
            },
          ]);
          setSuccessMessage(`File "${selectedFile.name}" ready for attachment!`);
          setUploading(false);
          setSelectedFile(null);
        }, 600);
        return;
      }

      const headers = {};
      if (authToken) {
        headers['Authorization'] = `Bearer ${authToken}`;
      }

      const res = await fetch(targetUrl, {
        method: 'POST',
        headers,
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Media upload failed.');
      }

      setSuccessMessage('Media uploaded and attached successfully.');
      setUploadedList((prev) => [...prev, data.data?.media]);
      if (onUploadSuccess) onUploadSuccess(data.data?.media);
      handleClearSelection();
    } catch (err) {
      setErrorMessage(err.message);
    } finally {
      setUploading(false);
    }
  }

  return (
    <div style={styles.container}>
      <div style={styles.headerRow}>
        <h3 style={styles.title}>📸 Media &amp; Evidence Attachments</h3>
        <span style={styles.badge}>MinIO Private Storage</span>
      </div>

      <p style={styles.description}>
        Attach real-time photo evidence, recorded videos, or audio voice notes. Raw binaries are stored in MinIO object storage.
      </p>

      {/* Upload Limits Information Banner */}
      <div style={styles.limitsGrid}>
        <div style={styles.limitBox}>
          <span style={styles.limitIcon}>🖼️</span>
          <div>
            <div style={styles.limitTitle}>Images (JPG, PNG, WebP)</div>
            <div style={styles.limitSize}>Max 10 MB</div>
          </div>
        </div>
        <div style={styles.limitBox}>
          <span style={styles.limitIcon}>🎥</span>
          <div>
            <div style={styles.limitTitle}>Videos (MP4, MOV, WebM)</div>
            <div style={styles.limitSize}>Max 50 MB</div>
          </div>
        </div>
        <div style={styles.limitBox}>
          <span style={styles.limitIcon}>🎙️</span>
          <div>
            <div style={styles.limitTitle}>Audio (MP3, WAV, OGG, M4A)</div>
            <div style={styles.limitSize}>Max 20 MB</div>
          </div>
        </div>
      </div>

      {/* Drop Zone */}
      {!selectedFile ? (
        <div
          style={{
            ...styles.dropZone,
            borderColor: isDragOver ? '#38bdf8' : '#334155',
            backgroundColor: isDragOver ? 'rgba(56, 189, 248, 0.05)' : '#0f172a',
          }}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onClick={() => fileInputRef.current?.click()}
        >
          <input
            type="file"
            ref={fileInputRef}
            style={{ display: 'none' }}
            onChange={(e) => handleFileSelection(e.target.files?.[0])}
            accept="image/*,video/*,audio/*"
          />
          <div style={styles.uploadIcon}>📁</div>
          <div style={styles.dropPrompt}>
            <strong>Click to browse</strong> or drag &amp; drop your evidence here
          </div>
          <div style={styles.dropSubtext}>JPEG, PNG, WebP, MP4, WebM, MP3, WAV, M4A</div>
        </div>
      ) : (
        /* Selected File Preview Box */
        <div style={styles.previewBox}>
          <div style={styles.previewHeader}>
            <div style={styles.fileInfo}>
              <span style={styles.mediaTag(mediaType)}>{mediaType}</span>
              <strong style={styles.fileName}>{selectedFile.name}</strong>
              <span style={styles.fileSize}>({formatBytes(selectedFile.size)})</span>
            </div>
            <button style={styles.removeBtn} onClick={handleClearSelection}>
              ✕ Remove
            </button>
          </div>

          <div style={styles.mediaContainer}>
            {mediaType === 'IMAGE' && (
              <img src={previewUrl} alt="Preview" style={styles.imagePreview} />
            )}
            {mediaType === 'AUDIO' && (
              <div style={styles.audioPreviewWrapper}>
                <audio controls src={previewUrl} style={styles.audioElement}>
                  Your browser does not support audio playback.
                </audio>
              </div>
            )}
            {mediaType === 'VIDEO' && (
              <video controls src={previewUrl} style={styles.videoPreview}>
                Your browser does not support video playback.
              </video>
            )}
          </div>

          <div style={styles.actionRow}>
            <button
              style={styles.uploadBtn(uploading)}
              onClick={handleUpload}
              disabled={uploading}
            >
              {uploading ? 'Uploading to MinIO…' : 'Confirm & Upload Evidence'}
            </button>
          </div>
        </div>
      )}

      {/* Error & Success Alerts */}
      {errorMessage && <div style={styles.errorAlert}>⚠️ {errorMessage}</div>}
      {successMessage && <div style={styles.successAlert}>✅ {successMessage}</div>}

      {/* Uploaded Attachments List */}
      {uploadedList.length > 0 && (
        <div style={styles.listSection}>
          <h4 style={styles.listTitle}>Uploaded Attachments ({uploadedList.length})</h4>
          <div style={styles.attachmentList}>
            {uploadedList.map((item, idx) => (
              <div key={item.id || idx} style={styles.attachmentRow}>
                <span style={styles.mediaTag(item.media_type)}>{item.media_type}</span>
                <span style={styles.attachmentName}>{item.file_name}</span>
                <span style={styles.fileSize}>{formatBytes(item.file_size)}</span>
                <span style={styles.statusPill}>Stored in MinIO</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const styles = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1rem',
    marginTop: '1rem',
  },
  headerRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    margin: 0,
    fontSize: '1.05rem',
    fontWeight: 600,
    color: '#f8fafc',
  },
  badge: {
    background: 'rgba(56, 189, 248, 0.15)',
    color: '#38bdf8',
    padding: '0.2rem 0.5rem',
    borderRadius: '4px',
    fontSize: '0.75rem',
    fontWeight: 600,
    border: '1px solid rgba(56, 189, 248, 0.3)',
  },
  description: {
    color: '#94a3b8',
    fontSize: '0.875rem',
    margin: 0,
    lineHeight: 1.5,
  },
  limitsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
    gap: '0.75rem',
  },
  limitBox: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.6rem',
    background: '#0f172a',
    padding: '0.6rem 0.8rem',
    borderRadius: '6px',
    border: '1px solid #1e293b',
  },
  limitIcon: {
    fontSize: '1.25rem',
  },
  limitTitle: {
    fontSize: '0.8rem',
    color: '#cbd5e1',
    fontWeight: 500,
  },
  limitSize: {
    fontSize: '0.75rem',
    color: '#64748b',
  },
  dropZone: {
    border: '2px dashed #334155',
    borderRadius: '8px',
    padding: '2rem 1.5rem',
    textAlign: 'center',
    cursor: 'pointer',
    transition: 'all 0.2s ease',
  },
  uploadIcon: {
    fontSize: '2rem',
    marginBottom: '0.5rem',
  },
  dropPrompt: {
    color: '#e2e8f0',
    fontSize: '0.9rem',
    marginBottom: '0.25rem',
  },
  dropSubtext: {
    color: '#64748b',
    fontSize: '0.75rem',
  },
  previewBox: {
    background: '#0f172a',
    borderRadius: '8px',
    border: '1px solid #334155',
    padding: '1rem',
  },
  previewHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '0.75rem',
    flexWrap: 'wrap',
    gap: '0.5rem',
  },
  fileInfo: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  },
  fileName: {
    color: '#f1f5f9',
    fontSize: '0.85rem',
  },
  fileSize: {
    color: '#64748b',
    fontSize: '0.75rem',
  },
  mediaTag: (type) => {
    let color = '#38bdf8';
    let bg = 'rgba(56, 189, 248, 0.15)';
    if (type === 'VIDEO') {
      color = '#c084fc';
      bg = 'rgba(192, 132, 252, 0.15)';
    } else if (type === 'AUDIO') {
      color = '#4ade80';
      bg = 'rgba(74, 222, 128, 0.15)';
    }
    return {
      background: bg,
      color: color,
      padding: '0.15rem 0.4rem',
      borderRadius: '4px',
      fontSize: '0.7rem',
      fontWeight: 700,
    };
  },
  removeBtn: {
    background: 'transparent',
    border: 'none',
    color: '#f87171',
    fontSize: '0.8rem',
    cursor: 'pointer',
    padding: '0.2rem 0.5rem',
  },
  mediaContainer: {
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    background: '#020617',
    borderRadius: '6px',
    padding: '0.75rem',
    marginBottom: '0.75rem',
    maxHeight: '300px',
    overflow: 'hidden',
  },
  imagePreview: {
    maxWidth: '100%',
    maxHeight: '260px',
    objectFit: 'contain',
    borderRadius: '4px',
  },
  videoPreview: {
    maxWidth: '100%',
    maxHeight: '260px',
    borderRadius: '4px',
  },
  audioPreviewWrapper: {
    width: '100%',
    padding: '1rem',
  },
  audioElement: {
    width: '100%',
  },
  actionRow: {
    display: 'flex',
    justifyContent: 'flex-end',
  },
  uploadBtn: (loading) => ({
    background: loading ? '#475569' : '#0284c7',
    color: '#fff',
    border: 'none',
    padding: '0.5rem 1.25rem',
    borderRadius: '6px',
    fontSize: '0.85rem',
    fontWeight: 600,
    cursor: loading ? 'not-allowed' : 'pointer',
    transition: 'background 0.2s',
  }),
  errorAlert: {
    background: '#450a0a',
    color: '#fca5a5',
    border: '1px solid #7f1d1d',
    padding: '0.6rem 0.8rem',
    borderRadius: '6px',
    fontSize: '0.85rem',
  },
  successAlert: {
    background: '#052e16',
    color: '#86efac',
    border: '1px solid #14532d',
    padding: '0.6rem 0.8rem',
    borderRadius: '6px',
    fontSize: '0.85rem',
  },
  listSection: {
    marginTop: '0.5rem',
  },
  listTitle: {
    fontSize: '0.85rem',
    color: '#94a3b8',
    margin: '0 0 0.5rem 0',
  },
  attachmentList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.5rem',
  },
  attachmentRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.75rem',
    background: '#0f172a',
    padding: '0.5rem 0.75rem',
    borderRadius: '6px',
    border: '1px solid #1e293b',
  },
  attachmentName: {
    flex: 1,
    fontSize: '0.8rem',
    color: '#e2e8f0',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  statusPill: {
    fontSize: '0.7rem',
    color: '#22c55e',
    background: 'rgba(34, 197, 94, 0.1)',
    padding: '0.15rem 0.4rem',
    borderRadius: '4px',
  },
};
