-- migrate:up
-- migrate:no-transaction

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_submissions_student_fk_idx
ON enterprise_student_submissions (tenant_id, student_user_id)
WHERE student_user_id IS NOT NULL;

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_submissions_student_fk_idx;
