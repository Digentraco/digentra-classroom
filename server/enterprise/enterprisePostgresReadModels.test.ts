import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import { resolvePostgresReadTenantExternalKey } from "./enterprisePostgresReadModels";

describe("resolvePostgresReadTenantExternalKey", () => {
  it("uses the base snapshot tenant when no server-side tenant override is configured", () => {
    expect(resolvePostgresReadTenantExternalKey(enterpriseSnapshot, {})).toBe(
      enterpriseSnapshot.tenant.id
    );
  });

  it("uses only the server-side runtime tenant override for PostgreSQL read models", () => {
    expect(
      resolvePostgresReadTenantExternalKey(enterpriseSnapshot, {
        ENTERPRISE_RUNTIME_TENANT_ID: " tenant_enterprise_runtime "
      })
    ).toBe("tenant_enterprise_runtime");
  });

  it("does not trust public frontend tenant identifiers for server-side PostgreSQL reads", () => {
    expect(
      resolvePostgresReadTenantExternalKey(enterpriseSnapshot, {
        ENTERPRISE_RUNTIME_TENANT_ID: "",
        EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_public_frontend"
      })
    ).toBe(enterpriseSnapshot.tenant.id);
  });

  it("fails closed on invalid server-side tenant keys", () => {
    expect(() =>
      resolvePostgresReadTenantExternalKey(enterpriseSnapshot, {
        ENTERPRISE_RUNTIME_TENANT_ID: "../tenant"
      })
    ).toThrow("ENTERPRISE_RUNTIME_TENANT_ID");
  });
});
