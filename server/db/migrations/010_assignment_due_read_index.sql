-- migrate:up
-- migrate:no-transaction

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_assignments_due_read_idx
ON enterprise_assignments (
  tenant_id,
  due_at ASC NULLS LAST,
  created_at DESC
)
WHERE deleted_at IS NULL;

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_assignments_due_read_idx;
