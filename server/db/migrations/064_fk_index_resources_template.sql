-- migrate:up
-- migrate:no-transaction

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_resources_template_fk_idx
ON enterprise_resources (tenant_id, template_id)
WHERE template_id IS NOT NULL;

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_resources_template_fk_idx;
