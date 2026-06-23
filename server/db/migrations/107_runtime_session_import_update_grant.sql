-- migrate:up

DO $$
BEGIN
  IF to_regrole('digentra_app') IS NULL THEN
    RETURN;
  END IF;

  IF to_regclass('public.enterprise_sessions') IS NOT NULL THEN
    GRANT UPDATE ON TABLE public.enterprise_sessions TO digentra_app;
  END IF;
END
$$;

-- migrate:down

DO $$
BEGIN
  IF to_regrole('digentra_app') IS NULL THEN
    RETURN;
  END IF;

  IF to_regclass('public.enterprise_sessions') IS NOT NULL THEN
    REVOKE UPDATE ON TABLE public.enterprise_sessions FROM digentra_app;
  END IF;
END
$$;
