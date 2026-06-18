-- migrate:up
ALTER TABLE enterprise_resource_templates
DROP CONSTRAINT IF EXISTS enterprise_resource_templates_learning_payload_check;

ALTER TABLE enterprise_resource_templates
ADD CONSTRAINT enterprise_resource_templates_learning_payload_check
CHECK (
  (external_key IS NULL OR btrim(external_key) <> '')
  AND btrim(name) <> ''
  AND current_version >= 1
  AND jsonb_typeof(template) = 'object'
  AND jsonb_typeof(governance) = 'object'
  AND (
    NOT (governance ? 'governanceStatus')
    OR governance->>'governanceStatus' IN ('school_safe', 'needs_review', 'blocked')
  )
  AND updated_at >= created_at
  AND (
    deleted_at IS NULL
    OR deleted_at >= created_at
  )
) NOT VALID;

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

ALTER TABLE enterprise_assignments
DROP CONSTRAINT IF EXISTS enterprise_assignments_delivery_lifecycle_check;

ALTER TABLE enterprise_assignments
ADD CONSTRAINT enterprise_assignments_delivery_lifecycle_check
CHECK (
  external_key IS NOT NULL
  AND btrim(external_key) <> ''
  AND btrim(title) <> ''
  AND due_at IS NOT NULL
  AND jsonb_typeof(settings) = 'object'
  AND settings ? 'classroomId'
  AND btrim(settings->>'classroomId') <> ''
  AND settings ? 'deliveryReadiness'
  AND jsonb_typeof(settings->'deliveryReadiness') = 'object'
  AND settings ? 'studentVisible'
  AND jsonb_typeof(settings->'studentVisible') = 'boolean'
  AND settings ? 'studentCompletionRate'
  AND settings->>'studentCompletionRate' ~ '^(0([.][0-9]+)?|1([.]0+)?)$'
  AND updated_at >= created_at
  AND (
    deleted_at IS NULL
    OR deleted_at >= created_at
  )
  AND (
    status <> 'draft'
    OR delivery_status IN ('not_ready', 'ready', 'blocked')
  )
  AND (
    delivery_status <> 'delivered'
    OR settings->>'studentVisible' = 'true'
  )
  AND (
    delivery_status <> 'closed'
    OR status = 'closed'
  )
  AND (
    status <> 'closed'
    OR delivery_status = 'closed'
  )
) NOT VALID;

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

ALTER TABLE enterprise_resource_templates
VALIDATE CONSTRAINT enterprise_resource_templates_learning_payload_check;

ALTER TABLE enterprise_resources
VALIDATE CONSTRAINT enterprise_resources_learning_payload_check;

ALTER TABLE enterprise_assignments
VALIDATE CONSTRAINT enterprise_assignments_delivery_lifecycle_check;

ALTER TABLE enterprise_student_submissions
VALIDATE CONSTRAINT enterprise_student_submissions_review_lifecycle_check;

-- migrate:down
ALTER TABLE enterprise_student_submissions
DROP CONSTRAINT IF EXISTS enterprise_student_submissions_review_lifecycle_check;

ALTER TABLE enterprise_assignments
DROP CONSTRAINT IF EXISTS enterprise_assignments_delivery_lifecycle_check;

ALTER TABLE enterprise_resources
DROP CONSTRAINT IF EXISTS enterprise_resources_learning_payload_check;

ALTER TABLE enterprise_resource_templates
DROP CONSTRAINT IF EXISTS enterprise_resource_templates_learning_payload_check;
