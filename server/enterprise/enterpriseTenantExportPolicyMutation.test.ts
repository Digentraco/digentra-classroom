import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  normalizeExportPolicy,
  runTenantExportPolicyUpdateWorkflow,
  tenantExportPolicyUpdatedAuditMetadata
} from "./enterpriseTenantExportPolicyMutation";

const now = new Date("2026-06-15T12:00:00.000Z");

const actor = {
  id: "admin_unit",
  tenantId: "tenant_unit"
};

function stateFile(tenantId = "tenant_unit"): EnterpriseStateFile {
  return {
    auditLog: [],
    schemaVersion: 1,
    snapshot: {
      exportPolicy: normalizeExportPolicy(undefined),
      tenant: {
        id: tenantId
      }
    } as EnterpriseSnapshot,
    updatedAt: now.toISOString()
  };
}

function createAuditLogEntry(
  auditActor: typeof actor,
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    action,
    actorId: auditActor.id,
    actorName: "Admin Unit",
    actorRoles: ["school_admin"],
    createdAt: now.toISOString(),
    entityId,
    entityType,
    id: `audit_${action}`,
    metadata,
    tenantId: auditActor.tenantId
  };
}

describe("enterprise tenant export policy mutation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("normalizes export policy defaults and watermark labels", () => {
    const policy = normalizeExportPolicy({
      defaultPaperSize: "a4",
      watermarkLabel: "  District copy  "
    });

    expect(policy).toMatchObject({
      defaultPaperSize: "a4",
      watermarkLabel: "District copy"
    });
    expect(policy.defaultPdfTheme).toBeDefined();
  });

  it("updates tenant export policy with audit evidence", async () => {
    let state = stateFile();

    const result = await runTenantExportPolicyUpdateWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(scopedActor).toBe(actor);
          expect(tenantId).toBe(actor.tenantId);
        },
        createAuditLogEntry,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        allowTeacherPdfThemeOverride: false,
        defaultPaperSize: "a4",
        defaultPdfTheme: "low_ink",
        forceSchoolBranding: true,
        includeFooterNote: true,
        includeTeacherReviewNote: true,
        watermarkLabel: "  District copy  "
      }
    });

    expect(result.exportPolicy).toMatchObject({
      allowTeacherPdfThemeOverride: false,
      defaultPaperSize: "a4",
      defaultPdfTheme: "low_ink",
      forceSchoolBranding: true,
      watermarkLabel: "District copy",
      updatedAt: now.toISOString()
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "export.policy.updated",
      entityId: "tenant-export-policy",
      metadata: tenantExportPolicyUpdatedAuditMetadata(result.exportPolicy)
    });
  });

  it("updates tenant export policy from the authoritative base snapshot when file state is stale", async () => {
    let state = stateFile("other_tenant");
    const baseSnapshot = {
      ...state.snapshot,
      tenant: { id: "tenant_unit" }
    } as EnterpriseSnapshot;

    const result = await runTenantExportPolicyUpdateWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        allowTeacherPdfThemeOverride: false,
        defaultPaperSize: "a4",
        defaultPdfTheme: "low_ink",
        forceSchoolBranding: true,
        includeFooterNote: true,
        includeTeacherReviewNote: true
      }
    });

    expect(result.tenant.id).toBe("tenant_unit");
    expect(result.exportPolicy).toMatchObject({
      defaultPaperSize: "a4",
      defaultPdfTheme: "low_ink",
      forceSchoolBranding: true
    });
  });

  it("rejects export policy updates outside tenant scope", async () => {
    let state = stateFile("other_tenant");
    const createAudit = vi.fn(createAuditLogEntry);

    await expect(
      runTenantExportPolicyUpdateWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: (scopedActor, tenantId) => {
            if (tenantId !== scopedActor.tenantId) {
              throw new Error("Tenant mismatch");
            }
          },
          createAuditLogEntry: createAudit,
          updateState: async (mutator) => {
            state = mutator(state);
            return state;
          }
        },
        request: {
          allowTeacherPdfThemeOverride: true,
          defaultPaperSize: "letter",
          defaultPdfTheme: "clean",
          forceSchoolBranding: false,
          includeFooterNote: true,
          includeTeacherReviewNote: true
        }
      })
    ).rejects.toThrow("Tenant mismatch");
    expect(createAudit).not.toHaveBeenCalled();
  });
});
