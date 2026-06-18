-- Enterprise PostgreSQL role bootstrap for Digentra Classroom.
--
-- Run this as a database administrator before the first production migration and
-- after schema changes when grants need to be reconciled. The application must
-- connect with digentra_app through DATABASE_URL. Migrations connect with
-- digentra_migrator through DATABASE_MIGRATION_URL and SET ROLE digentra_owner.
-- Logical backups connect with digentra_backup through DATABASE_BACKUP_URL.
-- Restore drills connect with digentra_restore through DATABASE_RESTORE_URL
-- against a maintenance database and create/drop disposable restore databases.

BEGIN;

REVOKE ALL ON DATABASE digentra_classroom FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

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
      CREATEDB
      NOCREATEROLE
      NOINHERIT
      NOBYPASSRLS;
  END IF;
END
$$;

ALTER ROLE digentra_owner
  NOLOGIN
  NOSUPERUSER
  NOCREATEDB
  NOCREATEROLE
  NOINHERIT
  NOBYPASSRLS;

ALTER ROLE digentra_migrator
  LOGIN
  NOSUPERUSER
  NOCREATEDB
  NOCREATEROLE
  NOINHERIT
  NOBYPASSRLS;

ALTER ROLE digentra_app
  LOGIN
  NOSUPERUSER
  NOCREATEDB
  NOCREATEROLE
  NOINHERIT
  NOBYPASSRLS;

ALTER ROLE digentra_backup
  LOGIN
  NOSUPERUSER
  NOCREATEDB
  NOCREATEROLE
  NOINHERIT
  NOBYPASSRLS;

ALTER ROLE digentra_restore
  LOGIN
  NOSUPERUSER
  CREATEDB
  NOCREATEROLE
  NOINHERIT
  NOBYPASSRLS;

GRANT CONNECT ON DATABASE digentra_classroom TO digentra_app, digentra_migrator, digentra_backup, digentra_restore;
GRANT CREATE ON DATABASE digentra_classroom TO digentra_owner;
GRANT USAGE ON SCHEMA public TO digentra_app, digentra_migrator, digentra_backup;
GRANT CREATE ON SCHEMA public TO digentra_owner;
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

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO digentra_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO digentra_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO digentra_app;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO digentra_backup;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO digentra_backup;

ALTER DEFAULT PRIVILEGES FOR ROLE digentra_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO digentra_app;
ALTER DEFAULT PRIVILEGES FOR ROLE digentra_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO digentra_app;
ALTER DEFAULT PRIVILEGES FOR ROLE digentra_owner IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO digentra_app;
ALTER DEFAULT PRIVILEGES FOR ROLE digentra_owner IN SCHEMA public
  GRANT SELECT ON TABLES TO digentra_backup;
ALTER DEFAULT PRIVILEGES FOR ROLE digentra_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO digentra_backup;

COMMIT;
