-- SahyogCity — Migration 003: Geographic Wards & Civic Categories Tables
-- Direction: DOWN
-- Description: Drops categories and wards tables, triggers, and spatial indexes.

DROP TRIGGER IF EXISTS trg_categories_updated_at ON categories;
DROP TRIGGER IF EXISTS trg_wards_updated_at ON wards;

DROP TABLE IF EXISTS categories;
DROP TABLE IF EXISTS wards;
