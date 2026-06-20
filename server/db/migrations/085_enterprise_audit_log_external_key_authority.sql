-- migrate:up
-- migrate:no-transaction

ALTER TABLE enterprise_audit_log
ADD COLUMN IF NOT EXISTS external_key TEXT;

ALTER TABLE enterprise_audit_log
DROP CONSTRAINT IF EXISTS enterprise_audit_log_external_key_present_check;

ALTER TABLE enterprise_audit_log
ADD CONSTRAINT enterprise_audit_log_external_key_present_check
CHECK (
  external_key IS NULL
  OR btrim(external_key) <> ''
) NOT VALID;

ALTER TABLE enterprise_audit_log
VALIDATE CONSTRAINT enterprise_audit_log_external_key_present_check;

CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS enterprise_audit_log_external_key_unique
ON enterprise_audit_log (tenant_id, external_key)
WHERE external_key IS NOT NULL;

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_audit_log_external_key_unique;

ALTER TABLE enterprise_audit_log
DROP CONSTRAINT IF EXISTS enterprise_audit_log_external_key_present_check;

ALTER TABLE enterprise_audit_log
DROP COLUMN IF EXISTS external_key;
