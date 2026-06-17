-- migrate:up

ALTER TABLE enterprise_api_idempotency_keys
ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

ALTER TABLE enterprise_api_idempotency_keys
ALTER COLUMN expires_at SET DEFAULT (now() + interval '30 days');

-- migrate:down

ALTER TABLE enterprise_api_idempotency_keys
ALTER COLUMN expires_at DROP DEFAULT;

ALTER TABLE enterprise_api_idempotency_keys
DROP COLUMN IF EXISTS expires_at;
