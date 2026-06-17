-- migrate:up
-- migrate:no-transaction

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_operational_records_snapshot_order_idx
ON enterprise_operational_records (
  tenant_id,
  record_type,
  order_index,
  occurred_at DESC NULLS LAST,
  updated_at DESC
)
WHERE deleted_at IS NULL;

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_operational_records_snapshot_order_idx;
