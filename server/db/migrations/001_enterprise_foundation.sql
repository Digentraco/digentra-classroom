-- migrate:up

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

CREATE OR REPLACE FUNCTION digentra_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION digentra_current_tenant_id()
RETURNS UUID AS $$
BEGIN
  RETURN NULLIF(current_setting('app.tenant_id', true), '')::UUID;
EXCEPTION
  WHEN invalid_text_representation THEN
    RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE;

CREATE TABLE enterprise_tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'implementation'
    CHECK (status IN ('implementation', 'active', 'suspended')),
  plan TEXT NOT NULL DEFAULT 'pilot'
    CHECK (plan IN ('pilot', 'school', 'district', 'enterprise')),
  billing_status TEXT NOT NULL DEFAULT 'trialing'
    CHECK (billing_status IN ('trialing', 'active', 'past_due', 'paused')),
  region TEXT NOT NULL DEFAULT 'global',
  settings JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE TRIGGER enterprise_tenants_set_updated_at
BEFORE UPDATE ON enterprise_tenants
FOR EACH ROW EXECUTE FUNCTION digentra_set_updated_at();

CREATE TABLE enterprise_organization_units (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES enterprise_tenants(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES enterprise_organization_units(id) ON DELETE SET NULL,
  external_key TEXT,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('district', 'school', 'department')),
  status TEXT NOT NULL DEFAULT 'implementation'
    CHECK (status IN ('implementation', 'active', 'paused', 'archived')),
  domain CITEXT,
  grade_bands JSONB NOT NULL DEFAULT '[]'::JSONB,
  settings JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX enterprise_organization_units_external_key_unique
ON enterprise_organization_units (tenant_id, external_key)
WHERE external_key IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX enterprise_organization_units_tenant_parent_idx
ON enterprise_organization_units (tenant_id, parent_id);

CREATE TRIGGER enterprise_organization_units_set_updated_at
BEFORE UPDATE ON enterprise_organization_units
FOR EACH ROW EXECUTE FUNCTION digentra_set_updated_at();

CREATE TABLE enterprise_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES enterprise_tenants(id) ON DELETE CASCADE,
  organization_unit_id UUID REFERENCES enterprise_organization_units(id) ON DELETE SET NULL,
  external_key TEXT,
  email CITEXT,
  name TEXT NOT NULL,
  user_type TEXT NOT NULL CHECK (user_type IN ('staff', 'student', 'service')),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'invited', 'suspended', 'deprovisioned')),
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deprovisioned_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX enterprise_users_email_unique
ON enterprise_users (tenant_id, email)
WHERE email IS NOT NULL AND deleted_at IS NULL;

CREATE UNIQUE INDEX enterprise_users_external_key_unique
ON enterprise_users (tenant_id, external_key)
WHERE external_key IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX enterprise_users_tenant_status_idx
ON enterprise_users (tenant_id, status, user_type);

CREATE TRIGGER enterprise_users_set_updated_at
BEFORE UPDATE ON enterprise_users
FOR EACH ROW EXECUTE FUNCTION digentra_set_updated_at();

CREATE TABLE enterprise_user_roles (
  tenant_id UUID NOT NULL REFERENCES enterprise_tenants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES enterprise_users(id) ON DELETE CASCADE,
  role TEXT NOT NULL
    CHECK (role IN ('owner', 'school_admin', 'curriculum_lead', 'teacher', 'student', 'reviewer')),
  granted_by_user_id UUID REFERENCES enterprise_users(id) ON DELETE SET NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, user_id, role)
);

CREATE INDEX enterprise_user_roles_tenant_role_idx
ON enterprise_user_roles (tenant_id, role);

CREATE TABLE enterprise_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES enterprise_tenants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES enterprise_users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'revoked', 'expired')),
  device_name TEXT NOT NULL DEFAULT 'Unknown device',
  ip_address INET,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB
);

CREATE INDEX enterprise_sessions_tenant_user_status_idx
ON enterprise_sessions (tenant_id, user_id, status, expires_at);

