import {
  assert,
  printSmokeResult,
  readJson,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-adoption-readiness-smoke" });

  try {
    const before = await request(api.baseUrl, "/api/enterprise/snapshot", {
      requestPrefix: "adoption_readiness_smoke"
    });
    assert(before.status === 200, `Snapshot expected 200, got ${before.status}.`);

    const beforeOpenMilestones = before.payload.snapshot.customerSuccessPlan.milestones.filter(
      (milestone) => milestone.status !== "completed"
    );
    const beforeUndeliveredAssignments = before.payload.snapshot.assignments.filter(
      (assignment) =>
        assignment.deliveryStatus !== "delivered" &&
        assignment.deliveryStatus !== "closed" &&
        !assignment.studentVisible
    );
    assert(beforeOpenMilestones.length >= 1, "Seed should include open customer success milestones.");
    assert(beforeUndeliveredAssignments.length >= 1, "Seed should include assignments waiting for delivery.");

    const hardening = await request(api.baseUrl, "/api/enterprise/adoption/readiness-hardening", {
      method: "POST",
      body: {
        note: "Adoption readiness smoke completed launch handoff and assignment delivery.",
        activateBilling: true,
        acknowledgeWarnings: true,
        acknowledgeCriticalRisks: true,
        publishAssignments: true,
        completeTeacherEnablement: true,
        syncAssignmentsToLms: true
      },
      requestPrefix: "adoption_readiness_smoke"
    });
    assert(hardening.status === 200, `Adoption readiness hardening expected 200, got ${hardening.status}.`);
    assert(
      hardening.payload.result.launchEvidence.launchStatus === "signed_off",
      "Adoption readiness should sign off launch first."
    );
    assert(
      hardening.payload.result.completedMilestoneIds.includes("success_launch_gate"),
      "Adoption readiness should complete the launch gate milestone."
    );
    assert(
      hardening.payload.result.completedMilestoneIds.includes("success_teacher_enablement"),
      "Adoption readiness should complete teacher enablement."
    );
    assert(
      hardening.payload.result.publishedAssignmentIds.length >= 1,
      "Adoption readiness should publish at least one classroom assignment."
    );
    assert(
      hardening.payload.result.lmsReadiness?.retriedRunIds.length >= 1,
      "Adoption readiness should reconcile retryable LMS sync evidence."
    );

    const publishedAssignments = hardening.payload.result.snapshot.assignments.filter((assignment) =>
      hardening.payload.result.publishedAssignmentIds.includes(assignment.id)
    );
    assert(
      publishedAssignments.every(
        (assignment) => assignment.deliveryStatus === "delivered" && assignment.studentVisible
      ),
      "Published assignments should be delivered and student visible."
    );

    const targetedMilestones = hardening.payload.result.snapshot.customerSuccessPlan.milestones.filter((milestone) =>
      ["success_launch_gate", "success_teacher_enablement"].includes(milestone.id)
    );
    assert(
      targetedMilestones.every((milestone) => milestone.status === "completed"),
      "Targeted customer success milestones should be completed."
    );
    assert(hardening.payload.result.procurementReadiness.status === "ready", "Procurement should stay ready.");
    assert(hardening.payload.result.trustEvidence.status === "ready", "Trust evidence should stay ready.");

    const secondPass = await request(api.baseUrl, "/api/enterprise/adoption/readiness-hardening", {
      method: "POST",
      body: {
        note: "Adoption readiness smoke idempotency check.",
        activateBilling: true,
        acknowledgeWarnings: true,
        acknowledgeCriticalRisks: true,
        publishAssignments: true,
        completeTeacherEnablement: true,
        syncAssignmentsToLms: true
      },
      requestPrefix: "adoption_readiness_smoke"
    });
    assert(secondPass.status === 200, `Second adoption readiness hardening expected 200, got ${secondPass.status}.`);
    assert(
      secondPass.payload.result.completedMilestoneIds.length === 0,
      "Second adoption pass should not recomplete milestones."
    );
    assert(
      secondPass.payload.result.publishedAssignmentIds.length === 0,
      "Second adoption pass should not republish assignments."
    );

    const state = await readJson(api.stateFile);
    const milestoneAudit = state.auditLog.find((entry) => entry.action === "success.milestone.updated");
    const assignmentAudit = state.auditLog.find(
      (entry) => entry.action === "assignment.delivery.updated" && entry.metadata?.action === "publish"
    );

    assert(milestoneAudit, "Adoption hardening should record milestone audit evidence.");
    assert(assignmentAudit, "Adoption hardening should record assignment delivery audit evidence.");

    printSmokeResult({
      beforeOpenMilestones: beforeOpenMilestones.length,
      beforeUndeliveredAssignments: beforeUndeliveredAssignments.length,
      completedMilestones: hardening.payload.result.completedMilestoneIds.length,
      publishedAssignments: hardening.payload.result.publishedAssignmentIds.length,
      skippedAssignments: hardening.payload.result.skippedAssignmentIds.length,
      lmsRetriedRuns: hardening.payload.result.lmsReadiness?.retriedRunIds.length ?? 0,
      lmsFailedAfter: hardening.payload.result.lmsReadiness?.lmsSyncQueue.failed ?? 0,
      launchStatus: hardening.payload.result.launchEvidence.launchStatus,
      procurementStatus: hardening.payload.result.procurementReadiness.status,
      trustStatus: hardening.payload.result.trustEvidence.status,
      idempotentMilestones: secondPass.payload.result.completedMilestoneIds.length,
      idempotentAssignments: secondPass.payload.result.publishedAssignmentIds.length
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
