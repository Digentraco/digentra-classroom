-- migrate:up
ALTER TABLE enterprise_operational_records
ADD COLUMN IF NOT EXISTS payload_sha256 TEXT;

ALTER TABLE enterprise_operational_records
ADD COLUMN IF NOT EXISTS payload_integrity_version TEXT NOT NULL DEFAULT 'canonical-json-sha256-v1';

ALTER TABLE enterprise_operational_records
DROP CONSTRAINT IF EXISTS enterprise_operational_records_payload_sha256_check;

ALTER TABLE enterprise_operational_records
ADD CONSTRAINT enterprise_operational_records_payload_sha256_check
CHECK (payload_sha256 IS NULL OR payload_sha256 ~ '^[a-f0-9]{64}$') NOT VALID;

ALTER TABLE enterprise_operational_records
DROP CONSTRAINT IF EXISTS enterprise_operational_records_payload_integrity_version_check;

ALTER TABLE enterprise_operational_records
ADD CONSTRAINT enterprise_operational_records_payload_integrity_version_check
CHECK (payload_integrity_version = 'canonical-json-sha256-v1') NOT VALID;

-- migrate:down

ALTER TABLE enterprise_operational_records
DROP CONSTRAINT IF EXISTS enterprise_operational_records_payload_integrity_version_check;

ALTER TABLE enterprise_operational_records
DROP CONSTRAINT IF EXISTS enterprise_operational_records_payload_sha256_check;

ALTER TABLE enterprise_operational_records
DROP COLUMN IF EXISTS payload_integrity_version;

ALTER TABLE enterprise_operational_records
DROP COLUMN IF EXISTS payload_sha256;
