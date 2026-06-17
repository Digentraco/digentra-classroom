-- migrate:up

CREATE TABLE enterprise_api_idempotency_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES enterprise_tenants(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES enterprise_users(id) ON DELETE SET NULL,
  operation_key TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  request_method TEXT NOT NULL,
  request_path TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'processing'
    CHECK (status IN ('processing', 'completed', 'failed')),
  response_status INTEGER,
  response_body JSONB,
  error_message TEXT,
  locked_until TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  failed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, operation_key, idempotency_key)
);

CREATE INDEX enterprise_api_idempotency_keys_status_idx
ON enterprise_api_idempotency_keys (tenant_id, status, locked_until);

CREATE INDEX enterprise_api_idempotency_keys_created_idx
ON enterprise_api_idempotency_keys (tenant_id, created_at DESC);

CREATE TRIGGER enterprise_api_idempotency_keys_set_updated_at
BEFORE UPDATE ON enterprise_api_idempotency_keys
FOR EACH ROW EXECUTE FUNCTION digentra_set_updated_at();

ALTER TABLE enterprise_api_idempotency_keys ENABLE ROW LEVEL SECURITY;
CREATE POLICY enterprise_api_idempotency_keys_tenant_isolation ON enterprise_api_idempotency_keys
USING (tenant_id = digentra_current_tenant_id())
WITH CHECK (tenant_id = digentra_current_tenant_id());

-- migrate:down

DROP TABLE IF EXISTS enterprise_api_idempotency_keys;
