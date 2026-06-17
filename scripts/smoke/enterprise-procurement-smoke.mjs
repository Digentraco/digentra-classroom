import {
  assert,
  printSmokeResult,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

const expectedEvidenceIds = new Set([
  "procurement_legal_privacy",
  "procurement_accessibility",
  "procurement_support_sla",
  "procurement_audit_integrity"
]);

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-procurement-smoke" });

  try {
    const procurement = await request(api.baseUrl, "/api/enterprise/procurement-readiness", {
      requestPrefix: "procurement_smoke"
    });
    assert(procurement.status === 200, `Procurement expected 200, got ${procurement.status}.`);

    const packet = procurement.payload.packet;
    assert(packet, "Procurement response should include packet.");
    assert(
      ["ready", "needs_attention", "blocked"].includes(packet.status),
      "Procurement packet should expose a valid readiness status."
    );
    assert(
      typeof packet.score === "number" && packet.score >= 0 && packet.score <= 100,
      "Procurement packet should include a bounded score."
    );
    assert(packet.evidenceItems.length >= 8, "Procurement packet should include enterprise evidence items.");
    assert(packet.buyerSummary.length >= 2, "Procurement packet should include buyer-facing summary copy.");
    assert(
      packet.status === "ready" || packet.requiredActions.length > 0,
      "Non-ready procurement packet should include required actions."
    );

    const evidenceIds = new Set(packet.evidenceItems.map((item) => item.id));
    for (const evidenceId of expectedEvidenceIds) {
      assert(evidenceIds.has(evidenceId), `Procurement packet missing ${evidenceId}.`);
    }

    assert(packet.legalPrivacy.status === "ready", "Seed legal/privacy procurement summary should be ready.");
    assert(packet.accessibility.status === "ready", "Seed accessibility procurement summary should be ready.");
    assert(packet.supportSla.status === "ready", "Seed support SLA procurement summary should be ready.");
    assert(packet.auditIntegrity.valid, "Procurement packet should include valid audit integrity evidence.");
    assert(
      typeof packet.trustEvidenceScore === "number" && packet.trustEvidenceScore >= packet.score,
      "Procurement packet should include source trust evidence score."
    );

    const exportResponse = await request(api.baseUrl, "/api/enterprise/reports/exports", {
      method: "POST",
      body: {
        reportType: "procurement_readiness",
        format: "json"
      },
      requestPrefix: "procurement_smoke"
    });
    assert(exportResponse.status === 201, `Procurement export expected 201, got ${exportResponse.status}.`);

    const reportExport = exportResponse.payload.snapshot.reportExports.find(
      (item) => item.reportType === "procurement_readiness"
    );
    assert(reportExport, "Procurement export should be written to the report export ledger.");
    assert(reportExport.status === "completed", "Procurement export should complete immediately in MVP.");
    assert(
      reportExport.recordCount >= packet.evidenceItems.length,
      "Procurement export should count packet evidence records."
    );

    printSmokeResult({
      status: packet.status,
      score: packet.score,
      evidenceItems: packet.evidenceItems.length,
      exportRecordCount: reportExport.recordCount,
      legalPrivacy: packet.legalPrivacy.status,
      accessibility: packet.accessibility.status,
      supportSla: packet.supportSla.status
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
