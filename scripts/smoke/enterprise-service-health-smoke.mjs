import {
  assert,
  printSmokeResult,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-service-health-smoke" });

  try {
    const snapshot = await request(api.baseUrl, "/api/enterprise/snapshot", {
      requestPrefix: "service_health_smoke"
    });
    assert(snapshot.status === 200, `Snapshot expected 200, got ${snapshot.status}.`);
    assert(
      snapshot.payload.snapshot.serviceHealthChecks.length >= 8,
      "Snapshot should include service health checks."
    );

    const health = await request(api.baseUrl, "/api/enterprise/service-health", {
      requestPrefix: "service_health_smoke"
    });
    assert(health.status === 200, `Service health expected 200, got ${health.status}.`);
    assert(health.payload.summary.status === "operational", "Seed service health should be operational.");
    assert(health.payload.summary.servicesTotal >= 8, "Service health should include core services.");
    assert(health.payload.summary.operational >= 8, "Core services should be operational.");
    assert(health.payload.summary.averageUptimePercent >= 99, "Average uptime should be launch-grade.");
    assert(
      health.payload.summary.checks.some((check) => check.category === "ai_generation"),
      "Service health should include AI generation."
    );
    assert(
      health.payload.summary.checks.some((check) => check.category === "pdf_export"),
      "Service health should include PDF export."
    );
    const storageCheck = health.payload.summary.checks.find((check) => check.id === "svc_storage");
    assert(storageCheck, "Service health should include state storage ledger.");
    assert(
      storageCheck.evidence.some((item) => item.includes("partitioned_v2")),
      "Storage service health should include current partitioned storage evidence."
    );
    assert(
      storageCheck.evidence.some((item) => item.includes("Retained state release folders")),
      "Storage service health should include release retention evidence."
    );

    const trust = await request(api.baseUrl, "/api/enterprise/reports/trust-evidence", {
      requestPrefix: "service_health_smoke"
    });
    assert(trust.status === 200, `Trust evidence expected 200, got ${trust.status}.`);
    assert(
      trust.payload.packet.controls.some((control) => control.id === "platform_service_health"),
      "Trust evidence should include platform service health control."
    );
    const trustServiceHealthControl = trust.payload.packet.controls.find(
      (control) => control.id === "platform_service_health"
    );
    assert(
      trustServiceHealthControl.evidence.some((item) => item.includes("partitioned_v2")),
      "Trust evidence service health control should include state storage format evidence."
    );
    assert(
      trust.payload.packet.operationsSummary.serviceHealthStatus === "operational",
      "Trust operations summary should include service health status."
    );
    assert(
      trust.payload.packet.operationsSummary.averageServiceUptimePercent >= 99,
      "Trust operations summary should include uptime evidence."
    );

    const procurement = await request(api.baseUrl, "/api/enterprise/procurement-readiness", {
      requestPrefix: "service_health_smoke"
    });
    assert(procurement.status === 200, `Procurement expected 200, got ${procurement.status}.`);
    const procurementServiceHealth = procurement.payload.packet.evidenceItems.find(
      (item) => item.id === "procurement_service_health"
    );
    assert(
      procurementServiceHealth?.evidence.some((item) => item.includes("partitioned_v2")),
      "Procurement service health evidence should include state storage format evidence."
    );

    const risk = await request(api.baseUrl, "/api/enterprise/risk-register", {
      requestPrefix: "service_health_smoke"
    });
    assert(risk.status === 200, `Risk register expected 200, got ${risk.status}.`);
    assert(
      !risk.payload.register.topRisks.some((item) => item.category === "service_health"),
      "Operational seed services should not create false service-health risks."
    );

    printSmokeResult({
      servicesTotal: health.payload.summary.servicesTotal,
      status: health.payload.summary.status,
      averageUptimePercent: health.payload.summary.averageUptimePercent,
      storageEvidence: storageCheck.evidence[0],
      trustControl: "platform_service_health",
      procurementEvidence: "procurement_service_health"
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
