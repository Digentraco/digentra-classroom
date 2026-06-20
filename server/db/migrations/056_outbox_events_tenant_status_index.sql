-- migrate:up
-- migrate:no-transaction
CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_outbox_events_tenant_status_available_idx
ON enterprise_outbox_events (tenant_id, status, available_at, created_at)
WHERE tenant_id IS NOT NULL;

-- migrate:down
-- migrate:no-transaction
DROP INDEX CONCURRENTLY IF EXISTS enterprise_outbox_events_tenant_status_available_idx;
