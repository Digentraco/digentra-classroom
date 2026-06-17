import {
  assert,
  printSmokeResult,
  readJson,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-sso-readiness-smoke" });

  try {
    const degraded = await request(api.baseUrl, "/api/enterprise/sso", {
      method: "PATCH",
      body: {
        provider: "SAML",
        status: "needs_attention",
        enforcedForStaff: true,
        enforcedForStudents: false
      },
      requestPrefix: "sso_readiness_smoke"
    });
    assert(degraded.status === 200, `SSO degrade setup expected 200, got ${degraded.status}.`);

    const before = await request(api.baseUrl, "/api/enterprise/security/sso-readiness", {
      requestPrefix: "sso_readiness_smoke"
    });
    assert(before.status === 200, `SSO readiness expected 200, got ${before.status}.`);
    assert(before.payload.summary.status === "blocked", "Needs-attention staff SSO should block readiness.");
    assert(
      before.payload.summary.recommendedActions.some((action) => /connect/i.test(action)),
      "Blocked SSO readiness should recommend connecting the identity provider."
    );

    const hardening = await request(api.baseUrl, "/api/enterprise/security/sso-hardening", {
      method: "POST",
      body: {
        provider: "SAML",
        staffEmailDomain: "northview.edu",
        adminGroup: "northview-admins"
      },
      requestPrefix: "sso_readiness_smoke"
    });
    assert(hardening.status === 200, `SSO hardening expected 200, got ${hardening.status}.`);
    assert(hardening.payload.result.ssoReadiness.status === "ready", "Hardening should make SSO ready.");
    assert(
      hardening.payload.result.ssoReadiness.staffMappings >= 1,
      "Hardening should preserve or create staff mappings."
    );
    assert(
      hardening.payload.result.ssoReadiness.adminMappings >= 1,
      "Hardening should preserve or create admin mappings."
    );

    const identityItem = hardening.payload.result.procurementReadiness.evidenceItems.find(
      (item) => item.id === "procurement_identity"
    );
    assert(identityItem?.status === "ready", "Procurement identity evidence should be ready after hardening.");

    const state = await readJson(api.stateFile);
    const ssoAudit = state.auditLog.find(
      (entry) => entry.action === "sso.updated" && entry.metadata?.hardening === true
    );
    const mappingAudit = state.auditLog.find(
      (entry) => entry.action === "sso.claim_mapping.upserted" && entry.metadata?.hardening === true
    );
    const readinessCheck = state.snapshot.launchReadiness.checks.find(
      (check) => check.id === "identity_security"
    );

    assert(state.snapshot.sso.status === "connected", "Hardened SSO status should be connected.");
    assert(state.snapshot.sso.enforcedForStaff === true, "Hardened SSO should enforce staff access.");
    assert(ssoAudit, "SSO hardening audit was not recorded.");
    assert(mappingAudit || state.snapshot.ssoClaimMappings.length >= 2, "SSO mapping evidence should exist.");
    assert(readinessCheck?.status === "passed", "Launch identity readiness should pass after hardening.");

    printSmokeResult({
      before: before.payload.summary.status,
      after: hardening.payload.result.ssoReadiness.status,
      providerStatus: state.snapshot.sso.status,
      staffMappings: hardening.payload.result.ssoReadiness.staffMappings,
      adminMappings: hardening.payload.result.ssoReadiness.adminMappings,
      procurementIdentity: identityItem.status
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
