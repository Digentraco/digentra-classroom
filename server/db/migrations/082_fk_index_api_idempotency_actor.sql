-- migrate:up
-- migrate:no-transaction

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_api_idempotency_actor_fk_idx
ON enterprise_api_idempotency_keys (tenant_id, actor_user_id)
WHERE actor_user_id IS NOT NULL;

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_api_idempotency_actor_fk_idx;
