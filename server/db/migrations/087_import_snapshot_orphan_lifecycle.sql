-- migrate:up

ALTER TABLE enterprise_student_submissions
ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

ALTER TABLE enterprise_integrations
ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

ALTER TABLE enterprise_student_submissions
DROP CONSTRAINT IF EXISTS enterprise_student_submissions_review_lifecycle_check;

ALTER TABLE enterprise_student_submissions
ADD CONSTRAINT enterprise_student_submissions_review_lifecycle_check
CHECK (
  external_key IS NOT NULL
  AND btrim(external_key) <> ''
  AND jsonb_typeof(response) = 'object'
  AND jsonb_typeof(feedback) = 'object'
  AND updated_at >= created_at
  AND (
    deleted_at IS NULL
    OR deleted_at >= created_at
  )
  AND (
    (
      status = 'not_started'
      AND submitted_at IS NULL
      AND reviewed_at IS NULL
      AND reviewed_by_user_id IS NULL
    )
    OR (
      status = 'submitted'
      AND submitted_at IS NOT NULL
      AND reviewed_at IS NULL
      AND reviewed_by_user_id IS NULL
      AND response ? 'responseText'
      AND btrim(response->>'responseText') <> ''
    )
    OR (
      status IN ('reviewed', 'returned')
      AND submitted_at IS NOT NULL
      AND reviewed_at IS NOT NULL
      AND reviewed_at >= submitted_at
      AND reviewed_by_user_id IS NOT NULL
      AND response ? 'responseText'
      AND btrim(response->>'responseText') <> ''
      AND CASE
        WHEN
          feedback ? 'score'
          AND feedback ? 'maxScore'
          AND feedback->>'score' ~ '^[0-9]+([.][0-9]+)?$'
          AND feedback->>'maxScore' ~ '^[0-9]+([.][0-9]+)?$'
          AND (feedback->>'maxScore')::NUMERIC > 0
        THEN
          (feedback->>'score')::NUMERIC <= (feedback->>'maxScore')::NUMERIC
        ELSE FALSE
      END
      AND (
        status <> 'returned'
        OR (
          feedback ? 'feedback'
          AND btrim(feedback->>'feedback') <> ''
        )
      )
    )
  )
) NOT VALID;

ALTER TABLE enterprise_integrations
DROP CONSTRAINT IF EXISTS enterprise_integrations_lifecycle_timestamps_check;

ALTER TABLE enterprise_integrations
ADD CONSTRAINT enterprise_integrations_lifecycle_timestamps_check
CHECK (
  updated_at >= created_at
  AND (
    deleted_at IS NULL
    OR deleted_at >= created_at
  )
) NOT VALID;

ALTER TABLE enterprise_student_submissions
VALIDATE CONSTRAINT enterprise_student_submissions_review_lifecycle_check;

ALTER TABLE enterprise_integrations
VALIDATE CONSTRAINT enterprise_integrations_lifecycle_timestamps_check;

-- migrate:down

ALTER TABLE enterprise_integrations
DROP CONSTRAINT IF EXISTS enterprise_integrations_lifecycle_timestamps_check;

ALTER TABLE enterprise_student_submissions
DROP CONSTRAINT IF EXISTS enterprise_student_submissions_review_lifecycle_check;

ALTER TABLE enterprise_student_submissions
ADD CONSTRAINT enterprise_student_submissions_review_lifecycle_check
CHECK (
  external_key IS NOT NULL
  AND btrim(external_key) <> ''
  AND jsonb_typeof(response) = 'object'
  AND jsonb_typeof(feedback) = 'object'
  AND updated_at >= created_at
  AND (
    (
      status = 'not_started'
      AND submitted_at IS NULL
      AND reviewed_at IS NULL
      AND reviewed_by_user_id IS NULL
    )
    OR (
      status = 'submitted'
      AND submitted_at IS NOT NULL
      AND reviewed_at IS NULL
      AND reviewed_by_user_id IS NULL
      AND response ? 'responseText'
      AND btrim(response->>'responseText') <> ''
    )
    OR (
      status IN ('reviewed', 'returned')
      AND submitted_at IS NOT NULL
      AND reviewed_at IS NOT NULL
      AND reviewed_at >= submitted_at
      AND reviewed_by_user_id IS NOT NULL
      AND response ? 'responseText'
      AND btrim(response->>'responseText') <> ''
      AND CASE
        WHEN
          feedback ? 'score'
          AND feedback ? 'maxScore'
          AND feedback->>'score' ~ '^[0-9]+([.][0-9]+)?$'
          AND feedback->>'maxScore' ~ '^[0-9]+([.][0-9]+)?$'
          AND (feedback->>'maxScore')::NUMERIC > 0
        THEN
          (feedback->>'score')::NUMERIC <= (feedback->>'maxScore')::NUMERIC
        ELSE FALSE
      END
      AND (
        status <> 'returned'
        OR (
          feedback ? 'feedback'
          AND btrim(feedback->>'feedback') <> ''
        )
      )
    )
  )
) NOT VALID;

ALTER TABLE enterprise_student_submissions
VALIDATE CONSTRAINT enterprise_student_submissions_review_lifecycle_check;

ALTER TABLE enterprise_integrations
DROP COLUMN IF EXISTS deleted_at;

ALTER TABLE enterprise_student_submissions
DROP COLUMN IF EXISTS deleted_at;
