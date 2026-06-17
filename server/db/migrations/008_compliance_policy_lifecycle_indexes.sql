-- migrate:up
-- migrate:no-transaction

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_operational_records_compliance_lifecycle_idx
ON enterprise_operational_records (
  tenant_id,
  (payload->>'approvalStatus'),
  (payload->>'effectiveAt'),
  (payload->>'version'),
  updated_at DESC
)
WHERE record_type = 'compliance_policy' AND deleted_at IS NULL;

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_operational_records_compliance_lifecycle_idx;
