-- migrate:up
ALTER TABLE enterprise_ai_generation_jobs
DROP CONSTRAINT IF EXISTS enterprise_ai_generation_jobs_identity_present_check;

ALTER TABLE enterprise_ai_generation_jobs
ADD CONSTRAINT enterprise_ai_generation_jobs_identity_present_check
CHECK (
  btrim(provider_key) <> ''
  AND btrim(model_id) <> ''
) NOT VALID;

ALTER TABLE enterprise_ai_generation_jobs
DROP CONSTRAINT IF EXISTS enterprise_ai_generation_jobs_json_shape_check;

ALTER TABLE enterprise_ai_generation_jobs
ADD CONSTRAINT enterprise_ai_generation_jobs_json_shape_check
CHECK (
  jsonb_typeof(input) = 'object'
  AND (
    output IS NULL
    OR jsonb_typeof(output) = 'object'
  )
  AND jsonb_typeof(metadata) = 'object'
) NOT VALID;

ALTER TABLE enterprise_ai_generation_jobs
DROP CONSTRAINT IF EXISTS enterprise_ai_generation_jobs_cost_latency_nonnegative_check;

ALTER TABLE enterprise_ai_generation_jobs
ADD CONSTRAINT enterprise_ai_generation_jobs_cost_latency_nonnegative_check
CHECK (
  (cost_cents IS NULL OR cost_cents >= 0)
  AND (latency_ms IS NULL OR latency_ms >= 0)
) NOT VALID;

ALTER TABLE enterprise_ai_generation_jobs
DROP CONSTRAINT IF EXISTS enterprise_ai_generation_jobs_terminal_completed_check;

ALTER TABLE enterprise_ai_generation_jobs
ADD CONSTRAINT enterprise_ai_generation_jobs_terminal_completed_check
CHECK (
  (
    status IN ('succeeded', 'failed', 'cancelled')
    AND completed_at IS NOT NULL
  )
  OR (
    status IN ('queued', 'running')
    AND completed_at IS NULL
  )
) NOT VALID;

ALTER TABLE enterprise_ai_generation_jobs
DROP CONSTRAINT IF EXISTS enterprise_ai_generation_jobs_completed_after_created_check;

ALTER TABLE enterprise_ai_generation_jobs
ADD CONSTRAINT enterprise_ai_generation_jobs_completed_after_created_check
CHECK (completed_at IS NULL OR completed_at >= created_at) NOT VALID;

ALTER TABLE enterprise_ai_generation_jobs
VALIDATE CONSTRAINT enterprise_ai_generation_jobs_identity_present_check;

ALTER TABLE enterprise_ai_generation_jobs
VALIDATE CONSTRAINT enterprise_ai_generation_jobs_json_shape_check;

ALTER TABLE enterprise_ai_generation_jobs
VALIDATE CONSTRAINT enterprise_ai_generation_jobs_cost_latency_nonnegative_check;

ALTER TABLE enterprise_ai_generation_jobs
VALIDATE CONSTRAINT enterprise_ai_generation_jobs_terminal_completed_check;

ALTER TABLE enterprise_ai_generation_jobs
VALIDATE CONSTRAINT enterprise_ai_generation_jobs_completed_after_created_check;

-- migrate:down
ALTER TABLE enterprise_ai_generation_jobs
DROP CONSTRAINT IF EXISTS enterprise_ai_generation_jobs_completed_after_created_check;

ALTER TABLE enterprise_ai_generation_jobs
DROP CONSTRAINT IF EXISTS enterprise_ai_generation_jobs_terminal_completed_check;

ALTER TABLE enterprise_ai_generation_jobs
DROP CONSTRAINT IF EXISTS enterprise_ai_generation_jobs_cost_latency_nonnegative_check;

ALTER TABLE enterprise_ai_generation_jobs
DROP CONSTRAINT IF EXISTS enterprise_ai_generation_jobs_json_shape_check;

ALTER TABLE enterprise_ai_generation_jobs
DROP CONSTRAINT IF EXISTS enterprise_ai_generation_jobs_identity_present_check;
