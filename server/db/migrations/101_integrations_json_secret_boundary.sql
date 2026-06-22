-- migrate:up
ALTER TABLE enterprise_integrations
DROP CONSTRAINT IF EXISTS enterprise_integrations_secret_boundary_check;

ALTER TABLE enterprise_integrations
ADD CONSTRAINT enterprise_integrations_secret_boundary_check
CHECK (NOT digentra_jsonb_has_sensitive_key(config)) NOT VALID;

ALTER TABLE enterprise_integrations
VALIDATE CONSTRAINT enterprise_integrations_secret_boundary_check;

-- migrate:down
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
VALIDATE CONSTRAINT enterprise_integrations_secret_boundary_check;
