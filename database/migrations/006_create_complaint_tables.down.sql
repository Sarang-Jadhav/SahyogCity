-- SahyogCity — Migration 006: Complaint Core Tables
-- Direction: DOWN
-- Description: Drops complaint_status_history and complaints tables with triggers.

DROP TRIGGER IF EXISTS trg_complaints_updated_at ON complaints;
DROP TABLE IF EXISTS complaint_status_history CASCADE;
DROP TABLE IF EXISTS complaints CASCADE;
