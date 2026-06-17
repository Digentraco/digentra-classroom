import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EnterpriseActor } from "./enterpriseActor";

const ownerActor: EnterpriseActor = {
  id: "user_001",
  tenantId: "tenant_northview",
  name: "Avery Coleman",
  email: "avery.coleman@northview.edu",
  roles: ["owner", "school_admin", "curriculum_lead"]
};

let tempDir: string | undefined;
let previousStateFile: string | undefined;

async function loadRepository() {
  vi.resetModules();
  return import("./enterpriseRepository");
}

beforeEach(async () => {
  previousStateFile = process.env.ENTERPRISE_STATE_FILE;
  tempDir = await mkdtemp(path.join(tmpdir(), "digentra-enterprise-test-"));
  process.env.ENTERPRISE_STATE_FILE = path.join(tempDir, "enterprise-state.json");
});

afterEach(async () => {
  vi.resetModules();

  if (previousStateFile === undefined) {
    delete process.env.ENTERPRISE_STATE_FILE;
  } else {
    process.env.ENTERPRISE_STATE_FILE = previousStateFile;
  }

  if (tempDir) {
    await rm(tempDir, { force: true, recursive: true });
  }
});

describe("enterprise repository hardening", () => {
  it("hardens launch approval into an active signed-off tenant", async () => {
    const { hardenEnterpriseLaunchApproval } = await loadRepository();

    const result = await hardenEnterpriseLaunchApproval(
      {
        note: "Vitest launch approval hardening"
      },
      ownerActor
    );

    expect(result.snapshot.tenant.status).toBe("active");
    expect(result.launchEvidence.launchStatus).toBe("signed_off");
    expect(result.launchEvidence.ownerSignOff.status).toBe("signed_off");
    expect(result.launchEvidence.approvalGate.status).toBe("clear");
    expect(result.launchEvidence.approvalGate.criticalRisks).toBe(0);
    expect(result.launchEvidence.approvalGate.remediationActions).toBe(0);
    expect(result.procurementReadiness.status).toBe("ready");
    expect(result.trustEvidence.status).toBe("ready");
    expect(result.trustEvidence.recommendedActions).toEqual([]);
  });

  it("hardens adoption by completing launch milestones and publishing student-visible assignments", async () => {
    const { hardenEnterpriseAdoptionReadiness } = await loadRepository();

    const result = await hardenEnterpriseAdoptionReadiness(
      {
        note: "Vitest adoption readiness hardening"
      },
      ownerActor
    );

    const milestoneStatuses = new Map(
      result.snapshot.customerSuccessPlan.milestones.map((milestone) => [
        milestone.id,
        milestone.status
      ])
    );
    const publishedAssignments = result.snapshot.assignments.filter((assignment) =>
      result.publishedAssignmentIds.includes(assignment.id)
    );

    expect(milestoneStatuses.get("success_launch_gate")).toBe("completed");
    expect(milestoneStatuses.get("success_teacher_enablement")).toBe("completed");
    expect(result.publishedAssignmentIds.length).toBeGreaterThan(0);
    expect(result.skippedAssignmentIds).toEqual([]);
    expect(result.lmsReadiness?.lmsSyncQueue.failed).toBe(0);
    expect(result.snapshot.securityPolicy.allowStudentSelfAccess).toBe(true);
    expect(publishedAssignments).toHaveLength(result.publishedAssignmentIds.length);

    for (const assignment of publishedAssignments) {
      expect(assignment.deliveryStatus).toBe("delivered");
      expect(assignment.studentVisible).toBe(true);
      expect(assignment.approvalStatus).toBe("approved");
      expect(assignment.resource?.governance?.status).toBe("cleared");
    }
  });

  it("hardens renewal readiness and exports a complete enterprise evidence bundle", async () => {
    const {
      createEnterpriseReportExport,
      hardenEnterpriseRenewalReadiness
    } = await loadRepository();

    const renewal = await hardenEnterpriseRenewalReadiness(
      {
        note: "Vitest renewal readiness hardening"
      },
      ownerActor
    );
    const expectedRenewalExports = new Set([
      "renewal_evidence",
      "procurement_readiness",
      "trust_evidence"
    ]);
    const renewalExports = renewal.snapshot.reportExports.filter((report) =>
      renewal.reportExportIds.includes(report.id)
    );

    expect(renewal.renewalEvidence.readinessStatus).toBe("ready");
    expect(renewal.renewalEvidence.requiredActions).toEqual([]);
    expect(renewal.renewalEvidence.riskRegister.critical).toBe(0);
    expect(renewal.reportExportIds).toHaveLength(3);
    expect(renewal.adoptionReadiness.lmsReadiness?.lmsSyncQueue.failed).toBe(0);
    expect(new Set(renewalExports.map((report) => report.reportType))).toEqual(
      expectedRenewalExports
    );

    const snapshotWithBundle = await createEnterpriseReportExport(
      {
        reportType: "enterprise_evidence_bundle",
        format: "json"
      },
      ownerActor
    );
    const bundle = snapshotWithBundle.reportExports[0];

    expect(bundle.reportType).toBe("enterprise_evidence_bundle");
    expect(bundle.status).toBe("completed");
    expect(bundle.recordCount).toBeGreaterThan(
      Math.max(...renewalExports.map((report) => report.recordCount))
    );
    expect(bundle.criticalRiskCount).toBe(0);
    expect(bundle.remediationActionCount).toBe(0);
  });

  it("hardens LMS readiness by retrying failed syncs and completing LMS checklist evidence", async () => {
    const { getEnterpriseSnapshot, hardenEnterpriseLmsReadiness } = await loadRepository();
    const before = await getEnterpriseSnapshot();
    const connectedIntegration = before.integrations.find(
      (integration) => integration.status === "connected"
    );
    const retryableRuns = before.lmsSyncRuns.filter(
      (run) => ["failed", "retrying"].includes(run.status) && run.attempt < run.maxAttempts
    );
    const openLmsChecklist = before.implementationChecklist.filter(
      (item) => item.category === "lms" && item.status !== "completed"
    );

    expect(connectedIntegration).toBeDefined();
    expect(retryableRuns.length).toBeGreaterThan(0);
    expect(openLmsChecklist.length).toBeGreaterThan(0);

    const result = await hardenEnterpriseLmsReadiness(
      {
        integrationId: connectedIntegration?.id,
        note: "Vitest LMS readiness hardening",
        retryFailedRuns: true,
        syncDeliveredAssignments: true,
        completeChecklist: true
      },
      ownerActor
    );
    const retriedRuns = result.snapshot.lmsSyncRuns.filter((run) =>
      result.retriedRunIds.includes(run.id)
    );
    const completedChecklist = result.snapshot.implementationChecklist.filter((item) =>
      result.completedChecklistItemIds.includes(item.id)
    );

    expect(result.integrationId).toBe(connectedIntegration?.id);
    expect(result.retriedRunIds).toHaveLength(retryableRuns.length);
    expect(result.completedChecklistItemIds).toHaveLength(openLmsChecklist.length);
    expect(result.lmsSyncQueue.failed).toBe(0);
    expect(
      retriedRuns.every(
        (run) => run.status === "synced" && run.integrationId === connectedIntegration?.id
      )
    ).toBe(true);
    expect(completedChecklist.every((item) => item.status === "completed")).toBe(true);
    expect(result.procurementReadiness.evidenceItems.length).toBeGreaterThan(0);
    expect(result.trustEvidence.controls.length).toBeGreaterThan(0);
  });
});
