import {
  assert,
  printSmokeResult,
  readJson,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-data-governance-smoke" });

  try {
    const snapshotResponse = await request(api.baseUrl, "/api/enterprise/snapshot", {
      requestPrefix: "data_governance_smoke"
    });
    assert(snapshotResponse.status === 200, `Snapshot expected 200, got ${snapshotResponse.status}.`);

    const student = snapshotResponse.payload.snapshot?.students?.[0];
    assert(student?.id, "API snapshot does not include a student for data governance smoke.");

    const teacherExportDenied = await request(api.baseUrl, "/api/enterprise/data-governance/exports", {
      method: "POST",
      headers: { "x-digentra-user-id": "teacher_001" },
      body: {
        scope: "students",
        format: "json",
        studentId: student.id
      },
      requestPrefix: "data_governance_smoke"
    });
    assert(
      teacherExportDenied.status === 403,
      `Teacher data export should require data.manage and return 403, got ${teacherExportDenied.status}.`
    );

    const exportRequest = await request(api.baseUrl, "/api/enterprise/data-governance/exports", {
      method: "POST",
      body: {
        scope: "students",
        format: "json",
        studentId: student.id
      },
      requestPrefix: "data_governance_smoke"
    });
    assert(exportRequest.status === 201, `Data export expected 201, got ${exportRequest.status}.`);

    const exportRecord = exportRequest.payload.snapshot?.dataExports?.[0];
    assert(exportRecord?.id, "Data export record was not persisted.");
    assert(exportRecord.status === "completed", "Data export did not complete.");
    assert(exportRecord.recordCount >= 1, "Data export did not count records.");

    const retentionDryRun = await request(api.baseUrl, "/api/enterprise/data-governance/retention-runs", {
      method: "POST",
      body: { mode: "dry_run" },
      requestPrefix: "data_governance_smoke"
    });
    assert(retentionDryRun.status === 201, `Retention dry run expected 201, got ${retentionDryRun.status}.`);
    const retentionRun = retentionDryRun.payload.snapshot?.retentionRuns?.[0];
    assert(retentionRun?.mode === "dry_run", "Retention dry run was not persisted.");
    assert(
      Object.values(retentionRun.removed).every((value) => value === 0),
      "Retention dry run should not remove records."
    );

    const securityPolicy = snapshotResponse.payload.snapshot.securityPolicy ?? {};
    const legalHoldPolicy = await request(api.baseUrl, "/api/enterprise/security-policy", {
      method: "PATCH",
      body: {
        allowedEmailDomains: Array.isArray(securityPolicy.allowedEmailDomains) && securityPolicy.allowedEmailDomains.length
          ? securityPolicy.allowedEmailDomains
          : ["northview.example"],
        allowStudentSelfAccess: Boolean(securityPolicy.allowStudentSelfAccess),
        dataRetentionDays: Number.isInteger(securityPolicy.dataRetentionDays)
          ? securityPolicy.dataRetentionDays
          : 365,
        defaultTemplateVisibility: securityPolicy.defaultTemplateVisibility ?? "school",
        legalHoldEnabled: true,
        legalHoldReason: "Enterprise data governance smoke legal hold.",
        requireApprovalBeforeSharing: Boolean(securityPolicy.requireApprovalBeforeSharing)
      },
      requestPrefix: "data_governance_smoke"
    });
    assert(legalHoldPolicy.status === 200, `Legal hold policy update expected 200, got ${legalHoldPolicy.status}.`);
    assert(
      legalHoldPolicy.payload.snapshot?.securityPolicy?.legalHoldEnabled === true,
      "Legal hold was not enabled on the tenant security policy."
    );

    const retentionApplyWithHold = await request(api.baseUrl, "/api/enterprise/data-governance/retention-runs", {
      method: "POST",
      body: { mode: "apply" },
      requestPrefix: "data_governance_smoke"
    });
    assert(
      retentionApplyWithHold.status === 201,
      `Retention apply with legal hold expected 201, got ${retentionApplyWithHold.status}.`
    );
    const legalHoldRun = retentionApplyWithHold.payload.snapshot?.retentionRuns?.[0];
    assert(legalHoldRun?.mode === "apply", "Legal hold retention apply was not persisted.");
    assert(legalHoldRun.legalHoldEnabled === true, "Retention apply did not record legal hold.");
    assert(
      Object.values(legalHoldRun.removed).every((value) => value === 0),
      "Retention apply should not remove records while legal hold is enabled."
    );

    const subjectRequest = await request(api.baseUrl, "/api/enterprise/data-governance/subject-requests", {
      method: "POST",
      body: {
        studentId: student.id,
        requesterName: "Enterprise Smoke Guardian",
        requestType: "export",
        reason: "Verify DSR lifecycle evidence."
      },
      requestPrefix: "data_governance_smoke"
    });
    assert(subjectRequest.status === 201, `Data subject request expected 201, got ${subjectRequest.status}.`);
    const dsr = subjectRequest.payload.snapshot?.dataSubjectRequests?.[0];
    assert(dsr?.id, "Data subject request was not persisted.");
    assert(dsr.status === "open", "Data subject request should start open.");

    const inReview = await request(api.baseUrl, `/api/enterprise/data-governance/subject-requests/${encodeURIComponent(dsr.id)}`, {
      method: "PATCH",
      body: { status: "in_review" },
      requestPrefix: "data_governance_smoke"
    });
    assert(inReview.status === 200, `Data subject in_review expected 200, got ${inReview.status}.`);

    const fulfilled = await request(api.baseUrl, `/api/enterprise/data-governance/subject-requests/${encodeURIComponent(dsr.id)}`, {
      method: "PATCH",
      body: { status: "fulfilled" },
      requestPrefix: "data_governance_smoke"
    });
    assert(fulfilled.status === 200, `Data subject fulfilled expected 200, got ${fulfilled.status}.`);
    const resolvedDsr = fulfilled.payload.snapshot?.dataSubjectRequests?.find((item) => item.id === dsr.id);
    assert(resolvedDsr?.status === "fulfilled", "Data subject request did not move to fulfilled.");
    assert(resolvedDsr.resolvedAt, "Fulfilled data subject request is missing resolvedAt evidence.");
    assert(resolvedDsr.resolvedByName, "Fulfilled data subject request is missing resolvedByName evidence.");

    const state = await readJson(api.stateFile);
    const dataExportAudit = state.auditLog.find(
      (entry) => entry.action === "data.export.completed" && entry.entityId === exportRecord.id
    );
    const retentionAudit = state.auditLog.find(
      (entry) => entry.action === "data.retention.run" && entry.entityId === retentionRun.id
    );
    const legalHoldRetentionAudit = state.auditLog.find(
      (entry) =>
        entry.action === "data.retention.run" &&
        entry.entityId === legalHoldRun.id &&
        entry.metadata?.legalHoldEnabled === true
    );
    const dsrCreatedAudit = state.auditLog.find(
      (entry) => entry.action === "data.subject_request.created" && entry.entityId === dsr.id
    );
    const dsrUpdatedAudit = state.auditLog.find(
      (entry) =>
        entry.action === "data.subject_request.updated" &&
        entry.entityId === dsr.id &&
        entry.metadata?.status === "fulfilled" &&
        typeof entry.metadata?.resolvedAt === "string"
    );

    assert(dataExportAudit, "Data export completion audit was not recorded.");
    assert(retentionAudit, "Data retention audit was not recorded.");
    assert(legalHoldRetentionAudit, "Legal hold retention audit was not recorded.");
    assert(dsrCreatedAudit, "Data subject request creation audit was not recorded.");
    assert(dsrUpdatedAudit, "Data subject request fulfilled audit was not recorded with resolvedAt.");

    printSmokeResult({
      dataExportId: exportRecord.id,
      dataExportRecordCount: exportRecord.recordCount,
      dsrId: dsr.id,
      dsrResolvedAt: resolvedDsr.resolvedAt,
      legalHoldRetentionRunId: legalHoldRun.id,
      retentionRunId: retentionRun.id,
      teacherExportDenied: teacherExportDenied.status
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
