-- migrate:up
-- migrate:no-transaction

CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS enterprise_organization_units_tenant_id_id_uidx
ON enterprise_organization_units (tenant_id, id);

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_organization_units_tenant_id_id_uidx;
