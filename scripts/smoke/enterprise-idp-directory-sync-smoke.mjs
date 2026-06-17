import {
  assert,
  printSmokeResult,
  readJson,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-idp-directory-sync-smoke" });

  try {
    const teacherSession = await request(api.baseUrl, "/api/enterprise/auth/demo-session", {
      method: "POST",
      body: {
        userId: "teacher_002",
        deviceName: "IdP Directory Smoke Teacher"
      },
      requestPrefix: "idp_directory_smoke"
    });
    assert(teacherSession.status === 201, `Teacher demo session expected 201, got ${teacherSession.status}.`);
    const teacherSessionId = teacherSession.payload.auth.session.id;

    const payload = {
      providerName: "Google Workspace SCIM",
      users: [
        {
          email: "idp.admin@northview.edu",
          name: "IdP Admin",
          status: "active",
          groups: ["northview-admins"],
          organizationUnitId: "org_district_northview"
        },
        {
          email: "marcus.hill@northview.edu",
          name: "Marcus Hill",
          status: "suspended",
          groups: ["northview-staff"]
        }
      ]
    };

    const dryRun = await request(api.baseUrl, "/api/enterprise/security/idp-directory-sync", {
      method: "POST",
      body: {
        ...payload,
        mode: "dry_run"
      },
      requestPrefix: "idp_directory_smoke"
    });
    assert(dryRun.status === 200, `Directory dry run expected 200, got ${dryRun.status}.`);
    assert(dryRun.payload.syncRun.status === "completed", "Directory dry run should complete.");
    assert(dryRun.payload.syncRun.summary.staffToCreate === 1, "Dry run should count one staff create.");
    assert(dryRun.payload.syncRun.summary.staffToDeprovision === 1, "Dry run should count one deprovision.");
    assert(
      dryRun.payload.snapshot.teachers.some((teacher) => teacher.email === "idp.admin@northview.edu") === false,
      "Dry run should not create the IdP staff user."
    );

    const apply = await request(api.baseUrl, "/api/enterprise/security/idp-directory-sync", {
      method: "POST",
      body: {
        ...payload,
        mode: "apply"
      },
      requestPrefix: "idp_directory_smoke"
    });
    assert(apply.status === 201, `Directory apply expected 201, got ${apply.status}.`);
    assert(apply.payload.syncRun.status === "completed", "Directory apply should complete.");

    const blocked = await request(api.baseUrl, "/api/enterprise/security/idp-directory-sync", {
      method: "POST",
      body: {
        providerName: "Google Workspace SCIM",
        mode: "dry_run",
        users: [
          {
            email: "outsider@example.com",
            name: "Outsider",
            status: "active",
            groups: ["northview-admins"]
          }
        ]
      },
      requestPrefix: "idp_directory_smoke"
    });
    assert(blocked.status === 200, `Blocked directory dry run expected 200, got ${blocked.status}.`);
    assert(blocked.payload.syncRun.status === "blocked", "Off-domain IdP dry run should be blocked.");
    assert(blocked.payload.syncRun.summary.errors === 1, "Blocked run should include one error.");

    const state = await readJson(api.stateFile);
    const createdTeacher = state.snapshot.teachers.find(
      (teacher) => teacher.email === "idp.admin@northview.edu"
    );
    const deprovisionedTeacher = state.snapshot.teachers.find((teacher) => teacher.id === "teacher_002");
    const revokedSession = state.snapshot.sessions.find((session) => session.id === teacherSessionId);
    const applyRun = state.snapshot.idpDirectorySyncRuns.find((run) => run.id === apply.payload.syncRun.id);
    const syncAudit = state.auditLog.find(
      (entry) => entry.action === "idp.directory_sync.run" && entry.entityId === apply.payload.syncRun.id
    );
    const deprovisionAudit = state.auditLog.find(
      (entry) =>
        entry.action === "teacher.deprovisioned" &&
        entry.entityId === "teacher_002" &&
        entry.metadata?.source === "idp_directory_sync"
    );
    const revokeAudit = state.auditLog.find(
      (entry) =>
        entry.action === "session.revoked" &&
        entry.entityId === teacherSessionId &&
        entry.metadata?.source === "idp_directory_sync"
    );

    assert(createdTeacher?.status === "active", "IdP active user was not provisioned as active staff.");
    assert(createdTeacher.roles.includes("school_admin"), "IdP active user did not inherit mapped school_admin role.");
    assert(deprovisionedTeacher?.status === "deprovisioned", "Suspended IdP staff was not deprovisioned.");
    assert(revokedSession?.status === "revoked", "Suspended staff session was not revoked.");
    assert(applyRun?.summary?.staffToCreate === 1, "Persisted apply run missing staff create count.");
    assert(syncAudit?.metadata?.staffToDeprovision === 1, "Directory sync audit missing deprovision count.");
    assert(deprovisionAudit, "Directory sync deprovision audit was not recorded.");
    assert(revokeAudit, "Directory sync session revoke audit was not recorded.");
    assert(
      state.snapshot.adminNotifications.some((item) => item.entityId === apply.payload.syncRun.id),
      "Directory sync notification was not recorded."
    );

    printSmokeResult({
      blockedStatus: blocked.payload.syncRun.status,
      createdTeacherId: createdTeacher.id,
      deprovisionedTeacherStatus: deprovisionedTeacher.status,
      dryRunStatus: dryRun.payload.syncRun.status,
      revokedSessionId: teacherSessionId,
      syncRunId: apply.payload.syncRun.id
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
