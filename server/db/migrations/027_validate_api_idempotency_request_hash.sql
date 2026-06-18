-- migrate:up
ALTER TABLE enterprise_api_idempotency_keys
DROP CONSTRAINT IF EXISTS enterprise_api_idempotency_keys_request_hash_check;

ALTER TABLE enterprise_api_idempotency_keys
ADD CONSTRAINT enterprise_api_idempotency_keys_request_hash_check
CHECK (request_hash ~ '^[a-f0-9]{64}$') NOT VALID;

ALTER TABLE enterprise_api_idempotency_keys
VALIDATE CONSTRAINT enterprise_api_idempotency_keys_request_hash_check;

-- migrate:down
ALTER TABLE enterprise_api_idempotency_keys
DROP CONSTRAINT IF EXISTS enterprise_api_idempotency_keys_request_hash_check;
