-- SahyogCity Database Migration 010 (DOWN)
-- Phase 9H: Node-to-AI Asynchronous Integration & Result Persistence
-- Drops complaint_ai_analyses table, indexes, and triggers

DROP TRIGGER IF EXISTS trg_complaint_ai_analyses_updated_at ON complaint_ai_analyses;
DROP TABLE IF EXISTS complaint_ai_analyses CASCADE;
