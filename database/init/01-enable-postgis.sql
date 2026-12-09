-- SahyogCity — PostgreSQL/PostGIS Phase 1 Initialization
-- This script runs automatically when the PostgreSQL container first starts.
-- It enables the PostGIS extension and verifies it is available.
--
-- IMPORTANT: This is Phase 1 only.
-- The full application schema (24 tables) will be created in Phase 2 via versioned migrations.
-- Do NOT add application tables here.

-- Enable PostGIS extension
CREATE EXTENSION IF NOT EXISTS postgis;

-- Enable PostGIS topology (may be needed later for ward polygons)
CREATE EXTENSION IF NOT EXISTS postgis_topology;

-- Verify PostGIS is available (this will appear in container startup logs)
DO $$
BEGIN
    RAISE NOTICE 'PostGIS version: %', PostGIS_Version();
    RAISE NOTICE 'PostgreSQL/PostGIS Phase 1 initialization complete.';
    RAISE NOTICE 'Application schema will be created in Phase 2 via versioned migrations.';
END
$$;
