-- migrate:up
-- migrate:no-transaction

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_invitations_invited_by_fk_idx
ON enterprise_invitations (tenant_id, invited_by_user_id)
WHERE invited_by_user_id IS NOT NULL;

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_invitations_invited_by_fk_idx;
