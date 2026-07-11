import { describe, expect, it } from "vitest";

import { buildServiceHealthSummary } from "./operationalSummaryReadModel";
import {
  storageServiceAction,
  storageServiceEvidence
} from "./procurementStorageServicePrimitives";

type ServiceHealthCheck = Parameters<typeof buildServiceHealthSummary>[0][number];

function serviceHealthCheck(
  overrides: Partial<ServiceHealthCheck> = {}
): ServiceHealthCheck {
  return {
    category: "infrastructure",
    checkedAt: "2026-07-11T00:00:00.000Z",
    evidence: [],
    id: "svc_storage",
    latencyMs: 20,
    name: "Managed storage",
    ownerRole: "platform_admin",
    status: "operational",
    tenantId: "tenant_northview",
    uptimePercent: 99.99,
    ...overrides
  };
}

function serviceHealthSummary(...checks: ServiceHealthCheck[]) {
  return buildServiceHealthSummary(checks, "tenant_northview");
}

describe("Worker procurement storage service primitives", () => {
  it("returns the first two storage evidence entries with the ledger prefix", () => {
    const summary = serviceHealthSummary(
      serviceHealthCheck({
        evidence: ["backup encrypted", "restore verified", "PITR current"]
      })
    );

    expect(storageServiceEvidence(summary)).toEqual([
      "Storage ledger: backup encrypted",
      "Storage ledger: restore verified"
    ]);
  });

  it("preserves caller-provided slice limits without mutating canonical evidence", () => {
    const evidence = ["backup encrypted", "restore verified", "PITR current"];
    const summary = serviceHealthSummary(serviceHealthCheck({ evidence }));

    expect(storageServiceEvidence(summary, 1)).toEqual([
      "Storage ledger: backup encrypted"
    ]);
    expect(storageServiceEvidence(summary, 0)).toEqual([]);
    expect(storageServiceEvidence(summary, -1)).toEqual([
      "Storage ledger: backup encrypted",
      "Storage ledger: restore verified"
    ]);
    expect(summary.checks[0]?.evidence).toEqual(evidence);
  });

  it("returns empty evidence and no action when the storage check is absent", () => {
    const summary = serviceHealthSummary(
      serviceHealthCheck({ id: "svc_database", name: "Managed database" })
    );

    expect(storageServiceEvidence(summary)).toEqual([]);
    expect(storageServiceAction(summary)).toBeUndefined();
  });

  it("suppresses storage actions while the first matching check is operational", () => {
    const summary = {
      ...serviceHealthSummary(),
      checks: [
        serviceHealthCheck({ action: "This action must remain hidden." }),
        serviceHealthCheck({
          action: "This later degraded check must not replace the first match.",
          status: "degraded"
        })
      ]
    };

    expect(storageServiceAction(summary)).toBeUndefined();
  });

  it("uses an explicit storage action and falls back to the service name", () => {
    expect(
      storageServiceAction(
        serviceHealthSummary(
          serviceHealthCheck({
            action: "Run the managed restore drill.",
            status: "degraded"
          })
        )
      )
    ).toBe("Run the managed restore drill.");

    expect(
      storageServiceAction(
        serviceHealthSummary(
          serviceHealthCheck({
            name: "Regional object storage",
            status: "down"
          })
        )
      )
    ).toBe("Review Regional object storage health evidence.");
  });
});
