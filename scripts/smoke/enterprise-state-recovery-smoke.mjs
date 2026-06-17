import fs from "node:fs/promises";
import {
  assert,
  printSmokeResult,
  readJson,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-state-recovery-smoke" });
  let recoveryApi;

  try {
    const seed = await request(api.baseUrl, "/api/enterprise/snapshot", {
      requestPrefix: "state_recovery_seed"
    });
    assert(seed.status === 200, `Seed snapshot expected 200, got ${seed.status}.`);

    const exportResponse = await request(api.baseUrl, "/api/enterprise/reports/exports", {
      method: "POST",
      body: {
        format: "json",
        reportType: "usage_summary"
      },
      requestPrefix: "state_recovery_backup"
    });
    assert(exportResponse.status === 201, `Backup-generating export expected 201, got ${exportResponse.status}.`);

    await fs.access(`${api.stateFile}.bak`);
    stopEnterpriseApi(api.serverProcess);
    await new Promise((resolve) => setTimeout(resolve, 500));

    await fs.writeFile(api.stateFile, "{ broken enterprise state", "utf8");

    recoveryApi = await startEnterpriseApi({
      label: "enterprise-state-recovery-smoke-restart",
      stateFile: api.stateFile
    });
    const recovered = await request(recoveryApi.baseUrl, "/api/enterprise/snapshot", {
      requestPrefix: "state_recovery_after_corruption"
    });

    assert(recovered.status === 200, `Recovered snapshot expected 200, got ${recovered.status}.`);

    const restoredManifest = JSON.parse(await fs.readFile(api.stateFile, "utf8"));
    const restoredState = await readJson(api.stateFile);
    assert(restoredState.schemaVersion === 1, "Recovered state should have schema version 1.");
    assert(restoredState.snapshot?.tenant?.id, "Recovered state should include tenant snapshot.");
    assert(Array.isArray(restoredState.auditLog), "Recovered state should include an audit ledger.");
    assert(
      restoredState.auditLog.length >= 2,
      `Recovered state should restore the last successful audit ledger, got ${restoredState.auditLog.length}.`
    );
    assert(
      restoredManifest.storage === "partitioned",
      "Recovered state should be rewritten as a partitioned manifest."
    );
    assert(
      restoredManifest.parts?.snapshot?.core && restoredManifest.parts?.auditLog,
      "Recovered manifest should keep snapshot and audit log parts."
    );

    printSmokeResult({
      manifestStorage: restoredManifest.storage,
      recoveredStatus: recovered.status,
      restoredAuditEntries: restoredState.auditLog.length,
      restoredTenantId: restoredState.snapshot.tenant.id,
      stateFile: api.stateFile
    });
  } finally {
    if (recoveryApi) {
      stopEnterpriseApi(recoveryApi.serverProcess);
    }
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
