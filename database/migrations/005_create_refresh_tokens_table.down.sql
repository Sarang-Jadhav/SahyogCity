-- SahyogCity — Migration 005: Refresh Tokens Table
-- Direction: DOWN
-- Description: Drops refresh_tokens table, indexes, and triggers.

DROP TRIGGER IF EXISTS trg_refresh_tokens_updated_at ON refresh_tokens;
DROP TABLE IF EXISTS refresh_tokens CASCADE;
