-- migrate:up
-- migrate:no-transaction

CREATE INDEX CONCURRENTLY IF NOT EXISTS enterprise_operational_records_payload_sha256_idx
ON enterprise_operational_records (tenant_id, record_type, payload_sha256)
WHERE deleted_at IS NULL AND payload_sha256 IS NOT NULL;

-- migrate:down
-- migrate:no-transaction

DROP INDEX CONCURRENTLY IF EXISTS enterprise_operational_records_payload_sha256_idx;
