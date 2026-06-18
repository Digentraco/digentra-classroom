-- migrate:up
ALTER TABLE enterprise_ai_model_configs
DROP CONSTRAINT IF EXISTS enterprise_ai_model_configs_identity_present_check;

ALTER TABLE enterprise_ai_model_configs
ADD CONSTRAINT enterprise_ai_model_configs_identity_present_check
CHECK (
  btrim(provider_key) <> ''
  AND btrim(model_id) <> ''
  AND length(btrim(model_id)) <= 240
  AND btrim(display_name) <> ''
  AND length(btrim(display_name)) <= 240
) NOT VALID;

ALTER TABLE enterprise_ai_model_configs
DROP CONSTRAINT IF EXISTS enterprise_ai_model_configs_policy_json_shape_check;

ALTER TABLE enterprise_ai_model_configs
ADD CONSTRAINT enterprise_ai_model_configs_policy_json_shape_check
CHECK (
  jsonb_typeof(capabilities) = 'object'
  AND jsonb_typeof(safety_policy) = 'object'
  AND jsonb_typeof(cost_policy) = 'object'
) NOT VALID;

ALTER TABLE enterprise_ai_model_configs
DROP CONSTRAINT IF EXISTS enterprise_ai_model_configs_approved_policy_evidence_check;

ALTER TABLE enterprise_ai_model_configs
ADD CONSTRAINT enterprise_ai_model_configs_approved_policy_evidence_check
CHECK (
  status <> 'approved'
  OR (
    safety_policy <> '{}'::JSONB
    AND cost_policy <> '{}'::JSONB
    AND cost_policy ? 'monthlyBudgetCents'
  )
) NOT VALID;

ALTER TABLE enterprise_ai_model_configs
DROP CONSTRAINT IF EXISTS enterprise_ai_model_configs_cost_policy_numeric_check;

ALTER TABLE enterprise_ai_model_configs
ADD CONSTRAINT enterprise_ai_model_configs_cost_policy_numeric_check
CHECK (
  CASE
    WHEN cost_policy ? 'monthlyBudgetCents' THEN
      CASE
        WHEN cost_policy->>'monthlyBudgetCents' ~ '^[0-9]+$' THEN
          (cost_policy->>'monthlyBudgetCents')::NUMERIC >= 0
        ELSE FALSE
      END
    ELSE TRUE
  END
  AND
  CASE
    WHEN cost_policy ? 'costCentsPerRun' THEN
      CASE
        WHEN cost_policy->>'costCentsPerRun' ~ '^[0-9]+$' THEN
          (cost_policy->>'costCentsPerRun')::NUMERIC >= 0
        ELSE FALSE
      END
    ELSE TRUE
  END
) NOT VALID;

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
VALIDATE CONSTRAINT enterprise_ai_model_configs_identity_present_check;

ALTER TABLE enterprise_ai_model_configs
VALIDATE CONSTRAINT enterprise_ai_model_configs_policy_json_shape_check;

ALTER TABLE enterprise_ai_model_configs
VALIDATE CONSTRAINT enterprise_ai_model_configs_approved_policy_evidence_check;

ALTER TABLE enterprise_ai_model_configs
VALIDATE CONSTRAINT enterprise_ai_model_configs_cost_policy_numeric_check;

ALTER TABLE enterprise_ai_model_configs
VALIDATE CONSTRAINT enterprise_ai_model_configs_secret_boundary_check;

-- migrate:down
ALTER TABLE enterprise_ai_model_configs
DROP CONSTRAINT IF EXISTS enterprise_ai_model_configs_secret_boundary_check;

ALTER TABLE enterprise_ai_model_configs
DROP CONSTRAINT IF EXISTS enterprise_ai_model_configs_cost_policy_numeric_check;

ALTER TABLE enterprise_ai_model_configs
DROP CONSTRAINT IF EXISTS enterprise_ai_model_configs_approved_policy_evidence_check;

ALTER TABLE enterprise_ai_model_configs
DROP CONSTRAINT IF EXISTS enterprise_ai_model_configs_policy_json_shape_check;

ALTER TABLE enterprise_ai_model_configs
DROP CONSTRAINT IF EXISTS enterprise_ai_model_configs_identity_present_check;
