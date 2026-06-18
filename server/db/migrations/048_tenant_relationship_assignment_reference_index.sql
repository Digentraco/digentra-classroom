-- migrate:up
-- migrate:no-transaction

CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS enterprise_assignments_tenant_id_id_uidx
ON enterprise_assignments (tenant_id, id);

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_assignments_tenant_id_id_uidx;
