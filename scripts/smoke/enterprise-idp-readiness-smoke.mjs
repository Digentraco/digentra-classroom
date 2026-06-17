import {
  assert,
  printSmokeResult,
  readJson,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-idp-readiness-smoke" });

  try {
    const before = await request(api.baseUrl, "/api/enterprise/security/idp-directory-readiness", {
      requestPrefix: "idp_readiness_smoke"
    });
    assert(before.status === 200, `IdP readiness expected 200, got ${before.status}.`);
    assert(
      before.payload.summary.status === "needs_attention",
      "Fresh IdP directory readiness should need reconciliation evidence."
    );

    const hardening = await request(api.baseUrl, "/api/enterprise/security/idp-directory-hardening", {
      method: "POST",
      body: {
        providerName: "Google Workspace SCIM",
        staffEmailDomain: "northview.edu",
        adminGroup: "northview-admins",
        organizationUnitId: "org_district_northview"
      },
      requestPrefix: "idp_readiness_smoke"
    });
    assert(hardening.status === 200, `IdP hardening expected 200, got ${hardening.status}.`);
    assert(hardening.payload.result.dryRun.status === "completed", "IdP readiness dry run should complete.");
    assert(hardening.payload.result.applyRun?.status === "completed", "IdP readiness apply should complete.");
    assert(hardening.payload.result.idpDirectoryReadiness.status === "ready", "IdP readiness should be ready.");

    const trustItem = hardening.payload.result.procurementReadiness.evidenceItems.find(
      (item) => item.id === "procurement_trust_evidence"
    );
    assert(trustItem, "Procurement packet should include trust evidence.");
    assert(
      !hardening.payload.result.procurementReadiness.requiredActions.some((action) =>
        /directory dry-run|idp directory/i.test(action)
      ),
      "Procurement packet should not keep the IdP directory reconciliation action."
    );

    const state = await readJson(api.stateFile);
    const applyRun = state.snapshot.idpDirectorySyncRuns.find(
      (run) => run.id === hardening.payload.result.applyRun.id
    );
    const syncAudit = state.auditLog.find(
      (entry) =>
        entry.action === "idp.directory_sync.run" &&
        entry.entityId === hardening.payload.result.applyRun.id
    );

    assert(applyRun?.status === "completed", "Applied IdP readiness run should persist.");
    assert(syncAudit?.metadata?.mode === "apply", "IdP readiness apply audit should persist.");

    printSmokeResult({
      before: before.payload.summary.status,
      after: hardening.payload.result.idpDirectoryReadiness.status,
      dryRun: hardening.payload.result.dryRun.status,
      applyRun: hardening.payload.result.applyRun.status,
      trustEvidence: trustItem.status,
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
