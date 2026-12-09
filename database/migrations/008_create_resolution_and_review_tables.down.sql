-- =============================================================================
-- Migration: 008_create_resolution_and_review_tables
-- Direction: DOWN
-- Description: Rolls back complaint_resolutions and citizen_reviews tables.
-- =============================================================================

DROP TRIGGER IF EXISTS trg_citizen_reviews_updated_at ON citizen_reviews;
DROP TABLE IF EXISTS citizen_reviews;

DROP TRIGGER IF EXISTS trg_complaint_resolutions_updated_at ON complaint_resolutions;
DROP TABLE IF EXISTS complaint_resolutions;
