-- migrate:up

ALTER TABLE enterprise_outbox_events
  ADD COLUMN IF NOT EXISTS last_attempted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_error TEXT;

-- migrate:down

ALTER TABLE enterprise_outbox_events
  DROP COLUMN IF EXISTS last_error,
  DROP COLUMN IF EXISTS last_attempted_at;
