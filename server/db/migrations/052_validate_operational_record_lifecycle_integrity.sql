-- migrate:up

ALTER TABLE enterprise_operational_records
DROP CONSTRAINT IF EXISTS enterprise_operational_records_identity_payload_shape_check;

ALTER TABLE enterprise_operational_records
ADD CONSTRAINT enterprise_operational_records_identity_payload_shape_check
CHECK (
  btrim(external_key) <> ''
  AND (title IS NULL OR btrim(title) <> '')
  AND (related_entity_type IS NULL OR btrim(related_entity_type) <> '')
  AND (related_entity_id IS NULL OR btrim(related_entity_id) <> '')
  AND jsonb_typeof(payload) = 'object'
  AND (
    status IS NULL
    OR status ~ '^[a-z][a-z0-9_]{0,63}$'
  )
  AND (
    severity IS NULL
    OR severity ~ '^[a-z][a-z0-9_]{0,63}$'
  )
) NOT VALID;

ALTER TABLE enterprise_operational_records
DROP CONSTRAINT IF EXISTS enterprise_operational_records_lifecycle_timestamp_check;

ALTER TABLE enterprise_operational_records
ADD CONSTRAINT enterprise_operational_records_lifecycle_timestamp_check
CHECK (
  order_index >= 0
  AND updated_at >= created_at
  AND (deleted_at IS NULL OR deleted_at >= created_at)
  AND (
    started_at IS NULL
    OR completed_at IS NULL
    OR completed_at >= started_at
  )
  AND (
    occurred_at IS NULL
    OR completed_at IS NULL
    OR completed_at >= occurred_at
  )
) NOT VALID;

ALTER TABLE enterprise_operational_records
VALIDATE CONSTRAINT enterprise_operational_records_identity_payload_shape_check;

ALTER TABLE enterprise_operational_records
VALIDATE CONSTRAINT enterprise_operational_records_lifecycle_timestamp_check;

-- migrate:down

ALTER TABLE enterprise_operational_records
DROP CONSTRAINT IF EXISTS enterprise_operational_records_lifecycle_timestamp_check;

ALTER TABLE enterprise_operational_records
DROP CONSTRAINT IF EXISTS enterprise_operational_records_identity_payload_shape_check;
