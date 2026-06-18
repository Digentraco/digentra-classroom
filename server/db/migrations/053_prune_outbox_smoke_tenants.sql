-- migrate:up

DELETE FROM enterprise_tenants
WHERE external_key LIKE 'tenant_outbox_smoke_%'
  AND settings->>'smoke' = 'enterprise-ai-outbox-dispatcher';

-- migrate:down

-- Irreversible hygiene cleanup: synthetic outbox smoke tenants are not restored.
