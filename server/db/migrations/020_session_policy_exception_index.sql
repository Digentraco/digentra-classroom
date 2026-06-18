-- migrate:up
-- migrate:no-transaction

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_operational_records_session_policy_exception_idx
ON enterprise_operational_records (
  tenant_id,
  status,
  occurred_at DESC NULLS LAST,
  updated_at DESC
)
WHERE deleted_at IS NULL
  AND record_type = 'session_policy_exception_approval';

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_operational_records_session_policy_exception_idx;
