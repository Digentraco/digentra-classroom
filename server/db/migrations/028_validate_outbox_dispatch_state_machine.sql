-- migrate:up
ALTER TABLE enterprise_outbox_events
DROP CONSTRAINT IF EXISTS enterprise_outbox_events_attempts_nonnegative;

ALTER TABLE enterprise_outbox_events
ADD CONSTRAINT enterprise_outbox_events_attempts_nonnegative
CHECK (attempts >= 0) NOT VALID;

ALTER TABLE enterprise_outbox_events
DROP CONSTRAINT IF EXISTS enterprise_outbox_events_state_timestamps_check;

ALTER TABLE enterprise_outbox_events
ADD CONSTRAINT enterprise_outbox_events_state_timestamps_check
CHECK (
  (
    status IN ('sent', 'failed')
    AND processed_at IS NOT NULL
  )
  OR (
    status IN ('pending', 'processing')
    AND processed_at IS NULL
  )
) NOT VALID;

ALTER TABLE enterprise_outbox_events
DROP CONSTRAINT IF EXISTS enterprise_outbox_events_processing_attempted_check;

ALTER TABLE enterprise_outbox_events
ADD CONSTRAINT enterprise_outbox_events_processing_attempted_check
CHECK (status <> 'processing' OR last_attempted_at IS NOT NULL) NOT VALID;

ALTER TABLE enterprise_outbox_events
DROP CONSTRAINT IF EXISTS enterprise_outbox_events_sent_error_clear_check;

ALTER TABLE enterprise_outbox_events
ADD CONSTRAINT enterprise_outbox_events_sent_error_clear_check
CHECK (status <> 'sent' OR last_error IS NULL) NOT VALID;

ALTER TABLE enterprise_outbox_events
VALIDATE CONSTRAINT enterprise_outbox_events_attempts_nonnegative;

ALTER TABLE enterprise_outbox_events
VALIDATE CONSTRAINT enterprise_outbox_events_state_timestamps_check;

ALTER TABLE enterprise_outbox_events
VALIDATE CONSTRAINT enterprise_outbox_events_processing_attempted_check;

ALTER TABLE enterprise_outbox_events
VALIDATE CONSTRAINT enterprise_outbox_events_sent_error_clear_check;

-- migrate:down
ALTER TABLE enterprise_outbox_events
DROP CONSTRAINT IF EXISTS enterprise_outbox_events_sent_error_clear_check;

ALTER TABLE enterprise_outbox_events
DROP CONSTRAINT IF EXISTS enterprise_outbox_events_processing_attempted_check;

ALTER TABLE enterprise_outbox_events
DROP CONSTRAINT IF EXISTS enterprise_outbox_events_state_timestamps_check;

ALTER TABLE enterprise_outbox_events
DROP CONSTRAINT IF EXISTS enterprise_outbox_events_attempts_nonnegative;
