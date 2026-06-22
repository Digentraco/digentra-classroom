-- migrate:up
ALTER TABLE enterprise_webhook_events
DROP CONSTRAINT IF EXISTS enterprise_webhook_events_secret_boundary_check;

ALTER TABLE enterprise_webhook_events
ADD CONSTRAINT enterprise_webhook_events_secret_boundary_check
CHECK (
  NOT digentra_jsonb_has_sensitive_key(headers)
  AND NOT digentra_jsonb_has_sensitive_key(payload)
) NOT VALID;

ALTER TABLE enterprise_webhook_events
VALIDATE CONSTRAINT enterprise_webhook_events_secret_boundary_check;

-- migrate:down
ALTER TABLE enterprise_webhook_events
DROP CONSTRAINT IF EXISTS enterprise_webhook_events_secret_boundary_check;
