import { describe, expect, it } from "vitest";
import {
  runLocalExportPolicyUpdate,
  runLocalSchoolBrandingUpdate,
  runLocalWorkspaceModeUpdate
} from "./enterpriseLocalSettingsUpdates";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-18T06:00:00.000Z";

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

describe("enterprise local settings updates", () => {
  it("normalizes school branding fields and records concise audit evidence", () => {
    const result = runLocalSchoolBrandingUpdate({
      input: {
        displayName: "  North Valley Schools  ",
        logoUrl: "  https://cdn.example.test/logo.svg  ",
        primaryColor: " #0F766E ",
        secondaryColor: " #F8FAFC ",
        accentColor: " ",
        footerNote: "  Teacher reviewed resource  "
      },
      snapshot: snapshot(),
      auditLog: [],
      createAuditLogEntry: auditEntry
    });

    expect(result.snapshot.branding).toMatchObject({
      displayName: "North Valley Schools",
      logoUrl: "https://cdn.example.test/logo.svg",
      primaryColor: "#0f766e",
      secondaryColor: "#f8fafc",
      accentColor: undefined,
      footerNote: "Teacher reviewed resource"
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "branding.updated",
      entityType: "branding",
      entityId: "school-branding",
      metadata: {
        displayName: "North Valley Schools",
        primaryColor: "#0f766e"
      }
    });
  });

  it("normalizes export policy watermark state and timestamps the update", () => {
    const previousAudit = auditEntry("workspace.mode.updated", "workspace", enterpriseSnapshot.user.id);
    const result = runLocalExportPolicyUpdate({
      input: {
        defaultPaperSize: "a4",
        defaultPdfTheme: "low_ink",
        forceSchoolBranding: true,
        allowTeacherPdfThemeOverride: false,
        includeTeacherReviewNote: true,
        includeFooterNote: true,
        watermarkLabel: "   "
      },
      snapshot: snapshot(),
      auditLog: [previousAudit],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.snapshot.exportPolicy).toMatchObject({
      defaultPaperSize: "a4",
      defaultPdfTheme: "low_ink",
      forceSchoolBranding: true,
      allowTeacherPdfThemeOverride: false,
      includeTeacherReviewNote: true,
      includeFooterNote: true,
      watermarkLabel: undefined,
      updatedAt: now
    });
    expect(result.auditLog.map((entry) => entry.action)).toEqual([
      "export.policy.updated",
      "workspace.mode.updated"
    ]);
  });

  it("updates the active workspace mode without changing the user identity", () => {
    const baseSnapshot = snapshot();
    const result = runLocalWorkspaceModeUpdate({
      input: "school",
      snapshot: baseSnapshot,
      auditLog: [],
      createAuditLogEntry: auditEntry
    });

    expect(result.snapshot.user).toMatchObject({
      id: baseSnapshot.user.id,
      email: baseSnapshot.user.email,
      mode: "school"
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "workspace.mode.updated",
      entityType: "workspace",
      entityId: baseSnapshot.user.id,
      metadata: {
        mode: "school",
        previousMode: baseSnapshot.user.mode,
        toMode: "school",
        tenantId: baseSnapshot.tenant.id,
        tenantName: baseSnapshot.tenant.name
      }
    });
  });
});
