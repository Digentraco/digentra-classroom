-- migrate:up

ALTER TABLE enterprise_idp_directory_webhook_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE enterprise_idp_directory_webhook_secrets FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF to_regrole('digentra_backup') IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM pg_policy p
    WHERE p.polrelid = 'public.enterprise_idp_directory_webhook_secrets'::REGCLASS
      AND p.polname = 'digentra_backup_full_logical_backup_select'
  ) THEN
    CREATE POLICY digentra_backup_full_logical_backup_select
    ON enterprise_idp_directory_webhook_secrets
    FOR SELECT
    TO digentra_backup
    USING (true);
  END IF;

  IF to_regrole('digentra_backup') IS NOT NULL THEN
    GRANT SELECT ON TABLE enterprise_idp_directory_webhook_secrets TO digentra_backup;
  END IF;
END
$$;

-- migrate:down

DO $$
BEGIN
  IF to_regrole('digentra_backup') IS NOT NULL THEN
    REVOKE SELECT ON TABLE enterprise_idp_directory_webhook_secrets FROM digentra_backup;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_policy p
    WHERE p.polrelid = 'public.enterprise_idp_directory_webhook_secrets'::REGCLASS
      AND p.polname = 'digentra_backup_full_logical_backup_select'
  ) THEN
    DROP POLICY digentra_backup_full_logical_backup_select
    ON enterprise_idp_directory_webhook_secrets;
  END IF;
END
$$;
