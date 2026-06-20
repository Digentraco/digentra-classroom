-- migrate:up
-- migrate:no-transaction

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_ai_credentials_rotated_from_fk_idx
ON enterprise_ai_provider_credentials (tenant_id, rotated_from_credential_id)
WHERE rotated_from_credential_id IS NOT NULL;

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_ai_credentials_rotated_from_fk_idx;
