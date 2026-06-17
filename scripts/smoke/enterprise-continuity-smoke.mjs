import {
  assert,
  printSmokeResult,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-continuity-smoke" });

  try {
    const snapshot = await request(api.baseUrl, "/api/enterprise/snapshot", {
      requestPrefix: "continuity_smoke"
    });
    assert(snapshot.status === 200, `Snapshot expected 200, got ${snapshot.status}.`);
    assert(
      snapshot.payload.snapshot.continuityBackups.length >= 3,
      "Snapshot should include continuity backup evidence."
    );
    assert(
      snapshot.payload.snapshot.restoreDrills.length >= 1,
      "Snapshot should include restore drill evidence."
    );

    const continuity = await request(api.baseUrl, "/api/enterprise/continuity", {
      requestPrefix: "continuity_smoke"
    });
    assert(continuity.status === 200, `Continuity expected 200, got ${continuity.status}.`);
    assert(continuity.payload.summary.status === "ready", "Seed continuity posture should be ready.");
    assert(continuity.payload.summary.completedBackups >= 3, "Continuity should include completed backups.");
    assert(continuity.payload.summary.failedBackups === 0, "Seed continuity should not include failed backups.");
    assert(continuity.payload.summary.latestRestoreDrillStatus === "passed", "Restore drill should have passed.");
    assert(continuity.payload.summary.rpoMinutes <= 120, "RPO should be tracked and launch-grade.");
    assert(continuity.payload.summary.rtoMinutes <= 30, "RTO should be tracked and launch-grade.");

    const trust = await request(api.baseUrl, "/api/enterprise/reports/trust-evidence", {
      requestPrefix: "continuity_smoke"
    });
    assert(trust.status === 200, `Trust evidence expected 200, got ${trust.status}.`);
    assert(
      trust.payload.packet.controls.some((control) => control.id === "backup_restore_continuity"),
      "Trust evidence should include backup/restore continuity control."
    );
    assert(
      trust.payload.packet.operationsSummary.continuityStatus === "ready",
      "Trust operations summary should include ready continuity status."
    );
    assert(
      trust.payload.packet.operationsSummary.failedBackups === 0,
      "Trust operations summary should include failed backup count."
    );

    const risk = await request(api.baseUrl, "/api/enterprise/risk-register", {
      requestPrefix: "continuity_smoke"
    });
    assert(risk.status === 200, `Risk register expected 200, got ${risk.status}.`);
    assert(
      !risk.payload.register.topRisks.some((item) => item.category === "continuity"),
      "Ready seed continuity should not create false continuity risks."
    );

    printSmokeResult({
      status: continuity.payload.summary.status,
      completedBackups: continuity.payload.summary.completedBackups,
      latestRestoreDrillStatus: continuity.payload.summary.latestRestoreDrillStatus,
      rpoMinutes: continuity.payload.summary.rpoMinutes,
      rtoMinutes: continuity.payload.summary.rtoMinutes,
      trustControl: "backup_restore_continuity"
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
