import {
  assert,
  printSmokeResult,
  readJson,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

function policyControl(packet) {
  return packet.controls.find((control) => control.id === "policy_remediation");
}

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-policy-readiness-smoke" });

  try {
    const snapshotResponse = await request(api.baseUrl, "/api/enterprise/snapshot", {
      requestPrefix: "policy_readiness_smoke"
    });
    assert(snapshotResponse.status === 200, `Snapshot expected 200, got ${snapshotResponse.status}.`);

    const assignment = snapshotResponse.payload.snapshot?.assignments?.[0];
    assert(assignment?.id, "API snapshot does not include an assignment for policy readiness smoke.");

    const publish = await request(
      api.baseUrl,
      `/api/enterprise/assignments/${encodeURIComponent(assignment.id)}/delivery`,
      {
        method: "POST",
        body: {
          action: "publish",
          note: "Policy readiness smoke publish"
        },
        requestPrefix: "policy_readiness_smoke"
      }
    );
    assert(
      publish.status === 409,
      `Assignment publish should be blocked by policy/readiness gate with 409, got ${publish.status}.`
    );

    const before = await request(api.baseUrl, "/api/enterprise/reports/trust-evidence", {
      requestPrefix: "policy_readiness_smoke"
    });
    assert(before.status === 200, `Trust evidence before hardening expected 200, got ${before.status}.`);
    const beforeControl = policyControl(before.payload.packet);
    assert(beforeControl?.status === "blocked", "Open policy violation should block policy remediation evidence.");

    const hardening = await request(api.baseUrl, "/api/enterprise/security/policy-readiness-hardening", {
      method: "POST",
      body: {
        note: "Policy readiness smoke resolved linked remediation evidence."
      },
      requestPrefix: "policy_readiness_smoke"
    });
    assert(hardening.status === 200, `Policy readiness hardening expected 200, got ${hardening.status}.`);
    assert(hardening.payload.result.createdWorkOrderIds.length >= 1, "Policy hardening should create a work order.");
    assert(hardening.payload.result.completedWorkOrderIds.length >= 1, "Policy hardening should complete a work order.");
    assert(hardening.payload.result.resolvedViolationIds.length >= 1, "Policy hardening should resolve a violation.");
    assert(hardening.payload.result.openPolicyViolations === 0, "Policy hardening should clear open violations.");

    const afterControl = policyControl(hardening.payload.result.trustEvidence);
    assert(afterControl?.status === "met", "Policy remediation trust evidence should be met after hardening.");
    assert(
      !hardening.payload.result.procurementReadiness.requiredActions.some((action) => /policy/i.test(action)),
      "Procurement actions should not keep policy remediation after hardening."
    );

    const secondPass = await request(api.baseUrl, "/api/enterprise/security/policy-readiness-hardening", {
      method: "POST",
      body: {
        note: "Policy readiness smoke idempotency check."
      },
      requestPrefix: "policy_readiness_smoke"
    });
    assert(secondPass.status === 200, `Second policy hardening expected 200, got ${secondPass.status}.`);
    assert(secondPass.payload.result.createdWorkOrderIds.length === 0, "Second pass should not create work orders.");
    assert(secondPass.payload.result.completedWorkOrderIds.length === 0, "Second pass should not complete work orders.");
    assert(secondPass.payload.result.openPolicyViolations === 0, "Second pass should keep open violations cleared.");

    const state = await readJson(api.stateFile);
    const createdWorkOrder = state.snapshot.launchWorkOrders.find(
      (item) => item.id === hardening.payload.result.createdWorkOrderIds[0]
    );
    const resolvedViolation = state.snapshot.policyViolations.find(
      (item) => item.id === hardening.payload.result.resolvedViolationIds[0]
    );
    const resolutionAudit = state.auditLog.find(
      (entry) =>
        entry.action === "policy.violation.resolved" &&
        entry.entityId === resolvedViolation?.id
    );

    assert(createdWorkOrder?.status === "completed", "Created policy work order should persist as completed.");
    assert(resolvedViolation?.status === "resolved", "Policy violation should persist as resolved.");
    assert(resolvedViolation.resolutionNote, "Resolved policy violation should include a resolution note.");
    assert(resolutionAudit, "Policy readiness hardening resolution audit was not recorded.");

    printSmokeResult({
      before: beforeControl.status,
      after: afterControl.status,
      assignmentId: assignment.id,
      createdWorkOrders: hardening.payload.result.createdWorkOrderIds.length,
      completedWorkOrders: hardening.payload.result.completedWorkOrderIds.length,
      resolvedViolations: hardening.payload.result.resolvedViolationIds.length,
      idempotentCreatedWorkOrders: secondPass.payload.result.createdWorkOrderIds.length,
      openPolicyViolations: hardening.payload.result.openPolicyViolations,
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
