-- migrate:up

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

-- migrate:down

DO $$
BEGIN
  RAISE NOTICE '118_revoke_legacy_pending_invitation_credentials is intentionally not reversed; revoked low-entropy invitation credentials cannot be made trustworthy again.';
END
$$;
