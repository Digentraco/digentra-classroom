import { describe, expect, it } from "vitest";
import type { EnterpriseSnapshot } from "../../src/features/enterprise/types";
import {
  attachEnterpriseSessionAuthority,
  getEnterpriseSessionAuthorityRecord,
  hasEnterpriseSessionAuthority,
  shouldRequirePostgresEnterpriseSessionAuthority
} from "./enterpriseSessionAuthority";

function createSnapshot(): EnterpriseSnapshot {
  return {
    rolePermissions: [],
    securityPolicy: {
      allowedEmailDomains: [],
      allowStudentSelfAccess: true
    },
    sessions: [],
    sso: {
      enforcedForStaff: false,
      enforcedForStudents: false,
      status: "not_connected"
    },
    students: [],
    teachers: [],
    tenant: {
      id: "tenant_unit",
      status: "active"
    },
    user: {
      email: "owner@school.example",
      id: "owner_unit",
      name: "Owner Unit",
      roles: ["owner"],
      tenantId: "tenant_unit"
    }
  } as unknown as EnterpriseSnapshot;
}

function env(overrides: Record<string, string>): NodeJS.ProcessEnv {
  return overrides as unknown as NodeJS.ProcessEnv;
}

describe("enterprise session authority", () => {
  it("attaches PostgreSQL session authority as non-enumerable runtime metadata", () => {
    const snapshot = createSnapshot();
    const authority = {
      databaseSessionId: "9a47f436-6984-4d91-90dd-8f42e5cb519d",
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      sessionId: "session_external_key",
      status: "active",
      tenantId: "tenant_unit",
      tokenHash: "sha256:runtime-authority",
      userId: "owner_unit"
    };

    const attached = attachEnterpriseSessionAuthority(snapshot, [authority]);
    const descriptor = Object.getOwnPropertyDescriptor(
      attached,
      Symbol.for("digentra.enterpriseSessionAuthority")
    );

    expect(attached).toBe(snapshot);
    expect(descriptor).toMatchObject({
      configurable: true,
      enumerable: false,
      writable: false
    });
    expect(Object.keys(attached)).not.toContain("digentra.enterpriseSessionAuthority");
    expect(JSON.stringify(attached)).not.toContain("runtime-authority");
    expect(hasEnterpriseSessionAuthority(attached)).toBe(true);
  });

  it("resolves authority by public session id and database session id alias", () => {
    const snapshot = createSnapshot();
    const authority = {
      databaseSessionId: "9a47f436-6984-4d91-90dd-8f42e5cb519d",
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      sessionId: "session_external_key",
      status: "active",
      tenantId: "tenant_unit",
      tokenHash: "sha256:runtime-authority",
      userId: "owner_unit"
    };

    attachEnterpriseSessionAuthority(snapshot, [authority]);

    expect(getEnterpriseSessionAuthorityRecord(snapshot, "session_external_key")).toBe(authority);
    expect(
      getEnterpriseSessionAuthorityRecord(snapshot, "9a47f436-6984-4d91-90dd-8f42e5cb519d")
    ).toBe(authority);
    expect(getEnterpriseSessionAuthorityRecord(snapshot, "session_missing")).toBeUndefined();
    expect(getEnterpriseSessionAuthorityRecord(snapshot, undefined)).toBeUndefined();
  });

  it("requires PostgreSQL session authority in production, postgres backend, explicit cutover, or attached authority mode", () => {
    expect(
      shouldRequirePostgresEnterpriseSessionAuthority(createSnapshot(), env({
        NODE_ENV: "test"
      }))
    ).toBe(false);
    expect(
      shouldRequirePostgresEnterpriseSessionAuthority(createSnapshot(), env({
        NODE_ENV: "production"
      }))
    ).toBe(true);
    expect(
      shouldRequirePostgresEnterpriseSessionAuthority(createSnapshot(), env({
        ENTERPRISE_STATE_BACKEND: " postgres "
      }))
    ).toBe(true);
    expect(
      shouldRequirePostgresEnterpriseSessionAuthority(createSnapshot(), env({
        REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH: "true"
      }))
    ).toBe(true);

    const attached = attachEnterpriseSessionAuthority(createSnapshot(), [
      {
        expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        sessionId: "session_external_key",
        status: "active",
        tenantId: "tenant_unit",
        tokenHash: "sha256:runtime-authority",
        userId: "owner_unit"
      }
    ]);

    expect(
      shouldRequirePostgresEnterpriseSessionAuthority(attached, env({
        NODE_ENV: "test"
      }))
    ).toBe(true);
  });
});
