-- SahyogCity — Migration 001: Core Database Extensions & UUID Support
-- Direction: UP
-- Description: Enables uuid-ossp, pgcrypto, postgis, and postgis_topology extensions.

-- Enable UUID extension for uuid_generate_v4()
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Enable pgcrypto extension for gen_random_uuid() and cryptographic helpers
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Ensure PostGIS spatial extensions are enabled
CREATE EXTENSION IF NOT EXISTS "postgis";
CREATE EXTENSION IF NOT EXISTS "postgis_topology";
