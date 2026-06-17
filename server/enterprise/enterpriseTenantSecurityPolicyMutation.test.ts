import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseSnapshot,
  UpdateTenantSecurityInput
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  buildTenantSecurityPolicyUpdate,
  normalizeAllowedEmailDomains,
  runTenantSecurityPolicyUpdateWorkflow,
  tenantSecurityPolicyUpdatedAuditMetadata
} from "./enterpriseTenantSecurityPolicyMutation";

function request(overrides: Partial<UpdateTenantSecurityInput> = {}): UpdateTenantSecurityInput {
  return {
    allowedEmailDomains: ["@School.edu", "school.edu", " district.org "],
    allowStudentSelfAccess: false,
    dataRetentionDays: 365,
    defaultTemplateVisibility: "school",
    legalHoldEnabled: false,
    requireApprovalBeforeSharing: true,
    ...overrides
  };
}

function snapshotFixture(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    ...enterpriseSnapshot,
    tenant: {
      ...enterpriseSnapshot.tenant,
      id: "tenant_unit"
    },
    ...overrides
  };
}

function stateFile(snapshot: EnterpriseSnapshot): EnterpriseStateFile {
  return {
    schemaVersion: 1,
    updatedAt: "2026-06-15T00:00:00.000Z",
    snapshot,
    auditLog: []
  };
}

function auditEntry(input: {
  action: AuditAction;
  actor: { id: string; name: string; tenantId: string };
  entityId?: string;
  entityType: AuditLogEntry["entityType"];
  metadata?: AuditLogEntry["metadata"];
}): AuditLogEntry {
  return {
    action: input.action,
    actorId: input.actor.id,
    actorName: input.actor.name,
    actorRoles: ["owner"],
    createdAt: "2026-06-15T00:00:00.000Z",
    entityId: input.entityId,
    entityType: input.entityType,
    id: "audit_security_policy",
    metadata: input.metadata,
    tenantId: input.actor.tenantId
  };
}

describe("enterprise tenant security policy mutation", () => {
  it("normalizes allowed email domains and emits compact audit metadata", () => {
    const policy = buildTenantSecurityPolicyUpdate({
      actor: { name: "Security Admin" },
      now: "2026-06-15T12:00:00.000Z",
      request: request({
        legalHoldEnabled: true,
        legalHoldReason: " District matter "
      }),
      snapshot: snapshotFixture({
        securityPolicy: {
          ...enterpriseSnapshot.securityPolicy,
          legalHoldEnabled: false
        }
      })
    });

    expect(normalizeAllowedEmailDomains(["@Example.edu", " example.edu ", ""])).toEqual([
      "example.edu"
    ]);
    expect(policy).toMatchObject({
      allowedEmailDomains: ["school.edu", "district.org"],
      legalHoldEnabled: true,
      legalHoldReason: "District matter",
      legalHoldUpdatedAt: "2026-06-15T12:00:00.000Z",
      legalHoldUpdatedByName: "Security Admin",
      updatedAt: "2026-06-15T12:00:00.000Z"
    });
    expect(tenantSecurityPolicyUpdatedAuditMetadata(policy)).toEqual({
      allowStudentSelfAccess: false,
      allowedEmailDomains: "school.edu,district.org",
      dataRetentionDays: 365,
      defaultTemplateVisibility: "school",
      domainCount: 2,
      legalHoldEnabled: true,
      legalHoldReason: "District matter",
      requireApprovalBeforeSharing: true
    });
  });

  it("preserves legal hold audit ownership when the hold is unchanged", () => {
    const policy = buildTenantSecurityPolicyUpdate({
      actor: { name: "Security Admin" },
      now: "2026-06-15T12:00:00.000Z",
      request: request({
        legalHoldEnabled: true,
        legalHoldReason: "Existing hold"
      }),
      snapshot: snapshotFixture({
        securityPolicy: {
          ...enterpriseSnapshot.securityPolicy,
          legalHoldEnabled: true,
          legalHoldReason: "Existing hold",
          legalHoldUpdatedAt: "2026-06-10T00:00:00.000Z",
          legalHoldUpdatedByName: "Legal Ops"
        }
      })
    });

    expect(policy.legalHoldUpdatedAt).toBe("2026-06-10T00:00:00.000Z");
    expect(policy.legalHoldUpdatedByName).toBe("Legal Ops");
    expect(policy.updatedAt).toBe("2026-06-15T12:00:00.000Z");
  });

  it("runs policy updates against live state before writing audit evidence", async () => {
    const actor = { id: "user_security", name: "Security Admin", tenantId: "tenant_unit" };
    let state = stateFile(snapshotFixture({
      securityPolicy: {
        ...enterpriseSnapshot.securityPolicy,
        legalHoldEnabled: false
      }
    }));

    const snapshot = await runTenantSecurityPolicyUpdateWorkflow({
      actor,
      dependencies: {
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata) =>
          auditEntry({
            action,
            actor: auditActor,
            entityId,
            entityType,
            metadata
          }),
        now: () => "2026-06-15T12:00:00.000Z",
        updateState: async (mutator) => {
          state = {
            ...state,
            snapshot: {
              ...state.snapshot,
              securityPolicy: {
                ...state.snapshot.securityPolicy,
                legalHoldEnabled: true,
                legalHoldReason: "Live hold",
                legalHoldUpdatedAt: "2026-06-14T00:00:00.000Z",
                legalHoldUpdatedByName: "Legal Ops"
              }
            }
          };
          state = mutator(state);
          return state;
        }
      },
      request: request({
        legalHoldEnabled: true,
        legalHoldReason: "Live hold"
      })
    });

    expect(snapshot.securityPolicy).toMatchObject({
      legalHoldEnabled: true,
      legalHoldReason: "Live hold",
      legalHoldUpdatedAt: "2026-06-14T00:00:00.000Z",
      legalHoldUpdatedByName: "Legal Ops",
      updatedAt: "2026-06-15T12:00:00.000Z"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "tenant.security.updated",
      entityId: "security-policy",
      entityType: "enterprise",
      metadata: {
        allowedEmailDomains: "school.edu,district.org",
        domainCount: 2,
        legalHoldEnabled: true,
        legalHoldReason: "Live hold"
      }
    });
  });
});
