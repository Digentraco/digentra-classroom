-- migrate:up
-- migrate:no-transaction

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_submissions_reviewer_fk_idx
ON enterprise_student_submissions (tenant_id, reviewed_by_user_id)
WHERE reviewed_by_user_id IS NOT NULL;

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_submissions_reviewer_fk_idx;
