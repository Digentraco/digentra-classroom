import { describe, expect, it } from "vitest";
import {
  defaultEnterpriseEvidenceTenantExternalKey,
  resolveEnterpriseEvidenceTenantExternalKey
} from "../../scripts/db/enterpriseEvidenceTenant";

describe("resolveEnterpriseEvidenceTenantExternalKey", () => {
  it("uses explicit operator tenant scope before server-side environment defaults", () => {
    expect(
      resolveEnterpriseEvidenceTenantExternalKey({
        env: {
          ENTERPRISE_EVIDENCE_TENANT_ID: "tenant_evidence"
        },
        explicitTenantExternalKey: " tenant_cli "
      })
    ).toBe("tenant_cli");
  });

  it("uses only server-side tenant authorities for database operations", () => {
    expect(
      resolveEnterpriseEvidenceTenantExternalKey({
        env: {
          ENTERPRISE_EVIDENCE_TENANT_ID: " tenant_evidence ",
          EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_public_frontend"
        }
      })
    ).toBe("tenant_evidence");

    expect(
      resolveEnterpriseEvidenceTenantExternalKey({
        env: {
          ENTERPRISE_RUNTIME_TENANT_ID: " tenant_runtime ",
          EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_public_frontend"
        }
      })
    ).toBe("tenant_runtime");
  });

  it("does not trust public frontend tenant identifiers for database operations", () => {
    expect(
      resolveEnterpriseEvidenceTenantExternalKey({
        allowDefaultTenant: true,
        env: {
          EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_public_frontend"
        }
      })
    ).toBe(defaultEnterpriseEvidenceTenantExternalKey);
  });

  it("fails closed when production has only public frontend tenant authority", () => {
    expect(() =>
      resolveEnterpriseEvidenceTenantExternalKey({
        allowDefaultTenant: true,
        env: {
          APP_ENV: "production",
          EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_public_frontend",
          NODE_ENV: "production"
        }
      })
    ).toThrow("EXPO_PUBLIC_ENTERPRISE_TENANT_ID cannot select database operations tenants");
  });

  it("requires an explicit server-side tenant when defaults are disabled", () => {
    expect(() =>
      resolveEnterpriseEvidenceTenantExternalKey({
        env: {
          EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_public_frontend"
        }
      })
    ).toThrow("Provide --tenant-id or ENTERPRISE_EVIDENCE_TENANT_ID");
  });

  it("fails closed on invalid tenant keys", () => {
    expect(() =>
      resolveEnterpriseEvidenceTenantExternalKey({
        explicitTenantExternalKey: "../tenant"
      })
    ).toThrow("--tenant-id");
  });
});
