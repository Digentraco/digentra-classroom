-- migrate:up
-- migrate:no-transaction

ALTER TABLE enterprise_sessions
ADD COLUMN IF NOT EXISTS external_key TEXT;

DO $$
BEGIN
  ALTER TABLE enterprise_sessions NO FORCE ROW LEVEL SECURITY;

  UPDATE enterprise_sessions
  SET external_key = COALESCE(NULLIF(btrim(metadata->>'legacyId'), ''), id::text)
  WHERE external_key IS NULL OR btrim(external_key) = '';

  ALTER TABLE enterprise_sessions FORCE ROW LEVEL SECURITY;
EXCEPTION
  WHEN OTHERS THEN
    ALTER TABLE enterprise_sessions FORCE ROW LEVEL SECURITY;
    RAISE;
END
$$;

ALTER TABLE enterprise_sessions
DROP CONSTRAINT IF EXISTS enterprise_sessions_external_key_present_check;

ALTER TABLE enterprise_sessions
ADD CONSTRAINT enterprise_sessions_external_key_present_check
CHECK (
  external_key IS NOT NULL
  AND btrim(external_key) <> ''
) NOT VALID;

ALTER TABLE enterprise_sessions
VALIDATE CONSTRAINT enterprise_sessions_external_key_present_check;

CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS enterprise_sessions_external_key_unique
ON enterprise_sessions (tenant_id, external_key);

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_sessions_external_key_unique;

ALTER TABLE enterprise_sessions
DROP CONSTRAINT IF EXISTS enterprise_sessions_external_key_present_check;

ALTER TABLE enterprise_sessions
DROP COLUMN IF EXISTS external_key;
