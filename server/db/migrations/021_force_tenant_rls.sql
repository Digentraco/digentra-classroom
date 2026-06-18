-- migrate:up

ALTER TABLE enterprise_access_reviews FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_ai_budget_ledger FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_ai_generation_jobs FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_ai_model_configs FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_ai_provider_credentials FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_api_idempotency_keys FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_assignments FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_audit_log FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_classrooms FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_integrations FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_invitations FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_media_assets FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_operational_records FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_organization_units FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_outbox_events FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_policy_decisions FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_resource_templates FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_resources FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_student_submissions FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_tenants FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_user_roles FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_users FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_webhook_events FORCE ROW LEVEL SECURITY;

-- migrate:down

ALTER TABLE enterprise_webhook_events NO FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_users NO FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_user_roles NO FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_tenants NO FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_student_submissions NO FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_sessions NO FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_resources NO FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_resource_templates NO FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_policy_decisions NO FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_outbox_events NO FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_organization_units NO FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_operational_records NO FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_media_assets NO FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_invitations NO FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_integrations NO FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_classrooms NO FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_audit_log NO FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_assignments NO FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_api_idempotency_keys NO FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_ai_provider_credentials NO FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_ai_model_configs NO FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_ai_generation_jobs NO FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_ai_budget_ledger NO FORCE ROW LEVEL SECURITY;
ALTER TABLE enterprise_access_reviews NO FORCE ROW LEVEL SECURITY;
