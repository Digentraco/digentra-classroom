-- migrate:up

DO $$
BEGIN
  IF to_regrole('digentra_app') IS NULL THEN
    RETURN;
  END IF;

  IF to_regclass('public.enterprise_schema_migrations') IS NOT NULL THEN
    GRANT SELECT ON TABLE public.enterprise_schema_migrations TO digentra_app;
  END IF;
END
$$;

-- migrate:down

DO $$
BEGIN
  IF to_regrole('digentra_app') IS NULL THEN
    RETURN;
  END IF;

  IF to_regclass('public.enterprise_schema_migrations') IS NOT NULL THEN
    REVOKE SELECT ON TABLE public.enterprise_schema_migrations FROM digentra_app;
  END IF;
END
$$;
