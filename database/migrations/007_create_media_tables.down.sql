-- =============================================================================
-- Migration: 007_create_media_tables (Rollback)
-- Description: Drops complaint_media table and its triggers.
-- =============================================================================

DROP TRIGGER IF EXISTS trg_complaint_media_updated_at ON complaint_media;
DROP TABLE IF EXISTS complaint_media CASCADE;
