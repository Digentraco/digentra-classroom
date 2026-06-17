import {
  assert,
  printSmokeResult,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-accessibility-smoke" });

  try {
    const snapshot = await request(api.baseUrl, "/api/enterprise/snapshot", {
      requestPrefix: "accessibility_smoke"
    });
    assert(snapshot.status === 200, `Snapshot expected 200, got ${snapshot.status}.`);
    assert(
      snapshot.payload.snapshot.accessibilityArtifacts.length >= 5,
      "Snapshot should include accessibility evidence artifacts."
    );

    const accessibility = await request(api.baseUrl, "/api/enterprise/accessibility", {
      requestPrefix: "accessibility_smoke"
    });
    assert(accessibility.status === 200, `Accessibility expected 200, got ${accessibility.status}.`);
    assert(accessibility.payload.summary.status === "ready", "Seed accessibility posture should be ready.");
    assert(accessibility.payload.summary.ready >= 5, "Seed accessibility should include ready artifacts.");
    assert(accessibility.payload.summary.blocked === 0, "Seed accessibility should not include blockers.");
    assert(
      accessibility.payload.summary.artifacts.some((artifact) => artifact.category === "wcag_ui"),
      "Accessibility summary should include WCAG UI evidence."
    );
    assert(
      accessibility.payload.summary.artifacts.some((artifact) => artifact.category === "pdf_accessibility"),
      "Accessibility summary should include PDF accessibility evidence."
    );

    const trust = await request(api.baseUrl, "/api/enterprise/reports/trust-evidence", {
      requestPrefix: "accessibility_smoke"
    });
    assert(trust.status === 200, `Trust evidence expected 200, got ${trust.status}.`);
    assert(
      trust.payload.packet.controls.some((control) => control.id === "accessibility_readiness"),
      "Trust evidence should include accessibility readiness control."
    );
    assert(
      trust.payload.packet.accessibilitySummary.status === "ready",
      "Trust evidence should include accessibility summary status."
    );

    const risk = await request(api.baseUrl, "/api/enterprise/risk-register", {
      requestPrefix: "accessibility_smoke"
    });
    assert(risk.status === 200, `Risk register expected 200, got ${risk.status}.`);
    assert(
      !risk.payload.register.topRisks.some((item) => item.category === "accessibility"),
      "Ready seed accessibility evidence should not create false risks."
    );

    printSmokeResult({
      status: accessibility.payload.summary.status,
      ready: accessibility.payload.summary.ready,
      artifactsTotal: accessibility.payload.summary.artifactsTotal,
      trustControl: "accessibility_readiness"
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
