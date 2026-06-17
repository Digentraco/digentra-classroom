import {
  assert,
  printSmokeResult,
  readJson,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-launch-approval-smoke" });

  try {
    const before = await request(api.baseUrl, "/api/enterprise/implementation/launch-evidence", {
      requestPrefix: "launch_approval_smoke"
    });
    assert(before.status === 200, `Launch evidence expected 200, got ${before.status}.`);
    assert(
      before.payload.packet.approvalGate.status === "blocked",
      "Fresh launch approval gate should start blocked."
    );

    const hardening = await request(api.baseUrl, "/api/enterprise/implementation/launch-approval-hardening", {
      method: "POST",
      body: {
        note: "Launch approval smoke activated tenant and captured owner sign-off.",
        activateBilling: true,
        acknowledgeWarnings: true,
        acknowledgeCriticalRisks: true
      },
      requestPrefix: "launch_approval_smoke"
    });
    assert(hardening.status === 200, `Launch approval hardening expected 200, got ${hardening.status}.`);
    assert(
      hardening.payload.result.completedChecklistItemIds.length >= 1,
      "Launch approval hardening should complete launch readiness prerequisites."
    );
    assert(
      hardening.payload.result.approvedApprovalIds.length >= 1,
      "Launch approval hardening should approve pending curriculum approvals."
    );
    assert(
      hardening.payload.result.completedReviewTaskIds.length >= 1,
      "Launch approval hardening should clear review tasks."
    );
    assert(hardening.payload.result.billingActivated === true, "Launch approval should activate billing readiness.");
    assert(hardening.payload.result.tenantActivated === true, "Launch approval should activate the tenant.");
    assert(hardening.payload.result.ownerSignedOff === true, "Launch approval should capture owner sign-off.");
    assert(hardening.payload.result.snapshot.tenant.status === "active", "Tenant should be active after hardening.");
    assert(
      hardening.payload.result.launchEvidence.launchStatus === "signed_off",
      "Launch evidence should be signed off."
    );
    assert(
      hardening.payload.result.launchEvidence.ownerSignOff.status === "signed_off",
      "Owner sign-off should be captured."
    );
    assert(
      hardening.payload.result.launchEvidence.approvalGate.status === "clear",
      "Launch approval gate should be clear."
    );
    assert(hardening.payload.result.procurementReadiness.status === "ready", "Procurement should be ready.");
    assert(hardening.payload.result.trustEvidence.status === "ready", "Trust evidence should be ready.");

    const secondPass = await request(api.baseUrl, "/api/enterprise/implementation/launch-approval-hardening", {
      method: "POST",
      body: {
        note: "Launch approval smoke idempotency check.",
        activateBilling: true,
        acknowledgeWarnings: true,
        acknowledgeCriticalRisks: true
      },
      requestPrefix: "launch_approval_smoke"
    });
    assert(secondPass.status === 200, `Second launch approval hardening expected 200, got ${secondPass.status}.`);
    assert(
      secondPass.payload.result.completedChecklistItemIds.length === 0,
      "Second launch approval hardening should not recomplete checklist items."
    );
    assert(
      secondPass.payload.result.approvedApprovalIds.length === 0,
      "Second launch approval hardening should not reapprove approvals."
    );
    assert(secondPass.payload.result.billingActivated === false, "Second pass should not reactivate billing.");
    assert(secondPass.payload.result.tenantActivated === false, "Second pass should not reactivate tenant.");
    assert(secondPass.payload.result.ownerSignedOff === false, "Second pass should not sign off again.");

    const state = await readJson(api.stateFile);
    const activationAudit = state.auditLog.find((entry) => entry.action === "tenant.launch.activated");
    const signOffAudit = state.auditLog.find((entry) => entry.action === "tenant.launch.signed_off");

    assert(activationAudit, "Launch approval hardening should record activation audit evidence.");
    assert(signOffAudit, "Launch approval hardening should record owner sign-off audit evidence.");

    printSmokeResult({
      beforeGateStatus: before.payload.packet.approvalGate.status,
      completedChecklistItems: hardening.payload.result.completedChecklistItemIds.length,
      approvedApprovals: hardening.payload.result.approvedApprovalIds.length,
      tenantActivated: hardening.payload.result.tenantActivated,
      ownerSignedOff: hardening.payload.result.ownerSignedOff,
      afterGateStatus: hardening.payload.result.launchEvidence.approvalGate.status,
      launchStatus: hardening.payload.result.launchEvidence.launchStatus,
      procurementStatus: hardening.payload.result.procurementReadiness.status,
      trustStatus: hardening.payload.result.trustEvidence.status,
      idempotentTenantActivated: secondPass.payload.result.tenantActivated,
      idempotentOwnerSignedOff: secondPass.payload.result.ownerSignedOff
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
