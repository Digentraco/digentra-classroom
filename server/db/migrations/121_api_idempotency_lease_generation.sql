-- migrate:up

ALTER TABLE enterprise_api_idempotency_keys
ADD COLUMN lease_generation BIGINT NOT NULL DEFAULT 1;

ALTER TABLE enterprise_api_idempotency_keys
ADD CONSTRAINT enterprise_api_idempotency_keys_lease_generation_check
CHECK (lease_generation > 0) NOT VALID;

ALTER TABLE enterprise_api_idempotency_keys
VALIDATE CONSTRAINT enterprise_api_idempotency_keys_lease_generation_check;

-- migrate:down

ALTER TABLE enterprise_api_idempotency_keys
DROP CONSTRAINT IF EXISTS enterprise_api_idempotency_keys_lease_generation_check;

ALTER TABLE enterprise_api_idempotency_keys
DROP COLUMN IF EXISTS lease_generation;
