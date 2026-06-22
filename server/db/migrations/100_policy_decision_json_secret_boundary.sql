-- migrate:up
ALTER TABLE enterprise_policy_decisions
DROP CONSTRAINT IF EXISTS enterprise_policy_decisions_secret_boundary_check;

ALTER TABLE enterprise_policy_decisions
ADD CONSTRAINT enterprise_policy_decisions_secret_boundary_check
CHECK (
  NOT digentra_jsonb_has_sensitive_key(reasons)
  AND NOT digentra_jsonb_has_sensitive_key(context)
) NOT VALID;

ALTER TABLE enterprise_policy_decisions
VALIDATE CONSTRAINT enterprise_policy_decisions_secret_boundary_check;

-- migrate:down
ALTER TABLE enterprise_policy_decisions
DROP CONSTRAINT IF EXISTS enterprise_policy_decisions_secret_boundary_check;
