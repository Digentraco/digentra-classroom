import { describe, expect, it } from "vitest";
import type {
  DataSubjectRequest,
  StudentAccount
} from "../../src/features/enterprise/types";
import { normalizeDataSubjectRequests } from "./enterpriseDataSubjectRequestNormalization";

function student(overrides: Partial<StudentAccount> = {}): StudentAccount {
  return {
    activeAssignments: 0,
    classroomId: "classroom_unit",
    gradeLevel: "Grade 4",
    id: "student_unit",
    name: "Ava Student",
    status: "active",
    tenantId: "tenant_unit",
    ...overrides
  };
}

function request(overrides: Partial<DataSubjectRequest> = {}): DataSubjectRequest {
  return {
    createdAt: "2026-06-15T00:00:00.000Z",
    id: "dsr_unit",
    requesterName: "Parent Reviewer",
    requestType: "access",
    status: "open",
    studentId: "student_unit",
    studentName: "",
    tenantId: undefined as unknown as string,
    ...overrides
  };
}

describe("enterprise data subject request normalization", () => {
  it("backfills tenant and student names from normalized students", () => {
    const [normalized] = normalizeDataSubjectRequests({
      fallbackRequests: [],
      requests: [request()],
      students: [student()],
      tenantId: "tenant_unit"
    });

    expect(normalized).toMatchObject({
      studentName: "Ava Student",
      tenantId: "tenant_unit"
    });
  });

  it("uses a safe student label when the referenced student is unavailable", () => {
    const [normalized] = normalizeDataSubjectRequests({
      fallbackRequests: [],
      requests: [request({ studentId: "missing_student" })],
      students: [],
      tenantId: "tenant_unit"
    });

    expect(normalized?.studentName).toBe("Student");
  });

  it("uses fallback requests when no live requests are provided", () => {
    const [normalized] = normalizeDataSubjectRequests({
      fallbackRequests: [request({ id: "dsr_seed", studentName: "Seed Student" })],
      students: [],
      tenantId: "tenant_unit"
    });

    expect(normalized?.id).toBe("dsr_seed");
    expect(normalized?.studentName).toBe("Seed Student");
  });
});
