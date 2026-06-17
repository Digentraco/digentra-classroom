import fs from "node:fs/promises";
import {
  assert,
  printSmokeResult,
  readJson,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

const concurrentWrites = 12;
const reportTypes = [
  "usage_summary",
  "audit_activity",
  "capacity_planning",
  "launch_operations"
];

async function releaseCountForStateFile(stateFile) {
  try {
    return (await fs.readdir(`${stateFile}.parts/releases`, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory() && entry.name.startsWith("write_"))
      .length;
  } catch (error) {
    if (error.code === "ENOENT") {
      return 0;
    }

    throw error;
  }
}

async function main() {
  const firstApi = await startEnterpriseApi({ label: "enterprise-state-lock-smoke" });
  let secondApi;

  try {
    const seed = await request(firstApi.baseUrl, "/api/enterprise/snapshot", {
      requestPrefix: "state_lock_seed"
    });
    assert(seed.status === 200, `Seed snapshot expected 200, got ${seed.status}.`);

    secondApi = await startEnterpriseApi({
      label: "enterprise-state-lock-smoke-peer",
      stateFile: firstApi.stateFile
    });

    const requests = Array.from({ length: concurrentWrites }, (_, index) => {
      const api = index % 2 === 0 ? firstApi : secondApi;

      return request(api.baseUrl, "/api/enterprise/reports/exports", {
        method: "POST",
        body: {
          format: "json",
          reportType: reportTypes[index % reportTypes.length]
        },
        requestPrefix: `state_lock_smoke_${index}`
      });
    });
    const responses = await Promise.all(requests);
    const failedResponses = responses.filter((response) => response.status !== 201);

    assert(
      failedResponses.length === 0,
      `Concurrent report exports should all succeed; failed ${failedResponses.length}.`
    );

    const state = await readJson(firstApi.stateFile);
    const manifest = JSON.parse(await fs.readFile(firstApi.stateFile, "utf8"));
    const completedAudits = state.auditLog.filter(
      (entry) =>
        entry.action === "report.export.completed" &&
        entry.requestId?.startsWith("state_lock_smoke_")
    );
    const requestedAudits = state.auditLog.filter(
      (entry) =>
        entry.action === "report.export.requested" &&
        entry.requestId?.startsWith("state_lock_smoke_")
    );

    assert(
      completedAudits.length === concurrentWrites,
      `Expected ${concurrentWrites} completed export audits, got ${completedAudits.length}.`
    );
    assert(
      requestedAudits.length === concurrentWrites,
      `Expected ${concurrentWrites} requested export audits, got ${requestedAudits.length}.`
    );
    assert(
      manifest.storage === "partitioned",
      "Concurrent writes should preserve the partitioned state manifest."
    );
    assert(
      manifest.parts?.snapshot?.core && manifest.parts?.snapshot?.governance,
      "Partitioned state manifest should include core and governance snapshot parts."
    );
    assert(
      manifest.parts?.auditLog,
      "Partitioned state manifest should include a separate audit log part."
    );
    const releaseCount = await releaseCountForStateFile(firstApi.stateFile);
    assert(
      releaseCount <= 4,
      `State release retention should keep at most 4 active release folders, got ${releaseCount}.`
    );

    await fs.access(`${firstApi.stateFile}.lock`).then(
      () => {
        throw new Error("State lock directory should be removed after writes finish.");
      },
      () => undefined
    );

    printSmokeResult({
      completedAudits: completedAudits.length,
      concurrentWrites,
      manifestStorage: manifest.storage,
      requestedAudits: requestedAudits.length,
      releaseCount,
      sharedStateFile: firstApi.stateFile,
      statusCodes: responses.map((response) => response.status)
    });
  } finally {
    if (secondApi) {
      stopEnterpriseApi(secondApi.serverProcess);
    }
    stopEnterpriseApi(firstApi.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
