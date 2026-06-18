-- migrate:up
-- migrate:no-transaction

CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS enterprise_resources_tenant_id_id_uidx
ON enterprise_resources (tenant_id, id);

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_resources_tenant_id_id_uidx;
