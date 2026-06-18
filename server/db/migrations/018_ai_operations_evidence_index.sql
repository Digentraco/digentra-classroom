-- migrate:up
-- migrate:no-transaction

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_operational_records_ai_evidence_idx
ON enterprise_operational_records (
  tenant_id,
  record_type,
  occurred_at DESC NULLS LAST,
  updated_at DESC
)
WHERE deleted_at IS NULL
  AND record_type IN (
    'ai_evaluation_regression_evidence',
    'ai_provider_failover_evidence',
    'ai_provider_observability_evidence'
  );

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_operational_records_ai_evidence_idx;
