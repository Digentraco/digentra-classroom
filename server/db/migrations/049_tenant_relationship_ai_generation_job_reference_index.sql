-- migrate:up
-- migrate:no-transaction

CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS enterprise_ai_generation_jobs_tenant_id_id_uidx
ON enterprise_ai_generation_jobs (tenant_id, id);

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_ai_generation_jobs_tenant_id_id_uidx;
