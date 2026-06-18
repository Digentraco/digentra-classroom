import { legacyIdToUuid } from "../db/legacyIds";
import { getPostgresPool, withPostgresTransaction } from "../db/pool";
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
  snapshot: EnterpriseSnapshot
): Promise<void> {
  await withPostgresTransaction(async (client) => {
    const expectedTenantId = legacyIdToUuid("enterprise_tenant", snapshot.tenant.id);

    await client.query("SELECT set_config('app.tenant_id', $1, true)", [expectedTenantId]);

    const tenant = await client.query<{ id: string }>(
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

    await client.query(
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
  }, getPostgresPool());
}

export async function maybeMirrorTenantAdminSnapshotToPostgres(
  snapshot: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  if (!shouldUsePostgresEnterpriseState()) {
    return snapshot;
  }

  await mirrorTenantAdminSnapshotToPostgres(snapshot);
  return snapshot;
}
