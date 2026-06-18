-- migrate:up

ALTER TABLE enterprise_tenants NO FORCE ROW LEVEL SECURITY;

DELETE FROM enterprise_tenants
WHERE external_key LIKE 'tenant_outbox_smoke_%'
  AND settings->>'smoke' = 'enterprise-ai-outbox-dispatcher';

ALTER TABLE enterprise_tenants FORCE ROW LEVEL SECURITY;

-- migrate:down

-- Irreversible FORCE RLS hygiene cleanup: synthetic outbox smoke tenants are not restored.
