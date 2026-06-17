import {
  assert,
  printSmokeResult,
  readJson,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-lms-readiness-smoke" });

  try {
    const before = await request(api.baseUrl, "/api/enterprise/snapshot", {
      requestPrefix: "lms_readiness_smoke"
    });
    assert(before.status === 200, `Snapshot expected 200, got ${before.status}.`);

    const connectedIntegration = before.payload.snapshot.integrations.find(
      (integration) => integration.status === "connected"
    );
    const retryableRuns = before.payload.snapshot.lmsSyncRuns.filter(
      (run) => ["failed", "retrying"].includes(run.status) && run.attempt < run.maxAttempts
    );
    const openLmsChecklist = before.payload.snapshot.implementationChecklist.filter(
      (item) => item.category === "lms" && item.status !== "completed"
    );

    assert(connectedIntegration, "Seed should include a connected LMS integration.");
    assert(retryableRuns.length >= 1, "Seed should include retryable LMS sync evidence.");
    assert(openLmsChecklist.length >= 1, "Seed should include an open LMS checklist item.");

    const hardening = await request(api.baseUrl, "/api/enterprise/lms/readiness-hardening", {
      method: "POST",
      body: {
        integrationId: connectedIntegration.id,
        note: "LMS readiness smoke reconciled failed syncs and checklist evidence.",
        retryFailedRuns: true,
        syncDeliveredAssignments: true,
        completeChecklist: true
      },
      requestPrefix: "lms_readiness_smoke"
    });
    assert(hardening.status === 200, `LMS readiness hardening expected 200, got ${hardening.status}.`);
    assert(
      hardening.payload.result.integrationId === connectedIntegration.id,
      "LMS readiness should use the connected integration."
    );
    assert(
      hardening.payload.result.retriedRunIds.length === retryableRuns.length,
      "LMS readiness should retry every retryable failed run."
    );
    assert(
      hardening.payload.result.completedChecklistItemIds.length === openLmsChecklist.length,
      "LMS readiness should complete required LMS checklist items."
    );
    assert(
      hardening.payload.result.lmsSyncQueue.failed === 0,
      "LMS readiness should clear failed LMS sync queue count."
    );

    const state = await readJson(api.stateFile);
    const retriedRuns = state.snapshot.lmsSyncRuns.filter((run) =>
      hardening.payload.result.retriedRunIds.includes(run.id)
    );
    const completedChecklist = state.snapshot.implementationChecklist.filter((item) =>
      hardening.payload.result.completedChecklistItemIds.includes(item.id)
    );
    const readinessAudit = state.auditLog.find(
      (entry) => entry.action === "lms.readiness_hardened"
    );

    assert(
      retriedRuns.every((run) => run.status === "synced" && run.integrationId === connectedIntegration.id),
      "Retried LMS runs should be synced through the connected integration."
    );
    assert(
      completedChecklist.every((item) => item.status === "completed"),
      "Completed LMS checklist items should be persisted."
    );
    assert(readinessAudit, "LMS readiness hardening audit evidence should be recorded.");
    assert(
      hardening.payload.result.procurementReadiness.evidenceItems.length > 0,
      "LMS readiness should return procurement evidence for refreshed admin state."
    );
    assert(
      hardening.payload.result.trustEvidence.controls.length > 0,
      "LMS readiness should return trust controls for refreshed admin state."
    );

    const secondPass = await request(api.baseUrl, "/api/enterprise/lms/readiness-hardening", {
      method: "POST",
      body: {
        integrationId: connectedIntegration.id,
        note: "LMS readiness smoke idempotency check.",
        retryFailedRuns: true,
        syncDeliveredAssignments: true,
        completeChecklist: true
      },
      requestPrefix: "lms_readiness_smoke"
    });
    assert(secondPass.status === 200, `Second LMS readiness hardening expected 200, got ${secondPass.status}.`);
    assert(
      secondPass.payload.result.retriedRunIds.length === 0,
      "Second LMS hardening pass should not retry already synced runs."
    );
    assert(
      secondPass.payload.result.completedChecklistItemIds.length === 0,
      "Second LMS hardening pass should not recomplete checklist items."
    );

    printSmokeResult({
      connectedIntegration: connectedIntegration.name,
      retryableRuns: retryableRuns.length,
      retriedRuns: hardening.payload.result.retriedRunIds.length,
      syncedAssignments: hardening.payload.result.syncedAssignmentIds.length,
      completedChecklistItems: hardening.payload.result.completedChecklistItemIds.length,
      queueFailedAfter: hardening.payload.result.lmsSyncQueue.failed,
      procurementStatus: hardening.payload.result.procurementReadiness.status,
      trustStatus: hardening.payload.result.trustEvidence.status
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
