import {
  assert,
  printSmokeResult,
  readJson,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

async function main() {
  const api = await startEnterpriseApi({ label: "enterprise-sso-claim-mapping-smoke" });

  try {
    const snapshotResponse = await request(api.baseUrl, "/api/enterprise/snapshot", {
      requestPrefix: "sso_mapping_smoke"
    });
    assert(snapshotResponse.status === 200, `Snapshot expected 200, got ${snapshotResponse.status}.`);

    const districtUnit = snapshotResponse.payload.snapshot.organizationUnits.find(
      (unit) => unit.id === "org_district_northview"
    );
    assert(districtUnit, "Northview district organization unit was not found.");

    const upsertMapping = await request(
      api.baseUrl,
      "/api/enterprise/security/sso-claim-mappings",
      {
        method: "POST",
        body: {
          status: "enabled",
          matchType: "group",
          claimKey: "groups",
          matchValue: "northview-admins-smoke",
          assignedRoles: ["school_admin", "teacher"],
          organizationUnitId: districtUnit.id,
          allowStudentAccess: false
        },
        requestPrefix: "sso_mapping_smoke"
      }
    );
    assert(upsertMapping.status === 200, `SSO mapping upsert expected 200, got ${upsertMapping.status}.`);

    const mapping = upsertMapping.payload.snapshot.ssoClaimMappings.find(
      (item) => item.matchValue === "northview-admins-smoke"
    );
    assert(mapping?.id, "SSO mapping response did not include the upserted mapping.");
    assert(mapping.assignedRoles.includes("school_admin"), "SSO mapping did not persist school_admin role.");
    assert(mapping.organizationUnitId === districtUnit.id, "SSO mapping did not persist organization unit.");

    const allowedEvaluation = await request(
      api.baseUrl,
      "/api/enterprise/security/sso-claims/evaluate",
      {
        method: "POST",
        body: {
          email: "new.admin@northview.edu",
          claims: {
            groups: ["northview-admins-smoke", "science-team"]
          }
        },
        requestPrefix: "sso_mapping_smoke"
      }
    );
    assert(
      allowedEvaluation.status === 200,
      `Allowed SSO evaluation expected 200, got ${allowedEvaluation.status}.`
    );
    assert(allowedEvaluation.payload.evaluation.allowed === true, "SSO evaluation should be allowed.");
    assert(
      allowedEvaluation.payload.evaluation.assignedRoles.includes("school_admin"),
      "SSO evaluation did not assign school_admin."
    );
    assert(
      allowedEvaluation.payload.evaluation.matchedMappingIds.includes(mapping.id),
      "SSO evaluation did not include the upserted mapping id."
    );

    const ssoSession = await request(api.baseUrl, "/api/enterprise/auth/sso-session", {
      method: "POST",
      body: {
        email: "new.admin@northview.edu",
        name: "New Admin",
        claims: {
          groups: ["northview-admins-smoke", "science-team"]
        },
        deviceName: "SSO smoke browser"
      },
      requestPrefix: "sso_mapping_smoke"
    });
    assert(ssoSession.status === 201, `SSO session expected 201, got ${ssoSession.status}.`);
    assert(ssoSession.payload.auth?.session?.id, "SSO session response did not include a session.");
    assert(
      ssoSession.payload.auth.session.roles.includes("school_admin"),
      "SSO session did not include mapped school_admin role."
    );
    assert(
      ssoSession.payload.auth.ssoEvaluation?.matchedMappingIds.includes(mapping.id),
      "SSO session response did not include mapping evidence."
    );
    assert(
      ssoSession.payload.auth.snapshot.teachers.some(
        (teacher) => teacher.email === "new.admin@northview.edu" && teacher.status === "active"
      ),
      "SSO session did not JIT-provision an active teacher seat."
    );

    const blockedEvaluation = await request(
      api.baseUrl,
      "/api/enterprise/security/sso-claims/evaluate",
      {
        method: "POST",
        body: {
          email: "intruder@example.com",
          claims: {
            groups: ["northview-admins-smoke"]
          }
        },
        requestPrefix: "sso_mapping_smoke"
      }
    );
    assert(
      blockedEvaluation.status === 200,
      `Blocked SSO evaluation expected 200, got ${blockedEvaluation.status}.`
    );
    assert(blockedEvaluation.payload.evaluation.allowed === false, "Off-domain evaluation should be blocked.");
    assert(
      /domain/i.test(blockedEvaluation.payload.evaluation.blockReason ?? ""),
      "Blocked evaluation should include a domain reason."
    );

    const state = await readJson(api.stateFile);
    const persistedMapping = state.snapshot.ssoClaimMappings.find((item) => item.id === mapping.id);
    const upsertAudit = state.auditLog.find(
      (entry) => entry.action === "sso.claim_mapping.upserted" && entry.entityId === mapping.id
    );
    const ssoSessionAudit = state.auditLog.find(
      (entry) =>
        entry.action === "session.created" &&
        entry.metadata?.source === "sso" &&
        entry.metadata?.jitProvisioned === true
    );
    const evaluationAudit = state.auditLog.find(
      (entry) =>
        entry.action === "sso.claims.evaluated" &&
        entry.metadata?.matchedMappingCount >= 1 &&
        entry.metadata?.allowed === true
    );
    const blockedAudit = state.auditLog.find(
      (entry) =>
        entry.action === "sso.claims.evaluated" &&
        entry.metadata?.allowed === false &&
        /domain/i.test(entry.metadata?.blockReason ?? "")
    );
    const readinessCheck = state.snapshot.launchReadiness.checks.find(
      (check) => check.id === "identity_security"
    );

    assert(persistedMapping?.status === "enabled", "Persisted SSO mapping was not enabled.");
    assert(upsertAudit?.metadata?.roleCount === 2, "SSO mapping audit missing role count.");
    assert(ssoSessionAudit, "SSO session audit was not recorded.");
    assert(evaluationAudit, "Allowed SSO evaluation audit was not recorded.");
    assert(blockedAudit, "Blocked SSO evaluation audit was not recorded.");
    assert(readinessCheck?.status === "passed", "Identity readiness should pass with active mapping.");
    assert(/mapping/i.test(readinessCheck.evidence ?? ""), "Identity readiness evidence should mention mappings.");

    printSmokeResult({
      allowedEvaluation: allowedEvaluation.payload.evaluation.allowed,
      assignedRoles: allowedEvaluation.payload.evaluation.assignedRoles,
      blockedReason: blockedEvaluation.payload.evaluation.blockReason,
      mappingId: mapping.id,
      sessionId: ssoSession.payload.auth.session.id,
      readiness: readinessCheck.status
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
