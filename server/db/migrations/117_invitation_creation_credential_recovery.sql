-- migrate:up

ALTER TABLE enterprise_api_idempotency_keys
ADD COLUMN recovery_ciphertext TEXT,
ADD COLUMN recovery_purpose TEXT,
ADD COLUMN recovery_expires_at TIMESTAMPTZ;

ALTER TABLE enterprise_api_idempotency_keys
ADD CONSTRAINT enterprise_api_idempotency_keys_recovery_custody_check
CHECK (
  (
    recovery_ciphertext IS NULL
    AND recovery_purpose IS NULL
    AND recovery_expires_at IS NULL
  )
  OR
  (
    actor_user_id IS NOT NULL
    AND operation_key = 'enterprise.invitations.create'
    AND request_method = 'POST'
    AND request_path = '/api/enterprise/invitations'
    AND status = 'completed'
    AND response_status = 201
    AND completed_at IS NOT NULL
    AND failed_at IS NULL
    AND error_message IS NULL
    AND jsonb_typeof(response_body) = 'object'
    AND response_body = jsonb_build_object(
      'result', jsonb_build_object(
        'invitation', response_body #> '{result,invitation}'
      ),
      'success', true
    )
    AND jsonb_typeof(response_body #> '{result,invitation}') = 'object'
    AND response_body #>> '{result,invitation,status}' = 'pending'
    AND recovery_purpose = 'invitation_acceptance_code'
    AND recovery_ciphertext ~ '^v1:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{22,}$'
    AND recovery_expires_at > completed_at
    AND recovery_expires_at <= completed_at + interval '5 minutes'
  )
) NOT VALID;

ALTER TABLE enterprise_api_idempotency_keys
VALIDATE CONSTRAINT enterprise_api_idempotency_keys_recovery_custody_check;

CREATE INDEX enterprise_api_idempotency_keys_recovery_expiry_idx
ON enterprise_api_idempotency_keys (tenant_id, recovery_expires_at, id)
WHERE recovery_ciphertext IS NOT NULL;

-- migrate:down

DROP INDEX IF EXISTS enterprise_api_idempotency_keys_recovery_expiry_idx;

ALTER TABLE enterprise_api_idempotency_keys
DROP CONSTRAINT IF EXISTS enterprise_api_idempotency_keys_recovery_custody_check;

ALTER TABLE enterprise_api_idempotency_keys
DROP COLUMN IF EXISTS recovery_expires_at,
DROP COLUMN IF EXISTS recovery_purpose,
DROP COLUMN IF EXISTS recovery_ciphertext;
