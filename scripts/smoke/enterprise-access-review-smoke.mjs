import {
  assert,
  printSmokeResult,
  readJson,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-access-review-smoke" });

  try {
    const snapshotResponse = await request(api.baseUrl, "/api/enterprise/snapshot", {
      requestPrefix: "access_review_smoke"
    });
    assert(snapshotResponse.status === 200, `Snapshot expected 200, got ${snapshotResponse.status}.`);

    const teacherRole = snapshotResponse.payload.snapshot.rolePermissions.find(
      (item) => item.role === "teacher"
    );
    assert(teacherRole, "Teacher role permissions were not found.");

    const privilegedTeacherRole = await request(api.baseUrl, "/api/enterprise/access-control/roles/teacher", {
      method: "PATCH",
      body: {
        permissions: Array.from(new Set([...teacherRole.permissions, "security.manage"]))
      },
      requestPrefix: "access_review_smoke"
    });
    assert(
      privilegedTeacherRole.status === 200,
      `Privileged teacher role update expected 200, got ${privilegedTeacherRole.status}.`
    );

    const createReview = await request(api.baseUrl, "/api/enterprise/access-control/reviews", {
      method: "POST",
      body: {},
      requestPrefix: "access_review_smoke"
    });
    assert(createReview.status === 201, `Create access review expected 201, got ${createReview.status}.`);

    const review = createReview.payload.review;
    assert(review?.id, "Access review response did not include a review id.");
    assert(review.status === "open", "New access review should be open.");
    assert(review.privilegedAccounts >= 1, "Access review did not count privileged accounts.");
    assert(review.activeSessions >= 1, "Access review did not count active sessions.");

    const criticalFindingIds = review.findings
      .filter((finding) => finding.severity === "critical")
      .map((finding) => finding.id);
    assert(criticalFindingIds.length >= 1, "Access review did not create a critical finding.");
    assert(
      review.findings.some((finding) => finding.userType === "role" && /teacher/.test(finding.issue)),
      "Access review did not flag the privileged teacher role."
    );

    const completeWithoutNote = await request(
      api.baseUrl,
      `/api/enterprise/access-control/reviews/${encodeURIComponent(review.id)}/complete`,
      {
        method: "POST",
        body: {},
        requestPrefix: "access_review_smoke"
      }
    );
    assert(
      completeWithoutNote.status === 400,
      `Access review completion without note expected 400, got ${completeWithoutNote.status}.`
    );

    const completeWithOpenCritical = await request(
      api.baseUrl,
      `/api/enterprise/access-control/reviews/${encodeURIComponent(review.id)}/complete`,
      {
        method: "POST",
        body: {
          completionNote: "Access review smoke attestation attempted before critical resolution."
        },
        requestPrefix: "access_review_smoke"
      }
    );
    assert(
      completeWithOpenCritical.status === 409,
      `Access review completion with open critical finding expected 409, got ${completeWithOpenCritical.status}.`
    );

    const completeReview = await request(
      api.baseUrl,
      `/api/enterprise/access-control/reviews/${encodeURIComponent(review.id)}/complete`,
      {
        method: "POST",
        body: {
          completionNote: "Access review smoke resolved critical findings and attested access.",
          resolvedFindingIds: criticalFindingIds
        },
        requestPrefix: "access_review_smoke"
      }
    );
    assert(completeReview.status === 200, `Complete access review expected 200, got ${completeReview.status}.`);
    assert(completeReview.payload.review?.status === "completed", "Access review was not completed.");
    assert(
      completeReview.payload.review?.resolvedFindingCount >= criticalFindingIds.length,
      "Completed access review did not resolve critical findings."
    );

    const state = await readJson(api.stateFile);
    const persistedReview = state.snapshot.accessReviews.find((item) => item.id === review.id);
    const createdAudit = state.auditLog.find(
      (entry) => entry.action === "access.review.created" && entry.entityId === review.id
    );
    const completedAudit = state.auditLog.find(
      (entry) => entry.action === "access.review.completed" && entry.entityId === review.id
    );
    const notification = state.snapshot.adminNotifications.find((item) => item.entityId === review.id);

    assert(persistedReview?.status === "completed", "Persisted access review was not completed.");
    assert(createdAudit?.metadata?.findingCount >= criticalFindingIds.length, "Create audit missing finding count.");
    assert(completedAudit?.metadata?.resolvedFindingCount >= criticalFindingIds.length, "Complete audit missing resolved count.");
    assert(notification?.category === "security", "Access review notification was not recorded.");

    printSmokeResult({
      completeWithOpenCritical: completeWithOpenCritical.status,
      completeWithoutNote: completeWithoutNote.status,
      criticalFindings: criticalFindingIds.length,
      reviewId: review.id,
      status: persistedReview.status
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
