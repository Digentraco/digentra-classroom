import { describe, expect, it } from "vitest";
import {
  normalizeAllowedEmailDomains,
  runLocalTenantSecurityPolicyUpdate
} from "./enterpriseLocalTenantSecurityPolicyUpdate";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-17T04:00:00.000Z";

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

describe("enterprise local tenant security policy update", () => {
  it("normalizes allowed email domains with trimming, at-sign removal, lowercase, and dedupe", () => {
    expect(normalizeAllowedEmailDomains([" @School.edu ", "school.edu", "", "District.ORG"])).toEqual([
      "school.edu",
      "district.org"
    ]);
  });

  it("updates security policy, legal hold evidence, and audit metadata", () => {
    const result = runLocalTenantSecurityPolicyUpdate({
      input: {
        allowedEmailDomains: [" @School.edu ", "District.org", "school.edu"],
        requireApprovalBeforeSharing: true,
        allowStudentSelfAccess: false,
        defaultTemplateVisibility: "district",
        dataRetentionDays: 365,
        legalHoldEnabled: true,
        legalHoldReason: "  District audit hold  "
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.securityPolicy).toMatchObject({
      allowedEmailDomains: ["school.edu", "district.org"],
      requireApprovalBeforeSharing: true,
      allowStudentSelfAccess: false,
      defaultTemplateVisibility: "district",
      dataRetentionDays: 365,
      legalHoldEnabled: true,
      legalHoldReason: "District audit hold",
      legalHoldUpdatedAt: now,
      legalHoldUpdatedByName: enterpriseSnapshot.user.name,
      updatedAt: now
    });
    expect(result.snapshot.securityPolicy).toEqual(result.securityPolicy);
    expect(result.auditLog[0]).toMatchObject({
      action: "tenant.security.updated",
      entityType: "enterprise",
      entityId: "security-policy",
      metadata: {
        domainCount: 2,
        allowedEmailDomains: "school.edu,district.org",
        requireApprovalBeforeSharing: true,
        allowStudentSelfAccess: false,
        defaultTemplateVisibility: "district",
        dataRetentionDays: 365,
        legalHoldEnabled: true,
        legalHoldReason: "District audit hold"
      }
    });
  });

  it("preserves legal hold updater evidence when hold state and reason are unchanged", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.securityPolicy = {
      ...baseSnapshot.securityPolicy,
      legalHoldEnabled: true,
      legalHoldReason: "Existing hold",
      legalHoldUpdatedAt: "2026-05-01T00:00:00.000Z",
      legalHoldUpdatedByName: "Prior Admin"
    };
    const result = runLocalTenantSecurityPolicyUpdate({
      input: {
        allowedEmailDomains: baseSnapshot.securityPolicy.allowedEmailDomains,
        requireApprovalBeforeSharing: baseSnapshot.securityPolicy.requireApprovalBeforeSharing,
        allowStudentSelfAccess: baseSnapshot.securityPolicy.allowStudentSelfAccess,
        defaultTemplateVisibility: baseSnapshot.securityPolicy.defaultTemplateVisibility,
        dataRetentionDays: baseSnapshot.securityPolicy.dataRetentionDays,
        legalHoldEnabled: true,
        legalHoldReason: "Existing hold"
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.securityPolicy).toMatchObject({
      legalHoldEnabled: true,
      legalHoldReason: "Existing hold",
      legalHoldUpdatedAt: "2026-05-01T00:00:00.000Z",
      legalHoldUpdatedByName: "Prior Admin",
      updatedAt: now
    });
  });
});
