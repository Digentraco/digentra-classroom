-- migrate:up
ALTER TABLE enterprise_ai_generation_jobs
DROP CONSTRAINT IF EXISTS enterprise_ai_generation_jobs_secret_boundary_check;

ALTER TABLE enterprise_ai_generation_jobs
ADD CONSTRAINT enterprise_ai_generation_jobs_secret_boundary_check
CHECK (
  NOT digentra_jsonb_has_sensitive_key(input)
  AND (output IS NULL OR NOT digentra_jsonb_has_sensitive_key(output))
  AND NOT digentra_jsonb_has_sensitive_key(metadata)
) NOT VALID;

ALTER TABLE enterprise_ai_generation_jobs
VALIDATE CONSTRAINT enterprise_ai_generation_jobs_secret_boundary_check;

-- migrate:down
ALTER TABLE enterprise_ai_generation_jobs
DROP CONSTRAINT IF EXISTS enterprise_ai_generation_jobs_secret_boundary_check;
