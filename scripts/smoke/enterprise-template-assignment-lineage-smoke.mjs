import {
  assert,
  printSmokeResult,
  readJson,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

function findTemplateAssignmentSeed(snapshot) {
  const assignableTemplate = snapshot.templates.find(
    (item) =>
      item.lifecycleStatus === "published" &&
      item.governanceStatus === "school_safe" &&
      item.resource?.id
  );
  const template = assignableTemplate ??
    snapshot.templates.find((item) => item.resource?.id);
  const classroom = template?.organizationUnitId
    ? snapshot.classrooms.find(
        (item) => item.organizationUnitId === template.organizationUnitId
      )
    : snapshot.classrooms[0];
  const connectedIntegration = snapshot.integrations.find(
    (integration) => integration.status === "connected"
  );

  return { classroom, connectedIntegration, template };
}

async function ensureAssignableTemplate(baseUrl, template) {
  if (
    template.lifecycleStatus === "published" &&
    template.governanceStatus === "school_safe"
  ) {
    return template;
  }

  const updated = await request(
    baseUrl,
    `/api/enterprise/templates/${encodeURIComponent(template.id)}/governance`,
    {
      method: "PATCH",
      body: {
        lifecycleStatus: "published",
        governanceStatus: "school_safe",
        governanceNote: "Template assignment smoke prepared this template for governed reuse."
      },
      requestPrefix: "template_assignment_lineage_smoke"
    }
  );
  assert(updated.status === 200, `Template governance update expected 200, got ${updated.status}.`);

  const preparedTemplate = updated.payload.snapshot.templates.find(
    (item) => item.id === template.id
  );
  assert(preparedTemplate?.resource?.id, "Prepared template lost its attached resource.");
  assert(
    preparedTemplate.lifecycleStatus === "published" &&
      preparedTemplate.governanceStatus === "school_safe",
    "Prepared template was not persisted as published and school-safe."
  );

  return preparedTemplate;
}

function uniqueTemplateAssignmentTitle() {
  return `Template Lineage Smoke ${Date.now()}`;
}

function expectAssignmentLineage(lineage, assignment, template) {
  const lineageItem = lineage.assignments.find(
    (item) => item.assignmentId === assignment.id
  );

  assert(lineageItem, "Template lineage did not include the created assignment.");
  assert(
    lineageItem.sourceTemplateVersion === template.version,
    `Template lineage did not preserve the source template version (expected ${template.version}, got ${lineageItem.sourceTemplateVersion}).`
  );
  assert(
    lineageItem.sourceTemplateVersionId === assignment.sourceTemplateVersionId,
    "Template lineage did not preserve the source template version id."
  );

  return lineageItem;
}

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-template-assignment-lineage-smoke" });

  try {
    const snapshotResponse = await request(api.baseUrl, "/api/enterprise/snapshot", {
      requestPrefix: "template_assignment_lineage_smoke"
    });
    assert(snapshotResponse.status === 200, `Snapshot expected 200, got ${snapshotResponse.status}.`);

    const { classroom, connectedIntegration, template } = findTemplateAssignmentSeed(
      snapshotResponse.payload.snapshot
    );
    assert(template?.id, "Seed must include a reusable template with a resource.");
    assert(classroom?.id, "Seed must include a classroom scoped to the template.");
    assert(connectedIntegration?.id, "Seed must include a connected LMS integration.");
    const preparedTemplate = await ensureAssignableTemplate(api.baseUrl, template);

    const assignmentTitle = uniqueTemplateAssignmentTitle();
    const createAssignment = await request(
      api.baseUrl,
      `/api/enterprise/templates/${encodeURIComponent(preparedTemplate.id)}/assign`,
      {
        method: "POST",
        body: {
          classroomId: classroom.id,
          dueAt: "2030-09-01T15:00:00.000Z",
          title: assignmentTitle,
          attachRubric: true,
          publishImmediately: true,
          syncToLms: false
        },
        requestPrefix: "template_assignment_lineage_smoke"
      }
    );
    assert(createAssignment.status === 201, `Template assignment expected 201, got ${createAssignment.status}.`);

    const assignment = createAssignment.payload.result.assignment;
    assert(assignment?.id, "Template assignment response did not include an assignment.");
    assert(assignment.title === assignmentTitle, "Template assignment title was not persisted.");
    assert(assignment.sourceTemplateId === preparedTemplate.id, "Assignment did not retain source template id.");
    assert(
      assignment.sourceTemplateVersion === preparedTemplate.version,
      `Assignment did not retain source template version (expected ${preparedTemplate.version}, got ${assignment.sourceTemplateVersion}).`
    );
    assert(
      assignment.sourceTemplateVersionId === preparedTemplate.currentVersionId,
      "Assignment did not retain source template version id."
    );
    assert(assignment.rubric?.assignmentId === assignment.id, "Template rubric was not copied to the assignment.");
    assert(
      assignment.standardIds?.length === preparedTemplate.standardIds?.length,
      "Template standards were not copied to the assignment."
    );
    assert(assignment.lmsSyncStatus === "not_synced", "Assignment should start unsynced for explicit LMS sync coverage.");
    assert(assignment.deliveryStatus === "delivered", "Published template assignment should be delivered.");
    assert(assignment.studentVisible === true, "Published template assignment should be student visible.");

    const lineageBeforeSync = await request(
      api.baseUrl,
      `/api/enterprise/templates/${encodeURIComponent(preparedTemplate.id)}/lineage`,
      {
        requestPrefix: "template_assignment_lineage_smoke"
      }
    );
    assert(lineageBeforeSync.status === 200, `Template lineage expected 200, got ${lineageBeforeSync.status}.`);
    expectAssignmentLineage(lineageBeforeSync.payload.lineage, assignment, preparedTemplate);

    const lmsSync = await request(
      api.baseUrl,
      `/api/enterprise/assignments/${encodeURIComponent(assignment.id)}/lms-sync`,
      {
        method: "POST",
        body: {
          integrationId: connectedIntegration.id
        },
        requestPrefix: "template_assignment_lineage_smoke"
      }
    );
    assert(lmsSync.status === 200, `Assignment LMS sync expected 200, got ${lmsSync.status}.`);

    const syncedAssignment = lmsSync.payload.snapshot.assignments.find(
      (item) => item.id === assignment.id
    );
    assert(syncedAssignment?.lmsSyncStatus === "synced", "LMS sync status was not persisted.");
    assert(
      syncedAssignment.lmsIntegrationId === connectedIntegration.id,
      "LMS sync integration id was not persisted."
    );
    assert(syncedAssignment.lmsSyncedAt, "LMS synced timestamp was not persisted.");
    assert(syncedAssignment.lmsExternalUrl, "LMS external URL was not persisted.");

    const hydratedSnapshot = await request(api.baseUrl, "/api/enterprise/snapshot", {
      requestPrefix: "template_assignment_lineage_smoke"
    });
    assert(hydratedSnapshot.status === 200, `Hydrated snapshot expected 200, got ${hydratedSnapshot.status}.`);
    const hydratedAssignment = hydratedSnapshot.payload.snapshot.assignments.find(
      (item) => item.id === assignment.id
    );
    assert(
      hydratedAssignment?.sourceTemplateId === preparedTemplate.id,
      "Hydrated snapshot lost template assignment lineage."
    );
    assert(hydratedAssignment.lmsSyncStatus === "synced", "Hydrated snapshot lost LMS sync state.");

    const lineageAfterSync = await request(
      api.baseUrl,
      `/api/enterprise/templates/${encodeURIComponent(preparedTemplate.id)}/lineage`,
      {
        requestPrefix: "template_assignment_lineage_smoke"
      }
    );
    assert(lineageAfterSync.status === 200, `Template lineage after sync expected 200, got ${lineageAfterSync.status}.`);
    const lineageItem = expectAssignmentLineage(
      lineageAfterSync.payload.lineage,
      hydratedAssignment,
      preparedTemplate
    );
    assert(lineageItem.lmsSyncStatus === "synced", "Template lineage lost LMS sync status.");

    const state = await readJson(api.stateFile);
    const auditActions = new Set(state.auditLog.map((entry) => entry.action));
    for (const action of [
      "assignment.created",
      "assignment.lms_synced",
      "template.assignment.created"
    ]) {
      assert(auditActions.has(action), `${action} audit entry was not recorded.`);
    }

    printSmokeResult({
      assignmentId: assignment.id,
      auditActions: Array.from(auditActions).filter((action) =>
        [
          "assignment.created",
          "assignment.lms_synced",
          "template.assignment.created"
        ].includes(action)
      ),
      hydratedLmsStatus: hydratedAssignment.lmsSyncStatus,
      lineageAssignments: lineageAfterSync.payload.lineage.totalAssignments,
      sourceTemplateVersionId: hydratedAssignment.sourceTemplateVersionId,
      templateId: preparedTemplate.id
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
