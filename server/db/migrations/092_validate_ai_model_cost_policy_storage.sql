-- migrate:up
ALTER TABLE enterprise_ai_model_configs
DROP CONSTRAINT IF EXISTS enterprise_ai_model_configs_cost_policy_numeric_check;

ALTER TABLE enterprise_ai_model_configs
NO FORCE ROW LEVEL SECURITY;

UPDATE enterprise_ai_model_configs
SET cost_policy = jsonb_set(
  cost_policy,
  '{monthlyBudgetCents}',
  to_jsonb(99999999::NUMERIC),
  FALSE
)
WHERE provider_key = 'openai'
  AND model_id = 'demo-resource-generator'
  AND cost_policy->>'billingMode' = 'demo'
  AND cost_policy ? 'monthlyBudgetCents'
  AND cost_policy->>'monthlyBudgetCents' ~ '^[0-9]+([.][0-9]+)?$'
  AND (cost_policy->>'monthlyBudgetCents')::NUMERIC > 99999999.9999;

ALTER TABLE enterprise_ai_model_configs
FORCE ROW LEVEL SECURITY;

ALTER TABLE enterprise_ai_model_configs
ADD CONSTRAINT enterprise_ai_model_configs_cost_policy_numeric_check
CHECK (
  CASE
    WHEN cost_policy ? 'estimatedCostCents' THEN
      CASE
        WHEN cost_policy->>'estimatedCostCents' ~ '^[0-9]+([.][0-9]{1,4})?$' THEN
          (cost_policy->>'estimatedCostCents')::NUMERIC BETWEEN 0 AND 99999999.9999
        ELSE FALSE
      END
    ELSE TRUE
  END
  AND
  CASE
    WHEN cost_policy ? 'costCentsPerRun' THEN
      CASE
        WHEN cost_policy->>'costCentsPerRun' ~ '^[0-9]+([.][0-9]{1,4})?$' THEN
          (cost_policy->>'costCentsPerRun')::NUMERIC BETWEEN 0 AND 99999999.9999
        ELSE FALSE
      END
    ELSE TRUE
  END
  AND
  CASE
    WHEN cost_policy ? 'monthlyBudgetCents' THEN
      CASE
        WHEN cost_policy->>'monthlyBudgetCents' ~ '^[0-9]+([.][0-9]{1,4})?$' THEN
          (cost_policy->>'monthlyBudgetCents')::NUMERIC BETWEEN 0 AND 99999999.9999
        ELSE FALSE
      END
    ELSE TRUE
  END
  AND
  CASE
    WHEN cost_policy ? 'tenantMonthlyBudgetCents' THEN
      CASE
        WHEN cost_policy->>'tenantMonthlyBudgetCents' ~ '^[0-9]+([.][0-9]{1,4})?$' THEN
          (cost_policy->>'tenantMonthlyBudgetCents')::NUMERIC BETWEEN 0 AND 99999999.9999
        ELSE FALSE
      END
    ELSE TRUE
  END
) NOT VALID;

ALTER TABLE enterprise_ai_model_configs
VALIDATE CONSTRAINT enterprise_ai_model_configs_cost_policy_numeric_check;

-- migrate:down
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
VALIDATE CONSTRAINT enterprise_ai_model_configs_cost_policy_numeric_check;
