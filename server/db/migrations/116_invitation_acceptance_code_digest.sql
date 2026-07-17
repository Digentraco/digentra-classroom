-- migrate:up

DO $$
BEGIN
  ALTER TABLE enterprise_invitations NO FORCE ROW LEVEL SECURITY;

  UPDATE enterprise_invitations
  SET token_preview = CASE
    WHEN lower(btrim(token_preview)) ~ '^sha256:[0-9a-f]{64}$'
      THEN lower(btrim(token_preview))
    ELSE 'sha256:' || encode(digest(upper(btrim(token_preview)), 'sha256'), 'hex')
  END
  WHERE token_preview !~ '^sha256:[0-9a-f]{64}$';

  ALTER TABLE enterprise_invitations FORCE ROW LEVEL SECURITY;
EXCEPTION
  WHEN OTHERS THEN
    ALTER TABLE enterprise_invitations FORCE ROW LEVEL SECURITY;
    RAISE;
END
$$;

ALTER TABLE enterprise_invitations
ADD CONSTRAINT enterprise_invitations_token_preview_digest_check
CHECK (token_preview ~ '^sha256:[0-9a-f]{64}$') NOT VALID;

ALTER TABLE enterprise_invitations
VALIDATE CONSTRAINT enterprise_invitations_token_preview_digest_check;

-- migrate:down

DO $$
BEGIN
  RAISE NOTICE '116_invitation_acceptance_code_digest is intentionally not reversed; plaintext invitation acceptance codes cannot be restored from digests.';
END
$$;
