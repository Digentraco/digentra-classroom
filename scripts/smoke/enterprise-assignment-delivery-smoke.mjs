import {
  assert,
  printSmokeResult,
  readJson,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

function findTeacherScopedAssignments(snapshot) {
  const teacher = snapshot.teachers.find((item) => item.status === "active") ?? snapshot.teachers[0];
  const classroomById = new Map(snapshot.classrooms.map((classroom) => [classroom.id, classroom]));
  const ownAssignment = snapshot.assignments.find(
    (assignment) => classroomById.get(assignment.classroomId)?.teacherId === teacher.id
  );
  const otherAssignment = snapshot.assignments.find(
    (assignment) => classroomById.get(assignment.classroomId)?.teacherId !== teacher.id
  );

  return { classroomById, otherAssignment, ownAssignment, teacher };
}

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-assignment-delivery-smoke" });

  try {
    const snapshotResponse = await request(api.baseUrl, "/api/enterprise/snapshot", {
      requestPrefix: "assignment_delivery_smoke"
    });
    assert(snapshotResponse.status === 200, `Snapshot expected 200, got ${snapshotResponse.status}.`);

    const snapshot = snapshotResponse.payload.snapshot;
    const { otherAssignment, ownAssignment, teacher } = findTeacherScopedAssignments(snapshot);

    assert(teacher?.id, "API snapshot does not include an active teacher.");
    assert(ownAssignment?.id, "API snapshot does not include an assignment owned by the active teacher.");
    assert(otherAssignment?.id, "API snapshot does not include an assignment owned by another teacher.");

    const teacherOtherClose = await request(api.baseUrl, `/api/enterprise/assignments/${encodeURIComponent(otherAssignment.id)}/delivery`, {
      method: "POST",
      headers: { "x-digentra-user-id": teacher.id },
      body: {
        action: "close",
        note: "Smoke should not close another teacher assignment."
      },
      requestPrefix: "assignment_delivery_smoke"
    });
    assert(
      teacherOtherClose.status === 403,
      `Teacher closing another teacher assignment expected 403, got ${teacherOtherClose.status}.`
    );

    const remindBeforeDelivery = await request(api.baseUrl, `/api/enterprise/assignments/${encodeURIComponent(ownAssignment.id)}/delivery`, {
      method: "POST",
      headers: { "x-digentra-user-id": teacher.id },
      body: {
        action: "remind",
        note: "Smoke reminder before delivery."
      },
      requestPrefix: "assignment_delivery_smoke"
    });
    assert(
      remindBeforeDelivery.status === 409,
      `Reminder before delivery expected 409, got ${remindBeforeDelivery.status}.`
    );

    const ownerClose = await request(api.baseUrl, `/api/enterprise/assignments/${encodeURIComponent(ownAssignment.id)}/delivery`, {
      method: "POST",
      body: {
        action: "close",
        note: "Enterprise smoke close assignment."
      },
      requestPrefix: "assignment_delivery_smoke"
    });
    assert(ownerClose.status === 200, `Owner close assignment expected 200, got ${ownerClose.status}.`);

    const closedAssignment = ownerClose.payload.snapshot?.assignments?.find((item) => item.id === ownAssignment.id);
    assert(closedAssignment?.status === "closed", "Closed assignment status was not persisted.");
    assert(closedAssignment.deliveryStatus === "closed", "Closed assignment deliveryStatus was not persisted.");
    assert(closedAssignment.studentVisible === false, "Closed assignment should not be student visible.");
    assert(closedAssignment.deliveryReadiness?.status === "closed", "Closed assignment readiness status was not closed.");

    const remindAfterClose = await request(api.baseUrl, `/api/enterprise/assignments/${encodeURIComponent(ownAssignment.id)}/delivery`, {
      method: "POST",
      body: {
        action: "remind",
        note: "Smoke reminder after close."
      },
      requestPrefix: "assignment_delivery_smoke"
    });
    assert(
      remindAfterClose.status === 409,
      `Reminder after close expected 409, got ${remindAfterClose.status}.`
    );

    const state = await readJson(api.stateFile);
    const closeAudit = state.auditLog.find(
      (entry) =>
        entry.action === "assignment.delivery.updated" &&
        entry.entityId === ownAssignment.id &&
        entry.metadata?.action === "close" &&
        entry.metadata?.deliveryStatus === "closed" &&
        entry.metadata?.studentVisible === false
    );

    assert(closeAudit, "Assignment close audit was not recorded with delivery metadata.");

    printSmokeResult({
      closeAuditId: closeAudit.id,
      closedAssignmentId: ownAssignment.id,
      ownerClose: ownerClose.status,
      remindAfterClose: remindAfterClose.status,
      remindBeforeDelivery: remindBeforeDelivery.status,
      teacherId: teacher.id,
      teacherOtherClose: teacherOtherClose.status
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
