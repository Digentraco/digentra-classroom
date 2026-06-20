-- migrate:up
-- migrate:no-transaction
ALTER TABLE enterprise_sessions
ADD COLUMN IF NOT EXISTS token_hash TEXT;

ALTER TABLE enterprise_sessions
DROP CONSTRAINT IF EXISTS enterprise_sessions_token_hash_format_check;

ALTER TABLE enterprise_sessions
ADD CONSTRAINT enterprise_sessions_token_hash_format_check
CHECK (
  token_hash IS NULL
  OR token_hash ~ '^sha256:[a-f0-9]{64}$'
) NOT VALID;

ALTER TABLE enterprise_sessions
VALIDATE CONSTRAINT enterprise_sessions_token_hash_format_check;

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_sessions_active_token_hash_idx
ON enterprise_sessions (tenant_id, token_hash, expires_at)
WHERE token_hash IS NOT NULL AND status = 'active';

-- migrate:down
-- migrate:no-transaction
DROP INDEX CONCURRENTLY IF EXISTS enterprise_sessions_active_token_hash_idx;

ALTER TABLE enterprise_sessions
DROP CONSTRAINT IF EXISTS enterprise_sessions_token_hash_format_check;

ALTER TABLE enterprise_sessions
DROP COLUMN IF EXISTS token_hash;
