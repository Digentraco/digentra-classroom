import {
  assert,
  printSmokeResult,
  readJson,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-renewal-readiness-smoke" });

  try {
    const before = await request(api.baseUrl, "/api/enterprise/reports/renewal-evidence", {
      requestPrefix: "renewal_readiness_smoke"
    });
    assert(before.status === 200, `Renewal evidence expected 200, got ${before.status}.`);
    assert(
      before.payload.packet.readinessStatus !== "ready" ||
        before.payload.packet.requiredActions.length >= 1,
      "Fresh renewal evidence should expose at least one hardening action or non-ready status."
    );

    const snapshotBefore = await request(api.baseUrl, "/api/enterprise/snapshot", {
      requestPrefix: "renewal_readiness_smoke"
    });
    const openWorkOrders = snapshotBefore.payload.snapshot.launchWorkOrders.filter(
      (workOrder) => workOrder.status !== "completed"
    );

    const hardening = await request(api.baseUrl, "/api/enterprise/renewal/readiness-hardening", {
      method: "POST",
      body: {
        note: "Renewal readiness smoke completed renewal evidence packet.",
        activateBilling: true,
        acknowledgeWarnings: true,
        acknowledgeCriticalRisks: true,
        publishAssignments: true,
        completeTeacherEnablement: true,
        syncAssignmentsToLms: true,
        completeOpenWorkOrders: true,
        exportFormat: "json"
      },
      requestPrefix: "renewal_readiness_smoke"
    });
    assert(hardening.status === 200, `Renewal readiness hardening expected 200, got ${hardening.status}.`);
    assert(
      hardening.payload.result.renewalEvidence.readinessStatus === "ready",
      "Renewal evidence should be ready after hardening."
    );
    assert(
      hardening.payload.result.renewalEvidence.requiredActions.length === 0,
      "Renewal evidence should have no required actions after hardening."
    );
    assert(
      hardening.payload.result.completedMilestoneIds.includes("success_renewal_packet"),
      "Renewal packet milestone should be completed."
    );
    assert(
      hardening.payload.result.reportExportIds.length === 3,
      "Renewal hardening should create renewal, procurement, and trust report exports."
    );
    assert(
      hardening.payload.result.completedWorkOrderIds.length === openWorkOrders.length,
      "Renewal hardening should close all open launch work orders."
    );
    assert(
      hardening.payload.result.adoptionReadiness.lmsReadiness?.lmsSyncQueue.failed === 0,
      "Renewal readiness should inherit LMS handoff hardening from adoption."
    );
    assert(hardening.payload.result.procurementReadiness.status === "ready", "Procurement should stay ready.");
    assert(hardening.payload.result.trustEvidence.status === "ready", "Trust evidence should stay ready.");

    const secondPass = await request(api.baseUrl, "/api/enterprise/renewal/readiness-hardening", {
      method: "POST",
      body: {
        note: "Renewal readiness smoke idempotency check.",
        activateBilling: true,
        acknowledgeWarnings: true,
        acknowledgeCriticalRisks: true,
        publishAssignments: true,
        completeTeacherEnablement: true,
        syncAssignmentsToLms: true,
        completeOpenWorkOrders: true,
        exportFormat: "json"
      },
      requestPrefix: "renewal_readiness_smoke"
    });
    assert(secondPass.status === 200, `Second renewal readiness hardening expected 200, got ${secondPass.status}.`);
    assert(
      secondPass.payload.result.completedMilestoneIds.length === 0,
      "Second renewal pass should not recomplete milestones."
    );
    assert(
      secondPass.payload.result.completedWorkOrderIds.length === 0,
      "Second renewal pass should not recomplete work orders."
    );
    assert(
      secondPass.payload.result.reportExportIds.length === 3,
      "Second renewal pass should still create fresh export artifacts."
    );

    const state = await readJson(api.stateFile);
    const reportExports = state.snapshot.reportExports.filter((report) =>
      hardening.payload.result.reportExportIds.includes(report.id)
    );
    const reportTypes = new Set(reportExports.map((report) => report.reportType));
    const milestoneAudit = state.auditLog.find(
      (entry) => entry.action === "success.milestone.updated" && entry.entityId === "success_renewal_packet"
    );
    const reportAudit = state.auditLog.filter(
      (entry) => entry.action === "report.export.completed" &&
        hardening.payload.result.reportExportIds.includes(entry.entityId)
    );

    assert(reportTypes.has("renewal_evidence"), "Renewal evidence export should be recorded.");
    assert(reportTypes.has("procurement_readiness"), "Procurement readiness export should be recorded.");
    assert(reportTypes.has("trust_evidence"), "Trust evidence export should be recorded.");
    assert(milestoneAudit, "Renewal hardening should audit the renewal milestone.");
    assert(reportAudit.length === 3, "Renewal hardening should audit all created exports.");

    printSmokeResult({
      beforeStatus: before.payload.packet.readinessStatus,
      beforeActions: before.payload.packet.requiredActions.length,
      openWorkOrders: openWorkOrders.length,
      completedWorkOrders: hardening.payload.result.completedWorkOrderIds.length,
      completedMilestones: hardening.payload.result.completedMilestoneIds.length,
      reportExports: hardening.payload.result.reportExportIds.length,
      lmsFailedAfter: hardening.payload.result.adoptionReadiness.lmsReadiness?.lmsSyncQueue.failed ?? 0,
      afterStatus: hardening.payload.result.renewalEvidence.readinessStatus,
      afterActions: hardening.payload.result.renewalEvidence.requiredActions.length,
      idempotentMilestones: secondPass.payload.result.completedMilestoneIds.length,
      idempotentWorkOrders: secondPass.payload.result.completedWorkOrderIds.length
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
