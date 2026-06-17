-- migrate:up
-- migrate:no-transaction

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_operational_records_compliance_payload_gin
ON enterprise_operational_records
USING GIN (payload jsonb_path_ops)
WHERE record_type = 'compliance_policy' AND deleted_at IS NULL;

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_operational_records_compliance_payload_gin;
