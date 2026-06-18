-- migrate:up
ALTER TABLE enterprise_sessions
DROP CONSTRAINT IF EXISTS enterprise_sessions_identity_present_check;

ALTER TABLE enterprise_sessions
ADD CONSTRAINT enterprise_sessions_identity_present_check
CHECK (
  btrim(device_name) <> ''
  AND jsonb_typeof(metadata) = 'object'
) NOT VALID;

ALTER TABLE enterprise_sessions
DROP CONSTRAINT IF EXISTS enterprise_sessions_time_order_check;

ALTER TABLE enterprise_sessions
ADD CONSTRAINT enterprise_sessions_time_order_check
CHECK (
  last_seen_at >= created_at
  AND expires_at > created_at
  AND (
    revoked_at IS NULL
    OR revoked_at >= created_at
  )
) NOT VALID;

ALTER TABLE enterprise_sessions
DROP CONSTRAINT IF EXISTS enterprise_sessions_status_timestamp_check;

ALTER TABLE enterprise_sessions
ADD CONSTRAINT enterprise_sessions_status_timestamp_check
CHECK (
  (
    status = 'revoked'
    AND revoked_at IS NOT NULL
  )
  OR (
    status IN ('active', 'expired')
    AND revoked_at IS NULL
  )
) NOT VALID;

ALTER TABLE enterprise_operational_records
DROP CONSTRAINT IF EXISTS enterprise_session_policy_exception_payload_check;

ALTER TABLE enterprise_operational_records
ADD CONSTRAINT enterprise_session_policy_exception_payload_check
CHECK (
  record_type <> 'session_policy_exception_approval'
  OR (
    jsonb_typeof(payload) = 'object'
    AND status IS NOT NULL
    AND status = payload->>'status'
    AND status IN ('pending', 'approved', 'rejected')
    AND due_at IS NOT NULL
    AND occurred_at IS NOT NULL
    AND external_key = payload->>'id'
    AND payload ? 'id'
    AND btrim(payload->>'id') <> ''
    AND payload ? 'sessionId'
    AND btrim(payload->>'sessionId') <> ''
    AND payload ? 'userId'
    AND btrim(payload->>'userId') <> ''
    AND payload ? 'userName'
    AND btrim(payload->>'userName') <> ''
    AND payload ? 'deviceName'
    AND btrim(payload->>'deviceName') <> ''
    AND payload ? 'ipAddress'
    AND btrim(payload->>'ipAddress') <> ''
    AND payload ? 'riskLevel'
    AND payload->>'riskLevel' IN ('medium', 'high', 'critical')
    AND severity = payload->>'riskLevel'
    AND CASE
      WHEN payload ? 'riskScore' AND payload->>'riskScore' ~ '^[0-9]+$' THEN
        (payload->>'riskScore')::INTEGER BETWEEN 0 AND 100
      ELSE FALSE
    END
    AND jsonb_typeof(payload->'reasonCodes') = 'array'
    AND jsonb_array_length(payload->'reasonCodes') > 0
    AND payload ? 'recommendedAction'
    AND btrim(payload->>'recommendedAction') <> ''
    AND CASE
      WHEN payload ? 'exceptionTtlHours' AND payload->>'exceptionTtlHours' ~ '^[0-9]+$' THEN
        (payload->>'exceptionTtlHours')::INTEGER BETWEEN 1 AND 168
      ELSE FALSE
    END
    AND jsonb_typeof(payload->'privilegedSession') = 'boolean'
    AND jsonb_typeof(payload->'mobileRecoveryRequired') = 'boolean'
    AND payload ? 'requestedById'
    AND btrim(payload->>'requestedById') <> ''
    AND payload ? 'requestedByName'
    AND btrim(payload->>'requestedByName') <> ''
    AND payload ? 'createdAt'
    AND btrim(payload->>'createdAt') <> ''
    AND payload ? 'reviewDueAt'
    AND btrim(payload->>'reviewDueAt') <> ''
    AND (
      status = 'pending'
      OR (
        status IN ('approved', 'rejected')
        AND payload ? 'reviewedAt'
        AND btrim(payload->>'reviewedAt') <> ''
        AND payload ? 'reviewedById'
        AND btrim(payload->>'reviewedById') <> ''
        AND payload ? 'reviewedByName'
        AND btrim(payload->>'reviewedByName') <> ''
      )
    )
    AND (
      status <> 'approved'
      OR (
        payload ? 'exceptionExpiresAt'
        AND btrim(payload->>'exceptionExpiresAt') <> ''
      )
    )
    AND NOT (
      payload ?| ARRAY[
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
  )
) NOT VALID;

ALTER TABLE enterprise_sessions
VALIDATE CONSTRAINT enterprise_sessions_identity_present_check;

ALTER TABLE enterprise_sessions
VALIDATE CONSTRAINT enterprise_sessions_time_order_check;

ALTER TABLE enterprise_sessions
VALIDATE CONSTRAINT enterprise_sessions_status_timestamp_check;

ALTER TABLE enterprise_operational_records
VALIDATE CONSTRAINT enterprise_session_policy_exception_payload_check;

-- migrate:down
ALTER TABLE enterprise_operational_records
DROP CONSTRAINT IF EXISTS enterprise_session_policy_exception_payload_check;

ALTER TABLE enterprise_sessions
DROP CONSTRAINT IF EXISTS enterprise_sessions_status_timestamp_check;

ALTER TABLE enterprise_sessions
DROP CONSTRAINT IF EXISTS enterprise_sessions_time_order_check;

ALTER TABLE enterprise_sessions
DROP CONSTRAINT IF EXISTS enterprise_sessions_identity_present_check;
