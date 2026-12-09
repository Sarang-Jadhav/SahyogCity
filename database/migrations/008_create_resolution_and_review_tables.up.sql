-- =============================================================================
-- Migration: 008_create_resolution_and_review_tables
-- Direction: UP
-- Description: Creates complaint_resolutions and citizen_reviews tables with
--              foreign key constraints, B-tree indexes, and updated_at triggers.
-- =============================================================================

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Complaint Resolutions Table
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS complaint_resolutions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    complaint_id UUID NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    officer_id UUID NOT NULL REFERENCES officers(id) ON DELETE RESTRICT,
    resolution_notes TEXT NOT NULL,
    action_taken TEXT,
    resolved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- B-Tree Indexes on complaint_resolutions
CREATE INDEX IF NOT EXISTS idx_complaint_resolutions_complaint_id ON complaint_resolutions(complaint_id);
CREATE INDEX IF NOT EXISTS idx_complaint_resolutions_officer_id ON complaint_resolutions(officer_id);
CREATE INDEX IF NOT EXISTS idx_complaint_resolutions_resolved_at ON complaint_resolutions(resolved_at DESC);

-- Trigger for updating updated_at timestamp
CREATE TRIGGER trg_complaint_resolutions_updated_at
BEFORE UPDATE ON complaint_resolutions
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Citizen Reviews Table
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS citizen_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    complaint_id UUID NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    citizen_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    resolution_id UUID REFERENCES complaint_resolutions(id) ON DELETE SET NULL,
    is_satisfied BOOLEAN NOT NULL,
    rating INTEGER CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
    feedback TEXT,
    rejection_reason TEXT,
    reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- B-Tree Indexes on citizen_reviews
CREATE INDEX IF NOT EXISTS idx_citizen_reviews_complaint_id ON citizen_reviews(complaint_id);
CREATE INDEX IF NOT EXISTS idx_citizen_reviews_citizen_id ON citizen_reviews(citizen_id);
CREATE INDEX IF NOT EXISTS idx_citizen_reviews_resolution_id ON citizen_reviews(resolution_id);
CREATE INDEX IF NOT EXISTS idx_citizen_reviews_is_satisfied ON citizen_reviews(is_satisfied);
CREATE INDEX IF NOT EXISTS idx_citizen_reviews_created_at ON citizen_reviews(created_at DESC);

-- Trigger for updating updated_at timestamp
CREATE TRIGGER trg_citizen_reviews_updated_at
BEFORE UPDATE ON citizen_reviews
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();