CREATE TABLE enterprise_resource_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES enterprise_tenants(id) ON DELETE CASCADE,
  owner_user_id UUID REFERENCES enterprise_users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'private'
    CHECK (visibility IN ('private', 'school', 'district')),
  lifecycle_status TEXT NOT NULL DEFAULT 'needs_review'
    CHECK (lifecycle_status IN ('published', 'needs_review', 'archived')),
  current_version INTEGER NOT NULL DEFAULT 1,
  template JSONB NOT NULL DEFAULT '{}'::JSONB,
  governance JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX enterprise_resource_templates_tenant_visibility_idx
ON enterprise_resource_templates (tenant_id, visibility, lifecycle_status);

CREATE TRIGGER enterprise_resource_templates_set_updated_at
BEFORE UPDATE ON enterprise_resource_templates
FOR EACH ROW EXECUTE FUNCTION digentra_set_updated_at();

CREATE TABLE enterprise_resources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES enterprise_tenants(id) ON DELETE CASCADE,
  created_by_user_id UUID REFERENCES enterprise_users(id) ON DELETE SET NULL,
  template_id UUID REFERENCES enterprise_resource_templates(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  subject TEXT NOT NULL,
  grade_level TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'ready', 'needs_review', 'blocked', 'archived')),
  input JSONB NOT NULL,
  content JSONB NOT NULL,
  governance JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX enterprise_resources_tenant_created_idx
ON enterprise_resources (tenant_id, created_at DESC);

CREATE INDEX enterprise_resources_tenant_type_idx
ON enterprise_resources (tenant_id, resource_type, subject);

CREATE TRIGGER enterprise_resources_set_updated_at
BEFORE UPDATE ON enterprise_resources
FOR EACH ROW EXECUTE FUNCTION digentra_set_updated_at();

CREATE TABLE enterprise_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES enterprise_tenants(id) ON DELETE CASCADE,
  resource_id UUID NOT NULL REFERENCES enterprise_resources(id) ON DELETE CASCADE,
  created_by_user_id UUID REFERENCES enterprise_users(id) ON DELETE SET NULL,
  organization_unit_id UUID REFERENCES enterprise_organization_units(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'assigned', 'in_progress', 'submitted', 'reviewed', 'closed')),
  delivery_status TEXT NOT NULL DEFAULT 'not_ready'
    CHECK (delivery_status IN ('not_ready', 'ready', 'delivered', 'closed', 'blocked')),
  due_at TIMESTAMPTZ,
  settings JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX enterprise_assignments_tenant_status_idx
ON enterprise_assignments (tenant_id, status, delivery_status);

CREATE TRIGGER enterprise_assignments_set_updated_at
BEFORE UPDATE ON enterprise_assignments
FOR EACH ROW EXECUTE FUNCTION digentra_set_updated_at();

