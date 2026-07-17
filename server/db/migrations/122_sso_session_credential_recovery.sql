-- migrate:up

ALTER TABLE enterprise_api_idempotency_keys
ADD CONSTRAINT enterprise_api_idempotency_keys_recovery_custody_check_v2
CHECK (
  (
    recovery_ciphertext IS NULL
    AND recovery_purpose IS NULL
    AND recovery_expires_at IS NULL
  )
  OR
  (
    status = 'completed'
    AND completed_at IS NOT NULL
    AND failed_at IS NULL
    AND error_message IS NULL
    AND jsonb_typeof(response_body) = 'object'
    AND recovery_ciphertext ~ '^v1:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{22,}$'
    AND recovery_expires_at > completed_at
    AND recovery_expires_at <= completed_at + interval '5 minutes'
    AND (
      (
        actor_user_id IS NOT NULL
        AND operation_key = 'enterprise.invitations.create'
        AND request_method = 'POST'
        AND request_path = '/api/enterprise/invitations'
        AND response_status = 201
        AND response_body = jsonb_build_object(
          'result', jsonb_build_object(
            'invitation', response_body #> '{result,invitation}'
          ),
          'success', true
        )
        AND jsonb_typeof(response_body #> '{result,invitation}') = 'object'
        AND response_body #>> '{result,invitation,status}' = 'pending'
        AND recovery_purpose = 'invitation_acceptance_code'
      )
      OR
      (
        actor_user_id IS NULL
        AND operation_key = 'enterprise.invitations.accept'
        AND request_method = 'POST'
        AND request_path = '/api/enterprise/auth/accept-invitation'
        AND response_status = 200
        AND response_body = jsonb_build_object(
          'result', jsonb_build_object(
            'invitationId', response_body #> '{result,invitationId}',
            'sessionId', response_body #> '{result,sessionId}'
          ),
          'success', true
        )
        AND jsonb_typeof(response_body #> '{result,invitationId}') = 'string'
        AND jsonb_typeof(response_body #> '{result,sessionId}') = 'string'
        AND btrim(response_body #>> '{result,invitationId}') <> ''
        AND btrim(response_body #>> '{result,sessionId}') <> ''
        AND recovery_purpose = 'invitation_session_token'
      )
      OR
      (
        actor_user_id IS NOT NULL
        AND operation_key = 'enterprise.sso.sessions.create'
        AND idempotency_key = 'sso-session:' || (response_body #>> '{result,sessionId}')
        AND request_hash ~ '^[a-f0-9]{64}$'
        AND request_method = 'POST'
        AND request_path = '/api/enterprise/auth/sso-session'
        AND response_status = 201
        AND response_body = jsonb_build_object(
          'result', jsonb_build_object(
            'sessionId', response_body #> '{result,sessionId}',
            'userId', response_body #> '{result,userId}'
          ),
          'success', true
        )
        AND jsonb_typeof(response_body #> '{result,sessionId}') = 'string'
        AND jsonb_typeof(response_body #> '{result,userId}') = 'string'
        AND btrim(response_body #>> '{result,sessionId}') <> ''
        AND btrim(response_body #>> '{result,userId}') <> ''
        AND recovery_purpose = 'sso_session_token'
      )
    )
  )
) NOT VALID;

ALTER TABLE enterprise_api_idempotency_keys
VALIDATE CONSTRAINT enterprise_api_idempotency_keys_recovery_custody_check_v2;

ALTER TABLE enterprise_api_idempotency_keys
DROP CONSTRAINT enterprise_api_idempotency_keys_recovery_custody_check;

ALTER TABLE enterprise_api_idempotency_keys
RENAME CONSTRAINT enterprise_api_idempotency_keys_recovery_custody_check_v2 TO enterprise_api_idempotency_keys_recovery_custody_check;

-- migrate:down

ALTER TABLE enterprise_api_idempotency_keys
ADD CONSTRAINT enterprise_api_idempotency_keys_recovery_custody_check_invitation_only
CHECK (
  (
    recovery_ciphertext IS NULL
    AND recovery_purpose IS NULL
    AND recovery_expires_at IS NULL
  )
  OR
  (
    status = 'completed'
    AND completed_at IS NOT NULL
    AND failed_at IS NULL
    AND error_message IS NULL
    AND jsonb_typeof(response_body) = 'object'
    AND recovery_ciphertext ~ '^v1:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{22,}$'
    AND recovery_expires_at > completed_at
    AND recovery_expires_at <= completed_at + interval '5 minutes'
    AND (
      (
        actor_user_id IS NOT NULL
        AND operation_key = 'enterprise.invitations.create'
        AND request_method = 'POST'
        AND request_path = '/api/enterprise/invitations'
        AND response_status = 201
        AND response_body = jsonb_build_object(
          'result', jsonb_build_object(
            'invitation', response_body #> '{result,invitation}'
          ),
          'success', true
        )
        AND jsonb_typeof(response_body #> '{result,invitation}') = 'object'
        AND response_body #>> '{result,invitation,status}' = 'pending'
        AND recovery_purpose = 'invitation_acceptance_code'
      )
      OR
      (
        actor_user_id IS NULL
        AND operation_key = 'enterprise.invitations.accept'
        AND request_method = 'POST'
        AND request_path = '/api/enterprise/auth/accept-invitation'
        AND response_status = 200
        AND response_body = jsonb_build_object(
          'result', jsonb_build_object(
            'invitationId', response_body #> '{result,invitationId}',
            'sessionId', response_body #> '{result,sessionId}'
          ),
          'success', true
        )
        AND jsonb_typeof(response_body #> '{result,invitationId}') = 'string'
        AND jsonb_typeof(response_body #> '{result,sessionId}') = 'string'
        AND btrim(response_body #>> '{result,invitationId}') <> ''
        AND btrim(response_body #>> '{result,sessionId}') <> ''
        AND recovery_purpose = 'invitation_session_token'
      )
    )
  )
) NOT VALID;

ALTER TABLE enterprise_api_idempotency_keys
VALIDATE CONSTRAINT enterprise_api_idempotency_keys_recovery_custody_check_invitation_only;

ALTER TABLE enterprise_api_idempotency_keys
DROP CONSTRAINT enterprise_api_idempotency_keys_recovery_custody_check;

ALTER TABLE enterprise_api_idempotency_keys
RENAME CONSTRAINT enterprise_api_idempotency_keys_recovery_custody_check_invitation_only TO enterprise_api_idempotency_keys_recovery_custody_check;
