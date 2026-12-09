-- SahyogCity — Migration 001: Core Database Extensions & UUID Support
-- Direction: DOWN
-- Description: Rollback core extensions (uuid-ossp and pgcrypto).

DROP EXTENSION IF EXISTS "pgcrypto";
DROP EXTENSION IF EXISTS "uuid-ossp";
