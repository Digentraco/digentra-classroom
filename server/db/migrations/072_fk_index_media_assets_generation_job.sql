-- migrate:up
-- migrate:no-transaction

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_media_assets_generation_job_fk_idx
ON enterprise_media_assets (tenant_id, generation_job_id)
WHERE generation_job_id IS NOT NULL;

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_media_assets_generation_job_fk_idx;
