-- migrate:up
-- migrate:no-transaction

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_assignments_resource_fk_idx
ON enterprise_assignments (tenant_id, resource_id)
WHERE resource_id IS NOT NULL;

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_assignments_resource_fk_idx;
