import {
  assert,
  printSmokeResult,
  readJson,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-trust-evidence-smoke" });

  try {
    const seedExport = await request(api.baseUrl, "/api/enterprise/reports/exports", {
      method: "POST",
      body: {
        reportType: "usage_summary",
        format: "json"
      },
      requestPrefix: "trust_evidence_smoke"
    });
    assert(seedExport.status === 201, `Seed report export expected 201, got ${seedExport.status}.`);

    const packet = await request(api.baseUrl, "/api/enterprise/reports/trust-evidence", {
      requestPrefix: "trust_evidence_smoke"
    });
    assert(packet.status === 200, `Trust evidence packet expected 200, got ${packet.status}.`);
    assert(packet.payload.packet.tenantId === "tenant_northview", "Trust packet tenant mismatch.");
    assert(packet.payload.packet.controls.length >= 8, "Trust packet should include enterprise controls.");
    assert(
      ["ready", "needs_attention", "blocked"].includes(packet.payload.packet.status),
      "Trust packet status is invalid."
    );
    assert(packet.payload.packet.auditIntegrity.totalEntries > 0, "Trust packet missing audit evidence.");
    assert(
      packet.payload.packet.identitySummary.enabledClaimMappings >= 1,
      "Trust packet missing SSO mapping evidence."
    );
    assert(
      packet.payload.packet.sections.some((section) => section.heading === "Identity and Access"),
      "Trust packet missing identity section."
    );

    const exportResponse = await request(api.baseUrl, "/api/enterprise/reports/exports", {
      method: "POST",
      body: {
        reportType: "trust_evidence",
        format: "json"
      },
      requestPrefix: "trust_evidence_smoke"
    });
    assert(exportResponse.status === 201, `Trust evidence export expected 201, got ${exportResponse.status}.`);

    const state = await readJson(api.stateFile);
    const reportExport = state.snapshot.reportExports.find(
      (item) => item.reportType === "trust_evidence"
    );
    const requestedAudit = state.auditLog.find(
      (entry) =>
        entry.action === "report.export.requested" &&
        entry.entityId === reportExport?.id &&
        entry.metadata?.reportType === "trust_evidence"
    );
    const completedAudit = state.auditLog.find(
      (entry) =>
        entry.action === "report.export.completed" &&
        entry.entityId === reportExport?.id &&
        entry.metadata?.recordCount > packet.payload.packet.controls.length
    );

    assert(reportExport?.status === "completed", "Trust evidence report export was not completed.");
    assert(reportExport.recordCount > packet.payload.packet.controls.length, "Trust export record count is too small.");
    assert(requestedAudit, "Trust evidence export request audit was not recorded.");
    assert(completedAudit, "Trust evidence export completion audit was not recorded.");

    printSmokeResult({
      controls: packet.payload.packet.controls.length,
      exportId: reportExport.id,
      recordCount: reportExport.recordCount,
      status: packet.payload.packet.status,
      trustScore: packet.payload.packet.score
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
