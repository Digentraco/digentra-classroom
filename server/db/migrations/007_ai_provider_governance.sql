-- migrate:up

CREATE TABLE enterprise_ai_provider_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES enterprise_tenants(id) ON DELETE CASCADE,
  provider_key TEXT NOT NULL REFERENCES enterprise_ai_providers(provider_key),
  external_key TEXT,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'disabled', 'rotating')),
  credential_type TEXT NOT NULL DEFAULT 'env'
    CHECK (credential_type IN ('env', 'encrypted_secret', 'external_vault')),
  secret_ref TEXT NOT NULL,
  encrypted_secret TEXT,
  secret_hash TEXT,
  allowed_modalities JSONB NOT NULL DEFAULT '[]'::JSONB,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  last_used_at TIMESTAMPTZ,
  disabled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX enterprise_ai_provider_credentials_external_key_unique
ON enterprise_ai_provider_credentials (tenant_id, provider_key, external_key)
WHERE external_key IS NOT NULL;

CREATE INDEX enterprise_ai_provider_credentials_tenant_provider_idx
ON enterprise_ai_provider_credentials (tenant_id, provider_key, status, updated_at DESC);

CREATE TRIGGER enterprise_ai_provider_credentials_set_updated_at
BEFORE UPDATE ON enterprise_ai_provider_credentials
FOR EACH ROW EXECUTE FUNCTION digentra_set_updated_at();

CREATE TABLE enterprise_ai_budget_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES enterprise_tenants(id) ON DELETE CASCADE,
  generation_job_id UUID REFERENCES enterprise_ai_generation_jobs(id) ON DELETE SET NULL,
  provider_key TEXT NOT NULL REFERENCES enterprise_ai_providers(provider_key),
  model_id TEXT NOT NULL,
  modality TEXT NOT NULL
    CHECK (modality IN ('text', 'image', 'video', 'audio', 'multimodal', 'embedding')),
  amount_cents NUMERIC(12, 4) NOT NULL DEFAULT 0 CHECK (amount_cents >= 0),
  status TEXT NOT NULL DEFAULT 'reserved'
    CHECK (status IN ('reserved', 'committed', 'released')),
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX enterprise_ai_budget_ledger_job_unique
ON enterprise_ai_budget_ledger (generation_job_id)
WHERE generation_job_id IS NOT NULL;

CREATE INDEX enterprise_ai_budget_ledger_tenant_period_idx
ON enterprise_ai_budget_ledger (tenant_id, period_start, period_end, status);

CREATE TRIGGER enterprise_ai_budget_ledger_set_updated_at
BEFORE UPDATE ON enterprise_ai_budget_ledger
FOR EACH ROW EXECUTE FUNCTION digentra_set_updated_at();

ALTER TABLE enterprise_ai_provider_credentials ENABLE ROW LEVEL SECURITY;
CREATE POLICY enterprise_ai_provider_credentials_tenant_isolation ON enterprise_ai_provider_credentials
USING (tenant_id = digentra_current_tenant_id())
WITH CHECK (tenant_id = digentra_current_tenant_id());

ALTER TABLE enterprise_ai_budget_ledger ENABLE ROW LEVEL SECURITY;
CREATE POLICY enterprise_ai_budget_ledger_tenant_isolation ON enterprise_ai_budget_ledger
USING (tenant_id = digentra_current_tenant_id())
WITH CHECK (tenant_id = digentra_current_tenant_id());

-- migrate:down

DROP TABLE IF EXISTS enterprise_ai_budget_ledger;
DROP TABLE IF EXISTS enterprise_ai_provider_credentials;
