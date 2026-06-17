-- migrate:up

ALTER TABLE enterprise_ai_provider_credentials
ADD COLUMN IF NOT EXISTS rotated_from_credential_id UUID REFERENCES enterprise_ai_provider_credentials(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS rotation_reason TEXT,
ADD COLUMN IF NOT EXISTS rotation_due_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS rotated_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS enterprise_ai_provider_credentials_rotation_idx
ON enterprise_ai_provider_credentials (tenant_id, provider_key, rotated_from_credential_id, rotated_at DESC)
WHERE rotated_from_credential_id IS NOT NULL;

-- migrate:down

DROP INDEX IF EXISTS enterprise_ai_provider_credentials_rotation_idx;

ALTER TABLE enterprise_ai_provider_credentials
DROP COLUMN IF EXISTS rotated_at,
DROP COLUMN IF EXISTS rotation_due_at,
DROP COLUMN IF EXISTS rotation_reason,
DROP COLUMN IF EXISTS rotated_from_credential_id;
