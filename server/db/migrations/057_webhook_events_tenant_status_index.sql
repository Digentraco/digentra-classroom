-- migrate:up
-- migrate:no-transaction
CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_webhook_events_tenant_status_received_idx
ON enterprise_webhook_events (tenant_id, status, received_at)
WHERE tenant_id IS NOT NULL;

-- migrate:down
-- migrate:no-transaction
DROP INDEX CONCURRENTLY IF EXISTS enterprise_webhook_events_tenant_status_received_idx;
