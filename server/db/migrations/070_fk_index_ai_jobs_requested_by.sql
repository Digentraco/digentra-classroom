-- migrate:up
-- migrate:no-transaction

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_ai_jobs_requested_by_fk_idx
ON enterprise_ai_generation_jobs (tenant_id, requested_by_user_id)
WHERE requested_by_user_id IS NOT NULL;

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_ai_jobs_requested_by_fk_idx;
