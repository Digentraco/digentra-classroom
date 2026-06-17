import { describe, expect, it } from "vitest";
import {
  runLocalSsoClaimsEvaluation,
  runLocalSsoUpdate
} from "./enterpriseLocalSsoSecurityUpdates";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-18T07:00:00.000Z";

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

describe("enterprise local SSO security updates", () => {
  it("updates tenant SSO configuration and records governance metadata", () => {
    const result = runLocalSsoUpdate({
      input: {
        provider: "Microsoft Entra ID",
        status: "connected",
        enforcedForStaff: true,
        enforcedForStudents: true
      },
      snapshot: snapshot(),
      auditLog: [],
      createAuditLogEntry: auditEntry
    });

    expect(result.snapshot.sso).toEqual({
      provider: "Microsoft Entra ID",
      status: "connected",
      enforcedForStaff: true,
      enforcedForStudents: true
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "sso.updated",
      entityType: "enterprise",
      entityId: "sso",
      metadata: {
        provider: "Microsoft Entra ID",
        status: "connected",
        enforcedForStaff: true,
        enforcedForStudents: true
      }
    });
  });

  it("evaluates matching claims and places audit evidence before existing entries", () => {
    const previousAudit = auditEntry("workspace.mode.updated", "workspace", enterpriseSnapshot.user.id);
    const result = runLocalSsoClaimsEvaluation({
      input: {
        email: "Admin@Northview.edu",
        claims: {
          groups: ["northview-admins"]
        }
      },
      snapshot: snapshot(),
      auditLog: [previousAudit],
      createAuditLogEntry: auditEntry
    });

    expect(result.evaluation).toMatchObject({
      email: "admin@northview.edu",
      allowed: true,
      assignedRoles: expect.arrayContaining(["school_admin", "teacher"])
    });
    expect(result.auditLog.map((entry) => entry.action)).toEqual([
      "sso.claims.evaluated",
      "workspace.mode.updated"
    ]);
    expect(result.auditLog[0]).toMatchObject({
      action: "sso.claims.evaluated",
      entityType: "sso_claim_mapping",
      entityId: "sso_map_domain_northview_staff",
      metadata: {
        emailDomain: "northview.edu",
        allowed: true,
        matchedMappingCount: 2,
        assignedRoles: "teacher,school_admin",
        blockReason: null
      }
    });
  });

  it("records blocked claim evaluations against an unmatched audit entity", () => {
    const result = runLocalSsoClaimsEvaluation({
      input: {
        email: "outside@example.com",
        claims: {}
      },
      snapshot: snapshot(),
      auditLog: [],
      createAuditLogEntry: auditEntry
    });

    expect(result.evaluation).toMatchObject({
      allowed: false,
      blockReason: "Email domain is not allowed for this tenant.",
      matchedMappingIds: []
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "sso.claims.evaluated",
      entityId: "unmatched",
      metadata: {
        emailDomain: "example.com",
        allowed: false,
        matchedMappingCount: 0,
        assignedRoles: "",
        blockReason: "Email domain is not allowed for this tenant."
      }
    });
  });
});
