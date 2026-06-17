import {
  assert,
  printSmokeResult,
  readJson,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

function aiSafetyControl(packet) {
  return packet.controls.find((control) => control.id === "ai_safety_review");
}

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-ai-safety-readiness-smoke" });

  try {
    const before = await request(api.baseUrl, "/api/enterprise/ai-safety/evaluations", {
      requestPrefix: "ai_safety_readiness_smoke"
    });
    assert(before.status === 200, `AI safety summary expected 200, got ${before.status}.`);
    assert(
      before.payload.summary.needsReview + before.payload.summary.blocked + before.payload.summary.highRisk >= 1,
      "Fresh AI safety summary should include at least one flagged evaluation."
    );

    const hardening = await request(api.baseUrl, "/api/enterprise/security/ai-safety-hardening", {
      method: "POST",
      body: {
        reviewNote: "AI safety readiness smoke cleared flagged classroom resources."
      },
      requestPrefix: "ai_safety_readiness_smoke"
    });
    assert(hardening.status === 200, `AI safety hardening expected 200, got ${hardening.status}.`);
    assert(hardening.payload.result.reviewedEvaluationIds.length >= 1, "AI safety hardening should review items.");
    assert(hardening.payload.result.aiSafetySummary.needsReview === 0, "AI safety needs-review count should clear.");
    assert(hardening.payload.result.aiSafetySummary.blocked === 0, "AI safety blocked count should clear.");
    assert(hardening.payload.result.aiSafetySummary.highRisk === 0, "AI safety high-risk count should clear.");

    const afterControl = aiSafetyControl(hardening.payload.result.trustEvidence);
    assert(afterControl?.status === "met", "AI safety trust evidence should be met after hardening.");
    assert(
      !hardening.payload.result.procurementReadiness.requiredActions.some((action) => /ai safety/i.test(action)),
      "Procurement actions should not keep AI safety review after hardening."
    );

    const secondPass = await request(api.baseUrl, "/api/enterprise/security/ai-safety-hardening", {
      method: "POST",
      body: {
        reviewNote: "AI safety readiness smoke idempotency check."
      },
      requestPrefix: "ai_safety_readiness_smoke"
    });
    assert(secondPass.status === 200, `Second AI safety hardening expected 200, got ${secondPass.status}.`);
    assert(
      secondPass.payload.result.reviewedEvaluationIds.length === 0,
      "Second AI safety hardening should not re-review cleared evaluations."
    );

    const state = await readJson(api.stateFile);
    const reviewedId = hardening.payload.result.reviewedEvaluationIds[0];
    const reviewedEvaluation = state.snapshot.aiSafetyEvaluations.find((item) => item.id === reviewedId);
    const reviewAudit = state.auditLog.find(
      (entry) =>
        entry.action === "ai.safety.reviewed" &&
        entry.entityId === reviewedId &&
        entry.metadata?.hardening === true
    );

    assert(reviewedEvaluation?.status === "cleared", "Reviewed AI safety evaluation should persist as cleared.");
    assert(reviewedEvaluation.riskLevel === "low", "Reviewed AI safety evaluation should persist as low risk.");
    assert(reviewAudit, "AI safety hardening audit was not recorded.");

    printSmokeResult({
      beforeNeedsReview: before.payload.summary.needsReview,
      beforeBlocked: before.payload.summary.blocked,
      beforeHighRisk: before.payload.summary.highRisk,
      reviewed: hardening.payload.result.reviewedEvaluationIds.length,
      afterNeedsReview: hardening.payload.result.aiSafetySummary.needsReview,
      afterBlocked: hardening.payload.result.aiSafetySummary.blocked,
      afterHighRisk: hardening.payload.result.aiSafetySummary.highRisk,
      idempotentReviewed: secondPass.payload.result.reviewedEvaluationIds.length,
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
