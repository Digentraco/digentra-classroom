-- migrate:up

DO $$
DECLARE
  object_row RECORD;
BEGIN
  IF to_regrole('digentra_backup') IS NULL THEN
    RETURN;
  END IF;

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

    EXECUTE format('GRANT SELECT ON TABLE public.%I TO digentra_backup', object_row.relname);
  END LOOP;
END
$$;

-- migrate:down

DO $$
BEGIN
  RAISE NOTICE '115_backup_role_rls_policy_reconciliation is intentionally not reversed; backup role RLS coverage is cumulative production safety posture.';
END
$$;
