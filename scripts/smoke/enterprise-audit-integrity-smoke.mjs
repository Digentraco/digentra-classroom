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
  const api = await startEnterpriseApi({
    label: "enterprise-audit-integrity-smoke"
  });

  try {
    const session = await request(api.baseUrl, "/api/enterprise/auth/demo-session", {
      method: "POST",
      body: {
        userId: "user_001",
        deviceName: "Audit Integrity Smoke"
      },
      requestPrefix: "audit_integrity_smoke"
    });
    assert(session.status === 201, `Demo session expected 201, got ${session.status}.`);

    const integrity = await request(api.baseUrl, "/api/enterprise/audit-log/integrity", {
      requestPrefix: "audit_integrity_smoke"
    });
    assert(integrity.status === 200, `Audit integrity expected 200, got ${integrity.status}.`);
    assert(integrity.payload.integrity?.valid === true, "Audit integrity report should be valid.");
    assert(
      integrity.payload.integrity?.totalEntries === integrity.payload.integrity?.sealedEntries,
      "All audit entries should be sealed."
    );
    assert(
      /^[a-f0-9]{64}$/.test(integrity.payload.integrity?.latestHash ?? ""),
      "Audit integrity latest hash should be a SHA-256 hex digest."
    );

    const auditLog = await request(api.baseUrl, "/api/enterprise/audit-log", {
      requestPrefix: "audit_integrity_smoke"
    });
    assert(auditLog.status === 200, `Audit log expected 200, got ${auditLog.status}.`);
    const firstEntry = auditLog.payload.auditLog?.[0];
    assert(firstEntry?.hash, "Newest audit entry should include a hash.");
    assert(firstEntry?.previousHash, "Newest audit entry should include a previousHash.");
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }

  const state = await readJson(api.stateFile);
  state.auditLog[0] = {
    ...state.auditLog[0],
    actorName: `${state.auditLog[0].actorName} tampered`
  };
  await fs.writeFile(api.stateFile, `${JSON.stringify(state, null, 2)}\n`, "utf8");

  const tamperedApi = await startEnterpriseApi({
    env: {
      ENTERPRISE_STATE_FILE: api.stateFile
    },
    label: "enterprise-audit-integrity-tampered-smoke"
  });

  try {
    const tamperedIntegrity = await request(
      tamperedApi.baseUrl,
      "/api/enterprise/audit-log/integrity",
      {
        requestPrefix: "audit_integrity_smoke"
      }
    );

    assert(
      tamperedIntegrity.status === 500,
      `Tampered audit log expected 500, got ${tamperedIntegrity.status}.`
    );
    assert(
      /audit log integrity/i.test(tamperedIntegrity.payload.error ?? ""),
      "Tampered audit log should return an integrity error."
    );

    printSmokeResult({
      integrity: "valid",
      latestHash: state.auditLog[0].hash,
      tamperedStatus: tamperedIntegrity.status,
      totalEntries: state.auditLog.length
    });
  } finally {
    stopEnterpriseApi(tamperedApi.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
