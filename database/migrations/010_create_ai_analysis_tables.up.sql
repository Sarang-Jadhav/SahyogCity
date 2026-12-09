-- SahyogCity Database Migration 010 (UP)
-- Phase 9H: Node-to-AI Asynchronous Integration & Result Persistence
-- Creates complaint_ai_analyses table, indexes, and updated_at trigger

CREATE TABLE IF NOT EXISTS complaint_ai_analyses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    complaint_id UUID NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    job_id VARCHAR(100) NOT NULL UNIQUE,
    analysis_type VARCHAR(50) NOT NULL DEFAULT 'RECOMMENDATION' CHECK (
        analysis_type IN (
            'RECOMMENDATION',
            'CATEGORY_CLASSIFICATION',
            'SEVERITY_ASSESSMENT',
            'PRIORITY_SCORING',
            'DEPARTMENT_RECOMMENDATION',
            'OBJECT_DETECTION',
            'VISUAL_EMBEDDING',
            'OCR',
            'AUDIO_TRANSCRIPTION',
            'TEXT_EMBEDDING'
        )
    ),
    status VARCHAR(50) NOT NULL DEFAULT 'COMPLETED' CHECK (
        status IN ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED')
    ),
    model_name VARCHAR(100) NOT NULL DEFAULT 'sahyogcity-multimodal-engine',
    model_version VARCHAR(100) NOT NULL DEFAULT '1.0.0-phase9g',
    
    -- Recommendation outputs (Preserving AI Specification Terminology)
    recommended_priority VARCHAR(50) CHECK (
        recommended_priority IS NULL OR recommended_priority IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')
    ),
    priority_score NUMERIC(5, 2) CHECK (
        priority_score IS NULL OR (priority_score >= 0.0 AND priority_score <= 100.0)
    ),
    recommended_severity VARCHAR(50) CHECK (
        recommended_severity IS NULL OR recommended_severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')
    ),
    recommended_category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
    recommended_department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
    
    -- Confidence scores (0.000 to 1.000)
    priority_confidence NUMERIC(4, 3) CHECK (
        priority_confidence IS NULL OR (priority_confidence >= 0.0 AND priority_confidence <= 1.0)
    ),
    department_confidence NUMERIC(4, 3) CHECK (
        department_confidence IS NULL OR (department_confidence >= 0.0 AND department_confidence <= 1.0)
    ),
    severity_confidence NUMERIC(4, 3) CHECK (
        severity_confidence IS NULL OR (severity_confidence >= 0.0 AND severity_confidence <= 1.0)
    ),
    category_confidence NUMERIC(4, 3) CHECK (
        category_confidence IS NULL OR (category_confidence >= 0.0 AND category_confidence <= 1.0)
    ),
    
    -- Explainability & Evidence structures
    factors JSONB NOT NULL DEFAULT '[]'::jsonb,
    explanations JSONB NOT NULL DEFAULT '[]'::jsonb,
    evidence_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    raw_response JSONB NOT NULL DEFAULT '{}'::jsonb,
    
    -- Governance & Advisory flags
    is_recommendation BOOLEAN NOT NULL DEFAULT TRUE,
    requires_authority_confirmation BOOLEAN NOT NULL DEFAULT TRUE,
    requires_authority_review BOOLEAN NOT NULL DEFAULT FALSE,
    
    -- Timing & Error metrics
    execution_timing_ms JSONB NOT NULL DEFAULT '{}'::jsonb,
    error_message TEXT,
    
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_complaint_ai_analyses_complaint_id ON complaint_ai_analyses(complaint_id);
CREATE INDEX IF NOT EXISTS idx_complaint_ai_analyses_job_id ON complaint_ai_analyses(job_id);
CREATE INDEX IF NOT EXISTS idx_complaint_ai_analyses_status ON complaint_ai_analyses(status);
CREATE INDEX IF NOT EXISTS idx_complaint_ai_analyses_recommended_dept ON complaint_ai_analyses(recommended_department_id);
CREATE INDEX IF NOT EXISTS idx_complaint_ai_analyses_created_at ON complaint_ai_analyses(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_complaint_ai_analyses_complaint_created ON complaint_ai_analyses(complaint_id, created_at DESC);

-- Trigger for updated_at
DROP TRIGGER IF EXISTS trg_complaint_ai_analyses_updated_at ON complaint_ai_analyses;
CREATE TRIGGER trg_complaint_ai_analyses_updated_at
BEFORE UPDATE ON complaint_ai_analyses
FOR EACH ROW
EXECUTE FUNCTION update_updated_at_column();
