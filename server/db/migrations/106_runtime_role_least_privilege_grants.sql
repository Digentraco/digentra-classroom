-- migrate:up

DO $$
DECLARE
  grant_row RECORD;
BEGIN
  IF to_regrole('digentra_app') IS NULL THEN
    RETURN;
  END IF;

  REVOKE SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public FROM digentra_app;
  REVOKE USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public FROM digentra_app;
  REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM digentra_app;

  IF to_regrole('digentra_owner') IS NOT NULL THEN
    ALTER DEFAULT PRIVILEGES FOR ROLE digentra_owner IN SCHEMA public
      REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM digentra_app;
    ALTER DEFAULT PRIVILEGES FOR ROLE digentra_owner IN SCHEMA public
      REVOKE USAGE, SELECT ON SEQUENCES FROM digentra_app;
    ALTER DEFAULT PRIVILEGES FOR ROLE digentra_owner IN SCHEMA public
      REVOKE EXECUTE ON FUNCTIONS FROM digentra_app;
  END IF;

  FOR grant_row IN
    SELECT *
    FROM (
      VALUES
        ('enterprise_access_reviews', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]),
        ('enterprise_ai_budget_ledger', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]),
        ('enterprise_ai_generation_jobs', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]),
        ('enterprise_ai_model_configs', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]),
        ('enterprise_ai_provider_credentials', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]),
        ('enterprise_ai_providers', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]),
        ('enterprise_api_idempotency_keys', ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']::TEXT[]),
        ('enterprise_assignments', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]),
        ('enterprise_audit_log', ARRAY['SELECT', 'INSERT']::TEXT[]),
        ('enterprise_classrooms', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]),
        ('enterprise_idp_directory_webhook_secrets', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]),
        ('enterprise_integrations', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]),
        ('enterprise_invitations', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]),
        ('enterprise_media_assets', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]),
        ('enterprise_operational_records', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]),
        ('enterprise_organization_units', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]),
        ('enterprise_outbox_events', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]),
        ('enterprise_policy_decisions', ARRAY['SELECT', 'INSERT']::TEXT[]),
        ('enterprise_rate_limit_counters', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]),
        ('enterprise_resource_templates', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]),
        ('enterprise_resources', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]),
        ('enterprise_sessions', ARRAY['SELECT', 'INSERT', 'DELETE']::TEXT[]),
        ('enterprise_student_submissions', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]),
        ('enterprise_tenants', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]),
        ('enterprise_user_roles', ARRAY['SELECT', 'INSERT', 'DELETE']::TEXT[]),
        ('enterprise_users', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]),
        ('enterprise_webhook_events', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[])
    ) AS matrix(table_name, privileges)
  LOOP
    IF to_regclass(format('public.%I', grant_row.table_name)) IS NOT NULL THEN
      EXECUTE format(
        'GRANT %s ON TABLE public.%I TO digentra_app',
        array_to_string(grant_row.privileges, ', '),
        grant_row.table_name
      );
    END IF;
  END LOOP;
END
$$;

-- migrate:down

DO $$
BEGIN
  IF to_regrole('digentra_app') IS NULL THEN
    RETURN;
  END IF;

  GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO digentra_app;
  GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO digentra_app;
  GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO digentra_app;

  IF to_regrole('digentra_owner') IS NOT NULL THEN
    ALTER DEFAULT PRIVILEGES FOR ROLE digentra_owner IN SCHEMA public
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO digentra_app;
    ALTER DEFAULT PRIVILEGES FOR ROLE digentra_owner IN SCHEMA public
      GRANT USAGE, SELECT ON SEQUENCES TO digentra_app;
    ALTER DEFAULT PRIVILEGES FOR ROLE digentra_owner IN SCHEMA public
      GRANT EXECUTE ON FUNCTIONS TO digentra_app;
  END IF;
END
$$;
