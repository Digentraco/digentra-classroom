-- migrate:up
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
    AND NOT digentra_jsonb_has_sensitive_key(payload)
  )
) NOT VALID;

ALTER TABLE enterprise_operational_records
DROP CONSTRAINT IF EXISTS enterprise_operational_records_roster_lifecycle_payload_check;

ALTER TABLE enterprise_operational_records
ADD CONSTRAINT enterprise_operational_records_roster_lifecycle_payload_check
CHECK (
  record_type NOT IN (
    'roster_import_issue',
    'roster_import_run',
    'roster_sync_job',
    'roster_sync_run'
  )
  OR (
    jsonb_typeof(payload) = 'object'
    AND external_key IS NOT NULL
    AND btrim(external_key) <> ''
    AND status IS NOT NULL
    AND payload ? 'id'
    AND btrim(payload->>'id') <> ''
    AND external_key = payload->>'id'
    AND payload ? 'tenantId'
    AND btrim(payload->>'tenantId') <> ''
    AND payload ? 'status'
    AND status = payload->>'status'
    AND btrim(payload->>'status') <> ''
    AND NOT digentra_jsonb_has_sensitive_key(payload)
    AND CASE record_type
      WHEN 'roster_import_run' THEN
        payload ? 'source'
        AND payload->>'source' IN ('csv', 'sis', 'manual')
        AND payload ? 'mode'
        AND payload->>'mode' IN ('dry_run', 'apply')
        AND payload->>'status' IN ('validated', 'applied', 'blocked')
        AND payload ? 'summary'
        AND jsonb_typeof(payload->'summary') = 'object'
        AND payload ? 'issues'
        AND jsonb_typeof(payload->'issues') = 'array'
        AND payload ? 'requestedById'
        AND btrim(payload->>'requestedById') <> ''
        AND payload ? 'requestedByName'
        AND btrim(payload->>'requestedByName') <> ''
        AND payload ? 'createdAt'
        AND btrim(payload->>'createdAt') <> ''
      WHEN 'roster_sync_job' THEN
        payload ? 'source'
        AND payload->>'source' IN ('csv', 'sis')
        AND payload ? 'mode'
        AND payload->>'mode' IN ('dry_run', 'apply')
        AND payload ? 'frequency'
        AND payload->>'frequency' IN ('manual', 'hourly', 'daily', 'weekly')
        AND payload->>'status' IN ('scheduled', 'paused', 'running', 'needs_attention')
        AND payload ? 'providerName'
        AND btrim(payload->>'providerName') <> ''
        AND payload ? 'enabled'
        AND jsonb_typeof(payload->'enabled') = 'boolean'
        AND payload ? 'samplePayload'
        AND jsonb_typeof(payload->'samplePayload') = 'object'
        AND payload ? 'updatedAt'
        AND btrim(payload->>'updatedAt') <> ''
      WHEN 'roster_sync_run' THEN
        payload ? 'source'
        AND payload->>'source' IN ('csv', 'sis')
        AND payload ? 'mode'
        AND payload->>'mode' IN ('dry_run', 'apply')
        AND payload->>'status' IN ('completed', 'blocked', 'failed')
        AND payload ? 'jobId'
        AND btrim(payload->>'jobId') <> ''
        AND payload ? 'providerName'
        AND btrim(payload->>'providerName') <> ''
        AND payload ? 'summary'
        AND jsonb_typeof(payload->'summary') = 'object'
        AND payload ? 'issueCount'
        AND payload->>'issueCount' ~ '^[0-9]+$'
        AND payload ? 'startedAt'
        AND btrim(payload->>'startedAt') <> ''
        AND payload ? 'completedAt'
        AND btrim(payload->>'completedAt') <> ''
      WHEN 'roster_import_issue' THEN
        payload->>'status' IN ('open', 'resolved', 'ignored')
        AND payload ? 'importRunId'
        AND btrim(payload->>'importRunId') <> ''
        AND payload ? 'issue'
        AND jsonb_typeof(payload->'issue') = 'object'
        AND payload->'issue' ? 'rowType'
        AND payload->'issue'->>'rowType' IN ('teacher', 'classroom', 'student')
        AND payload->'issue' ? 'level'
        AND payload->'issue'->>'level' IN ('warning', 'error')
        AND payload->'issue' ? 'message'
        AND btrim(payload->'issue'->>'message') <> ''
        AND payload ? 'createdAt'
        AND btrim(payload->>'createdAt') <> ''
        AND (
          status = 'open'
          OR (
            payload ? 'resolvedAt'
            AND btrim(payload->>'resolvedAt') <> ''
            AND payload ? 'resolvedByName'
            AND btrim(payload->>'resolvedByName') <> ''
            AND payload ? 'resolutionNote'
            AND btrim(payload->>'resolutionNote') <> ''
          )
        )
      ELSE FALSE
    END
  )
) NOT VALID;

ALTER TABLE enterprise_operational_records
VALIDATE CONSTRAINT enterprise_session_policy_exception_payload_check;

ALTER TABLE enterprise_operational_records
VALIDATE CONSTRAINT enterprise_operational_records_roster_lifecycle_payload_check;

