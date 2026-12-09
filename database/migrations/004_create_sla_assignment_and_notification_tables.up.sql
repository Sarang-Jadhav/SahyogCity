-- SahyogCity — Migration 004: SLA, Assignment & Notification Tables
-- Direction: UP
-- Description: Creates sla_rules, assignment_rules, and notifications tables with constraints, triggers, and indexes.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. SLA Rules Table
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS sla_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id UUID REFERENCES categories(id) ON DELETE CASCADE,
    priority VARCHAR(50) NOT NULL,
    resolution_time_hours INTEGER NOT NULL CHECK (resolution_time_hours > 0),
    warning_threshold_hours INTEGER CHECK (warning_threshold_hours > 0 AND warning_threshold_hours <= resolution_time_hours),
    escalation_hours INTEGER CHECK (escalation_hours >= resolution_time_hours),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Unique constraint on (category_id, priority)
CREATE UNIQUE INDEX IF NOT EXISTS uq_sla_rules_category_priority 
ON sla_rules (category_id, priority) 
WHERE category_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_sla_rules_global_priority 
ON sla_rules (priority) 
WHERE category_id IS NULL;

-- B-Tree Indexes on sla_rules
CREATE INDEX IF NOT EXISTS idx_sla_rules_category_id ON sla_rules(category_id);
CREATE INDEX IF NOT EXISTS idx_sla_rules_priority ON sla_rules(priority);
CREATE INDEX IF NOT EXISTS idx_sla_rules_is_active ON sla_rules(is_active);

-- Trigger for updating updated_at timestamp
CREATE TRIGGER trg_sla_rules_updated_at
BEFORE UPDATE ON sla_rules
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Assignment Rules Table
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS assignment_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id UUID REFERENCES categories(id) ON DELETE CASCADE,
    ward_id UUID REFERENCES wards(id) ON DELETE SET NULL,
    department_id UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
    priority INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- B-Tree Indexes on assignment_rules
CREATE INDEX IF NOT EXISTS idx_assignment_rules_category_id ON assignment_rules(category_id);
CREATE INDEX IF NOT EXISTS idx_assignment_rules_ward_id ON assignment_rules(ward_id);
CREATE INDEX IF NOT EXISTS idx_assignment_rules_department_id ON assignment_rules(department_id);
CREATE INDEX IF NOT EXISTS idx_assignment_rules_is_active ON assignment_rules(is_active);

-- Trigger for updating updated_at timestamp
CREATE TRIGGER trg_assignment_rules_updated_at
BEFORE UPDATE ON assignment_rules
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Notifications Table
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    type VARCHAR(50) NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    read_at TIMESTAMPTZ,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- B-Tree Indexes on notifications
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_is_read ON notifications(is_read);
CREATE INDEX IF NOT EXISTS idx_notifications_type ON notifications(type);
CREATE INDEX IF NOT EXISTS idx_notifications_created_at ON notifications(created_at DESC);

-- Trigger for updating updated_at timestamp
CREATE TRIGGER trg_notifications_updated_at
BEFORE UPDATE ON notifications
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();
