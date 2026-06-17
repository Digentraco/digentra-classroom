import {
  assert,
  printSmokeResult,
  readJson,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

function findLifecycleSeed(snapshot) {
  const student = snapshot.students.find((item) => item.status === "active");
  const classroom = student
    ? snapshot.classrooms.find((item) => item.id === student.classroomId)
    : undefined;

  return { classroom, student };
}

function uniqueTitle() {
  return `Lifecycle Smoke ${Date.now()}`;
}

async function createApprovedResource(baseUrl) {
  const resourceInput = {
    resourceType: "worksheet",
    subject: "science",
    gradeLevel: "Grade 4",
    difficulty: "easy",
    detailLevel: "standard",
    questionCount: 10,
    includeAnswerKey: true,
    visualStyle: "clean",
    colorMode: "black_white",
    topic: "The water cycle lifecycle smoke"
  };
  const generated = await request(baseUrl, "/api/generate-resource", {
    method: "POST",
    body: resourceInput,
    requestPrefix: "learning_lifecycle_smoke"
  });
  assert(generated.status === 200, `Generate resource expected 200, got ${generated.status}.`);
  assert(generated.payload.resource?.id, "Generate resource did not return a resource.");

  const resource = generated.payload.resource;
  const approvalRequest = await request(baseUrl, "/api/enterprise/approvals", {
    method: "POST",
    body: {
      title: resource.title,
      resourceType: resource.input.resourceType,
      subject: resource.input.subject,
      riskFlags: resource.governance?.flags?.map((flag) => flag.message) ?? [],
      resource,
      reviewerNote: "Lifecycle smoke submitted this generated resource for approval."
    },
    requestPrefix: "learning_lifecycle_smoke"
  });
  assert(approvalRequest.status === 201, `Approval request expected 201, got ${approvalRequest.status}.`);

  const pendingApproval = approvalRequest.payload.snapshot.approvals.find(
    (item) => item.resource?.id === resource.id
  );
  assert(pendingApproval?.id, "Approval request did not return the pending approval.");

  const approved = await request(
    baseUrl,
    `/api/enterprise/approvals/${encodeURIComponent(pendingApproval.id)}/status`,
    {
      method: "POST",
      body: { status: "approved" },
      requestPrefix: "learning_lifecycle_smoke"
    }
  );
  assert(approved.status === 200, `Approval status expected 200, got ${approved.status}.`);

  const approval = approved.payload.snapshot.approvals.find(
    (item) => item.id === pendingApproval.id
  );
  assert(approval?.status === "approved", "Approval status was not persisted as approved.");
  assert(approval.resource?.id === resource.id, "Approved resource was not retained on approval.");

  return approval;
}

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-learning-lifecycle-smoke" });

  try {
    const snapshotResponse = await request(api.baseUrl, "/api/enterprise/snapshot", {
      requestPrefix: "learning_lifecycle_smoke"
    });
    assert(snapshotResponse.status === 200, `Snapshot expected 200, got ${snapshotResponse.status}.`);

    const { classroom, student } = findLifecycleSeed(snapshotResponse.payload.snapshot);
    assert(classroom?.id, "Seed must include an active student classroom.");
    assert(student?.id, "Seed must include an active student.");
    const approval = await createApprovedResource(api.baseUrl);

    const assignmentTitle = uniqueTitle();
    const createAssignment = await request(api.baseUrl, "/api/enterprise/assignments", {
      method: "POST",
      body: {
        title: assignmentTitle,
        classroomId: classroom.id,
        resourceType: approval.resource.input.resourceType,
        dueAt: "2030-06-17T12:00:00.000Z",
        resource: approval.resource,
        approvalId: approval.id
      },
      requestPrefix: "learning_lifecycle_smoke"
    });
    assert(createAssignment.status === 201, `Create assignment expected 201, got ${createAssignment.status}.`);

    const assignment = createAssignment.payload.snapshot.assignments.find(
      (item) => item.title === assignmentTitle && item.classroomId === classroom.id
    );
    assert(assignment?.id, "Created assignment was not returned in the snapshot.");
    assert(assignment.approvalStatus === "approved", "Created assignment should carry approved resource status.");

    const publish = await request(api.baseUrl, `/api/enterprise/assignments/${encodeURIComponent(assignment.id)}/delivery`, {
      method: "POST",
      body: {
        action: "publish",
        note: "Lifecycle smoke published this assignment for student access."
      },
      requestPrefix: "learning_lifecycle_smoke"
    });
    assert(publish.status === 200, `Publish assignment expected 200, got ${publish.status}.`);

    const publishedAssignment = publish.payload.snapshot.assignments.find((item) => item.id === assignment.id);
    assert(publishedAssignment?.studentVisible === true, "Published assignment should be student visible.");
    assert(publishedAssignment.deliveryStatus === "delivered", "Published assignment should be delivered.");

    const studentAssignments = await request(
      api.baseUrl,
      `/api/enterprise/students/${encodeURIComponent(student.id)}/assignments`,
      {
        requestPrefix: "learning_lifecycle_smoke"
      }
    );
    assert(studentAssignments.status === 200, `Student assignments expected 200, got ${studentAssignments.status}.`);
    assert(
      studentAssignments.payload.assignments.some((item) => item.id === assignment.id),
      "Student assignment read model did not include the published assignment."
    );

    const createSubmission = await request(
      api.baseUrl,
      `/api/enterprise/assignments/${encodeURIComponent(assignment.id)}/submissions`,
      {
        method: "POST",
        body: {
          studentId: student.id,
          responseText: "The water cycle repeats through evaporation, condensation, precipitation, and collection."
        },
        requestPrefix: "learning_lifecycle_smoke"
      }
    );
    assert(createSubmission.status === 201, `Create submission expected 201, got ${createSubmission.status}.`);

    const submission = createSubmission.payload.snapshot.studentSubmissions.find(
      (item) => item.assignmentId === assignment.id && item.studentId === student.id
    );
    assert(submission?.id, "Created student submission was not returned in the snapshot.");
    assert(submission.status === "submitted", "Created student submission should be submitted.");

    const review = await request(api.baseUrl, `/api/enterprise/submissions/${encodeURIComponent(submission.id)}/review`, {
      method: "POST",
      body: {
        score: 8,
        maxScore: 10,
        feedback: "Lifecycle smoke review recorded mastery evidence and returned the submission.",
        returnToStudent: true
      },
      requestPrefix: "learning_lifecycle_smoke"
    });
    assert(review.status === 200, `Review submission expected 200, got ${review.status}.`);

    const reviewedSubmission = review.payload.snapshot.studentSubmissions.find(
      (item) => item.id === submission.id
    );
    const reviewedAssignment = review.payload.snapshot.assignments.find(
      (item) => item.id === assignment.id
    );
    assert(
      ["reviewed", "returned"].includes(reviewedSubmission?.status),
      "Reviewed submission status was not persisted."
    );
    assert(reviewedSubmission.score === 8, "Reviewed submission score was not persisted.");
    assert(reviewedAssignment?.submittedCount >= 1, "Assignment submitted count was not updated.");
    assert(reviewedAssignment?.reviewedCount >= 1, "Assignment reviewed count was not updated.");

    const state = await readJson(api.stateFile);
    const auditActions = new Set(state.auditLog.map((entry) => entry.action));
    for (const action of [
      "assignment.created",
      "assignment.delivery.updated",
      "student.assignments.read",
      "assignment.submission.created",
      "assignment.submission.reviewed"
    ]) {
      assert(auditActions.has(action), `${action} audit entry was not recorded.`);
    }

    printSmokeResult({
      assignmentId: assignment.id,
      auditActions: Array.from(auditActions).filter((action) =>
        [
          "assignment.created",
          "assignment.delivery.updated",
          "student.assignments.read",
          "assignment.submission.created",
          "assignment.submission.reviewed"
        ].includes(action)
      ),
      reviewedSubmissionId: submission.id,
      studentAssignmentReadCount: studentAssignments.payload.assignments.length,
      studentId: student.id
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