-- migrate:down
ALTER TABLE enterprise_operational_records
DROP CONSTRAINT IF EXISTS enterprise_operational_records_roster_lifecycle_payload_check;

ALTER TABLE enterprise_operational_records
ADD CONSTRAINT enterprise_operational_records_roster_lifecycle_payload_check
CHECK (
  record_type NOT IN (
    'roster_import_issue',
    'roster_import_run',
    'roster_sync_job',
    'roster_sync_run'
  )
  OR (
    jsonb_typeof(payload) = 'object'
    AND external_key IS NOT NULL
    AND btrim(external_key) <> ''
    AND status IS NOT NULL
    AND payload ? 'id'
    AND btrim(payload->>'id') <> ''
    AND external_key = payload->>'id'
    AND payload ? 'tenantId'
    AND btrim(payload->>'tenantId') <> ''
    AND payload ? 'status'
    AND status = payload->>'status'
    AND btrim(payload->>'status') <> ''
    AND NOT (
      payload ?| ARRAY[
        'accessToken',
        'apiKey',
        'clientSecret',
        'client_secret',
        'password',
        'privateKey',
        'refreshToken',
        'secret',
        'token',
        'tokenPreview',
        'webhookSecret',
        'webhook_secret'
      ]
    )
    AND CASE record_type
      WHEN 'roster_import_run' THEN
        payload ? 'source'
        AND payload->>'source' IN ('csv', 'sis', 'manual')
        AND payload ? 'mode'
        AND payload->>'mode' IN ('dry_run', 'apply')
        AND payload->>'status' IN ('validated', 'applied', 'blocked')
        AND payload ? 'summary'
        AND jsonb_typeof(payload->'summary') = 'object'
        AND payload ? 'issues'
        AND jsonb_typeof(payload->'issues') = 'array'
        AND payload ? 'requestedById'
        AND btrim(payload->>'requestedById') <> ''
        AND payload ? 'requestedByName'
        AND btrim(payload->>'requestedByName') <> ''
        AND payload ? 'createdAt'
        AND btrim(payload->>'createdAt') <> ''
      WHEN 'roster_sync_job' THEN
        payload ? 'source'
        AND payload->>'source' IN ('csv', 'sis')
        AND payload ? 'mode'
        AND payload->>'mode' IN ('dry_run', 'apply')
        AND payload ? 'frequency'
        AND payload->>'frequency' IN ('manual', 'hourly', 'daily', 'weekly')
        AND payload->>'status' IN ('scheduled', 'paused', 'running', 'needs_attention')
        AND payload ? 'providerName'
        AND btrim(payload->>'providerName') <> ''
        AND payload ? 'enabled'
        AND jsonb_typeof(payload->'enabled') = 'boolean'
        AND payload ? 'samplePayload'
        AND jsonb_typeof(payload->'samplePayload') = 'object'
        AND payload ? 'updatedAt'
        AND btrim(payload->>'updatedAt') <> ''
      WHEN 'roster_sync_run' THEN
        payload ? 'source'
        AND payload->>'source' IN ('csv', 'sis')
        AND payload ? 'mode'
        AND payload->>'mode' IN ('dry_run', 'apply')
        AND payload->>'status' IN ('completed', 'blocked', 'failed')
        AND payload ? 'jobId'
        AND btrim(payload->>'jobId') <> ''
        AND payload ? 'providerName'
        AND btrim(payload->>'providerName') <> ''
        AND payload ? 'summary'
        AND jsonb_typeof(payload->'summary') = 'object'
        AND payload ? 'issueCount'
        AND payload->>'issueCount' ~ '^[0-9]+$'
        AND payload ? 'startedAt'
        AND btrim(payload->>'startedAt') <> ''
        AND payload ? 'completedAt'
        AND btrim(payload->>'completedAt') <> ''
      WHEN 'roster_import_issue' THEN
        payload->>'status' IN ('open', 'resolved', 'ignored')
        AND payload ? 'importRunId'
        AND btrim(payload->>'importRunId') <> ''
        AND payload ? 'issue'
        AND jsonb_typeof(payload->'issue') = 'object'
        AND payload->'issue' ? 'rowType'
        AND payload->'issue'->>'rowType' IN ('teacher', 'classroom', 'student')
        AND payload->'issue' ? 'level'
        AND payload->'issue'->>'level' IN ('warning', 'error')
        AND payload->'issue' ? 'message'
        AND btrim(payload->'issue'->>'message') <> ''
        AND payload ? 'createdAt'
        AND btrim(payload->>'createdAt') <> ''
        AND (
          status = 'open'
          OR (
            payload ? 'resolvedAt'
            AND btrim(payload->>'resolvedAt') <> ''
            AND payload ? 'resolvedByName'
            AND btrim(payload->>'resolvedByName') <> ''
            AND payload ? 'resolutionNote'
            AND btrim(payload->>'resolutionNote') <> ''
          )
        )
      ELSE FALSE
    END
  )
) NOT VALID;

ALTER TABLE enterprise_operational_records
VALIDATE CONSTRAINT enterprise_operational_records_roster_lifecycle_payload_check;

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

ALTER TABLE enterprise_operational_records
VALIDATE CONSTRAINT enterprise_session_policy_exception_payload_check;
