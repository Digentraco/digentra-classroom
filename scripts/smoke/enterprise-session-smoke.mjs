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
    env: { REQUIRE_ENTERPRISE_SESSION: "true" },
    label: "enterprise-session-smoke"
  });

  try {
    const noSession = await request(api.baseUrl, "/api/enterprise/snapshot", {
      requestPrefix: "session_smoke"
    });
    assert(noSession.status === 401, `No-session snapshot expected 401, got ${noSession.status}.`);

    const demoSession = await request(api.baseUrl, "/api/enterprise/auth/demo-session", {
      method: "POST",
      body: {
        userId: "user_001",
        deviceName: "Enterprise Session Smoke"
      },
      requestPrefix: "session_smoke"
    });
    assert(demoSession.status === 201, `Demo session creation expected 201, got ${demoSession.status}.`);

    const sessionId = demoSession.payload.auth?.session?.id;
    assert(sessionId, "Demo session response did not include a session id.");

    const validSession = await request(api.baseUrl, "/api/enterprise/snapshot", {
      headers: { "x-digentra-session-id": sessionId },
      requestPrefix: "session_smoke"
    });
    assert(validSession.status === 200, `Valid session snapshot expected 200, got ${validSession.status}.`);

    const teacherSession = await request(api.baseUrl, "/api/enterprise/auth/demo-session", {
      method: "POST",
      body: {
        userId: "teacher_001",
        deviceName: "Enterprise Session Teacher Smoke"
      },
      requestPrefix: "session_smoke"
    });
    assert(teacherSession.status === 201, `Teacher session creation expected 201, got ${teacherSession.status}.`);

    const teacherSessionId = teacherSession.payload.auth?.session?.id;
    assert(teacherSessionId, "Teacher session response did not include a session id.");

    const sessionDerivedActor = await fetch(`${api.baseUrl}/api/enterprise/snapshot`, {
      headers: {
        "content-type": "application/json",
        "x-digentra-tenant-id": "tenant_northview",
        "x-digentra-request-id": `session_smoke_${Date.now()}`,
        "x-digentra-session-id": teacherSessionId
      }
    });
    assert(
      sessionDerivedActor.status === 200,
      `Session-derived actor snapshot expected 200, got ${sessionDerivedActor.status}.`
    );

    const mismatchedActor = await request(api.baseUrl, "/api/enterprise/snapshot", {
      headers: {
        "x-digentra-session-id": sessionId,
        "x-digentra-user-id": "teacher_001"
      },
      requestPrefix: "session_smoke"
    });
    assert(mismatchedActor.status === 401, `Mismatched actor/session expected 401, got ${mismatchedActor.status}.`);

    const revoke = await request(api.baseUrl, `/api/enterprise/sessions/${encodeURIComponent(sessionId)}/revoke`, {
      method: "POST",
      headers: { "x-digentra-session-id": sessionId },
      requestPrefix: "session_smoke"
    });
    assert(revoke.status === 200, `Session revoke expected 200, got ${revoke.status}.`);

    const revokedSession = await request(api.baseUrl, "/api/enterprise/snapshot", {
      headers: { "x-digentra-session-id": sessionId },
      requestPrefix: "session_smoke"
    });
    assert(revokedSession.status === 401, `Revoked session snapshot expected 401, got ${revokedSession.status}.`);

    const state = await readJson(api.stateFile);
    const session = state.snapshot.sessions.find((item) => item.id === sessionId);
    const createdAudit = state.auditLog.find((entry) => entry.action === "session.created" && entry.entityId === sessionId);
    const revokedAudit = state.auditLog.find((entry) => entry.action === "session.revoked" && entry.entityId === sessionId);

    assert(session?.status === "revoked", "Persisted session was not revoked.");
    assert(createdAudit, "Session creation audit was not recorded.");
    assert(revokedAudit, "Session revoke audit was not recorded.");

    printSmokeResult({
      createdAudit: createdAudit.id,
      demoSession: demoSession.status,
      mismatchedActor: mismatchedActor.status,
      noSession: noSession.status,
      revokedSession: revokedSession.status,
      sessionDerivedActor: sessionDerivedActor.status,
      sessionId,
      teacherSessionId,
      validSession: validSession.status
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