CREATE TABLE enterprise_student_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES enterprise_tenants(id) ON DELETE CASCADE,
  assignment_id UUID NOT NULL REFERENCES enterprise_assignments(id) ON DELETE CASCADE,
  student_user_id UUID NOT NULL REFERENCES enterprise_users(id) ON DELETE CASCADE,
  reviewed_by_user_id UUID REFERENCES enterprise_users(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'not_started'
    CHECK (status IN ('not_started', 'submitted', 'reviewed', 'returned')),
  response JSONB NOT NULL DEFAULT '{}'::JSONB,
  feedback JSONB NOT NULL DEFAULT '{}'::JSONB,
  submitted_at TIMESTAMPTZ,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX enterprise_student_submissions_unique
ON enterprise_student_submissions (tenant_id, assignment_id, student_user_id);

CREATE TRIGGER enterprise_student_submissions_set_updated_at
BEFORE UPDATE ON enterprise_student_submissions
FOR EACH ROW EXECUTE FUNCTION digentra_set_updated_at();

CREATE TABLE enterprise_ai_providers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_key TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'enabled'
    CHECK (status IN ('enabled', 'disabled', 'sandbox')),
  base_url TEXT,
  config JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER enterprise_ai_providers_set_updated_at
BEFORE UPDATE ON enterprise_ai_providers
FOR EACH ROW EXECUTE FUNCTION digentra_set_updated_at();

CREATE TABLE enterprise_ai_model_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES enterprise_tenants(id) ON DELETE CASCADE,
  provider_key TEXT NOT NULL REFERENCES enterprise_ai_providers(provider_key),
  model_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  modality TEXT NOT NULL
    CHECK (modality IN ('text', 'image', 'video', 'audio', 'multimodal', 'embedding')),
  status TEXT NOT NULL DEFAULT 'sandbox'
    CHECK (status IN ('sandbox', 'approved', 'disabled')),
  capabilities JSONB NOT NULL DEFAULT '{}'::JSONB,
  safety_policy JSONB NOT NULL DEFAULT '{}'::JSONB,
  cost_policy JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX enterprise_ai_model_configs_provider_idx
ON enterprise_ai_model_configs (provider_key, modality, status);

CREATE UNIQUE INDEX enterprise_ai_model_configs_tenant_unique
ON enterprise_ai_model_configs (tenant_id, provider_key, model_id, modality)
WHERE tenant_id IS NOT NULL;

CREATE UNIQUE INDEX enterprise_ai_model_configs_global_unique
ON enterprise_ai_model_configs (provider_key, model_id, modality)
WHERE tenant_id IS NULL;

CREATE TRIGGER enterprise_ai_model_configs_set_updated_at
BEFORE UPDATE ON enterprise_ai_model_configs
FOR EACH ROW EXECUTE FUNCTION digentra_set_updated_at();

CREATE TABLE enterprise_ai_generation_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES enterprise_tenants(id) ON DELETE CASCADE,
  requested_by_user_id UUID REFERENCES enterprise_users(id) ON DELETE SET NULL,
  provider_key TEXT NOT NULL REFERENCES enterprise_ai_providers(provider_key),
  model_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  external_request_id TEXT,
  external_gateway_request_id TEXT,
  prompt_hash TEXT,
  input JSONB NOT NULL,
  output JSONB,
  error_message TEXT,
  cost_cents NUMERIC(12, 4),
  latency_ms INTEGER,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX enterprise_ai_generation_jobs_tenant_status_idx
ON enterprise_ai_generation_jobs (tenant_id, status, created_at DESC);

CREATE INDEX enterprise_ai_generation_jobs_external_request_idx
ON enterprise_ai_generation_jobs (provider_key, external_request_id)
WHERE external_request_id IS NOT NULL;

CREATE TRIGGER enterprise_ai_generation_jobs_set_updated_at
BEFORE UPDATE ON enterprise_ai_generation_jobs
FOR EACH ROW EXECUTE FUNCTION digentra_set_updated_at();

CREATE TABLE enterprise_media_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES enterprise_tenants(id) ON DELETE CASCADE,
  created_by_user_id UUID REFERENCES enterprise_users(id) ON DELETE SET NULL,
  generation_job_id UUID REFERENCES enterprise_ai_generation_jobs(id) ON DELETE SET NULL,
  storage_provider TEXT NOT NULL DEFAULT 'r2'
    CHECK (storage_provider IN ('r2', 's3', 'local')),
  storage_key TEXT NOT NULL,
  content_type TEXT NOT NULL,
  byte_size BIGINT,
  checksum TEXT,
  status TEXT NOT NULL DEFAULT 'available'
    CHECK (status IN ('available', 'quarantined', 'deleted')),
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX enterprise_media_assets_storage_key_unique
ON enterprise_media_assets (tenant_id, storage_provider, storage_key);

CREATE TABLE enterprise_integrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES enterprise_tenants(id) ON DELETE CASCADE,
  integration_type TEXT NOT NULL
    CHECK (integration_type IN ('sso', 'sis', 'lms', 'billing', 'storage', 'ai_provider')),
  provider_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'not_connected'
    CHECK (status IN ('not_connected', 'connected', 'needs_attention', 'disabled')),
  config JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, integration_type, provider_key)
);

CREATE TRIGGER enterprise_integrations_set_updated_at
BEFORE UPDATE ON enterprise_integrations
FOR EACH ROW EXECUTE FUNCTION digentra_set_updated_at();

CREATE TABLE enterprise_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES enterprise_tenants(id) ON DELETE CASCADE,
  provider_key TEXT NOT NULL,
  event_type TEXT NOT NULL,
  external_event_id TEXT,
  status TEXT NOT NULL DEFAULT 'received'
    CHECK (status IN ('received', 'processed', 'failed', 'ignored')),
  headers JSONB NOT NULL DEFAULT '{}'::JSONB,
  payload JSONB NOT NULL,
  error_message TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ
);

