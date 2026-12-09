-- SahyogCity — Migration 004: SLA, Assignment & Notification Tables
-- Direction: DOWN
-- Description: Drops notifications, assignment_rules, and sla_rules tables, triggers, and indexes.

DROP TRIGGER IF EXISTS trg_notifications_updated_at ON notifications;
DROP TRIGGER IF EXISTS trg_assignment_rules_updated_at ON assignment_rules;
DROP TRIGGER IF EXISTS trg_sla_rules_updated_at ON sla_rules;

DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS assignment_rules;
DROP TABLE IF EXISTS sla_rules;
