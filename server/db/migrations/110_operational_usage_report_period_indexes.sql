-- migrate:up
-- migrate:no-transaction

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_operational_records_usage_report_period_idx
ON enterprise_operational_records (tenant_id, record_type, occurred_at DESC)
WHERE deleted_at IS NULL
  AND record_type IN ('plan_limit_event', 'policy_violation');

-- migrate:down

DROP INDEX CONCURRENTLY IF EXISTS enterprise_operational_records_usage_report_period_idx;
