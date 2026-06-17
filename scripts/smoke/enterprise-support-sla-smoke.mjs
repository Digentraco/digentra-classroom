import {
  assert,
  printSmokeResult,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-support-sla-smoke" });

  try {
    const snapshot = await request(api.baseUrl, "/api/enterprise/snapshot", {
      requestPrefix: "support_sla_smoke"
    });
    assert(snapshot.status === 200, `Snapshot expected 200, got ${snapshot.status}.`);
    assert(
      snapshot.payload.snapshot.supportCases.length >= 3,
      "Snapshot should include enterprise support case evidence."
    );

    const support = await request(api.baseUrl, "/api/enterprise/support-sla", {
      requestPrefix: "support_sla_smoke"
    });
    assert(support.status === 200, `Support SLA expected 200, got ${support.status}.`);
    assert(support.payload.summary.status === "ready", "Seed support SLA posture should be ready.");
    assert(support.payload.summary.casesTotal >= 3, "Seed support SLA should include case history.");
    assert(support.payload.summary.active === 1, "Seed support SLA should include one active on-track case.");
    assert(support.payload.summary.breached === 0, "Seed support SLA should not include breached cases.");
    assert(
      support.payload.summary.averageFirstResponseMinutes <= 45,
      "Seed support SLA should show fast first response evidence."
    );

    const trust = await request(api.baseUrl, "/api/enterprise/reports/trust-evidence", {
      requestPrefix: "support_sla_smoke"
    });
    assert(trust.status === 200, `Trust evidence expected 200, got ${trust.status}.`);
    assert(
      trust.payload.packet.controls.some((control) => control.id === "support_sla_readiness"),
      "Trust evidence should include support SLA readiness control."
    );
    assert(
      trust.payload.packet.operationsSummary.supportSlaStatus === "ready",
      "Trust operations summary should include support SLA status."
    );
    assert(
      trust.payload.packet.operationsSummary.supportCasesBreached === 0,
      "Trust operations summary should include breached support case count."
    );

    const risk = await request(api.baseUrl, "/api/enterprise/risk-register", {
      requestPrefix: "support_sla_smoke"
    });
    assert(risk.status === 200, `Risk register expected 200, got ${risk.status}.`);
    assert(
      !risk.payload.register.topRisks.some((item) => item.category === "support_sla"),
      "Ready seed support SLA evidence should not create false risks."
    );

    printSmokeResult({
      status: support.payload.summary.status,
      active: support.payload.summary.active,
      breached: support.payload.summary.breached,
      averageFirstResponseMinutes: support.payload.summary.averageFirstResponseMinutes,
      trustControl: "support_sla_readiness"
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
