-- SahyogCity — Migration 002: Core Identity & Authority Tables
-- Direction: DOWN
-- Description: Drops officers, users, departments, roles tables and helper triggers.

DROP TRIGGER IF EXISTS trg_officers_updated_at ON officers;
DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
DROP TRIGGER IF EXISTS trg_departments_updated_at ON departments;
DROP FUNCTION IF EXISTS update_updated_at_column();

DROP TABLE IF EXISTS officers;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS departments;
DROP TABLE IF EXISTS roles;
