-- =============================================================================
-- Migration: 007_create_media_tables
-- Description: Creates complaint_media metadata table and associated indexes/triggers.
--
-- Schema Design:
-- - All raw media binaries are stored in MinIO object storage.
-- - PostgreSQL stores ONLY media metadata references and processing states.
-- - Supports IMAGE, VIDEO, and AUDIO media types.
-- =============================================================================

CREATE TABLE IF NOT EXISTS complaint_media (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    complaint_id UUID NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    uploader_id UUID REFERENCES users(id) ON DELETE SET NULL,
    minio_object_name VARCHAR(500) NOT NULL,
    bucket_name VARCHAR(100) NOT NULL DEFAULT 'complaint-media',
    file_name VARCHAR(255) NOT NULL,
    mime_type VARCHAR(100) NOT NULL,
    file_size BIGINT NOT NULL CHECK (file_size > 0),
    media_type VARCHAR(20) NOT NULL CHECK (media_type IN ('IMAGE', 'VIDEO', 'AUDIO')),
    processing_status VARCHAR(50) NOT NULL DEFAULT 'PENDING' CHECK (processing_status IN ('PENDING', 'PROCESSED', 'FAILED', 'FLAGGED')),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- B-Tree Indexes for rapid lookups and query filtering
CREATE INDEX IF NOT EXISTS idx_complaint_media_complaint_id ON complaint_media(complaint_id);
CREATE INDEX IF NOT EXISTS idx_complaint_media_uploader_id ON complaint_media(uploader_id);
CREATE INDEX IF NOT EXISTS idx_complaint_media_media_type ON complaint_media(media_type);
CREATE INDEX IF NOT EXISTS idx_complaint_media_processing_status ON complaint_media(processing_status);
CREATE INDEX IF NOT EXISTS idx_complaint_media_created_at ON complaint_media(created_at DESC);

-- Attach update_updated_at_column() trigger
CREATE TRIGGER trg_complaint_media_updated_at
    BEFORE UPDATE ON complaint_media
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();
