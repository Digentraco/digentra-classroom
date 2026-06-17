import { describe, expect, it } from "vitest";
import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import { runLocalRosterImportIssueUpdate } from "./enterpriseLocalRosterImportIssueUpdate";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSnapshot,
  RosterImportIssueQueueItem
} from "./types";

const now = "2026-06-18T01:00:00.000Z";

function rosterIssue(): RosterImportIssueQueueItem {
  return {
    id: "issue_test",
    tenantId: enterpriseSnapshot.tenant.id,
    importRunId: "import_run_test",
    issue: {
      rowType: "student",
      rowIndex: 2,
      level: "warning",
      field: "email",
      message: "Student email is missing."
    },
    status: "open",
    createdAt: "2026-06-17T10:00:00.000Z"
  };
}

function snapshot(): EnterpriseSnapshot {
  return {
    ...structuredClone(enterpriseSnapshot),
    rosterImportIssueQueue: [rosterIssue()]
  };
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

describe("enterprise local roster import issue update", () => {
  it("updates issue status, resolution metadata, and audit evidence", () => {
    const result = runLocalRosterImportIssueUpdate({
      input: {
        id: "issue_test",
        status: "resolved",
        resolutionNote: "  Corrected in SIS.  "
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry,
      recomputeSnapshot: recomputeApprovalQueue
    });
    const issue = result.snapshot.rosterImportIssueQueue[0];

    expect(issue).toMatchObject({
      id: "issue_test",
      status: "resolved",
      updatedAt: now,
      resolvedAt: now,
      resolvedByName: enterpriseSnapshot.user.name,
      resolutionNote: "Corrected in SIS."
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "roster.import_issue.updated",
      entityType: "roster_import",
      entityId: "issue_test",
      metadata: {
        status: "resolved",
        resolutionNote: "Corrected in SIS."
      }
    });
  });

  it("records null resolution notes and preserves unmatched issues", () => {
    const baseSnapshot = snapshot();
    const result = runLocalRosterImportIssueUpdate({
      input: {
        id: "missing_issue",
        status: "ignored"
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry,
      recomputeSnapshot: recomputeApprovalQueue
    });

    expect(result.snapshot.rosterImportIssueQueue).toEqual(baseSnapshot.rosterImportIssueQueue);
    expect(result.auditLog[0].metadata).toMatchObject({
      status: "ignored",
      resolutionNote: null
    });
  });
});
