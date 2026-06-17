import {
  assert,
  printSmokeResult,
  readJson,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

function accessReviewControl(packet) {
  return packet.controls.find((control) => control.id === "access_review");
}

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-access-review-readiness-smoke" });

  try {
    const before = await request(api.baseUrl, "/api/enterprise/reports/trust-evidence", {
      requestPrefix: "access_review_readiness_smoke"
    });
    assert(before.status === 200, `Trust evidence before hardening expected 200, got ${before.status}.`);

    const beforeControl = accessReviewControl(before.payload.packet);
    assert(beforeControl, "Trust evidence should include access review control.");
    assert(
      ["met", "needs_attention"].includes(beforeControl.status),
      `Access review control expected met or needs_attention, got ${beforeControl.status}.`
    );
    const alreadyHardened = beforeControl.status === "met";

    if (!alreadyHardened) {
      assert(
        /access review/i.test(beforeControl.action ?? ""),
        "Access review control should recommend completing a review."
      );
    }

    const hardening = await request(api.baseUrl, "/api/enterprise/security/access-review-hardening", {
      method: "POST",
      body: {
        completionNote: "Access review readiness smoke completed procurement recertification."
      },
      requestPrefix: "access_review_readiness_smoke"
    });
    assert(hardening.status === 200, `Access review hardening expected 200, got ${hardening.status}.`);
    assert(hardening.payload.review?.status === "completed", "Access review should be completed.");
    assert(
      hardening.payload.createdReview === !alreadyHardened,
      alreadyHardened
        ? "Hardening should not create a duplicate review when evidence already exists."
        : "First hardening pass should create a review."
    );
    assert(
      hardening.payload.completedReview === !alreadyHardened,
      alreadyHardened
        ? "Hardening should not complete a duplicate review when evidence already exists."
        : "First hardening pass should complete a review."
    );

    const afterControl = accessReviewControl(hardening.payload.trustEvidence);
    assert(afterControl?.status === "met", "Access review trust evidence should be met after hardening.");
    assert(
      !hardening.payload.procurementReadiness.requiredActions.some((action) => /access review/i.test(action)),
      "Procurement actions should not keep access review after hardening."
    );

    const secondPass = await request(api.baseUrl, "/api/enterprise/security/access-review-hardening", {
      method: "POST",
      body: {
        completionNote: "Access review readiness smoke idempotency check."
      },
      requestPrefix: "access_review_readiness_smoke"
    });
    assert(secondPass.status === 200, `Second access review hardening expected 200, got ${secondPass.status}.`);
    assert(secondPass.payload.createdReview === false, "Second hardening pass should not create a review.");
    assert(secondPass.payload.completedReview === false, "Second hardening pass should not complete a review.");
    assert(secondPass.payload.review?.id === hardening.payload.review.id, "Second pass should return the completed review.");

    const resultSnapshot = hardening.payload.snapshot;
    const persistedReview = resultSnapshot.accessReviews.find(
      (item) => item.id === hardening.payload.review.id
    );

    assert(persistedReview?.status === "completed", "Hardened access review should persist as completed.");

    if (!alreadyHardened) {
      const state = await readJson(api.stateFile);
      const createdAudit = state.auditLog.find(
        (entry) => entry.action === "access.review.created" && entry.entityId === hardening.payload.review.id
      );
      const completedAudit = state.auditLog.find(
        (entry) => entry.action === "access.review.completed" && entry.entityId === hardening.payload.review.id
      );

      assert(createdAudit, "Access review hardening should record create audit evidence.");
      assert(completedAudit, "Access review hardening should record completion audit evidence.");
    }

    printSmokeResult({
      before: beforeControl.status,
      after: afterControl.status,
      reviewId: persistedReview.id,
      createdReview: hardening.payload.createdReview,
      completedReview: hardening.payload.completedReview,
      idempotentCreatedReview: secondPass.payload.createdReview,
      idempotentCompletedReview: secondPass.payload.completedReview,
      requiredActions: hardening.payload.procurementReadiness.requiredActions.length
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
