import {
  assert,
  printSmokeResult,
  readJson,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

function launchReadinessControl(packet) {
  return packet.controls.find((control) => control.id === "launch_readiness");
}

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-launch-readiness-smoke" });

  try {
    const before = await request(api.baseUrl, "/api/enterprise/snapshot", {
      requestPrefix: "launch_readiness_smoke"
    });
    assert(before.status === 200, `Snapshot expected 200, got ${before.status}.`);
    assert(
      before.payload.snapshot.launchReadiness.blockers >= 1 ||
        before.payload.snapshot.launchReadiness.warnings >= 1,
      "Fresh launch readiness should have at least one blocker or warning to harden."
    );

    const hardening = await request(api.baseUrl, "/api/enterprise/implementation/launch-readiness-hardening", {
      method: "POST",
      body: {
        note: "Launch readiness smoke completed rollout readiness evidence.",
        activateBilling: true
      },
      requestPrefix: "launch_readiness_smoke"
    });
    assert(hardening.status === 200, `Launch readiness hardening expected 200, got ${hardening.status}.`);
    assert(
      hardening.payload.result.completedChecklistItemIds.length >= 1,
      "Launch hardening should complete required checklist items."
    );
    assert(hardening.payload.result.approvedApprovalIds.length >= 1, "Launch hardening should approve pending review.");
    assert(hardening.payload.result.completedReviewTaskIds.length >= 1, "Launch hardening should complete review tasks.");
    assert(hardening.payload.result.billingActivated === true, "Launch hardening should activate billing readiness.");
    assert(hardening.payload.result.snapshot.launchReadiness.blockers === 0, "Launch blockers should be cleared.");
    assert(hardening.payload.result.snapshot.launchReadiness.ready === true, "Launch readiness should be ready.");

    const launchControl = launchReadinessControl(hardening.payload.result.trustEvidence);
    assert(launchControl?.status === "met", "Launch readiness trust evidence should be met after hardening.");
    assert(
      !hardening.payload.result.procurementReadiness.requiredActions.some((action) => /launch readiness/i.test(action)),
      "Procurement actions should not keep launch readiness after hardening."
    );

    const secondPass = await request(api.baseUrl, "/api/enterprise/implementation/launch-readiness-hardening", {
      method: "POST",
      body: {
        note: "Launch readiness smoke idempotency check.",
        activateBilling: true
      },
      requestPrefix: "launch_readiness_smoke"
    });
    assert(secondPass.status === 200, `Second launch hardening expected 200, got ${secondPass.status}.`);
    assert(
      secondPass.payload.result.completedChecklistItemIds.length === 0,
      "Second launch hardening should not recomplete checklist items."
    );
    assert(
      secondPass.payload.result.approvedApprovalIds.length === 0,
      "Second launch hardening should not reapprove approvals."
    );
    assert(secondPass.payload.result.billingActivated === false, "Second launch hardening should not reactivate billing.");

    const state = await readJson(api.stateFile);
    const implementationAudit = state.auditLog.find((entry) => entry.action === "implementation.step.updated");
    const approvalAudit = state.auditLog.find((entry) => entry.action === "approval.status.updated");
    const reviewTaskAudit = state.auditLog.find((entry) => entry.action === "review.task.completed");
    const billingAudit = state.auditLog.find((entry) => entry.action === "billing.plan.updated");

    assert(implementationAudit, "Launch hardening should record implementation audit evidence.");
    assert(approvalAudit, "Launch hardening should record approval audit evidence.");
    assert(reviewTaskAudit, "Launch hardening should record review task audit evidence.");
    assert(billingAudit, "Launch hardening should record billing audit evidence.");

    printSmokeResult({
      beforeBlockers: before.payload.snapshot.launchReadiness.blockers,
      beforeWarnings: before.payload.snapshot.launchReadiness.warnings,
      completedChecklistItems: hardening.payload.result.completedChecklistItemIds.length,
      approvedApprovals: hardening.payload.result.approvedApprovalIds.length,
      completedReviewTasks: hardening.payload.result.completedReviewTaskIds.length,
      billingActivated: hardening.payload.result.billingActivated,
      afterBlockers: hardening.payload.result.snapshot.launchReadiness.blockers,
      afterReady: hardening.payload.result.snapshot.launchReadiness.ready,
      idempotentChecklistItems: secondPass.payload.result.completedChecklistItemIds.length,
      requiredActions: hardening.payload.result.procurementReadiness.requiredActions.length
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
