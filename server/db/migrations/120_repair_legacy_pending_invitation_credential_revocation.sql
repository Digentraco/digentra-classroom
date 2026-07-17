-- migrate:up

-- Migration 118 ran while FORCE ROW LEVEL SECURITY was active. On installations
-- where the migrator owns this table but does not bypass RLS, that UPDATE was
-- correctly denied visibility and could leave legacy pending credentials live.
-- Repeat the irreversible cutover with FORCE RLS suspended only inside this
-- transaction, and restore FORCE RLS on both success and failure.
DO $$
BEGIN
  ALTER TABLE enterprise_invitations NO FORCE ROW LEVEL SECURITY;

  UPDATE enterprise_invitations
  SET status = 'revoked',
      revoked_at = COALESCE(revoked_at, statement_timestamp()),
      metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
        'credentialRevocationReason', 'legacy_acceptance_code_entropy_cutover',
        'credentialReissueRequired', true,
        'credentialRevokedAt', statement_timestamp()
      ),
      updated_at = statement_timestamp()
  WHERE status = 'pending';

  ALTER TABLE enterprise_invitations FORCE ROW LEVEL SECURITY;
EXCEPTION
  WHEN OTHERS THEN
    ALTER TABLE enterprise_invitations FORCE ROW LEVEL SECURITY;
    RAISE;
END
$$;

-- migrate:down

DO $$
BEGIN
  RAISE NOTICE '120_repair_legacy_pending_invitation_credential_revocation is intentionally not reversed; revoked low-entropy invitation credentials cannot be made trustworthy again.';
END
$$;
