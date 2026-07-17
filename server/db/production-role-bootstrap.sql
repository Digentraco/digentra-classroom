-- Enterprise PostgreSQL role bootstrap for Digentra Classroom.
--
-- Run this as a database administrator before the first production migration and
-- after schema changes when grants need to be reconciled. The application must
-- connect with digentra_app through DATABASE_URL. Migrations connect with
-- digentra_migrator through DATABASE_MIGRATION_URL and SET ROLE digentra_owner.
-- Logical backups connect with digentra_backup through DATABASE_BACKUP_URL.
-- Restore drills use DATABASE_RESTORE_ADMIN_URL for controlled create/drop of
-- disposable restore databases, then connect with digentra_restore through
-- DATABASE_RESTORE_URL to restore into only that disposable database.
-- Production grant drills connect with digentra_role_drill. It is not an
-- application role; it exists only for rollback-only verification of disposable
-- production-style roles, schemas, grants, and RLS policy drift.

BEGIN;

REVOKE ALL ON DATABASE digentra_classroom FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE USAGE ON SCHEMA public FROM PUBLIC;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'digentra_owner') THEN
    CREATE ROLE digentra_owner
      NOLOGIN
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOINHERIT
      NOBYPASSRLS;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'digentra_migrator') THEN
    CREATE ROLE digentra_migrator
      LOGIN
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOINHERIT
      NOBYPASSRLS;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'digentra_app') THEN
    CREATE ROLE digentra_app
      LOGIN
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOINHERIT
      NOBYPASSRLS;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'digentra_backup') THEN
    CREATE ROLE digentra_backup
      LOGIN
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOINHERIT
      NOBYPASSRLS;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'digentra_restore') THEN
    CREATE ROLE digentra_restore
      LOGIN
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOINHERIT
      NOBYPASSRLS;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'digentra_role_drill') THEN
    CREATE ROLE digentra_role_drill
      LOGIN
      NOSUPERUSER
      NOCREATEDB
      CREATEROLE
      NOINHERIT
      NOBYPASSRLS;
  END IF;
END
$$;

-- Managed PostgreSQL providers such as DigitalOcean do not allow non-superuser
-- admin roles to issue ALTER ROLE ... NOSUPERUSER, even when the target role is
-- already not a superuser. The live grant drift checks still verify rolsuper=false.
ALTER ROLE digentra_owner
  NOLOGIN
  NOCREATEDB
  NOCREATEROLE
  NOINHERIT
  NOBYPASSRLS;

ALTER ROLE digentra_migrator
  LOGIN
  NOCREATEDB
  NOCREATEROLE
  NOINHERIT
  NOBYPASSRLS;

ALTER ROLE digentra_app
  LOGIN
  NOCREATEDB
  NOCREATEROLE
  NOINHERIT
  NOBYPASSRLS;

ALTER ROLE digentra_backup
  LOGIN
  NOCREATEDB
  NOCREATEROLE
  NOINHERIT
  NOBYPASSRLS;

ALTER ROLE digentra_restore
  LOGIN
  NOCREATEDB
  NOCREATEROLE
  NOINHERIT
  NOBYPASSRLS;

REVOKE ALL ON DATABASE digentra_classroom FROM digentra_restore;
REVOKE ALL ON SCHEMA public FROM digentra_restore;
REVOKE SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public FROM digentra_restore;
REVOKE USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public FROM digentra_restore;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM digentra_restore;

ALTER DEFAULT PRIVILEGES FOR ROLE digentra_owner IN SCHEMA public
  REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM digentra_restore;
ALTER DEFAULT PRIVILEGES FOR ROLE digentra_owner IN SCHEMA public
  REVOKE USAGE, SELECT ON SEQUENCES FROM digentra_restore;
ALTER DEFAULT PRIVILEGES FOR ROLE digentra_owner IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM digentra_restore;

