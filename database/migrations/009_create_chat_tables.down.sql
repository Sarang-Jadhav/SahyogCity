-- =============================================================================
-- Migration: 009_create_chat_tables
-- Direction: DOWN
-- Description: Rolls back chat_messages, conversation_participants, and
--              complaint_conversations tables.
-- =============================================================================

DROP TRIGGER IF EXISTS trg_chat_messages_updated_at ON chat_messages;
DROP TABLE IF EXISTS chat_messages;

DROP TRIGGER IF EXISTS trg_conversation_participants_updated_at ON conversation_participants;
DROP TABLE IF EXISTS conversation_participants;

DROP TRIGGER IF EXISTS trg_complaint_conversations_updated_at ON complaint_conversations;
DROP TABLE IF EXISTS complaint_conversations;
