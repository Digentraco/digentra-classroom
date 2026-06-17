import {
  assert,
  printSmokeResult,
  readJson,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

function dataGovernanceControl(packet) {
  return packet.controls.find((control) => control.id === "data_governance");
}

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-data-governance-readiness-smoke" });

  try {
    const snapshotResponse = await request(api.baseUrl, "/api/enterprise/snapshot", {
      requestPrefix: "data_governance_readiness_smoke"
    });
    assert(snapshotResponse.status === 200, `Snapshot expected 200, got ${snapshotResponse.status}.`);

    const student = snapshotResponse.payload.snapshot?.students?.[0];
    assert(student?.id, "API snapshot does not include a student for data governance readiness smoke.");

    const subjectRequest = await request(api.baseUrl, "/api/enterprise/data-governance/subject-requests", {
      method: "POST",
      body: {
        studentId: student.id,
        requesterName: "Procurement Readiness Guardian",
        requestType: "export",
        reason: "Seed an open request for data governance hardening."
      },
      requestPrefix: "data_governance_readiness_smoke"
    });
    assert(subjectRequest.status === 201, `Data subject request expected 201, got ${subjectRequest.status}.`);
    const requestId = subjectRequest.payload.snapshot?.dataSubjectRequests?.[0]?.id;
    assert(requestId, "Data subject request response did not include an id.");

    const before = await request(api.baseUrl, "/api/enterprise/reports/trust-evidence", {
      requestPrefix: "data_governance_readiness_smoke"
    });
    assert(before.status === 200, `Trust evidence before hardening expected 200, got ${before.status}.`);
    const beforeControl = dataGovernanceControl(before.payload.packet);
    assert(beforeControl?.status === "needs_attention", "Open DSR should make data governance need attention.");

    const hardening = await request(api.baseUrl, "/api/enterprise/security/data-governance-hardening", {
      method: "POST",
      body: { subjectRequestStatus: "fulfilled" },
      requestPrefix: "data_governance_readiness_smoke"
    });
    assert(hardening.status === 200, `Data governance hardening expected 200, got ${hardening.status}.`);
    assert(
      hardening.payload.result.updatedRequestIds.includes(requestId),
      "Data governance hardening should include the seeded request id."
    );
    assert(hardening.payload.result.openDataSubjectRequests === 0, "All open DSRs should be closed.");

    const afterControl = dataGovernanceControl(hardening.payload.result.trustEvidence);
    assert(afterControl?.status === "met", "Data governance trust evidence should be met after hardening.");
    assert(
      !hardening.payload.result.procurementReadiness.requiredActions.some((action) => /data subject/i.test(action)),
      "Procurement actions should not keep DSR closure after hardening."
    );

    const secondPass = await request(api.baseUrl, "/api/enterprise/security/data-governance-hardening", {
      method: "POST",
      body: { subjectRequestStatus: "fulfilled" },
      requestPrefix: "data_governance_readiness_smoke"
    });
    assert(secondPass.status === 200, `Second data governance hardening expected 200, got ${secondPass.status}.`);
    assert(
      secondPass.payload.result.updatedRequestIds.length === 0,
      "Second hardening pass should not update resolved DSRs."
    );

    const state = await readJson(api.stateFile);
    const persistedRequest = state.snapshot.dataSubjectRequests.find((item) => item.id === requestId);
    const hardeningAudit = state.auditLog.find(
      (entry) =>
        entry.action === "data.subject_request.updated" &&
        entry.entityId === requestId &&
        entry.metadata?.hardening === true &&
        entry.metadata?.status === "fulfilled"
    );

    assert(persistedRequest?.status === "fulfilled", "Seeded DSR should persist as fulfilled.");
    assert(persistedRequest.resolvedAt, "Fulfilled DSR should include resolvedAt evidence.");
    assert(persistedRequest.resolvedByName, "Fulfilled DSR should include resolvedByName evidence.");
    assert(hardeningAudit, "Data governance hardening audit was not recorded.");

    printSmokeResult({
      before: beforeControl.status,
      after: afterControl.status,
      requestId,
      updatedRequests: hardening.payload.result.updatedRequestIds.length,
      idempotentUpdates: secondPass.payload.result.updatedRequestIds.length,
      openDataSubjectRequests: hardening.payload.result.openDataSubjectRequests,
      requiredActions: hardening.payload.result.procurementReadiness.requiredActions.length
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
