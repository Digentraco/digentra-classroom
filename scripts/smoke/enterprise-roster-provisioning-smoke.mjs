import {
  assert,
  printSmokeResult,
  readJson,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-roster-provisioning-smoke" });

  try {
    const snapshotResponse = await request(api.baseUrl, "/api/enterprise/snapshot", {
      requestPrefix: "roster_provisioning_smoke"
    });
    assert(snapshotResponse.status === 200, `Snapshot expected 200, got ${snapshotResponse.status}.`);

    const snapshot = snapshotResponse.payload.snapshot;
    const organizationUnitId = snapshot.organizationUnits?.[0]?.id;
    assert(organizationUnitId, "Snapshot does not include an organization unit.");

    const idempotencyKey = `roster_smoke_${Date.now()}`;
    const payload = {
      source: "sis",
      mode: "apply",
      idempotencyKey,
      teachers: [
        {
          name: "Provisioning Smoke Teacher",
          email: `provisioning-${Date.now()}@northview.edu`,
          organizationUnitId,
          roles: ["teacher"]
        }
      ],
      classrooms: [
        {
          name: `Provisioning Smoke Class ${Date.now()}`,
          gradeLevel: "Grade 4",
          organizationUnitId,
          teacherEmail: `provisioning-${Date.now()}@northview.edu`,
          subjectFocus: ["science"]
        }
      ],
      students: [
        {
          name: "Provisioning Smoke Student",
          gradeLevel: "Grade 4",
          classroomName: `Provisioning Smoke Class ${Date.now()}`,
          organizationUnitId
        }
      ]
    };

    const teacherEmail = payload.teachers[0].email;
    const classroomName = payload.classrooms[0].name;
    payload.classrooms[0].teacherEmail = teacherEmail;
    payload.students[0].classroomName = classroomName;

    const firstApply = await request(api.baseUrl, "/api/enterprise/roster/imports", {
      method: "POST",
      body: payload,
      requestPrefix: "roster_provisioning_smoke"
    });
    assert(firstApply.status === 201, `First roster apply expected 201, got ${firstApply.status}.`);
    assert(firstApply.payload.importRun?.status === "applied", "First roster import was not applied.");
    assert(firstApply.payload.importRun?.idempotencyKey === idempotencyKey, "Import run is missing idempotency key.");
    assert(/^[a-f0-9]{64}$/.test(firstApply.payload.importRun?.payloadHash ?? ""), "Import run is missing payload hash.");
    assert(firstApply.payload.importRun?.summary?.conflicts === 0, "Fresh import should not report conflicts.");

    const firstRunId = firstApply.payload.importRun.id;
    const firstRunCount = firstApply.payload.snapshot.rosterImportRuns.length;
    const firstTeacherCount = firstApply.payload.snapshot.teachers.length;
    const firstStudentCount = firstApply.payload.snapshot.students.length;

    const replay = await request(api.baseUrl, "/api/enterprise/roster/imports", {
      method: "POST",
      body: payload,
      requestPrefix: "roster_provisioning_smoke"
    });
    assert(replay.status === 200, `Idempotent replay expected 200, got ${replay.status}.`);
    assert(replay.payload.importRun?.id === firstRunId, "Idempotent replay did not return the original import run.");
    assert(replay.payload.importRun?.idempotentReplayOf === firstRunId, "Replay did not mark idempotentReplayOf.");
    assert(
      replay.payload.snapshot.rosterImportRuns.filter((run) => run.idempotencyKey === idempotencyKey).length === 1,
      "Idempotent replay created a duplicate roster import run."
    );
    assert(replay.payload.snapshot.rosterImportRuns.length === firstRunCount, "Replay changed import run count.");
    assert(replay.payload.snapshot.teachers.length === firstTeacherCount, "Replay created duplicate teacher records.");
    assert(replay.payload.snapshot.students.length === firstStudentCount, "Replay created duplicate student records.");

    const conflict = await request(api.baseUrl, "/api/enterprise/roster/imports", {
      method: "POST",
      body: {
        ...payload,
        teachers: [
          {
            ...payload.teachers[0],
            email: `conflict-${Date.now()}@northview.edu`
          }
        ]
      },
      requestPrefix: "roster_provisioning_smoke"
    });
    assert(conflict.status === 409, `Idempotency conflict expected 409, got ${conflict.status}.`);

    const existingRowDryRun = await request(api.baseUrl, "/api/enterprise/roster/imports", {
      method: "POST",
      body: {
        source: "sis",
        mode: "dry_run",
        teachers: [
          {
            name: "Provisioning Smoke Teacher",
            email: teacherEmail,
            organizationUnitId,
            roles: ["teacher"]
          }
        ]
      },
      requestPrefix: "roster_provisioning_smoke"
    });
    assert(existingRowDryRun.status === 200, `Existing-row dry run expected 200, got ${existingRowDryRun.status}.`);
    assert(
      existingRowDryRun.payload.importRun?.summary?.conflicts >= 1,
      "Existing-row dry run did not count roster conflicts."
    );

    const state = await readJson(api.stateFile);
    const applyAudit = state.auditLog.find(
      (entry) => entry.action === "roster.import.applied" && entry.entityId === firstRunId
    );
    const replayAudit = state.auditLog.find(
      (entry) => entry.action === "roster.import.idempotent_replay" && entry.entityId === firstRunId
    );

    assert(applyAudit?.metadata?.idempotencyKey === idempotencyKey, "Apply audit is missing idempotency key.");
    assert(applyAudit?.metadata?.payloadHash, "Apply audit is missing payload hash.");
    assert(replayAudit?.metadata?.replayedImportRunId === firstRunId, "Replay audit is missing original run id.");

    printSmokeResult({
      conflictStatus: conflict.status,
      conflicts: existingRowDryRun.payload.importRun.summary.conflicts,
      firstRunId,
      idempotencyKey,
      replayStatus: replay.status,
      rosterImportRuns: replay.payload.snapshot.rosterImportRuns.length
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
