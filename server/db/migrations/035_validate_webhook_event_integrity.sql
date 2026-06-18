-- migrate:up
ALTER TABLE enterprise_webhook_events
DROP CONSTRAINT IF EXISTS enterprise_webhook_events_identity_present_check;

ALTER TABLE enterprise_webhook_events
ADD CONSTRAINT enterprise_webhook_events_identity_present_check
CHECK (
  tenant_id IS NOT NULL
  AND btrim(provider_key) <> ''
  AND btrim(event_type) <> ''
  AND (
    external_event_id IS NULL
    OR btrim(external_event_id) <> ''
  )
) NOT VALID;

ALTER TABLE enterprise_webhook_events
DROP CONSTRAINT IF EXISTS enterprise_webhook_events_json_shape_check;

ALTER TABLE enterprise_webhook_events
ADD CONSTRAINT enterprise_webhook_events_json_shape_check
CHECK (
  jsonb_typeof(headers) = 'object'
  AND jsonb_typeof(payload) = 'object'
) NOT VALID;

ALTER TABLE enterprise_webhook_events
DROP CONSTRAINT IF EXISTS enterprise_webhook_events_status_timestamp_check;

ALTER TABLE enterprise_webhook_events
ADD CONSTRAINT enterprise_webhook_events_status_timestamp_check
CHECK (
  (
    status = 'received'
    AND processed_at IS NULL
  )
  OR (
    status IN ('processed', 'failed', 'ignored')
    AND processed_at IS NOT NULL
  )
) NOT VALID;

ALTER TABLE enterprise_webhook_events
DROP CONSTRAINT IF EXISTS enterprise_webhook_events_processed_order_check;

ALTER TABLE enterprise_webhook_events
ADD CONSTRAINT enterprise_webhook_events_processed_order_check
CHECK (
  processed_at IS NULL
  OR processed_at >= received_at
) NOT VALID;

ALTER TABLE enterprise_webhook_events
DROP CONSTRAINT IF EXISTS enterprise_webhook_events_failed_error_check;

ALTER TABLE enterprise_webhook_events
ADD CONSTRAINT enterprise_webhook_events_failed_error_check
CHECK (
  status <> 'failed'
  OR (
    error_message IS NOT NULL
    AND btrim(error_message) <> ''
  )
) NOT VALID;

ALTER TABLE enterprise_webhook_events
VALIDATE CONSTRAINT enterprise_webhook_events_identity_present_check;

ALTER TABLE enterprise_webhook_events
VALIDATE CONSTRAINT enterprise_webhook_events_json_shape_check;

ALTER TABLE enterprise_webhook_events
VALIDATE CONSTRAINT enterprise_webhook_events_status_timestamp_check;

ALTER TABLE enterprise_webhook_events
VALIDATE CONSTRAINT enterprise_webhook_events_processed_order_check;

ALTER TABLE enterprise_webhook_events
VALIDATE CONSTRAINT enterprise_webhook_events_failed_error_check;

-- migrate:down
ALTER TABLE enterprise_webhook_events
DROP CONSTRAINT IF EXISTS enterprise_webhook_events_failed_error_check;

ALTER TABLE enterprise_webhook_events
DROP CONSTRAINT IF EXISTS enterprise_webhook_events_processed_order_check;

ALTER TABLE enterprise_webhook_events
DROP CONSTRAINT IF EXISTS enterprise_webhook_events_status_timestamp_check;

ALTER TABLE enterprise_webhook_events
DROP CONSTRAINT IF EXISTS enterprise_webhook_events_json_shape_check;

ALTER TABLE enterprise_webhook_events
DROP CONSTRAINT IF EXISTS enterprise_webhook_events_identity_present_check;
