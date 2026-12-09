-- SahyogCity — Migration 006: Complaint Core Tables
-- Direction: UP
-- Description: Creates complaints and complaint_status_history tables with PostGIS point geometry, GiST index, status checks, foreign keys, triggers, and B-tree indexes.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Complaints Table
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS complaints (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    citizen_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
    ward_id UUID REFERENCES wards(id) ON DELETE SET NULL,
    department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
    assigned_officer_id UUID REFERENCES officers(id) ON DELETE SET NULL,
    title VARCHAR(200) NOT NULL,
    description TEXT NOT NULL,
    location GEOMETRY(POINT, 4326),
    address TEXT,
    status VARCHAR(50) NOT NULL DEFAULT 'SUBMITTED' CHECK (
        status IN (
            'DRAFT',
            'SUBMITTED',
            'AI_PROCESSING',
            'VERIFICATION_REQUIRED',
            'VERIFIED',
            'ASSIGNED',
            'IN_PROGRESS',
            'RESOLVED',
            'CITIZEN_REVIEW',
            'CLOSED',
            'ESCALATED',
            'REOPENED'
        )
    ),
    priority VARCHAR(50) NOT NULL DEFAULT 'MEDIUM' CHECK (
        priority IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')
    ),
    severity VARCHAR(50) NOT NULL DEFAULT 'MEDIUM' CHECK (
        severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')
    ),
    sla_deadline TIMESTAMPTZ,
    resolved_at TIMESTAMPTZ,
    closed_at TIMESTAMPTZ,
    reopened_at TIMESTAMPTZ,
    reopen_count INTEGER NOT NULL DEFAULT 0 CHECK (reopen_count >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- PostGIS GiST Spatial Index on complaint location
CREATE INDEX IF NOT EXISTS idx_complaints_location ON complaints USING GIST (location);

-- B-Tree Indexes on complaints
CREATE INDEX IF NOT EXISTS idx_complaints_citizen_id ON complaints(citizen_id);
CREATE INDEX IF NOT EXISTS idx_complaints_category_id ON complaints(category_id);
CREATE INDEX IF NOT EXISTS idx_complaints_ward_id ON complaints(ward_id);
CREATE INDEX IF NOT EXISTS idx_complaints_department_id ON complaints(department_id);
CREATE INDEX IF NOT EXISTS idx_complaints_assigned_officer_id ON complaints(assigned_officer_id);
CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints(status);
CREATE INDEX IF NOT EXISTS idx_complaints_priority ON complaints(priority);
CREATE INDEX IF NOT EXISTS idx_complaints_severity ON complaints(severity);
CREATE INDEX IF NOT EXISTS idx_complaints_created_at ON complaints(created_at DESC);

-- Trigger for updating updated_at timestamp
CREATE TRIGGER trg_complaints_updated_at
BEFORE UPDATE ON complaints
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Complaint Status History Table
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS complaint_status_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    complaint_id UUID NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    changed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    from_status VARCHAR(50) CHECK (
        from_status IS NULL OR from_status IN (
            'DRAFT',
            'SUBMITTED',
            'AI_PROCESSING',
            'VERIFICATION_REQUIRED',
            'VERIFIED',
            'ASSIGNED',
            'IN_PROGRESS',
            'RESOLVED',
            'CITIZEN_REVIEW',
            'CLOSED',
            'ESCALATED',
            'REOPENED'
        )
    ),
    to_status VARCHAR(50) NOT NULL CHECK (
        to_status IN (
            'DRAFT',
            'SUBMITTED',
            'AI_PROCESSING',
            'VERIFICATION_REQUIRED',
            'VERIFIED',
            'ASSIGNED',
            'IN_PROGRESS',
            'RESOLVED',
            'CITIZEN_REVIEW',
            'CLOSED',
            'ESCALATED',
            'REOPENED'
        )
    ),
    remarks TEXT,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- B-Tree Indexes on complaint_status_history
CREATE INDEX IF NOT EXISTS idx_complaint_status_history_complaint_id ON complaint_status_history(complaint_id);
CREATE INDEX IF NOT EXISTS idx_complaint_status_history_changed_by ON complaint_status_history(changed_by);
CREATE INDEX IF NOT EXISTS idx_complaint_status_history_created_at ON complaint_status_history(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_complaint_status_history_to_status ON complaint_status_history(to_status);
