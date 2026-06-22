-- migrate:up
ALTER TABLE enterprise_ai_model_configs
DROP CONSTRAINT IF EXISTS enterprise_ai_model_configs_secret_boundary_check;

ALTER TABLE enterprise_ai_model_configs
ADD CONSTRAINT enterprise_ai_model_configs_secret_boundary_check
CHECK (
  NOT digentra_jsonb_has_sensitive_key(capabilities)
  AND NOT digentra_jsonb_has_sensitive_key(safety_policy)
  AND NOT digentra_jsonb_has_sensitive_key(cost_policy)
) NOT VALID;

ALTER TABLE enterprise_ai_model_configs
VALIDATE CONSTRAINT enterprise_ai_model_configs_secret_boundary_check;

-- migrate:down
ALTER TABLE enterprise_ai_model_configs
DROP CONSTRAINT IF EXISTS enterprise_ai_model_configs_secret_boundary_check;

ALTER TABLE enterprise_ai_model_configs
ADD CONSTRAINT enterprise_ai_model_configs_secret_boundary_check
CHECK (
  NOT (
    capabilities ?| ARRAY[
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
    OR safety_policy ?| ARRAY[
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
    OR cost_policy ?| ARRAY[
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

ALTER TABLE enterprise_ai_model_configs
VALIDATE CONSTRAINT enterprise_ai_model_configs_secret_boundary_check;
