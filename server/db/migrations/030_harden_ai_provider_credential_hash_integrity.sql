-- migrate:up
ALTER TABLE enterprise_ai_provider_credentials
DROP CONSTRAINT IF EXISTS enterprise_ai_provider_credentials_encrypted_hash_check;

ALTER TABLE enterprise_ai_provider_credentials
ADD CONSTRAINT enterprise_ai_provider_credentials_encrypted_hash_check
CHECK (
  credential_type <> 'encrypted_secret'
  OR (
    secret_hash IS NOT NULL
    AND btrim(secret_hash) <> ''
  )
) NOT VALID;

ALTER TABLE enterprise_ai_provider_credentials
VALIDATE CONSTRAINT enterprise_ai_provider_credentials_encrypted_hash_check;

-- migrate:down
ALTER TABLE enterprise_ai_provider_credentials
DROP CONSTRAINT IF EXISTS enterprise_ai_provider_credentials_encrypted_hash_check;

ALTER TABLE enterprise_ai_provider_credentials
ADD CONSTRAINT enterprise_ai_provider_credentials_encrypted_hash_check
CHECK (credential_type <> 'encrypted_secret' OR secret_hash IS NOT NULL) NOT VALID;

ALTER TABLE enterprise_ai_provider_credentials
VALIDATE CONSTRAINT enterprise_ai_provider_credentials_encrypted_hash_check;