CREATE INDEX enterprise_webhook_events_status_idx
ON enterprise_webhook_events (provider_key, status, received_at);

CREATE UNIQUE INDEX enterprise_webhook_events_external_unique
ON enterprise_webhook_events (provider_key, external_event_id)
WHERE external_event_id IS NOT NULL;

CREATE TABLE enterprise_outbox_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES enterprise_tenants(id) ON DELETE CASCADE,
  aggregate_type TEXT NOT NULL,
  aggregate_id UUID,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'sent', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ
);

CREATE INDEX enterprise_outbox_events_pending_idx
ON enterprise_outbox_events (status, available_at, created_at);

CREATE TABLE enterprise_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES enterprise_tenants(id) ON DELETE SET NULL,
  actor_user_id UUID REFERENCES enterprise_users(id) ON DELETE SET NULL,
  request_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  ip_address INET,
  user_agent TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  previous_hash TEXT,
  hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX enterprise_audit_log_tenant_created_idx
ON enterprise_audit_log (tenant_id, created_at DESC);

CREATE UNIQUE INDEX enterprise_audit_log_hash_unique
ON enterprise_audit_log (hash);

CREATE TABLE enterprise_policy_decisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES enterprise_tenants(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES enterprise_users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  effect TEXT NOT NULL CHECK (effect IN ('allow', 'require_approval', 'block')),
  severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
  reasons JSONB NOT NULL DEFAULT '[]'::JSONB,
  context JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX enterprise_policy_decisions_tenant_created_idx
ON enterprise_policy_decisions (tenant_id, created_at DESC);

INSERT INTO enterprise_ai_providers (provider_key, display_name, status, base_url, config)
VALUES
  ('openai', 'OpenAI', 'enabled', 'https://api.openai.com', '{"secretEnv":"OPENAI_API_KEY"}'::JSONB),
  ('fal', 'fal.ai', 'sandbox', 'https://fal.ai', '{"secretEnv":"FAL_KEY","recommendedMode":"queue"}'::JSONB)
ON CONFLICT (provider_key) DO NOTHING;

ALTER TABLE enterprise_tenants ENABLE ROW LEVEL SECURITY;
CREATE POLICY enterprise_tenants_tenant_isolation ON enterprise_tenants
USING (id = digentra_current_tenant_id())
WITH CHECK (id = digentra_current_tenant_id());

ALTER TABLE enterprise_organization_units ENABLE ROW LEVEL SECURITY;
CREATE POLICY enterprise_organization_units_tenant_isolation ON enterprise_organization_units
USING (tenant_id = digentra_current_tenant_id())
WITH CHECK (tenant_id = digentra_current_tenant_id());

ALTER TABLE enterprise_users ENABLE ROW LEVEL SECURITY;
CREATE POLICY enterprise_users_tenant_isolation ON enterprise_users
USING (tenant_id = digentra_current_tenant_id())
WITH CHECK (tenant_id = digentra_current_tenant_id());

ALTER TABLE enterprise_user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY enterprise_user_roles_tenant_isolation ON enterprise_user_roles
USING (tenant_id = digentra_current_tenant_id())
WITH CHECK (tenant_id = digentra_current_tenant_id());

ALTER TABLE enterprise_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY enterprise_sessions_tenant_isolation ON enterprise_sessions
USING (tenant_id = digentra_current_tenant_id())
WITH CHECK (tenant_id = digentra_current_tenant_id());

ALTER TABLE enterprise_resource_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY enterprise_resource_templates_tenant_isolation ON enterprise_resource_templates
USING (tenant_id = digentra_current_tenant_id())
WITH CHECK (tenant_id = digentra_current_tenant_id());

ALTER TABLE enterprise_resources ENABLE ROW LEVEL SECURITY;
CREATE POLICY enterprise_resources_tenant_isolation ON enterprise_resources
USING (tenant_id = digentra_current_tenant_id())
WITH CHECK (tenant_id = digentra_current_tenant_id());

ALTER TABLE enterprise_assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY enterprise_assignments_tenant_isolation ON enterprise_assignments
USING (tenant_id = digentra_current_tenant_id())
WITH CHECK (tenant_id = digentra_current_tenant_id());

ALTER TABLE enterprise_student_submissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY enterprise_student_submissions_tenant_isolation ON enterprise_student_submissions
USING (tenant_id = digentra_current_tenant_id())
WITH CHECK (tenant_id = digentra_current_tenant_id());

ALTER TABLE enterprise_ai_model_configs ENABLE ROW LEVEL SECURITY;
CREATE POLICY enterprise_ai_model_configs_tenant_isolation ON enterprise_ai_model_configs
USING (tenant_id IS NULL OR tenant_id = digentra_current_tenant_id())
WITH CHECK (tenant_id IS NULL OR tenant_id = digentra_current_tenant_id());

ALTER TABLE enterprise_ai_generation_jobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY enterprise_ai_generation_jobs_tenant_isolation ON enterprise_ai_generation_jobs
USING (tenant_id = digentra_current_tenant_id())
WITH CHECK (tenant_id = digentra_current_tenant_id());

ALTER TABLE enterprise_media_assets ENABLE ROW LEVEL SECURITY;
CREATE POLICY enterprise_media_assets_tenant_isolation ON enterprise_media_assets
USING (tenant_id = digentra_current_tenant_id())
WITH CHECK (tenant_id = digentra_current_tenant_id());

ALTER TABLE enterprise_integrations ENABLE ROW LEVEL SECURITY;
CREATE POLICY enterprise_integrations_tenant_isolation ON enterprise_integrations
USING (tenant_id = digentra_current_tenant_id())
WITH CHECK (tenant_id = digentra_current_tenant_id());

ALTER TABLE enterprise_webhook_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY enterprise_webhook_events_tenant_isolation ON enterprise_webhook_events
USING (tenant_id IS NULL OR tenant_id = digentra_current_tenant_id())
WITH CHECK (tenant_id IS NULL OR tenant_id = digentra_current_tenant_id());

ALTER TABLE enterprise_outbox_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY enterprise_outbox_events_tenant_isolation ON enterprise_outbox_events
USING (tenant_id IS NULL OR tenant_id = digentra_current_tenant_id())
WITH CHECK (tenant_id IS NULL OR tenant_id = digentra_current_tenant_id());

ALTER TABLE enterprise_audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY enterprise_audit_log_tenant_isolation ON enterprise_audit_log
USING (tenant_id IS NULL OR tenant_id = digentra_current_tenant_id())
WITH CHECK (tenant_id IS NULL OR tenant_id = digentra_current_tenant_id());

ALTER TABLE enterprise_policy_decisions ENABLE ROW LEVEL SECURITY;
CREATE POLICY enterprise_policy_decisions_tenant_isolation ON enterprise_policy_decisions
USING (tenant_id = digentra_current_tenant_id())
WITH CHECK (tenant_id = digentra_current_tenant_id());

-- migrate:down

DROP TABLE IF EXISTS enterprise_policy_decisions;
DROP TABLE IF EXISTS enterprise_audit_log;
DROP TABLE IF EXISTS enterprise_outbox_events;
DROP TABLE IF EXISTS enterprise_webhook_events;
DROP TABLE IF EXISTS enterprise_integrations;
DROP TABLE IF EXISTS enterprise_media_assets;
DROP TABLE IF EXISTS enterprise_ai_generation_jobs;
DROP TABLE IF EXISTS enterprise_ai_model_configs;
DROP TABLE IF EXISTS enterprise_ai_providers;
DROP TABLE IF EXISTS enterprise_student_submissions;
DROP TABLE IF EXISTS enterprise_assignments;
DROP TABLE IF EXISTS enterprise_resources;
DROP TABLE IF EXISTS enterprise_resource_templates;
DROP TABLE IF EXISTS enterprise_sessions;
DROP TABLE IF EXISTS enterprise_user_roles;
DROP TABLE IF EXISTS enterprise_users;
DROP TABLE IF EXISTS enterprise_organization_units;
DROP TABLE IF EXISTS enterprise_tenants;
DROP FUNCTION IF EXISTS digentra_current_tenant_id();
DROP FUNCTION IF EXISTS digentra_set_updated_at();
