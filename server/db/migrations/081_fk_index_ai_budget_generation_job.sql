-- migrate:up
-- migrate:no-transaction

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_ai_budget_ledger_generation_job_fk_idx
ON enterprise_ai_budget_ledger (tenant_id, generation_job_id)
WHERE generation_job_id IS NOT NULL;

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_ai_budget_ledger_generation_job_fk_idx;
