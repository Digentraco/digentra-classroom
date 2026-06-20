import type { EnterpriseSnapshot } from "../../src/features/enterprise/types";

export interface EnterpriseSessionAuthorityRecord {
  databaseSessionId?: string;
  expiresAt: string;
  revokedAt?: string;
  sessionId: string;
  status: string;
  tenantId?: string;
  tokenHash?: string | null;
  userId: string;
}

const enterpriseSessionAuthoritySymbol = Symbol.for("digentra.enterpriseSessionAuthority");

function authorityMap(snapshot: EnterpriseSnapshot): Map<string, EnterpriseSessionAuthorityRecord> | undefined {
  return (snapshot as EnterpriseSnapshot & {
    [enterpriseSessionAuthoritySymbol]?: Map<string, EnterpriseSessionAuthorityRecord>;
  })[enterpriseSessionAuthoritySymbol];
}

export function attachEnterpriseSessionAuthority(
  snapshot: EnterpriseSnapshot,
  records: EnterpriseSessionAuthorityRecord[]
): EnterpriseSnapshot {
  const recordsBySessionId = new Map<string, EnterpriseSessionAuthorityRecord>();

  for (const record of records) {
    recordsBySessionId.set(record.sessionId, record);

    if (record.databaseSessionId) {
      recordsBySessionId.set(record.databaseSessionId, record);
    }
  }

  Object.defineProperty(snapshot, enterpriseSessionAuthoritySymbol, {
    configurable: true,
    enumerable: false,
    value: recordsBySessionId,
    writable: false
  });

  return snapshot;
}

export function getEnterpriseSessionAuthorityRecord(
  snapshot: EnterpriseSnapshot,
  sessionId: string | undefined
): EnterpriseSessionAuthorityRecord | undefined {
  return sessionId ? authorityMap(snapshot)?.get(sessionId) : undefined;
}

export function hasEnterpriseSessionAuthority(snapshot: EnterpriseSnapshot): boolean {
  return Boolean(authorityMap(snapshot));
}

export function shouldRequirePostgresEnterpriseSessionAuthority(
  snapshot: EnterpriseSnapshot,
  env: NodeJS.ProcessEnv = process.env
): boolean {
  return (
    env.REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH === "true" ||
    env.ENTERPRISE_STATE_BACKEND?.trim().toLowerCase() === "postgres" ||
    env.NODE_ENV === "production" ||
    hasEnterpriseSessionAuthority(snapshot)
  );
}
