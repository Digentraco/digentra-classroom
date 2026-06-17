-- migrate:up
-- migrate:no-transaction

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_api_idempotency_keys_expiry_idx
ON enterprise_api_idempotency_keys (expires_at, tenant_id)
WHERE expires_at IS NOT NULL;

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_api_idempotency_keys_expiry_idx;
