import { describe, expect, it } from "vitest";
import { buildStaticDatabaseReadiness } from "./verifyEnterpriseDatabase";

describe("enterprise database readiness verifier", () => {
  it("proves migration order, reversibility, concurrent index safety, checksums, and tenant RLS coverage statically", async () => {
    const readiness = await buildStaticDatabaseReadiness();

    expect(readiness.migrationCount).toBeGreaterThanOrEqual(5);
    expect(readiness.checks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "migration-order", status: "passed" }),
        expect.objectContaining({ name: "migration-down-sql", status: "passed" }),
        expect.objectContaining({ name: "migration-checksums", status: "passed" }),
        expect.objectContaining({
          details: expect.objectContaining({
            concurrentIndexMigrations: expect.arrayContaining([
              "008_compliance_policy_lifecycle_indexes.sql",
              "009_compliance_policy_payload_gin.sql"
            ])
          }),
          name: "migration-concurrent-index-safety",
          status: "passed"
        }),
        expect.objectContaining({ name: "migration-rls-coverage", status: "passed" }),
        expect.objectContaining({
          details: expect.objectContaining({
            requiredCollections: expect.any(Number),
            requiredSingletons: 6
          }),
          name: "operational-record-coverage",
          status: "passed"
        }),
        expect.objectContaining({
          details: expect.objectContaining({
            auxiliaryReadModels: 2,
            operationalFields: expect.any(Number),
            snapshotFields: expect.any(Number),
            sourceTables: expect.any(Number)
          }),
          name: "postgres-read-model-coverage",
          status: "passed"
        })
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
