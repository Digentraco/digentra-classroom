-- migrate:up
ALTER TABLE enterprise_policy_decisions
DROP CONSTRAINT IF EXISTS enterprise_policy_decisions_identity_present_check;

ALTER TABLE enterprise_policy_decisions
ADD CONSTRAINT enterprise_policy_decisions_identity_present_check
CHECK (
  external_key IS NOT NULL
  AND btrim(external_key) <> ''
  AND btrim(action) <> ''
) NOT VALID;

ALTER TABLE enterprise_policy_decisions
DROP CONSTRAINT IF EXISTS enterprise_policy_decisions_json_evidence_check;

ALTER TABLE enterprise_policy_decisions
ADD CONSTRAINT enterprise_policy_decisions_json_evidence_check
CHECK (
  jsonb_typeof(reasons) = 'array'
  AND jsonb_array_length(reasons) > 0
  AND jsonb_typeof(context) = 'object'
  AND context ? 'allowed'
  AND context ? 'requiresApproval'
  AND context ? 'legacyId'
) NOT VALID;

ALTER TABLE enterprise_policy_decisions
DROP CONSTRAINT IF EXISTS enterprise_policy_decisions_effect_severity_check;

ALTER TABLE enterprise_policy_decisions
ADD CONSTRAINT enterprise_policy_decisions_effect_severity_check
CHECK (
  (
    effect = 'allow'
    AND severity = 'info'
  )
  OR (
    effect = 'require_approval'
    AND severity = 'warning'
  )
  OR (
    effect = 'block'
    AND severity = 'critical'
  )
) NOT VALID;

ALTER TABLE enterprise_policy_decisions
DROP CONSTRAINT IF EXISTS enterprise_policy_decisions_effect_context_check;

ALTER TABLE enterprise_policy_decisions
ADD CONSTRAINT enterprise_policy_decisions_effect_context_check
CHECK (
  (
    effect = 'allow'
    AND context->>'allowed' = 'true'
    AND context->>'requiresApproval' = 'false'
  )
  OR (
    effect = 'require_approval'
    AND context->>'allowed' = 'false'
    AND context->>'requiresApproval' = 'true'
  )
  OR (
    effect = 'block'
    AND context->>'allowed' = 'false'
    AND context->>'requiresApproval' = 'false'
  )
) NOT VALID;

ALTER TABLE enterprise_policy_decisions
VALIDATE CONSTRAINT enterprise_policy_decisions_identity_present_check;

ALTER TABLE enterprise_policy_decisions
VALIDATE CONSTRAINT enterprise_policy_decisions_json_evidence_check;

ALTER TABLE enterprise_policy_decisions
VALIDATE CONSTRAINT enterprise_policy_decisions_effect_severity_check;

ALTER TABLE enterprise_policy_decisions
VALIDATE CONSTRAINT enterprise_policy_decisions_effect_context_check;

-- migrate:down
ALTER TABLE enterprise_policy_decisions
DROP CONSTRAINT IF EXISTS enterprise_policy_decisions_effect_context_check;

ALTER TABLE enterprise_policy_decisions
DROP CONSTRAINT IF EXISTS enterprise_policy_decisions_effect_severity_check;

ALTER TABLE enterprise_policy_decisions
DROP CONSTRAINT IF EXISTS enterprise_policy_decisions_json_evidence_check;

ALTER TABLE enterprise_policy_decisions
DROP CONSTRAINT IF EXISTS enterprise_policy_decisions_identity_present_check;
