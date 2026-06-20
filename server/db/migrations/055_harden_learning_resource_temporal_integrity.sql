-- migrate:up
ALTER TABLE enterprise_resources NO FORCE ROW LEVEL SECURITY;

WITH temporal_bounds AS (
  SELECT transaction_timestamp() AS now_at
),
temporal_repairs AS (
  SELECT
    resources.id,
    LEAST(resources.created_at, temporal_bounds.now_at) AS repaired_created_at,
    GREATEST(
      resources.updated_at,
      LEAST(resources.created_at, temporal_bounds.now_at)
    ) AS repaired_updated_at,
    CASE
      WHEN resources.deleted_at IS NOT NULL
        AND resources.deleted_at < LEAST(resources.created_at, temporal_bounds.now_at)
      THEN LEAST(resources.created_at, temporal_bounds.now_at)
      ELSE resources.deleted_at
    END AS repaired_deleted_at,
    jsonb_build_object(
      'temporalRemediation',
      jsonb_build_object(
        'reason', 'learning_resource_temporal_integrity',
        'repairedAt', to_char(temporal_bounds.now_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'previousCreatedAt', to_char(resources.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'previousUpdatedAt', to_char(resources.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      )
    ) AS remediation
  FROM enterprise_resources resources
  CROSS JOIN temporal_bounds
  WHERE resources.updated_at < resources.created_at
    OR (
      resources.deleted_at IS NOT NULL
      AND resources.deleted_at < resources.created_at
    )
    OR resources.created_at > temporal_bounds.now_at + INTERVAL '5 minutes'
)
UPDATE enterprise_resources resources
SET created_at = temporal_repairs.repaired_created_at,
  updated_at = temporal_repairs.repaired_updated_at,
  deleted_at = temporal_repairs.repaired_deleted_at,
  content = CASE
    WHEN jsonb_typeof(resources.content) = 'object'
    THEN jsonb_set(
      resources.content,
      '{createdAt}',
      to_jsonb(to_char(temporal_repairs.repaired_created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
      true
    )
    ELSE resources.content
  END,
  governance = CASE
    WHEN jsonb_typeof(resources.governance) = 'object'
    THEN resources.governance || temporal_repairs.remediation
    ELSE temporal_repairs.remediation
  END
FROM temporal_repairs
WHERE resources.id = temporal_repairs.id;

ALTER TABLE enterprise_resources
DROP CONSTRAINT IF EXISTS enterprise_resources_learning_payload_check;

ALTER TABLE enterprise_resources
ADD CONSTRAINT enterprise_resources_learning_payload_check
CHECK (
  external_key IS NOT NULL
  AND btrim(external_key) <> ''
  AND btrim(title) <> ''
  AND resource_type IN (
    'worksheet',
    'quiz',
    'flashcards',
    'vocabulary',
    'exit_ticket',
    'infographic'
  )
  AND subject IN (
    'science',
    'social_studies',
    'history',
    'geography',
    'english_language_arts',
    'esl',
    'general'
  )
  AND btrim(grade_level) <> ''
  AND jsonb_typeof(input) = 'object'
  AND jsonb_typeof(content) = 'object'
  AND jsonb_typeof(governance) = 'object'
  AND input ? 'resourceType'
  AND input->>'resourceType' = resource_type
  AND input ? 'subject'
  AND input->>'subject' = subject
  AND content ? 'id'
  AND btrim(content->>'id') <> ''
  AND external_key = content->>'id'
  AND content ? 'source'
  AND btrim(content->>'source') <> ''
  AND content ? 'createdAt'
  AND btrim(content->>'createdAt') <> ''
  AND updated_at >= created_at
  AND (
    deleted_at IS NULL
    OR deleted_at >= created_at
  )
) NOT VALID;

CREATE OR REPLACE FUNCTION digentra_enforce_enterprise_resources_temporal_bounds()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.created_at > statement_timestamp() + INTERVAL '5 minutes' THEN
    RAISE EXCEPTION 'enterprise_resources.created_at cannot be more than five minutes in the future'
      USING ERRCODE = '23514',
        CONSTRAINT = 'enterprise_resources_created_at_future_bound';
  END IF;

  IF NEW.updated_at < NEW.created_at THEN
    RAISE EXCEPTION 'enterprise_resources.updated_at cannot be earlier than created_at'
      USING ERRCODE = '23514',
        CONSTRAINT = 'enterprise_resources_learning_payload_check';
  END IF;

  IF NEW.deleted_at IS NOT NULL AND NEW.deleted_at < NEW.created_at THEN
    RAISE EXCEPTION 'enterprise_resources.deleted_at cannot be earlier than created_at'
      USING ERRCODE = '23514',
        CONSTRAINT = 'enterprise_resources_learning_payload_check';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enterprise_resources_temporal_bounds ON enterprise_resources;

CREATE TRIGGER enterprise_resources_temporal_bounds
BEFORE INSERT OR UPDATE OF created_at, updated_at, deleted_at ON enterprise_resources
FOR EACH ROW EXECUTE FUNCTION digentra_enforce_enterprise_resources_temporal_bounds();

ALTER TABLE enterprise_resources
VALIDATE CONSTRAINT enterprise_resources_learning_payload_check;

ALTER TABLE enterprise_resources FORCE ROW LEVEL SECURITY;

-- migrate:down
ALTER TABLE enterprise_resources NO FORCE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS enterprise_resources_temporal_bounds ON enterprise_resources;

DROP FUNCTION IF EXISTS digentra_enforce_enterprise_resources_temporal_bounds();

ALTER TABLE enterprise_resources
DROP CONSTRAINT IF EXISTS enterprise_resources_learning_payload_check;

ALTER TABLE enterprise_resources
ADD CONSTRAINT enterprise_resources_learning_payload_check
CHECK (
  external_key IS NOT NULL
  AND btrim(external_key) <> ''
  AND btrim(title) <> ''
  AND resource_type IN (
    'worksheet',
    'quiz',
    'flashcards',
    'vocabulary',
    'exit_ticket',
    'infographic'
  )
  AND subject IN (
    'science',
    'social_studies',
    'history',
    'geography',
    'english_language_arts',
    'esl',
    'general'
  )
  AND btrim(grade_level) <> ''
  AND jsonb_typeof(input) = 'object'
  AND jsonb_typeof(content) = 'object'
  AND jsonb_typeof(governance) = 'object'
  AND input ? 'resourceType'
  AND input->>'resourceType' = resource_type
  AND input ? 'subject'
  AND input->>'subject' = subject
  AND content ? 'id'
  AND btrim(content->>'id') <> ''
  AND external_key = content->>'id'
  AND content ? 'source'
  AND btrim(content->>'source') <> ''
  AND content ? 'createdAt'
  AND btrim(content->>'createdAt') <> ''
) NOT VALID;

ALTER TABLE enterprise_resources
VALIDATE CONSTRAINT enterprise_resources_learning_payload_check;

ALTER TABLE enterprise_resources FORCE ROW LEVEL SECURITY;
