-- migrate:up

-- PostgreSQL requires UPDATE privilege for SELECT ... FOR UPDATE. The runtime
-- already owns INSERT and DELETE for tenant-scoped role replacement, so this
-- narrowly enables the row lock used to serialize authorization with role
-- mutation without granting access to any additional table.
DO $$
BEGIN
  IF to_regrole('digentra_app') IS NULL
    OR to_regclass('public.enterprise_user_roles') IS NULL THEN
    RETURN;
  END IF;

  GRANT UPDATE ON TABLE public.enterprise_user_roles TO digentra_app;
END
$$;

-- migrate:down

-- The rollback remains fail-closed: revoking this grant would make the
-- authorization row lock unavailable while role INSERT/DELETE remained live.
DO $$
BEGIN
  IF to_regrole('digentra_app') IS NULL
    OR to_regclass('public.enterprise_user_roles') IS NULL THEN
    RETURN;
  END IF;

  GRANT UPDATE ON TABLE public.enterprise_user_roles TO digentra_app;
END
$$;
