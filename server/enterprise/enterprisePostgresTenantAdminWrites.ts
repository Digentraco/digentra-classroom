import { legacyIdToUuid } from "../db/legacyIds";
import type { PoolClient } from "pg";
import { getPostgresPool, withPostgresTransaction } from "../db/pool";
import { withEnterprisePostgresMirrorDivergenceGuard } from "./enterprisePostgresMirrorDivergence";
import { shouldUsePostgresEnterpriseState } from "./enterpriseRuntimeBackend";
import type { EnterpriseSnapshot } from "../../src/features/enterprise/types";

export interface TenantAdminSettingsPatch {
  billingEmail?: string;
  branding: EnterpriseSnapshot["branding"];
  contractStartAt: string;
  exportPolicy: EnterpriseSnapshot["exportPolicy"];
  externalCustomerId?: string;
  launchOperationsPolicy: EnterpriseSnapshot["launchOperationsPolicy"];
  legalName?: string;
  primaryDomain: string;
  renewalAt: string;
  securityPolicy: EnterpriseSnapshot["securityPolicy"];
  seatLimit: number;
  sso: EnterpriseSnapshot["sso"];
  studentLimit: number;
}

export function buildTenantAdminSettingsPatch(
  snapshot: EnterpriseSnapshot
): TenantAdminSettingsPatch {
  return {
    billingEmail: snapshot.tenant.billingEmail,
    branding: snapshot.branding,
    contractStartAt: snapshot.tenant.contractStartAt,
    exportPolicy: snapshot.exportPolicy,
    externalCustomerId: snapshot.tenant.externalCustomerId,
    launchOperationsPolicy: snapshot.launchOperationsPolicy,
    legalName: snapshot.tenant.legalName,
    primaryDomain: snapshot.tenant.primaryDomain,
    renewalAt: snapshot.tenant.renewalAt,
    securityPolicy: snapshot.securityPolicy,
    seatLimit: snapshot.tenant.seatLimit,
    sso: snapshot.sso,
    studentLimit: snapshot.tenant.studentLimit
  };
}

export async function mirrorTenantAdminSnapshotToPostgres(
  snapshot: EnterpriseSnapshot,
  client?: PoolClient
): Promise<void> {
  const mirror = async (transactionClient: PoolClient): Promise<void> => {
    const expectedTenantId = legacyIdToUuid("enterprise_tenant", snapshot.tenant.id);

    await transactionClient.query("SELECT set_config('app.tenant_id', $1, true)", [expectedTenantId]);

    const tenant = await transactionClient.query<{ id: string }>(
      `
        UPDATE enterprise_tenants
        SET name = $2,
          status = $3,
          plan = $4,
          billing_status = $5,
          region = $6,
          settings = settings || $7::jsonb,
          updated_at = now()
        WHERE id = $8
          AND external_key = $1
          AND deleted_at IS NULL
        RETURNING id
      `,
      [
        snapshot.tenant.id,
        snapshot.tenant.name,
        snapshot.tenant.status,
        snapshot.tenant.plan,
        snapshot.tenant.billingStatus,
        snapshot.tenant.dataRegion,
        buildTenantAdminSettingsPatch(snapshot),
        expectedTenantId
      ]
    );
    const tenantId = tenant.rows[0]?.id;

    if (!tenantId) {
      throw new Error(`PostgreSQL tenant ${snapshot.tenant.id} was not found.`);
    }

    await transactionClient.query(
      `
        UPDATE enterprise_users
        SET name = $3,
          email = $4,
          metadata = metadata || $5::jsonb,
          updated_at = now()
        WHERE tenant_id = $1 AND external_key = $2 AND deleted_at IS NULL
      `,
      [
        tenantId,
        snapshot.user.id,
        snapshot.user.name,
        snapshot.user.email,
        {
          mode: snapshot.user.mode,
          source: "snapshot.user"
        }
      ]
    );
  };

  if (client) {
    await mirror(client);
    return;
  }

  await withPostgresTransaction(mirror, getPostgresPool());
}

export async function maybeMirrorTenantAdminSnapshotToPostgres(
  snapshot: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  if (!shouldUsePostgresEnterpriseState()) {
    return snapshot;
  }

  return withEnterprisePostgresMirrorDivergenceGuard({
    scope: "tenant_admin",
    snapshot,
    operation: async () => {
      await mirrorTenantAdminSnapshotToPostgres(snapshot);
      return snapshot;
    }
  });
}
