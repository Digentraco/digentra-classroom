import { describe, expect, it } from "vitest";
import { buildStaticDatabaseReadiness } from "./verifyEnterpriseDatabase";

describe("enterprise database readiness verifier", () => {
  it("proves migration order, reversibility, checksums, and tenant RLS coverage statically", async () => {
    const readiness = await buildStaticDatabaseReadiness();

    expect(readiness.migrationCount).toBeGreaterThanOrEqual(5);
    expect(readiness.checks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "migration-order", status: "passed" }),
        expect.objectContaining({ name: "migration-down-sql", status: "passed" }),
        expect.objectContaining({ name: "migration-checksums", status: "passed" }),
        expect.objectContaining({ name: "migration-rls-coverage", status: "passed" })
      ])
    );
    expect(readiness.tenantScopedTables).toEqual(
      expect.arrayContaining([
        "enterprise_assignments",
        "enterprise_operational_records",
        "enterprise_tenants",
        "enterprise_users"
      ])
    );
  });
});
