-- migrate:up
ALTER TABLE enterprise_ai_provider_credentials
DROP CONSTRAINT IF EXISTS enterprise_ai_provider_credentials_secret_ref_present;

ALTER TABLE enterprise_ai_provider_credentials
ADD CONSTRAINT enterprise_ai_provider_credentials_secret_ref_present
CHECK (btrim(secret_ref) <> '') NOT VALID;

ALTER TABLE enterprise_ai_provider_credentials
DROP CONSTRAINT IF EXISTS enterprise_ai_provider_credentials_encrypted_hash_check;

ALTER TABLE enterprise_ai_provider_credentials
ADD CONSTRAINT enterprise_ai_provider_credentials_encrypted_hash_check
CHECK (credential_type <> 'encrypted_secret' OR secret_hash IS NOT NULL) NOT VALID;

ALTER TABLE enterprise_ai_provider_credentials
DROP CONSTRAINT IF EXISTS enterprise_ai_provider_credentials_disabled_at_check;

ALTER TABLE enterprise_ai_provider_credentials
ADD CONSTRAINT enterprise_ai_provider_credentials_disabled_at_check
CHECK (
  (
    status = 'disabled'
    AND disabled_at IS NOT NULL
  )
  OR (
    status IN ('active', 'rotating')
    AND disabled_at IS NULL
  )
) NOT VALID;

ALTER TABLE enterprise_ai_provider_credentials
DROP CONSTRAINT IF EXISTS enterprise_ai_provider_credentials_rotation_lineage_check;

ALTER TABLE enterprise_ai_provider_credentials
ADD CONSTRAINT enterprise_ai_provider_credentials_rotation_lineage_check
CHECK (
  rotated_from_credential_id IS NULL
  OR (
    rotated_at IS NOT NULL
    AND rotation_reason IS NOT NULL
    AND btrim(rotation_reason) <> ''
  )
) NOT VALID;

ALTER TABLE enterprise_ai_provider_credentials
DROP CONSTRAINT IF EXISTS enterprise_ai_provider_credentials_json_shape_check;

ALTER TABLE enterprise_ai_provider_credentials
ADD CONSTRAINT enterprise_ai_provider_credentials_json_shape_check
CHECK (
  jsonb_typeof(allowed_modalities) = 'array'
  AND jsonb_typeof(metadata) = 'object'
) NOT VALID;

ALTER TABLE enterprise_ai_provider_credentials
VALIDATE CONSTRAINT enterprise_ai_provider_credentials_secret_ref_present;

ALTER TABLE enterprise_ai_provider_credentials
VALIDATE CONSTRAINT enterprise_ai_provider_credentials_encrypted_hash_check;

ALTER TABLE enterprise_ai_provider_credentials
VALIDATE CONSTRAINT enterprise_ai_provider_credentials_disabled_at_check;

ALTER TABLE enterprise_ai_provider_credentials
VALIDATE CONSTRAINT enterprise_ai_provider_credentials_rotation_lineage_check;

ALTER TABLE enterprise_ai_provider_credentials
VALIDATE CONSTRAINT enterprise_ai_provider_credentials_json_shape_check;

-- migrate:down
ALTER TABLE enterprise_ai_provider_credentials
DROP CONSTRAINT IF EXISTS enterprise_ai_provider_credentials_json_shape_check;

ALTER TABLE enterprise_ai_provider_credentials
DROP CONSTRAINT IF EXISTS enterprise_ai_provider_credentials_rotation_lineage_check;

ALTER TABLE enterprise_ai_provider_credentials
DROP CONSTRAINT IF EXISTS enterprise_ai_provider_credentials_disabled_at_check;

ALTER TABLE enterprise_ai_provider_credentials
DROP CONSTRAINT IF EXISTS enterprise_ai_provider_credentials_encrypted_hash_check;

ALTER TABLE enterprise_ai_provider_credentials
DROP CONSTRAINT IF EXISTS enterprise_ai_provider_credentials_secret_ref_present;
