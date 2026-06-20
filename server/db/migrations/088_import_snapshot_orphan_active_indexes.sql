-- migrate:up
-- migrate:no-transaction

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_student_submissions_tenant_active_idx
ON enterprise_student_submissions (tenant_id, assignment_id, student_user_id)
WHERE deleted_at IS NULL;

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_student_submissions_tenant_active_idx;
