import {
  assert,
  printSmokeResult,
  readJson,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-evidence-bundle-smoke" });

  try {
    const readiness = await request(api.baseUrl, "/api/enterprise/renewal/readiness-hardening", {
      method: "POST",
      body: {
        note: "Evidence bundle smoke prepared renewal-ready evidence.",
        activateBilling: true,
        acknowledgeWarnings: true,
        acknowledgeCriticalRisks: true,
        publishAssignments: true,
        completeTeacherEnablement: true,
        syncAssignmentsToLms: true,
        completeOpenWorkOrders: true,
        exportFormat: "json"
      },
      requestPrefix: "evidence_bundle_smoke"
    });
    assert(readiness.status === 200, `Renewal readiness expected 200, got ${readiness.status}.`);
    assert(readiness.payload.result.renewalEvidence.readinessStatus === "ready", "Renewal evidence should be ready.");

    const exportResponse = await request(api.baseUrl, "/api/enterprise/reports/exports", {
      method: "POST",
      body: {
        reportType: "enterprise_evidence_bundle",
        format: "json"
      },
      requestPrefix: "evidence_bundle_smoke"
    });
    assert(exportResponse.status === 201, `Evidence bundle export expected 201, got ${exportResponse.status}.`);

    const state = await readJson(api.stateFile);
    const bundleExport = state.snapshot.reportExports.find(
      (report) => report.reportType === "enterprise_evidence_bundle"
    );
    const bundleAudit = state.auditLog.find(
      (entry) =>
        entry.action === "report.export.completed" &&
        entry.entityId === bundleExport?.id &&
        entry.metadata?.reportType === "enterprise_evidence_bundle"
    );

    assert(bundleExport, "Enterprise evidence bundle export should be stored in the ledger.");
    assert(bundleExport.status === "completed", "Enterprise evidence bundle should be completed.");
    assert(bundleExport.recordCount > 100, "Enterprise evidence bundle should include combined evidence records.");
    assert(bundleExport.riskCount === 0, "Ready evidence bundle should not carry open enterprise risks.");
    assert(bundleExport.criticalRiskCount === 0, "Ready evidence bundle should not carry critical risks.");
    assert(bundleAudit, "Enterprise evidence bundle completion audit should be recorded.");

    printSmokeResult({
      bundleExportId: bundleExport.id,
      bundleRecordCount: bundleExport.recordCount,
      bundleRiskCount: bundleExport.riskCount,
      bundleCriticalRiskCount: bundleExport.criticalRiskCount,
      readinessExports: readiness.payload.result.reportExportIds.length
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
