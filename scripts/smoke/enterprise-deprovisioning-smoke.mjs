import {
  assert,
  printSmokeResult,
  readJson,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

async function createDemoSession(api, userId, deviceName) {
  const response = await request(api.baseUrl, "/api/enterprise/auth/demo-session", {
    method: "POST",
    body: { userId, deviceName },
    requestPrefix: "deprovision_smoke"
  });

  assert(response.status === 201, `Demo session for ${userId} expected 201, got ${response.status}.`);

  const sessionId = response.payload.auth?.session?.id;
  assert(sessionId, `Demo session for ${userId} did not include a session id.`);

  return sessionId;
}

async function main() {
  const api = await startEnterpriseApi({
    env: { REQUIRE_ENTERPRISE_SESSION: "true" },
    label: "enterprise-deprovisioning-smoke"
  });

  try {
    const ownerSessionId = await createDemoSession(api, "user_001", "Deprovision Smoke Owner");
    const teacherSessionId = await createDemoSession(api, "teacher_002", "Deprovision Smoke Teacher");
    const studentSessionId = await createDemoSession(api, "student_001", "Deprovision Smoke Student");

    const teacherBefore = await request(api.baseUrl, "/api/enterprise/snapshot", {
      headers: {
        "x-digentra-session-id": teacherSessionId,
        "x-digentra-user-id": "teacher_002"
      },
      requestPrefix: "deprovision_smoke"
    });
    assert(teacherBefore.status === 200, `Teacher session before deprovision expected 200, got ${teacherBefore.status}.`);

    const studentAssignmentsBefore = await request(
      api.baseUrl,
      "/api/enterprise/students/student_001/assignments",
      {
        headers: {
          "x-digentra-session-id": studentSessionId,
          "x-digentra-user-id": "student_001"
        },
        requestPrefix: "deprovision_smoke"
      }
    );
    assert(
      studentAssignmentsBefore.status === 200,
      `Student assignments before deprovision expected 200, got ${studentAssignmentsBefore.status}.`
    );

    const teacherDeprovision = await request(api.baseUrl, "/api/enterprise/users/teacher_002/deprovision", {
      method: "POST",
      headers: { "x-digentra-session-id": ownerSessionId },
      body: {
        userType: "teacher",
        reason: "Smoke test teacher offboarding"
      },
      requestPrefix: "deprovision_smoke"
    });
    assert(
      teacherDeprovision.status === 200,
      `Teacher deprovision expected 200, got ${teacherDeprovision.status}.`
    );
    assert(
      teacherDeprovision.payload.result?.revokedSessionIds?.includes(teacherSessionId),
      "Teacher deprovision result did not include the revoked teacher session."
    );

    const teacherAfter = await request(api.baseUrl, "/api/enterprise/snapshot", {
      headers: {
        "x-digentra-session-id": teacherSessionId,
        "x-digentra-user-id": "teacher_002"
      },
      requestPrefix: "deprovision_smoke"
    });
    assert(teacherAfter.status === 401, `Teacher session after deprovision expected 401, got ${teacherAfter.status}.`);

    const studentDeprovision = await request(api.baseUrl, "/api/enterprise/users/student_001/deprovision", {
      method: "POST",
      headers: { "x-digentra-session-id": ownerSessionId },
      body: {
        userType: "student",
        reason: "Smoke test student withdrawal"
      },
      requestPrefix: "deprovision_smoke"
    });
    assert(
      studentDeprovision.status === 200,
      `Student deprovision expected 200, got ${studentDeprovision.status}.`
    );
    assert(
      studentDeprovision.payload.result?.revokedSessionIds?.includes(studentSessionId),
      "Student deprovision result did not include the revoked student session."
    );

    const studentAssignmentsAfter = await request(
      api.baseUrl,
      "/api/enterprise/students/student_001/assignments",
      {
        headers: {
          "x-digentra-session-id": studentSessionId,
          "x-digentra-user-id": "student_001"
        },
        requestPrefix: "deprovision_smoke"
      }
    );
    assert(
      studentAssignmentsAfter.status === 401,
      `Student assignments after deprovision expected 401, got ${studentAssignmentsAfter.status}.`
    );

    const replacementStudentSession = await request(api.baseUrl, "/api/enterprise/auth/demo-session", {
      method: "POST",
      body: {
        userId: "student_001",
        deviceName: "Deprovision Smoke Replacement Student"
      },
      requestPrefix: "deprovision_smoke"
    });
    assert(
      replacementStudentSession.status === 409,
      `Deprovisioned student session creation expected 409, got ${replacementStudentSession.status}.`
    );

    const state = await readJson(api.stateFile);
    const teacher = state.snapshot.teachers.find((item) => item.id === "teacher_002");
    const student = state.snapshot.students.find((item) => item.id === "student_001");
    const teacherSession = state.snapshot.sessions.find((item) => item.id === teacherSessionId);
    const studentSession = state.snapshot.sessions.find((item) => item.id === studentSessionId);
    const teacherAudit = state.auditLog.find(
      (entry) => entry.action === "teacher.deprovisioned" && entry.entityId === "teacher_002"
    );
    const studentAudit = state.auditLog.find(
      (entry) => entry.action === "student.deprovisioned" && entry.entityId === "student_001"
    );

    assert(teacher?.status === "deprovisioned", "Teacher was not persisted as deprovisioned.");
    assert(student?.status === "deprovisioned", "Student was not persisted as deprovisioned.");
    assert(teacherSession?.status === "revoked", "Teacher session was not revoked.");
    assert(studentSession?.status === "revoked", "Student session was not revoked.");
    assert(teacherAudit?.metadata?.reason, "Teacher deprovision audit is missing reason.");
    assert(studentAudit?.metadata?.reason, "Student deprovision audit is missing reason.");
    assert(
      state.snapshot.adminNotifications.some((item) => item.entityId === "teacher_002" && item.category === "security"),
      "Teacher deprovision notification was not recorded."
    );
    assert(
      state.snapshot.adminNotifications.some((item) => item.entityId === "student_001" && item.category === "security"),
      "Student deprovision notification was not recorded."
    );

    printSmokeResult({
      replacementStudentSession: replacementStudentSession.status,
      studentAssignmentsAfter: studentAssignmentsAfter.status,
      studentSessionId,
      studentStatus: student.status,
      teacherSessionAfter: teacherAfter.status,
      teacherSessionId,
      teacherStatus: teacher.status
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
