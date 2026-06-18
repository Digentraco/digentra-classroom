-- migrate:up

ALTER TABLE enterprise_tenants
  ADD CONSTRAINT enterprise_tenants_foundation_identity_check
  CHECK (
    btrim(external_key) <> ''
    AND btrim(name) <> ''
    AND btrim(region) <> ''
    AND jsonb_typeof(settings) = 'object'
    AND updated_at >= created_at
    AND (deleted_at IS NULL OR deleted_at >= created_at)
  ) NOT VALID;

ALTER TABLE enterprise_tenants
  VALIDATE CONSTRAINT enterprise_tenants_foundation_identity_check;

ALTER TABLE enterprise_organization_units
  ADD CONSTRAINT enterprise_organization_units_foundation_identity_check
  CHECK (
    (external_key IS NULL OR btrim(external_key) <> '')
    AND btrim(name) <> ''
    AND (domain IS NULL OR btrim(domain::TEXT) <> '')
    AND jsonb_typeof(grade_bands) = 'array'
    AND jsonb_typeof(settings) = 'object'
    AND updated_at >= created_at
    AND (deleted_at IS NULL OR deleted_at >= created_at)
    AND (parent_id IS NULL OR parent_id <> id)
  ) NOT VALID;

ALTER TABLE enterprise_organization_units
  VALIDATE CONSTRAINT enterprise_organization_units_foundation_identity_check;

ALTER TABLE enterprise_users
  ADD CONSTRAINT enterprise_users_foundation_identity_check
  CHECK (
    (external_key IS NULL OR btrim(external_key) <> '')
    AND (email IS NULL OR (
      btrim(email::TEXT) <> ''
      AND email::TEXT ~* '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
    ))
    AND btrim(name) <> ''
    AND jsonb_typeof(metadata) = 'object'
    AND updated_at >= created_at
    AND (deleted_at IS NULL OR deleted_at >= created_at)
    AND (deprovisioned_at IS NULL OR deprovisioned_at >= created_at)
    AND (
      status <> 'deprovisioned'
      OR deprovisioned_at IS NOT NULL
    )
  ) NOT VALID;

ALTER TABLE enterprise_users
  VALIDATE CONSTRAINT enterprise_users_foundation_identity_check;

ALTER TABLE enterprise_audit_log
  ADD CONSTRAINT enterprise_audit_log_foundation_evidence_check
  CHECK (
    btrim(action) <> ''
    AND btrim(entity_type) <> ''
    AND (entity_id IS NULL OR btrim(entity_id) <> '')
    AND (request_id IS NULL OR btrim(request_id) <> '')
    AND (user_agent IS NULL OR btrim(user_agent) <> '')
    AND jsonb_typeof(metadata) = 'object'
    AND hash ~ '^[a-f0-9]{64}$'
    AND (previous_hash IS NULL OR btrim(previous_hash) <> '')
  ) NOT VALID;

ALTER TABLE enterprise_audit_log
  VALIDATE CONSTRAINT enterprise_audit_log_foundation_evidence_check;

ALTER TABLE enterprise_ai_providers
  ADD CONSTRAINT enterprise_ai_providers_foundation_registry_check
  CHECK (
    btrim(provider_key) <> ''
    AND provider_key = lower(provider_key)
    AND provider_key ~ '^[a-z0-9][a-z0-9_-]*$'
    AND btrim(display_name) <> ''
    AND (base_url IS NULL OR base_url ~ '^https://')
    AND jsonb_typeof(config) = 'object'
    AND updated_at >= created_at
  ) NOT VALID;

ALTER TABLE enterprise_ai_providers
  VALIDATE CONSTRAINT enterprise_ai_providers_foundation_registry_check;

-- migrate:down

ALTER TABLE enterprise_ai_providers
  DROP CONSTRAINT IF EXISTS enterprise_ai_providers_foundation_registry_check;

ALTER TABLE enterprise_audit_log
  DROP CONSTRAINT IF EXISTS enterprise_audit_log_foundation_evidence_check;

ALTER TABLE enterprise_users
  DROP CONSTRAINT IF EXISTS enterprise_users_foundation_identity_check;

ALTER TABLE enterprise_organization_units
  DROP CONSTRAINT IF EXISTS enterprise_organization_units_foundation_identity_check;

ALTER TABLE enterprise_tenants
  DROP CONSTRAINT IF EXISTS enterprise_tenants_foundation_identity_check;
