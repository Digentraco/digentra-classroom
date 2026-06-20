-- migrate:up
-- migrate:no-transaction

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_assignments_org_unit_fk_idx
ON enterprise_assignments (tenant_id, organization_unit_id)
WHERE organization_unit_id IS NOT NULL;

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_assignments_org_unit_fk_idx;
