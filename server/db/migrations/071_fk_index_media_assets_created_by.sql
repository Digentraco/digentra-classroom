-- migrate:up
-- migrate:no-transaction

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_media_assets_created_by_fk_idx
ON enterprise_media_assets (tenant_id, created_by_user_id)
WHERE created_by_user_id IS NOT NULL;

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_media_assets_created_by_fk_idx;
