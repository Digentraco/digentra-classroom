import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  runLocalOrganizationUnitCreation,
  runLocalOrganizationUnitUpdate
} from "./enterpriseLocalOrganizationUnits";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-17T07:00:00.000Z";

function snapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

function auditEntry(
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    id: `audit_${action}_${entityId ?? "none"}`,
    tenantId: enterpriseSnapshot.tenant.id,
    actorId: enterpriseSnapshot.user.id,
    actorName: enterpriseSnapshot.user.name,
    actorRoles: enterpriseSnapshot.user.roles,
    action,
    entityType,
    entityId,
    createdAt: now,
    metadata
  };
}

describe("enterprise local organization units", () => {
  it("creates organization units with parent fallback and normalized domain/list fields", () => {
    const district = enterpriseSnapshot.organizationUnits.find((unit) => unit.type === "district")!;
    const result = runLocalOrganizationUnitCreation({
      input: {
        name: "  Northview High School  ",
        type: "school",
        domain: " @High.School.edu ",
        gradeBands: [" Grade 9 ", "Grade 10", "Grade 9", ""],
        adminUserIds: [" admin_1 ", "admin_2", "admin_1"],
        teacherSeatLimit: 80,
        studentLimit: 900
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      organizationUnitId: "org_school_northview_high",
      createAuditLogEntry: auditEntry
    });

    expect(result.organizationUnit).toMatchObject({
      id: "org_school_northview_high",
      tenantId: enterpriseSnapshot.tenant.id,
      name: "Northview High School",
      type: "school",
      status: "implementation",
      parentId: district.id,
      domain: "high.school.edu",
      gradeBands: ["Grade 9", "Grade 10"],
      adminUserIds: ["admin_1", "admin_2"],
      teacherSeatLimit: 80,
      studentLimit: 900,
      createdAt: now,
      updatedAt: now
    });
    expect(result.snapshot.organizationUnits[0]).toEqual(result.organizationUnit);
    expect(result.auditLog[0]).toMatchObject({
      action: "organization_unit.created",
      entityType: "organization_unit",
      entityId: "org_school_northview_high",
      metadata: {
        type: "school",
        parentId: district.id
      }
    });
  });

  it("updates organization units and clears parent when promoted to district", () => {
    const result = runLocalOrganizationUnitUpdate({
      input: {
        id: "org_school_northview_elementary",
        name: " Northview District Hub ",
        type: "district",
        status: "active",
        parentId: "org_district_northview",
        domain: " @DistrictHub.edu ",
        gradeBands: ["K-5", "K-5", "District"],
        adminUserIds: ["owner_001", "owner_001"],
        teacherSeatLimit: 120,
        studentLimit: 1200
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.organizationUnit).toMatchObject({
      id: "org_school_northview_elementary",
      name: "Northview District Hub",
      type: "district",
      status: "active",
      parentId: undefined,
      domain: "districthub.edu",
      gradeBands: ["K-5", "District"],
      adminUserIds: ["owner_001"],
      updatedAt: now
    });
    expect(result.snapshot.organizationUnits.find((unit) => unit.id === "org_school_northview_elementary")).toEqual(
      result.organizationUnit
    );
    expect(result.auditLog[0]).toMatchObject({
      action: "organization_unit.updated",
      entityType: "organization_unit",
      entityId: "org_school_northview_elementary",
      metadata: {
        type: "district",
        status: "active"
      }
    });
  });

  it("rejects missing organization units on update", () => {
    expect(() =>
      runLocalOrganizationUnitUpdate({
        input: {
          id: "missing_org",
          name: "Missing",
          type: "school",
          status: "active",
          gradeBands: ["Grade 4"],
          adminUserIds: [],
          teacherSeatLimit: 10,
          studentLimit: 100
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);
  });
});
