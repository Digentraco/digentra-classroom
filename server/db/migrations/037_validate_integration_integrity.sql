-- migrate:up
ALTER TABLE enterprise_integrations
DROP CONSTRAINT IF EXISTS enterprise_integrations_identity_present_check;

ALTER TABLE enterprise_integrations
ADD CONSTRAINT enterprise_integrations_identity_present_check
CHECK (
  external_key IS NOT NULL
  AND btrim(external_key) <> ''
  AND btrim(provider_key) <> ''
) NOT VALID;

ALTER TABLE enterprise_integrations
DROP CONSTRAINT IF EXISTS enterprise_integrations_config_object_check;

ALTER TABLE enterprise_integrations
ADD CONSTRAINT enterprise_integrations_config_object_check
CHECK (jsonb_typeof(config) = 'object') NOT VALID;

ALTER TABLE enterprise_integrations
DROP CONSTRAINT IF EXISTS enterprise_integrations_config_status_check;

ALTER TABLE enterprise_integrations
ADD CONSTRAINT enterprise_integrations_config_status_check
CHECK (
  NOT (config ? 'status')
  OR config->>'status' = status
) NOT VALID;

ALTER TABLE enterprise_integrations
DROP CONSTRAINT IF EXISTS enterprise_integrations_connected_config_check;

ALTER TABLE enterprise_integrations
ADD CONSTRAINT enterprise_integrations_connected_config_check
CHECK (
  status <> 'connected'
  OR (
    config <> '{}'::JSONB
    AND config ? 'id'
    AND btrim(config->>'id') <> ''
  )
) NOT VALID;

ALTER TABLE enterprise_integrations
DROP CONSTRAINT IF EXISTS enterprise_integrations_secret_boundary_check;

ALTER TABLE enterprise_integrations
ADD CONSTRAINT enterprise_integrations_secret_boundary_check
CHECK (
  NOT (
    config ?| ARRAY[
      'apiKey',
      'accessToken',
      'clientSecret',
      'client_secret',
      'password',
      'refreshToken',
      'secret',
      'token',
      'webhookSecret',
      'webhook_secret'
    ]
  )
) NOT VALID;

ALTER TABLE enterprise_integrations
VALIDATE CONSTRAINT enterprise_integrations_identity_present_check;

ALTER TABLE enterprise_integrations
VALIDATE CONSTRAINT enterprise_integrations_config_object_check;

ALTER TABLE enterprise_integrations
VALIDATE CONSTRAINT enterprise_integrations_config_status_check;

ALTER TABLE enterprise_integrations
VALIDATE CONSTRAINT enterprise_integrations_connected_config_check;

ALTER TABLE enterprise_integrations
VALIDATE CONSTRAINT enterprise_integrations_secret_boundary_check;

-- migrate:down
ALTER TABLE enterprise_integrations
DROP CONSTRAINT IF EXISTS enterprise_integrations_secret_boundary_check;

ALTER TABLE enterprise_integrations
DROP CONSTRAINT IF EXISTS enterprise_integrations_connected_config_check;

ALTER TABLE enterprise_integrations
DROP CONSTRAINT IF EXISTS enterprise_integrations_config_status_check;

ALTER TABLE enterprise_integrations
DROP CONSTRAINT IF EXISTS enterprise_integrations_config_object_check;

ALTER TABLE enterprise_integrations
DROP CONSTRAINT IF EXISTS enterprise_integrations_identity_present_check;
