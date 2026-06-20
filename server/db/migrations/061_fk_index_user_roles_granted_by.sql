-- migrate:up
-- migrate:no-transaction

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_user_roles_granted_by_fk_idx
ON enterprise_user_roles (tenant_id, granted_by_user_id)
WHERE granted_by_user_id IS NOT NULL;

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_user_roles_granted_by_fk_idx;
