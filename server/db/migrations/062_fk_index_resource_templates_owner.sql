-- migrate:up
-- migrate:no-transaction

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_resource_templates_owner_fk_idx
ON enterprise_resource_templates (tenant_id, owner_user_id)
WHERE owner_user_id IS NOT NULL;

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_resource_templates_owner_fk_idx;
