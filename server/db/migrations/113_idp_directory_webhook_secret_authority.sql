-- migrate:up

CREATE TABLE enterprise_idp_directory_webhook_secrets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES enterprise_tenants(id) ON DELETE CASCADE,
  job_external_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'revoked')),
  encrypted_secret TEXT NOT NULL,
  secret_sha256 TEXT NOT NULL CHECK (secret_sha256 ~ '^sha256:[a-f0-9]{64}$'),
  encryption_version INTEGER NOT NULL DEFAULT 1 CHECK (encryption_version = 1),
  rotated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (btrim(job_external_key) <> ''),
  CHECK (btrim(encrypted_secret) <> ''),
  CHECK (status <> 'revoked' OR revoked_at IS NOT NULL)
);

CREATE UNIQUE INDEX enterprise_idp_directory_webhook_secrets_job_unique
ON enterprise_idp_directory_webhook_secrets (tenant_id, job_external_key);

CREATE INDEX enterprise_idp_directory_webhook_secrets_tenant_status_idx
ON enterprise_idp_directory_webhook_secrets (tenant_id, status, updated_at DESC);

CREATE TRIGGER enterprise_idp_directory_webhook_secrets_set_updated_at
BEFORE UPDATE ON enterprise_idp_directory_webhook_secrets
FOR EACH ROW EXECUTE FUNCTION digentra_set_updated_at();

ALTER TABLE enterprise_idp_directory_webhook_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE enterprise_idp_directory_webhook_secrets FORCE ROW LEVEL SECURITY;

CREATE POLICY enterprise_idp_directory_webhook_secrets_tenant_isolation
ON enterprise_idp_directory_webhook_secrets
USING (tenant_id = digentra_current_tenant_id())
WITH CHECK (tenant_id = digentra_current_tenant_id());

GRANT SELECT, INSERT, UPDATE ON TABLE enterprise_idp_directory_webhook_secrets TO digentra_app;

-- migrate:down

DROP TABLE IF EXISTS enterprise_idp_directory_webhook_secrets;
