-- migrate:up
-- migrate:no-transaction

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_access_reviews_reviewer_fk_idx
ON enterprise_access_reviews (tenant_id, reviewer_user_id)
WHERE reviewer_user_id IS NOT NULL;

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_access_reviews_reviewer_fk_idx;
