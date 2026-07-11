import type { QueryResultRow } from "pg";
import { describe, expect, it } from "vitest";

import { snapshotDataGovernanceBillingCollectionsFromRows } from "./snapshotReadModel";

const requestTypes = ["access", "export", "correction", "deletion"] as const;

function planUsageRow(): QueryResultRow {
  return {
    external_key: "plan_usage_snapshot",
    payload: {
      activeTeacherSeats: 0,
      billingStatus: "active",
      invitedTeacherSeats: 0,
      organizationUsage: [],
      plan: "district",
      studentLimit: 0,
      studentsUsed: 0,
      teacherSeatLimit: 0,
      teacherSeatsUsed: 0,
      tenantId: "tenant_northview",
      updatedAt: "2026-06-22T10:00:00.000Z"
    },
    record_type: "plan_usage_snapshot",
    status: "active"
  };
}

function dataSubjectRequestRow(requestType: unknown): QueryResultRow {
  return {
    external_key: "dsr_existing_001",
    payload: {
      createdAt: "2026-06-22T10:00:00.000Z",
      id: "dsr_existing_001",
      requestType,
      requesterName: "Parent Guardian",
      status: "open",
      studentId: "student_001",
      studentName: "Jordan Lee",
      tenantId: "tenant_northview",
      updatedAt: "2026-06-22T10:00:00.000Z"
    },
    record_type: "data_subject_request",
    status: "open"
  };
}

describe("snapshot data subject request type authority", () => {
  it("hydrates every canonical persisted request type", () => {
    for (const requestType of requestTypes) {
      const result = snapshotDataGovernanceBillingCollectionsFromRows({
        rows: [planUsageRow(), dataSubjectRequestRow(requestType)],
        tenantExternalKey: "tenant_northview"
      });

      expect(result.dataSubjectRequests).toEqual([
        expect.objectContaining({ requestType })
      ]);
    }
  });

  it("fails closed for unsupported persisted request types", () => {
    for (const requestType of [undefined, null, "", "download", 1, {}]) {
      expect(() =>
        snapshotDataGovernanceBillingCollectionsFromRows({
          rows: [planUsageRow(), dataSubjectRequestRow(requestType)],
          tenantExternalKey: "tenant_northview"
        })
      ).toThrowError("snapshot_data_subject_request_type_authority_invalid");
    }
  });
});
