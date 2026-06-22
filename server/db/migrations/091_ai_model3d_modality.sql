-- migrate:up
ALTER TABLE enterprise_ai_model_configs
  DROP CONSTRAINT IF EXISTS enterprise_ai_model_configs_modality_check;

ALTER TABLE enterprise_ai_model_configs
  ADD CONSTRAINT enterprise_ai_model_configs_modality_check
  CHECK (modality IN ('text', 'image', 'video', 'audio', 'model3d', 'multimodal', 'embedding')) NOT VALID;

ALTER TABLE enterprise_ai_model_configs
  VALIDATE CONSTRAINT enterprise_ai_model_configs_modality_check;

ALTER TABLE enterprise_ai_budget_ledger
  DROP CONSTRAINT IF EXISTS enterprise_ai_budget_ledger_modality_check;

ALTER TABLE enterprise_ai_budget_ledger
  ADD CONSTRAINT enterprise_ai_budget_ledger_modality_check
  CHECK (modality IN ('text', 'image', 'video', 'audio', 'model3d', 'multimodal', 'embedding')) NOT VALID;

ALTER TABLE enterprise_ai_budget_ledger
  VALIDATE CONSTRAINT enterprise_ai_budget_ledger_modality_check;

-- migrate:down
ALTER TABLE enterprise_ai_budget_ledger
  DROP CONSTRAINT IF EXISTS enterprise_ai_budget_ledger_modality_check;

ALTER TABLE enterprise_ai_budget_ledger
  ADD CONSTRAINT enterprise_ai_budget_ledger_modality_check
  CHECK (modality IN ('text', 'image', 'video', 'audio', 'multimodal', 'embedding')) NOT VALID;

ALTER TABLE enterprise_ai_budget_ledger
  VALIDATE CONSTRAINT enterprise_ai_budget_ledger_modality_check;

ALTER TABLE enterprise_ai_model_configs
  DROP CONSTRAINT IF EXISTS enterprise_ai_model_configs_modality_check;

ALTER TABLE enterprise_ai_model_configs
  ADD CONSTRAINT enterprise_ai_model_configs_modality_check
  CHECK (modality IN ('text', 'image', 'video', 'audio', 'multimodal', 'embedding')) NOT VALID;

ALTER TABLE enterprise_ai_model_configs
  VALIDATE CONSTRAINT enterprise_ai_model_configs_modality_check;
