-- migrate:up

ALTER TABLE enterprise_integrations
  ADD COLUMN IF NOT EXISTS external_key TEXT;

ALTER TABLE enterprise_ai_generation_jobs
  ADD COLUMN IF NOT EXISTS external_key TEXT;

ALTER TABLE enterprise_policy_decisions
  ADD COLUMN IF NOT EXISTS external_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS enterprise_integrations_external_key_unique
ON enterprise_integrations (tenant_id, external_key)
WHERE external_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS enterprise_ai_generation_jobs_external_key_unique
ON enterprise_ai_generation_jobs (tenant_id, external_key)
WHERE external_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS enterprise_policy_decisions_external_key_unique
ON enterprise_policy_decisions (tenant_id, external_key);

-- migrate:down

DROP INDEX IF EXISTS enterprise_policy_decisions_external_key_unique;
DROP INDEX IF EXISTS enterprise_ai_generation_jobs_external_key_unique;
DROP INDEX IF EXISTS enterprise_integrations_external_key_unique;

ALTER TABLE enterprise_policy_decisions
  DROP COLUMN IF EXISTS external_key;

ALTER TABLE enterprise_ai_generation_jobs
  DROP COLUMN IF EXISTS external_key;

ALTER TABLE enterprise_integrations
  DROP COLUMN IF EXISTS external_key;
