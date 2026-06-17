-- migrate:up
-- migrate:no-transaction

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_resources_history_source_idx
ON enterprise_resources (
  tenant_id,
  (content->>'source'),
  created_at DESC,
  title
)
WHERE deleted_at IS NULL;

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_resources_history_source_idx;