GRANT CONNECT ON DATABASE digentra_classroom TO digentra_app, digentra_migrator, digentra_backup;
GRANT CREATE ON DATABASE digentra_classroom TO digentra_owner;
GRANT CONNECT, CREATE ON DATABASE digentra_classroom TO digentra_role_drill WITH GRANT OPTION;
GRANT USAGE ON SCHEMA public TO digentra_app, digentra_migrator, digentra_backup;
GRANT USAGE, CREATE ON SCHEMA public TO digentra_owner;
GRANT digentra_owner TO digentra_migrator;

DO $$
DECLARE
  object_row RECORD;
BEGIN
  FOR object_row IN
    SELECT c.relkind, c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
      AND (c.relname LIKE 'enterprise_%' OR c.relname LIKE 'digentra_%')
    ORDER BY c.relname
  LOOP
    IF object_row.relkind IN ('r', 'p', 'f') THEN
      EXECUTE format('ALTER TABLE public.%I OWNER TO digentra_owner', object_row.relname);
    ELSIF object_row.relkind = 'S' THEN
      EXECUTE format('ALTER SEQUENCE public.%I OWNER TO digentra_owner', object_row.relname);
    ELSIF object_row.relkind = 'v' THEN
      EXECUTE format('ALTER VIEW public.%I OWNER TO digentra_owner', object_row.relname);
    ELSIF object_row.relkind = 'm' THEN
      EXECUTE format('ALTER MATERIALIZED VIEW public.%I OWNER TO digentra_owner', object_row.relname);
    END IF;
  END LOOP;

  FOR object_row IN
    SELECT c.oid, c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND c.relrowsecurity
      AND (c.relname LIKE 'enterprise_%' OR c.relname LIKE 'digentra_%')
    ORDER BY c.relname
  LOOP
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', object_row.relname);

    IF NOT EXISTS (
      SELECT 1
      FROM pg_policy p
      WHERE p.polrelid = object_row.oid
        AND p.polname = 'digentra_backup_full_logical_backup_select'
    ) THEN
      EXECUTE format(
        'CREATE POLICY digentra_backup_full_logical_backup_select ON public.%I FOR SELECT TO digentra_backup USING (true)',
        object_row.relname
      );
    END IF;
  END LOOP;

  FOR object_row IN
    SELECT p.oid::REGPROCEDURE AS signature
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname LIKE 'digentra_%'
    ORDER BY p.proname
  LOOP
    EXECUTE format('ALTER FUNCTION %s OWNER TO digentra_owner', object_row.signature);
  END LOOP;
END
$$;

SET LOCAL ROLE digentra_owner;

DO $$
DECLARE
  grant_row RECORD;
BEGIN
  REVOKE SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public FROM digentra_app;
  REVOKE USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public FROM digentra_app;
  REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM digentra_app;

  ALTER DEFAULT PRIVILEGES FOR ROLE digentra_owner IN SCHEMA public
    REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM digentra_app;
  ALTER DEFAULT PRIVILEGES FOR ROLE digentra_owner IN SCHEMA public
    REVOKE USAGE, SELECT ON SEQUENCES FROM digentra_app;
  ALTER DEFAULT PRIVILEGES FOR ROLE digentra_owner IN SCHEMA public
    REVOKE EXECUTE ON FUNCTIONS FROM digentra_app;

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
        ('enterprise_policy_decisions', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]),
        ('enterprise_rate_limit_counters', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]),
        ('enterprise_resource_templates', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]),
        ('enterprise_resources', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]),
        ('enterprise_schema_migrations', ARRAY['SELECT']::TEXT[]),
        ('enterprise_sessions', ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']::TEXT[]),
        ('enterprise_student_submissions', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]),
        ('enterprise_tenants', ARRAY['SELECT', 'INSERT', 'UPDATE']::TEXT[]),
        ('enterprise_user_roles', ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']::TEXT[]),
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

GRANT SELECT ON ALL TABLES IN SCHEMA public TO digentra_backup;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO digentra_backup;

ALTER DEFAULT PRIVILEGES FOR ROLE digentra_owner IN SCHEMA public
  GRANT SELECT ON TABLES TO digentra_backup;
ALTER DEFAULT PRIVILEGES FOR ROLE digentra_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO digentra_backup;

RESET ROLE;

COMMIT;
