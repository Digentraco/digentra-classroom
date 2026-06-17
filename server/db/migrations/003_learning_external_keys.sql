-- migrate:up

ALTER TABLE enterprise_resource_templates
  ADD COLUMN IF NOT EXISTS external_key TEXT;

ALTER TABLE enterprise_resources
  ADD COLUMN IF NOT EXISTS external_key TEXT;

ALTER TABLE enterprise_assignments
  ADD COLUMN IF NOT EXISTS external_key TEXT;

ALTER TABLE enterprise_student_submissions
  ADD COLUMN IF NOT EXISTS external_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS enterprise_resource_templates_external_key_unique
ON enterprise_resource_templates (tenant_id, external_key)
WHERE external_key IS NOT NULL AND deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS enterprise_resources_external_key_unique
ON enterprise_resources (tenant_id, external_key)
WHERE external_key IS NOT NULL AND deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS enterprise_assignments_external_key_unique
ON enterprise_assignments (tenant_id, external_key)
WHERE external_key IS NOT NULL AND deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS enterprise_student_submissions_external_key_unique
ON enterprise_student_submissions (tenant_id, external_key)
WHERE external_key IS NOT NULL;

-- migrate:down

DROP INDEX IF EXISTS enterprise_student_submissions_external_key_unique;
DROP INDEX IF EXISTS enterprise_assignments_external_key_unique;
DROP INDEX IF EXISTS enterprise_resources_external_key_unique;
DROP INDEX IF EXISTS enterprise_resource_templates_external_key_unique;

ALTER TABLE enterprise_student_submissions
  DROP COLUMN IF EXISTS external_key;

ALTER TABLE enterprise_assignments
  DROP COLUMN IF EXISTS external_key;

ALTER TABLE enterprise_resources
  DROP COLUMN IF EXISTS external_key;

ALTER TABLE enterprise_resource_templates
  DROP COLUMN IF EXISTS external_key;
