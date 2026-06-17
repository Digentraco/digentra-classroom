import {
  assert,
  printSmokeResult,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-legal-privacy-smoke" });

  try {
    const snapshot = await request(api.baseUrl, "/api/enterprise/snapshot", {
      requestPrefix: "legal_privacy_smoke"
    });
    assert(snapshot.status === 200, `Snapshot expected 200, got ${snapshot.status}.`);
    assert(
      snapshot.payload.snapshot.legalDocuments.length >= 5,
      "Snapshot should include legal/privacy evidence documents."
    );

    const legalPrivacy = await request(api.baseUrl, "/api/enterprise/legal-privacy", {
      requestPrefix: "legal_privacy_smoke"
    });
    assert(legalPrivacy.status === 200, `Legal/privacy expected 200, got ${legalPrivacy.status}.`);
    assert(legalPrivacy.payload.summary.status === "ready", "Seed legal/privacy posture should be ready.");
    assert(legalPrivacy.payload.summary.accepted >= 5, "All required seed legal documents should be accepted.");
    assert(legalPrivacy.payload.summary.pending === 0, "Seed legal/privacy should not include pending documents.");
    assert(legalPrivacy.payload.summary.expired === 0, "Seed legal/privacy should not include expired documents.");
    assert(
      legalPrivacy.payload.summary.documents.some((document) => document.category === "dpa"),
      "Legal/privacy summary should include DPA evidence."
    );
    assert(
      legalPrivacy.payload.summary.documents.some((document) => document.category === "subprocessor_list"),
      "Legal/privacy summary should include subprocessor evidence."
    );

    const trust = await request(api.baseUrl, "/api/enterprise/reports/trust-evidence", {
      requestPrefix: "legal_privacy_smoke"
    });
    assert(trust.status === 200, `Trust evidence expected 200, got ${trust.status}.`);
    assert(
      trust.payload.packet.controls.some((control) => control.id === "legal_privacy_readiness"),
      "Trust evidence should include legal/privacy readiness control."
    );
    assert(
      trust.payload.packet.operationsSummary.legalPrivacyStatus === "ready",
      "Trust operations summary should include legal/privacy status."
    );
    assert(
      trust.payload.packet.operationsSummary.legalDocumentsPending === 0,
      "Trust operations summary should include pending legal document count."
    );

    const risk = await request(api.baseUrl, "/api/enterprise/risk-register", {
      requestPrefix: "legal_privacy_smoke"
    });
    assert(risk.status === 200, `Risk register expected 200, got ${risk.status}.`);
    assert(
      !risk.payload.register.topRisks.some((item) => item.category === "legal_privacy"),
      "Ready seed legal/privacy evidence should not create false risks."
    );

    printSmokeResult({
      status: legalPrivacy.payload.summary.status,
      accepted: legalPrivacy.payload.summary.accepted,
      documentsTotal: legalPrivacy.payload.summary.documentsTotal,
      trustControl: "legal_privacy_readiness"
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
