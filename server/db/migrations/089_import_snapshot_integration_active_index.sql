-- migrate:up
-- migrate:no-transaction

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_integrations_tenant_type_active_idx
ON enterprise_integrations (tenant_id, integration_type, provider_key)
WHERE deleted_at IS NULL;

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_integrations_tenant_type_active_idx;
