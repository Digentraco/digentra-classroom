import {
  assert,
  printSmokeResult,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-policy-remediation-smoke" });

  try {
    const snapshotResponse = await request(api.baseUrl, "/api/enterprise/snapshot", {
      requestPrefix: "policy_remediation_smoke"
    });
    assert(snapshotResponse.status === 200, `Snapshot expected 200, got ${snapshotResponse.status}.`);

    const assignment = snapshotResponse.payload.snapshot?.assignments?.[0];
    assert(assignment, "API snapshot does not include an assignment for policy remediation smoke.");

    const publish = await request(api.baseUrl, `/api/enterprise/assignments/${encodeURIComponent(assignment.id)}/delivery`, {
      method: "POST",
      body: {
        action: "publish",
        note: "Policy remediation smoke publish"
      },
      requestPrefix: "policy_remediation_smoke"
    });
    assert(
      publish.status === 409,
      `Assignment publish should be blocked by policy/readiness gate with 409, got ${publish.status}.`
    );

    const createWorkOrders = await request(api.baseUrl, "/api/enterprise/compliance/violations/work-orders", {
      method: "POST",
      body: {},
      requestPrefix: "policy_remediation_smoke"
    });
    assert(createWorkOrders.status === 201, `Policy work order creation expected 201, got ${createWorkOrders.status}.`);

    const workOrder = createWorkOrders.payload.result?.workOrders?.[0];
    assert(workOrder?.id, "Policy remediation work order was not created.");
    assert(workOrder.sourcePolicyViolationId, "Policy remediation work order is missing sourcePolicyViolationId.");

    const duplicateWorkOrders = await request(api.baseUrl, "/api/enterprise/compliance/violations/work-orders", {
      method: "POST",
      body: {},
      requestPrefix: "policy_remediation_smoke"
    });
    assert(duplicateWorkOrders.status === 201, `Duplicate work order request expected 201, got ${duplicateWorkOrders.status}.`);
    assert(
      duplicateWorkOrders.payload.result?.workOrders?.length === 0,
      "Duplicate policy remediation request created another active work order."
    );
    assert(
      duplicateWorkOrders.payload.result?.skippedViolationIds?.includes(workOrder.sourcePolicyViolationId),
      "Duplicate policy remediation request did not report skipped violation."
    );

    const blockedLaunchEvidence = await request(api.baseUrl, "/api/enterprise/implementation/launch-evidence", {
      requestPrefix: "policy_remediation_smoke"
    });
    assert(blockedLaunchEvidence.status === 200, `Launch evidence expected 200, got ${blockedLaunchEvidence.status}.`);

    const blockedPacket = blockedLaunchEvidence.payload.packet;
    const blockedRequirement = blockedPacket.approvalGate.requirements.find(
      (item) => item.id === "policy_remediation_evidence"
    );
    const auditIntegrityRequirement = blockedPacket.approvalGate.requirements.find(
      (item) => item.id === "audit_integrity_chain"
    );
    assert(blockedRequirement?.status === "blocked", "Launch evidence did not block on open policy remediation.");
    assert(auditIntegrityRequirement?.status === "met", "Launch evidence did not include a met audit integrity gate.");
    assert(blockedPacket.policyRemediationEvidence.openViolations >= 1, "Launch evidence did not count open violation.");
    assert(blockedPacket.auditIntegrity?.valid === true, "Launch evidence did not include valid audit integrity.");

    const renewalEvidence = await request(api.baseUrl, "/api/enterprise/reports/renewal-evidence", {
      requestPrefix: "policy_remediation_smoke"
    });
    assert(renewalEvidence.status === 200, `Renewal evidence expected 200, got ${renewalEvidence.status}.`);
    assert(
      renewalEvidence.payload.packet.auditIntegrity?.valid === true,
      "Renewal evidence did not include valid audit integrity."
    );
    assert(
      renewalEvidence.payload.packet.policyRemediationEvidence.items.some((item) => item.workOrderId === workOrder.id),
      "Renewal evidence did not include linked remediation work order."
    );

    const completeWithoutNote = await request(api.baseUrl, `/api/enterprise/launch-work-orders/${encodeURIComponent(workOrder.id)}`, {
      method: "PATCH",
      body: { status: "completed" },
      requestPrefix: "policy_remediation_smoke"
    });
    assert(
      completeWithoutNote.status === 400,
      `Completing policy remediation without note expected 400, got ${completeWithoutNote.status}.`
    );

    const completeWithNote = await request(api.baseUrl, `/api/enterprise/launch-work-orders/${encodeURIComponent(workOrder.id)}`, {
      method: "PATCH",
      body: {
        status: "completed",
        note: "Policy remediation smoke verified and resolved."
      },
      requestPrefix: "policy_remediation_smoke"
    });
    assert(completeWithNote.status === 200, `Completing policy remediation expected 200, got ${completeWithNote.status}.`);

    const resolvedLaunchEvidence = await request(api.baseUrl, "/api/enterprise/implementation/launch-evidence", {
      requestPrefix: "policy_remediation_smoke"
    });
    assert(resolvedLaunchEvidence.status === 200, `Resolved launch evidence expected 200, got ${resolvedLaunchEvidence.status}.`);

    const resolvedPacket = resolvedLaunchEvidence.payload.packet;
    const resolvedRequirement = resolvedPacket.approvalGate.requirements.find(
      (item) => item.id === "policy_remediation_evidence"
    );
    const resolvedItem = resolvedPacket.policyRemediationEvidence.items.find(
      (item) => item.workOrderId === workOrder.id
    );

    assert(resolvedRequirement?.status === "met", "Launch evidence did not clear policy remediation gate.");
    assert(resolvedPacket.auditIntegrity?.valid === true, "Resolved launch evidence did not include valid audit integrity.");
    assert(resolvedItem?.status === "resolved", "Resolved policy remediation evidence item is missing.");
    assert(resolvedItem.resolutionAuditId, "Resolved policy remediation evidence is missing resolution audit id.");

    printSmokeResult({
      assignmentId: assignment.id,
      auditIntegrityRequirement: auditIntegrityRequirement.status,
      blockedRequirement: blockedRequirement.status,
      duplicateSkipped: duplicateWorkOrders.payload.result.skippedViolationIds.length,
      openViolationsBeforeResolution: blockedPacket.policyRemediationEvidence.openViolations,
      publish: publish.status,
      resolvedRequirement: resolvedRequirement.status,
      resolutionAuditId: resolvedItem.resolutionAuditId,
      workOrderId: workOrder.id
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
