-- migrate:up
ALTER TABLE enterprise_ai_budget_ledger
DROP CONSTRAINT IF EXISTS enterprise_ai_budget_ledger_period_order_check;

ALTER TABLE enterprise_ai_budget_ledger
ADD CONSTRAINT enterprise_ai_budget_ledger_period_order_check
CHECK (period_start <= period_end) NOT VALID;

ALTER TABLE enterprise_ai_budget_ledger
DROP CONSTRAINT IF EXISTS enterprise_ai_budget_ledger_identity_present_check;

ALTER TABLE enterprise_ai_budget_ledger
ADD CONSTRAINT enterprise_ai_budget_ledger_identity_present_check
CHECK (
  btrim(provider_key) <> ''
  AND btrim(model_id) <> ''
) NOT VALID;

ALTER TABLE enterprise_ai_budget_ledger
DROP CONSTRAINT IF EXISTS enterprise_ai_budget_ledger_metadata_object_check;

ALTER TABLE enterprise_ai_budget_ledger
ADD CONSTRAINT enterprise_ai_budget_ledger_metadata_object_check
CHECK (jsonb_typeof(metadata) = 'object') NOT VALID;

ALTER TABLE enterprise_ai_budget_ledger
DROP CONSTRAINT IF EXISTS enterprise_ai_budget_ledger_released_amount_check;

ALTER TABLE enterprise_ai_budget_ledger
ADD CONSTRAINT enterprise_ai_budget_ledger_released_amount_check
CHECK (status <> 'released' OR amount_cents = 0) NOT VALID;

ALTER TABLE enterprise_ai_budget_ledger
VALIDATE CONSTRAINT enterprise_ai_budget_ledger_period_order_check;

ALTER TABLE enterprise_ai_budget_ledger
VALIDATE CONSTRAINT enterprise_ai_budget_ledger_identity_present_check;

ALTER TABLE enterprise_ai_budget_ledger
VALIDATE CONSTRAINT enterprise_ai_budget_ledger_metadata_object_check;

ALTER TABLE enterprise_ai_budget_ledger
VALIDATE CONSTRAINT enterprise_ai_budget_ledger_released_amount_check;

-- migrate:down
ALTER TABLE enterprise_ai_budget_ledger
DROP CONSTRAINT IF EXISTS enterprise_ai_budget_ledger_released_amount_check;

ALTER TABLE enterprise_ai_budget_ledger
DROP CONSTRAINT IF EXISTS enterprise_ai_budget_ledger_metadata_object_check;

ALTER TABLE enterprise_ai_budget_ledger
DROP CONSTRAINT IF EXISTS enterprise_ai_budget_ledger_identity_present_check;

ALTER TABLE enterprise_ai_budget_ledger
DROP CONSTRAINT IF EXISTS enterprise_ai_budget_ledger_period_order_check;
