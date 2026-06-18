-- migrate:up
ALTER TABLE enterprise_operational_records
DROP CONSTRAINT IF EXISTS enterprise_operational_records_payload_sha256_not_null;

ALTER TABLE enterprise_operational_records
ADD CONSTRAINT enterprise_operational_records_payload_sha256_not_null
CHECK (payload_sha256 IS NOT NULL) NOT VALID;

ALTER TABLE enterprise_operational_records
VALIDATE CONSTRAINT enterprise_operational_records_payload_sha256_not_null;

ALTER TABLE enterprise_operational_records
ALTER COLUMN payload_sha256 SET NOT NULL;

-- migrate:down
ALTER TABLE enterprise_operational_records
ALTER COLUMN payload_sha256 DROP NOT NULL;

ALTER TABLE enterprise_operational_records
DROP CONSTRAINT IF EXISTS enterprise_operational_records_payload_sha256_not_null;
