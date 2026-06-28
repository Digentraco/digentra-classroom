import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  hydrateEnterpriseDataSubjectRequestMutationResult
} from "./enterpriseDataSubjectRequestMutationResult";
import type { DataSubjectRequest, EnterpriseSnapshot } from "./types";

function cloneSnapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

function subjectRequest(overrides: Partial<DataSubjectRequest> = {}): DataSubjectRequest {
  return {
    createdAt: "2026-06-27T10:00:00.000Z",
    id: "dsr_worker_created",
    reason: "Parent requested a copy of activity records.",
    requestType: "export",
    requesterName: "Parent Guardian",
    status: "open",
    studentId: "student_001",
    studentName: "Jordan Lee",
    tenantId: enterpriseSnapshot.tenant.id,
    updatedAt: "2026-06-27T10:00:00.000Z",
    ...overrides
  };
}

describe("hydrate enterprise data subject request mutation result", () => {
  it("keeps full mutation snapshots authoritative when the API returns one", () => {
    const previousSnapshot = cloneSnapshot();
    const request = subjectRequest();
    const snapshot = {
      ...cloneSnapshot(),
      dataSubjectRequests: [request]
    };

    expect(
      hydrateEnterpriseDataSubjectRequestMutationResult(previousSnapshot, {
        request,
        snapshot
      }).snapshot
    ).toBe(snapshot);
  });

  it("prepends newly created snapshot-less Worker data subject requests", () => {
    const previousSnapshot = cloneSnapshot();
    const request = subjectRequest();
    const hydrated = hydrateEnterpriseDataSubjectRequestMutationResult(previousSnapshot, {
      request
    });

    expect(hydrated.snapshot.dataSubjectRequests[0]).toEqual(request);
    expect(hydrated.snapshot.dataSubjectRequests).toHaveLength(
      previousSnapshot.dataSubjectRequests.length + 1
    );
    expect(hydrated.request).toEqual(request);
  });

  it("replaces existing snapshot-less Worker data subject requests by id", () => {
    const previousSnapshot = cloneSnapshot();
    const existing = previousSnapshot.dataSubjectRequests[0];
    const request = subjectRequest({
      ...existing,
      resolvedAt: "2026-06-27T11:00:00.000Z",
      resolvedByName: "Northview Admin",
      status: "fulfilled",
      updatedAt: "2026-06-27T11:00:00.000Z"
    });
    const hydrated = hydrateEnterpriseDataSubjectRequestMutationResult(previousSnapshot, {
      request
    });

    expect(
      hydrated.snapshot.dataSubjectRequests.find((candidate) => candidate.id === request.id)
    ).toEqual(request);
    expect(hydrated.snapshot.dataSubjectRequests).toHaveLength(
      previousSnapshot.dataSubjectRequests.length
    );
  });

  it("fails closed when snapshot-less Worker results cross tenant boundaries", () => {
    expect(() =>
      hydrateEnterpriseDataSubjectRequestMutationResult(cloneSnapshot(), {
        request: subjectRequest({
          tenantId: "tenant_other"
        })
      })
    ).toThrow(EnterpriseApiError);
  });

  it("fails closed when snapshot-less Worker results contain sensitive fields", () => {
    expect(() =>
      hydrateEnterpriseDataSubjectRequestMutationResult(cloneSnapshot(), {
        request: {
          ...subjectRequest(),
          webhookSecret: "should_not_cross_boundary"
        } as unknown as DataSubjectRequest
      })
    ).toThrow(EnterpriseApiError);
  });

  it("fails closed when snapshot-less Worker results carry impossible timestamps", () => {
    expect(() =>
      hydrateEnterpriseDataSubjectRequestMutationResult(cloneSnapshot(), {
        request: subjectRequest({
          createdAt: "2026-06-27T11:00:00.000Z",
          updatedAt: "2026-06-27T10:00:00.000Z"
        })
      })
    ).toThrow(EnterpriseApiError);
  });
});
