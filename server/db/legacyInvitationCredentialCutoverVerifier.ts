import { randomUUID } from "crypto";
import type { PoolClient } from "pg";

export interface LegacyInvitationCredentialCutoverTenantEvidence {
  credentialReissueRequired: boolean | null;
  credentialRevocationReason: string | null;
  status: string | null;
  tenantLabel: "tenant_a" | "tenant_b";
  visibleFixtureCount: number;
}

export interface LegacyInvitationCredentialCutoverEvidence {
  forceRowLevelSecurity: boolean;
  migrationExecuted: boolean;
  tenants: LegacyInvitationCredentialCutoverTenantEvidence[];
}

export interface LegacyInvitationCredentialCutoverEvaluation {
  failures: string[];
  valid: boolean;
}

export function evaluateLegacyInvitationCredentialCutoverEvidence(
  evidence: LegacyInvitationCredentialCutoverEvidence
): LegacyInvitationCredentialCutoverEvaluation {
  const failures: string[] = [];

  if (!evidence.migrationExecuted) {
    failures.push("migration_not_executed");
  }

  if (!evidence.forceRowLevelSecurity) {
    failures.push("force_rls_not_restored");
  }

  if (
    evidence.tenants.length !== 2 ||
    new Set(evidence.tenants.map((tenant) => tenant.tenantLabel)).size !== 2
  ) {
    failures.push("two_tenant_evidence_missing");
  }

  if (evidence.tenants.some((tenant) => tenant.visibleFixtureCount !== 1)) {
    failures.push("tenant_visibility_not_isolated");
  }

  if (evidence.tenants.some((tenant) => tenant.status !== "revoked")) {
    failures.push("legacy_credential_still_pending");
  }

  if (evidence.tenants.some((tenant) => tenant.credentialReissueRequired !== true)) {
    failures.push("credential_reissue_not_required");
  }

  if (
    evidence.tenants.some(
      (tenant) =>
        tenant.credentialRevocationReason !== "legacy_acceptance_code_entropy_cutover"
    )
  ) {
    failures.push("credential_revocation_reason_missing");
  }

  return {
    failures,
    valid: failures.length === 0
  };
}

interface CredentialCutoverRow {
  credential_reissue_required: boolean | null;
  credential_revocation_reason: string | null;
  status: string;
}

export async function verifyLegacyInvitationCredentialCutover(input: {
  client: PoolClient;
  migrationUpSql: string;
}): Promise<LegacyInvitationCredentialCutoverEvidence> {
  const suffix = randomUUID().replace(/-/g, "");
  const fixtureIds = [randomUUID(), randomUUID()] as const;
  const tenants = [
    {
      invitationId: fixtureIds[0],
      label: "tenant_a" as const,
      tenantId: randomUUID(),
      tokenPreview: `sha256:${"a".repeat(64)}`
    },
    {
      invitationId: fixtureIds[1],
      label: "tenant_b" as const,
      tenantId: randomUUID(),
      tokenPreview: `sha256:${"b".repeat(64)}`
    }
  ];

  for (const tenant of tenants) {
    await input.client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.tenantId]);
    await input.client.query(
      `
        INSERT INTO enterprise_tenants (
          id, external_key, name, status, plan, billing_status, settings
        )
        VALUES ($1, $2, $3, 'active', 'enterprise', 'active', '{}'::JSONB)
      `,
      [
        tenant.tenantId,
        `tenant_invitation_cutover_${tenant.label}_${suffix}`,
        `Invitation Cutover ${tenant.label}`
      ]
    );
    await input.client.query(
      `
        INSERT INTO enterprise_invitations (
          id, tenant_id, external_key, email, roles, status, token_preview,
          expires_at, metadata, created_at, updated_at
        )
        VALUES (
          $1, $2, $3, $4, '["teacher"]'::JSONB, 'pending', $5,
          '2030-01-02T00:00:00.000Z'::TIMESTAMPTZ, '{}'::JSONB,
          '2030-01-01T00:00:00.000Z'::TIMESTAMPTZ,
          '2030-01-01T00:00:00.000Z'::TIMESTAMPTZ
        )
      `,
      [
        tenant.invitationId,
        tenant.tenantId,
        `invitation_cutover_${tenant.label}_${suffix}`,
        `invitation-cutover-${tenant.label}-${suffix}@example.edu`,
        tenant.tokenPreview
      ]
    );
  }

  await input.client.query(input.migrationUpSql);

  const tenantEvidence: LegacyInvitationCredentialCutoverTenantEvidence[] = [];

  for (const tenant of tenants) {
    await input.client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.tenantId]);
    const [credentialResult, visibleResult] = await Promise.all([
      input.client.query<CredentialCutoverRow>(
        `
          SELECT
            status,
            (metadata->>'credentialReissueRequired')::BOOLEAN
              AS credential_reissue_required,
            metadata->>'credentialRevocationReason' AS credential_revocation_reason
          FROM enterprise_invitations
          WHERE id = $1
        `,
        [tenant.invitationId]
      ),
      input.client.query<{ visible_fixture_count: string }>(
        `
          SELECT COUNT(*)::TEXT AS visible_fixture_count
          FROM enterprise_invitations
          WHERE id = ANY($1::UUID[])
        `,
        [[...fixtureIds]]
      )
    ]);
    const credential = credentialResult.rows[0];

    tenantEvidence.push({
      credentialReissueRequired: credential?.credential_reissue_required ?? null,
      credentialRevocationReason: credential?.credential_revocation_reason ?? null,
      status: credential?.status ?? null,
      tenantLabel: tenant.label,
      visibleFixtureCount: Number(visibleResult.rows[0]?.visible_fixture_count ?? 0)
    });
  }

  const forceRlsResult = await input.client.query<{ force_row_level_security: boolean }>(
    `
      SELECT relforcerowsecurity AS force_row_level_security
      FROM pg_class
      WHERE oid = 'public.enterprise_invitations'::REGCLASS
    `
  );

  return {
    forceRowLevelSecurity: forceRlsResult.rows[0]?.force_row_level_security === true,
    migrationExecuted: true,
    tenants: tenantEvidence
  };
}
