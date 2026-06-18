-- migrate:up
ALTER TABLE enterprise_user_roles
DROP CONSTRAINT IF EXISTS enterprise_user_roles_grant_actor_check;

ALTER TABLE enterprise_user_roles
ADD CONSTRAINT enterprise_user_roles_grant_actor_check
CHECK (
  granted_by_user_id IS NULL
  OR granted_by_user_id <> user_id
) NOT VALID;

ALTER TABLE enterprise_invitations
DROP CONSTRAINT IF EXISTS enterprise_invitations_identity_payload_check;

ALTER TABLE enterprise_invitations
ADD CONSTRAINT enterprise_invitations_identity_payload_check
CHECK (
  btrim(email::TEXT) <> ''
  AND btrim(token_preview) <> ''
  AND jsonb_typeof(metadata) = 'object'
  AND CASE
    WHEN jsonb_typeof(roles) = 'array' THEN
      jsonb_array_length(roles) BETWEEN 1 AND 4
      AND roles <@ '["school_admin", "curriculum_lead", "teacher", "reviewer"]'::JSONB
    ELSE FALSE
  END
) NOT VALID;

ALTER TABLE enterprise_invitations
DROP CONSTRAINT IF EXISTS enterprise_invitations_status_timestamp_check;

ALTER TABLE enterprise_invitations
ADD CONSTRAINT enterprise_invitations_status_timestamp_check
CHECK (
  expires_at > created_at
  AND (
    accepted_at IS NULL
    OR (
      accepted_at >= created_at
      AND accepted_at <= expires_at
    )
  )
  AND (
    revoked_at IS NULL
    OR revoked_at >= created_at
  )
  AND (
    (
      status = 'accepted'
      AND accepted_at IS NOT NULL
      AND accepted_by_user_id IS NOT NULL
      AND revoked_at IS NULL
    )
    OR (
      status = 'revoked'
      AND accepted_at IS NULL
      AND accepted_by_user_id IS NULL
      AND revoked_at IS NOT NULL
    )
    OR (
      status IN ('pending', 'expired')
      AND accepted_at IS NULL
      AND accepted_by_user_id IS NULL
      AND revoked_at IS NULL
    )
  )
) NOT VALID;

ALTER TABLE enterprise_access_reviews
DROP CONSTRAINT IF EXISTS enterprise_access_reviews_review_evidence_check;

ALTER TABLE enterprise_access_reviews
ADD CONSTRAINT enterprise_access_reviews_review_evidence_check
CHECK (
  btrim(reviewer_name) <> ''
  AND period_start <= period_end
  AND CASE
    WHEN jsonb_typeof(reviewer_roles) = 'array' THEN
      jsonb_array_length(reviewer_roles) > 0
      AND reviewer_roles <@ '["owner", "school_admin", "curriculum_lead", "teacher", "student", "reviewer"]'::JSONB
    ELSE FALSE
  END
  AND CASE
    WHEN jsonb_typeof(findings) = 'array' THEN
      (
        resolved_finding_count IS NULL
        OR resolved_finding_count <= jsonb_array_length(findings)
      )
    ELSE FALSE
  END
  AND (
    (
      status = 'completed'
      AND completed_at IS NOT NULL
      AND completed_at >= created_at
      AND completion_note IS NOT NULL
      AND btrim(completion_note) <> ''
      AND resolved_finding_count IS NOT NULL
    )
    OR (
      status = 'open'
      AND completed_at IS NULL
      AND completion_note IS NULL
      AND resolved_finding_count IS NULL
    )
  )
) NOT VALID;

ALTER TABLE enterprise_user_roles
VALIDATE CONSTRAINT enterprise_user_roles_grant_actor_check;

ALTER TABLE enterprise_invitations
VALIDATE CONSTRAINT enterprise_invitations_identity_payload_check;

ALTER TABLE enterprise_invitations
VALIDATE CONSTRAINT enterprise_invitations_status_timestamp_check;

ALTER TABLE enterprise_access_reviews
VALIDATE CONSTRAINT enterprise_access_reviews_review_evidence_check;

-- migrate:down
ALTER TABLE enterprise_access_reviews
DROP CONSTRAINT IF EXISTS enterprise_access_reviews_review_evidence_check;

ALTER TABLE enterprise_invitations
DROP CONSTRAINT IF EXISTS enterprise_invitations_status_timestamp_check;

ALTER TABLE enterprise_invitations
DROP CONSTRAINT IF EXISTS enterprise_invitations_identity_payload_check;

ALTER TABLE enterprise_user_roles
DROP CONSTRAINT IF EXISTS enterprise_user_roles_grant_actor_check;
