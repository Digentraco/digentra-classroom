import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  acknowledgeEnterprisePolicyViolation,
  runEnterpriseDataRetention,
  updateEnterprisePolicyViolationStatus
} from "./enterpriseApiSecurityGovernance";
import { resetLocalEnterpriseState } from "./enterpriseApiLocalState";
import { enterpriseSnapshot } from "./mockEnterpriseData";

const mocks = vi.hoisted(() => ({
  enterpriseFetch: vi.fn(),
  enterpriseHeaders: vi.fn(() => ({
    "x-digentra-test": "enterprise"
  })),
  enterpriseIdempotencyKey: vi.fn((scope: string) => `${scope}:unit`)
}));

vi.mock("@/config/appConfig", () => ({
  API_BASE_URL: "https://api.digentra.example",
  ENTERPRISE_ACTOR_ID: "user_admin"
}));

vi.mock("./enterpriseApiRuntime", () => ({
  enterpriseFetch: mocks.enterpriseFetch,
  enterpriseHeaders: mocks.enterpriseHeaders,
  enterpriseIdempotencyKey: mocks.enterpriseIdempotencyKey
}));

describe("enterprise security governance API mutations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetLocalEnterpriseState(enterpriseSnapshot);
  });

  it("hydrates snapshot-less Worker policy violation acknowledgement responses", async () => {
    const violationId = "policy_violation_resource_ela";
    const nextSnapshot = structuredClone(enterpriseSnapshot);
    nextSnapshot.policyViolations = [
      {
        acknowledgedAt: "2026-06-28T15:10:00.000Z",
        acknowledgedBy: nextSnapshot.user.name,
        action: "resource.generate",
        actorId: "teacher_northview_001",
        actorName: "Ava Teacher",
        createdAt: "2026-06-21T10:00:45.000Z",
        decisionId: "policy_decision_resource_ela",
        entityId: "resource_ela_central_idea",
        entityType: "resource",
        id: violationId,
        reasons: ["Generated resource requires curriculum lead review."],
        severity: "warning",
        status: "acknowledged",
        tenantId: nextSnapshot.tenant.id
      }
    ];

    mocks.enterpriseFetch
      .mockResolvedValueOnce(
        Response.json({
          result: {
            violation: nextSnapshot.policyViolations.find((violation) => violation.id === violationId)
          },
          success: true
        })
      )
      .mockResolvedValueOnce(
        Response.json({
          snapshot: nextSnapshot,
          success: true
        })
      );

    const result = await acknowledgeEnterprisePolicyViolation(violationId);

    expect(mocks.enterpriseFetch).toHaveBeenNthCalledWith(
      1,
      `https://api.digentra.example/api/enterprise/compliance/violations/${violationId}/acknowledge`,
      expect.objectContaining({
        headers: {
          "x-digentra-test": "enterprise"
        },
        method: "POST"
      })
    );
    expect(mocks.enterpriseFetch).toHaveBeenNthCalledWith(
      2,
      "https://api.digentra.example/api/enterprise/snapshot",
      {
        headers: {
          "x-digentra-test": "enterprise"
        }
      }
    );
    expect(result.policyViolations.find((violation) => violation.id === violationId)).toMatchObject({
      acknowledgedBy: nextSnapshot.user.name,
      status: "acknowledged"
    });
  });

  it("hydrates snapshot-less Worker policy violation status responses", async () => {
    const violationId = "policy_violation_resource_ela";
    const nextSnapshot = structuredClone(enterpriseSnapshot);
    nextSnapshot.policyViolations = [
      {
        action: "resource.generate",
        actorId: "teacher_northview_001",
        actorName: "Ava Teacher",
        createdAt: "2026-06-21T10:00:45.000Z",
        decisionId: "policy_decision_resource_ela",
        entityId: "resource_ela_central_idea",
        entityType: "resource",
        id: violationId,
        reasons: ["Generated resource requires curriculum lead review."],
        resolutionNote: "Evidence reviewed.",
        resolvedAt: "2026-06-28T15:15:00.000Z",
        resolvedBy: nextSnapshot.user.name,
        severity: "warning",
        status: "resolved",
        tenantId: nextSnapshot.tenant.id
      }
    ];

    mocks.enterpriseFetch
      .mockResolvedValueOnce(
        Response.json({
          result: {
            violation: nextSnapshot.policyViolations.find((violation) => violation.id === violationId)
          },
          success: true
        })
      )
      .mockResolvedValueOnce(
        Response.json({
          snapshot: nextSnapshot,
          success: true
        })
      );

    const result = await updateEnterprisePolicyViolationStatus(violationId, {
      resolutionNote: "Evidence reviewed.",
      status: "resolved"
    });

    expect(mocks.enterpriseFetch).toHaveBeenNthCalledWith(
      1,
      `https://api.digentra.example/api/enterprise/compliance/violations/${violationId}/status`,
      expect.objectContaining({
        body: JSON.stringify({
          resolutionNote: "Evidence reviewed.",
          status: "resolved"
        }),
        headers: {
          "x-digentra-test": "enterprise"
        },
        method: "PATCH"
      })
    );
    expect(mocks.enterpriseFetch).toHaveBeenNthCalledWith(
      2,
      "https://api.digentra.example/api/enterprise/snapshot",
      {
        headers: {
          "x-digentra-test": "enterprise"
        }
      }
    );
    expect(result.policyViolations.find((violation) => violation.id === violationId)).toMatchObject({
      resolutionNote: "Evidence reviewed.",
      status: "resolved"
    });
  });

  it("sends Idempotency-Key for data retention runs", async () => {
    mocks.enterpriseFetch.mockResolvedValueOnce(
      Response.json({
        snapshot: enterpriseSnapshot,
        success: true
      })
    );

    await runEnterpriseDataRetention({
      mode: "dry_run"
    });

    expect(mocks.enterpriseFetch).toHaveBeenCalledWith(
      "https://api.digentra.example/api/enterprise/data-governance/retention-runs",
      expect.objectContaining({
        body: JSON.stringify({
          mode: "dry_run"
        }),
        headers: {
          "Idempotency-Key": "data-retention:unit",
          "x-digentra-test": "enterprise"
        },
        method: "POST"
      })
    );
  });
});
