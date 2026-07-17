import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { analyzeRuntimeResponseBoundaries } from "../../scripts/verify/cloudflare-api-worker/checks/runtime-response-boundaries.mjs";

type ContractInput = {
  apiContractSource: string;
  apiContractTestSource: string;
  apiCustodyTestSource: string;
  behaviorTestCommandPaths: string[];
  clientAuthBootstrapTestSource: string;
  clientRuntimeSource: string;
  clientRuntimeTestSource: string;
  invitationRouteSource: string;
  invitationRouteTestSource: string;
  invitationWriteModelSource: string;
  invitationWriteModelTestSource: string;
  nodeCookieSource: string;
  nodeCookieTestSource: string;
  nodeRepositorySource: string;
  nodeRepositoryTestSource: string;
  nodeRouteSource: string;
  nodeRouteTestSource: string;
  nodeAuthorizationSource: string;
  nodeAuthorizationTestSource: string;
  openApiSource: string;
  requestObservationSource: string;
  requestObservationTestSource: string;
  requestPrimitivesSource: string;
  requestPrimitivesTestSource: string;
  responsePrimitivesSource: string;
  responsePrimitivesTestSource: string;
  sessionPolicySource: string;
  sessionPolicyTestSource: string;
  sessionPrimitivesSource: string;
  sessionPrimitivesTestSource: string;
  ssoRecoverySource: string;
  ssoRecoveryTestSource: string;
  ssoRouteSource: string;
  ssoRouteTestSource: string;
  ssoWriteModelSource: string;
  ssoWriteModelTestSource: string;
  unhandledErrorSource: string;
  unhandledErrorTestSource: string;
  workerSource: string;
  workerTestSource: string;
};

const rootDir = process.cwd();

function source(relativePath: string): string {
  return fs.readFileSync(path.join(rootDir, relativePath), "utf8");
}

function contractInput(): ContractInput {
  return {
    apiContractSource: source("src/features/enterprise/enterpriseApiContract.ts"),
    apiContractTestSource: source(
      "src/features/enterprise/enterpriseApiContract.test.ts"
    ),
    apiCustodyTestSource: source(
      "server/enterprise/enterpriseApiSessionCustodyContract.test.ts"
    ),
    behaviorTestCommandPaths: [
      "cloudflare/api-worker/appRateLimit.test.ts",
      "cloudflare/api-worker/invitationAcceptWriteRoutes.test.ts",
      "cloudflare/api-worker/invitationWriteModel.test.ts",
      "cloudflare/api-worker/requestObservation.test.ts",
      "cloudflare/api-worker/requestPrimitives.test.ts",
      "cloudflare/api-worker/sessionPrimitives.test.ts",
      "cloudflare/api-worker/ssoSessionCredentialRecovery.test.ts",
      "cloudflare/api-worker/ssoSessionWriteModel.test.ts",
      "cloudflare/api-worker/ssoSessionWriteRoutes.test.ts",
      "cloudflare/api-worker/unhandledErrorResponse.test.ts",
      "server/enterprise/enterpriseRepositoryIdentityAccess.test.ts",
      "server/enterprise/enterpriseSessionCookies.test.ts",
      "src/features/enterprise/enterpriseSessionResponsePolicy.test.ts",
      "src/features/enterprise/enterpriseApiRuntime.test.ts",
      "src/features/enterprise/enterpriseApiAuthNativeBootstrap.test.ts",
      "src/features/enterprise/enterpriseApiContract.test.ts",
      "server/api/enterpriseIdentityAccessRoutes.test.ts",
      "server/enterprise/authorization.test.ts",
      "server/enterprise/cloudflareApiWorkerRuntimeResponseBoundariesContract.test.ts",
      "server/enterprise/enterpriseApiSessionCustodyContract.test.ts"
    ],
    clientAuthBootstrapTestSource: source(
      "src/features/enterprise/enterpriseApiAuthNativeBootstrap.test.ts"
    ),
    clientRuntimeSource: source("src/features/enterprise/enterpriseApiRuntime.ts"),
    clientRuntimeTestSource: source(
      "src/features/enterprise/enterpriseApiRuntime.test.ts"
    ),
    invitationRouteSource: source("cloudflare/api-worker/invitationAcceptWriteRoutes.ts"),
    invitationRouteTestSource: source("cloudflare/api-worker/invitationAcceptWriteRoutes.test.ts"),
    invitationWriteModelSource: source("cloudflare/api-worker/invitationWriteModel.ts"),
    invitationWriteModelTestSource: source(
      "cloudflare/api-worker/invitationWriteModel.test.ts"
    ),
    nodeCookieSource: source("server/enterprise/enterpriseSessionCookies.ts"),
    nodeCookieTestSource: source("server/enterprise/enterpriseSessionCookies.test.ts"),
    nodeRepositorySource: source(
      "server/enterprise/enterpriseRepositoryIdentityAccess.ts"
    ),
    nodeRepositoryTestSource: source(
      "server/enterprise/enterpriseRepositoryIdentityAccess.test.ts"
    ),
    nodeRouteSource: source("server/api/enterpriseIdentityAccessRoutes.ts"),
    nodeRouteTestSource: source("server/api/enterpriseIdentityAccessRoutes.test.ts"),
    nodeAuthorizationSource: source("server/enterprise/authorization.ts"),
    nodeAuthorizationTestSource: source("server/enterprise/authorization.test.ts"),
    openApiSource: source("docs/openapi/enterprise-api.openapi.json"),
    requestObservationSource: source("cloudflare/api-worker/requestObservation.ts"),
    requestObservationTestSource: source("cloudflare/api-worker/requestObservation.test.ts"),
    requestPrimitivesSource: source("cloudflare/api-worker/requestPrimitives.ts"),
    requestPrimitivesTestSource: source("cloudflare/api-worker/requestPrimitives.test.ts"),
    responsePrimitivesSource: source("cloudflare/api-worker/responsePrimitives.ts"),
    responsePrimitivesTestSource: source("cloudflare/api-worker/responsePrimitives.test.ts"),
    sessionPolicySource: source(
      "src/features/enterprise/enterpriseSessionResponsePolicy.ts"
    ),
    sessionPolicyTestSource: source(
      "src/features/enterprise/enterpriseSessionResponsePolicy.test.ts"
    ),
    sessionPrimitivesSource: source("cloudflare/api-worker/sessionPrimitives.ts"),
    sessionPrimitivesTestSource: source("cloudflare/api-worker/sessionPrimitives.test.ts"),
    ssoRecoverySource: source("cloudflare/api-worker/ssoSessionCredentialRecovery.ts"),
    ssoRecoveryTestSource: source(
      "cloudflare/api-worker/ssoSessionCredentialRecovery.test.ts"
    ),
    ssoRouteSource: source("cloudflare/api-worker/ssoSessionWriteRoutes.ts"),
    ssoRouteTestSource: source("cloudflare/api-worker/ssoSessionWriteRoutes.test.ts"),
    ssoWriteModelSource: source("cloudflare/api-worker/ssoSessionWriteModel.ts"),
    ssoWriteModelTestSource: source(
      "cloudflare/api-worker/ssoSessionWriteModel.test.ts"
    ),
    unhandledErrorSource: source("cloudflare/api-worker/unhandledErrorResponse.ts"),
    unhandledErrorTestSource: source("cloudflare/api-worker/unhandledErrorResponse.test.ts"),
    workerSource: source("cloudflare/api-worker.ts"),
    workerTestSource: source("cloudflare/api-worker.test.ts")
  };
}

function replaceOnce(value: string, target: string, replacement: string): string {
  const index = value.indexOf(target);

  expect(index).toBeGreaterThanOrEqual(0);

  return value.slice(0, index) + replacement + value.slice(index + target.length);
}

function violations(input: ContractInput): string[] {
  return analyzeRuntimeResponseBoundaries(input).violations;
}

describe("Cloudflare Worker runtime response boundaries contract", () => {
  it("accepts canonical session custody, response headers, observation, and consumers", () => {
    const result = analyzeRuntimeResponseBoundaries(contractInput());

    expect(result.evidence.testEvidenceFailures).toEqual([]);
    expect(result.evidence.invitationCredentialAuthority).toEqual({
      digestValid: true,
      failureBudgetValid: true,
      generationValid: true,
      rawSqlSinkCount: 0,
      testsValid: true
    });
    expect(result.violations).toEqual([]);
    expect(result.valid).toBe(true);
    expect(result.evidence).toMatchObject({
      clientNativeInitialHeaderGuards: 1,
      focusedTestPathsValidated: 20,
      generatedSessionContractValidated: true,
      nativeSessionConsumers: 10,
      openApiSessionCustodyValidated: true,
      requestObservationCalls: 2,
      sessionPolicyDirectTests: 5,
      typeCheckerMismatches: []
    });
    expect(result.evidence.resolvedOwnerReferences).toBeGreaterThanOrEqual(20);
  });

  it("rejects removal of browser evidence dominance over native classification", () => {
    const input = contractInput();
    input.sessionPolicySource = replaceOnce(
      input.sessionPolicySource,
      "if (browserEvidenceHeaders.some((name) => responseHeader(source, name))) {",
      "if (false) {"
    );

    expect(violations(input)).toContain("session_browser_dominance_mismatch");
  });

  it("rejects permissive or unclassified session-token exposure", () => {
    const input = contractInput();
    input.sessionPolicySource = replaceOnce(
      input.sessionPolicySource,
      '? "native-bearer"',
      '? "browser-cookie"'
    );

    expect(violations(input)).toContain("session_native_classification_mismatch");
  });

  it("rejects bypassing the shared session response policy in an auth route", () => {
    const input = contractInput();
    input.ssoRouteSource = replaceOnce(
      input.ssoRouteSource,
      "auth: enterpriseSessionResponseForClient(",
      "auth: ((...args: unknown[]) => args[1])("
    );

    expect(violations(input)).toContain("session_consumer_call_manifest_mismatch");
  });

  it("rejects weakened credential validation, projection, and cookie delivery", () => {
    const expiryInput = contractInput();
    expiryInput.sessionPolicySource = replaceOnce(
      expiryInput.sessionPolicySource,
      "expiresAtMs <= nowMs ||",
      "false ||"
    );
    expect(violations(expiryInput)).toContain("session_credential_delivery_mismatch");

    const projectionInput = contractInput();
    projectionInput.sessionPolicySource = replaceOnce(
      projectionInput.sessionPolicySource,
      "session: auth.session,",
      "...auth,"
    );
    expect(violations(projectionInput)).toContain("session_token_projection_mismatch");

    const missingStatusInput = contractInput();
    missingStatusInput.sessionPolicySource = replaceOnce(
      missingStatusInput.sessionPolicySource,
      'credential.session.status !== "active"',
      "false"
    );
    expect(violations(missingStatusInput)).toContain(
      "session_credential_delivery_mismatch"
    );

    const cookieInput = contractInput();
    cookieInput.invitationRouteSource = replaceOnce(
      cookieInput.invitationRouteSource,
      "if (!sessionCookie?.trim()) {",
      "if (false) {"
    );
    expect(violations(cookieInput)).toContain("session_credential_delivery_mismatch");
  }, 15_000);

  it("rejects weakened lost-response recovery binding and raw-token persistence", () => {
    const bindingInput = contractInput();
    bindingInput.ssoWriteModelSource = replaceOnce(
      bindingInput.ssoWriteModelSource,
      "credentialRecoveryFingerprint: recoveryFingerprint,",
      "credentialRecoveryFingerprint: \"disabled\","
    );
    expect(violations(bindingInput)).toContain("session_credential_recovery_mismatch");

    const persistenceInput = contractInput();
    persistenceInput.invitationWriteModelSource = replaceOnce(
      persistenceInput.invitationWriteModelSource,
      "issuedSession.sessionTokenHash,",
      "issuedSession.sessionToken,"
    );
    expect(violations(persistenceInput)).toContain(
      "session_credential_recovery_mismatch"
    );
  });

  it("rejects removing tenant, fingerprint, or row-lock authority from credential recovery SQL", () => {
    const tenantInput = contractInput();
    tenantInput.invitationWriteModelSource = replaceOnce(
      tenantInput.invitationWriteModelSource,
      "WHERE sessions.tenant_id = $1::uuid\n  AND sessions.external_key = $2",
      "WHERE sessions.external_key = $2"
    );
    expect(violations(tenantInput)).toContain(
      "session_credential_recovery_mismatch"
    );

    const fingerprintInput = contractInput();
    fingerprintInput.ssoWriteModelSource = replaceOnce(
      fingerprintInput.ssoWriteModelSource,
      "  AND sessions.metadata->>'credentialRecoveryFingerprint' = $4\n",
      ""
    );
    expect(violations(fingerprintInput)).toContain(
      "session_credential_recovery_mismatch"
    );

    const lockInput = contractInput();
    lockInput.ssoWriteModelSource = replaceOnce(
      lockInput.ssoWriteModelSource,
      "FOR UPDATE OF sessions\n`;",
      "`;"
    );
    expect(violations(lockInput)).toContain(
      "session_credential_recovery_mismatch"
    );
  });

  it("rejects removing SSO recovery AAD or immutable token-hash authority", () => {
    const aadInput = contractInput();
    aadInput.ssoRecoverySource = replaceOnce(
      aadInput.ssoRecoverySource,
      "additionalData: additionalData({\n          common: input,\n          recordId: claim.recordId,\n          requestHash: context.requestHash\n        }),",
      'additionalData: "unbound",'
    );
    expect(violations(aadInput)).toContain("session_credential_recovery_mismatch");

    const hashInput = contractInput();
    hashInput.ssoRecoverySource = replaceOnce(
      hashInput.ssoRecoverySource,
      "await workerSessionTokenHash(sessionToken),\n      input.session.sessionTokenHash",
      "input.session.sessionTokenHash,\n      input.session.sessionTokenHash"
    );
    expect(violations(hashInput)).toContain("session_credential_recovery_mismatch");
  });

  it("rejects publishing an SSO browser cookie before snapshot authorization succeeds", () => {
    const input = contractInput();
    input.ssoRouteSource = replaceOnce(
      input.ssoRouteSource,
      "const snapshot = await input.readSnapshot({",
      'c.header("Set-Cookie", sessionCookie ?? "");\n      const snapshot = await input.readSnapshot({'
    );

    expect(violations(input)).toContain("session_credential_recovery_mismatch");
  });

  it("rejects reintroducing SSO token_hash rotation", () => {
    const input = contractInput();
    input.ssoWriteModelSource = replaceOnce(
      input.ssoWriteModelSource,
      "const enterpriseSsoCredentialRecoverySessionForUpdateSql = `",
      "const enterpriseSsoCredentialRecoveryTokenUpdateSql = `\nUPDATE enterprise_sessions SET token_hash = $3\n`;\nconst enterpriseSsoCredentialRecoverySessionForUpdateSql = `"
    );

    expect(violations(input)).toContain("session_credential_recovery_mismatch");
  });

  it("rejects redirecting SSO recovery callers away from the canonical owner", () => {
    const input = contractInput();
    input.ssoWriteModelSource = replaceOnce(
      input.ssoWriteModelSource,
      'from "./ssoSessionCredentialRecovery";',
      'from "./ssoSessionCredentialRecoveryShadow";'
    );

    expect(violations(input)).toContain("typechecker_owner_mismatch");
  });

  it("rejects raw session material reaching a SQL sink through a local alias", () => {
    const input = contractInput();
    input.invitationWriteModelSource = replaceOnce(
      input.invitationWriteModelSource,
      "const sessionMetadata = {",
      "const aliasedRawSessionCredential = issuedSession.sessionToken;\n        const sessionMetadata = {"
    );
    input.invitationWriteModelSource = replaceOnce(
      input.invitationWriteModelSource,
      "issuedSession.sessionTokenHash,",
      "aliasedRawSessionCredential,"
    );

    expect(violations(input)).toContain("session_credential_recovery_mismatch");
  });

  it("rejects weakening invitation-code entropy or canonical digest normalization", () => {
    const entropyInput = contractInput();
    entropyInput.invitationWriteModelSource = replaceOnce(
      entropyInput.invitationWriteModelSource,
      "new Uint8Array(16)",
      "new Uint8Array(4)"
    );
    expect(violations(entropyInput)).toContain(
      "invitation_credential_authority_mismatch"
    );

    const digestInput = contractInput();
    digestInput.invitationWriteModelSource = replaceOnce(
      digestInput.invitationWriteModelSource,
      "sha256Hex(code.trim().toUpperCase())",
      "sha256Hex(code.trim())"
    );
    expect(violations(digestInput)).toContain(
      "invitation_credential_authority_mismatch"
    );
  });

  it("rejects a raw invitation code reaching SQL through a local alias", () => {
    const input = contractInput();
    input.invitationWriteModelSource = replaceOnce(
      input.invitationWriteModelSource,
      "const tokenPreview = await invitationAcceptanceCodeDigest(invitationCode);",
      "const tokenPreview = await invitationAcceptanceCodeDigest(invitationCode);\n        const aliasedInvitationCode = invitationCode;"
    );
    input.invitationWriteModelSource = replaceOnce(
      input.invitationWriteModelSource,
      "JSON.stringify(input.requestBody.roles),\n          tokenPreview,\n          expiresAt,",
      "JSON.stringify(input.requestBody.roles),\n          aliasedInvitationCode,\n          expiresAt,"
    );

    expect(violations(input)).toContain(
      "invitation_credential_authority_mismatch"
    );
  });

  it("rejects rolling back the persisted invitation failure budget", () => {
    const input = contractInput();
    input.invitationWriteModelSource = replaceOnce(
      input.invitationWriteModelSource,
      "throw new WorkerPostgresCommittedTransactionError(\n      dependencies.createAuthorizationError(403, \"invitation_code_invalid\")\n    );",
      "throw dependencies.createAuthorizationError(403, \"invitation_code_invalid\");"
    );

    expect(violations(input)).toContain(
      "invitation_credential_authority_mismatch"
    );
  });

  it("rejects exposing exception messages as telemetry error types", () => {
    const input = contractInput();
    input.workerSource = replaceOnce(
      input.workerSource,
      "return error instanceof Error && error.name ? error.name : typeof error;",
      "return error instanceof Error ? error.message : typeof error;"
    );

    expect(violations(input)).toContain("worker_error_type_redaction_mismatch");
  });

  it("rejects native cookie issuance and cookie fallback reintroduction", () => {
    const routeInput = contractInput();
    routeInput.invitationRouteSource = replaceOnce(
      routeInput.invitationRouteSource,
      'if (sessionCredentialCustody === "browser-cookie") {',
      "if (true) {"
    );
    expect(violations(routeInput)).toContain("session_cookie_custody_mismatch");

    const proofInput = contractInput();
    proofInput.sessionPrimitivesSource = replaceOnce(
      proofInput.sessionPrimitivesSource,
      'if (enterpriseSessionCredentialCustodyForClient(request) === "native-bearer") {',
      "if (false) {"
    );
    expect(violations(proofInput)).toContain("session_proof_custody_mismatch");
  });

  it("rejects raw request IDs and missing cross-runtime focused execution", () => {
    const requestIdInput = contractInput();
    requestIdInput.requestPrimitivesSource = replaceOnce(
      requestIdInput.requestPrimitivesSource,
      '? candidate\n    : `api_${crypto.randomUUID()}`;',
      "? candidate\n    : candidate;"
    );
    expect(violations(requestIdInput)).toContain("request_id_normalization_mismatch");

    const executionInput = contractInput();
    executionInput.behaviorTestCommandPaths = executionInput.behaviorTestCommandPaths.slice(1);
    expect(violations(executionInput)).toContain(
      "focused_test_execution_manifest_mismatch"
    );
  });

  it("rejects weakening embedded canonical credential detection in request IDs", () => {
    for (const [target, replacement] of [
      ["AIza", "AIza_disabled"],
      ["ghp_", "ghp_disabled_"],
      ["github_pat_", "github_pat_disabled_"],
      ["(?:AKIA|ASIA)", "(?:AKID|ASID)"]
    ]) {
      const input = contractInput();
      input.requestPrimitivesSource = replaceOnce(
        input.requestPrimitivesSource,
        target,
        replacement
      );

      expect(violations(input)).toContain("request_id_normalization_mismatch");
    }
  });

  it("rejects missing HSTS semantics and OpenAPI session custody", () => {
    const hstsInput = contractInput();
    hstsInput.unhandledErrorTestSource = replaceOnce(
      hstsInput.unhandledErrorTestSource,
      'expect(response.headers.get("X-Digentra-Request-Id")).toBe("api_unhandled_module_002");\n    expect(response.headers.get("Strict-Transport-Security")).toContain("includeSubDomains");',
      'expect(response.headers.get("X-Digentra-Request-Id")).toBe("api_unhandled_module_002");\n    expect(response.headers.has("Strict-Transport-Security")).toBe(false);'
    );
    expect(violations(hstsInput)).toContain("test_evidence_manifest_mismatch");

    const openApiInput = contractInput();
    openApiInput.openApiSource = openApiInput.openApiSource.replaceAll(
      '"x-digentra-session-credential-custody": {',
      '"x-digentra-session-credential-custody-disabled": {'
    );
    expect(violations(openApiInput)).toContain("session_openapi_contract_mismatch");
  });

  it("rejects missing trusted observation fields and method normalization", () => {
    const input = contractInput();
    input.requestObservationSource = replaceOnce(
      input.requestObservationSource,
      'identityContext: "enterprise_audit_log",',
      'identityContext: "request_header",'
    );
    input.requestObservationSource = replaceOnce(
      input.requestObservationSource,
      "method: input.method.trim().toUpperCase(),",
      "method: input.method,"
    );

    const result = violations(input);
    expect(result).toContain("request_observation_schema_mismatch");
    expect(result).toContain("request_method_normalization_mismatch");
  });

  it("rejects raw or weakly classified observation paths", () => {
    const classifierInput = contractInput();
    classifierInput.requestObservationSource = replaceOnce(
      classifierInput.requestObservationSource,
      "!workerObservationSensitiveRoutePattern.test(candidate)",
      "true"
    );
    expect(violations(classifierInput)).toContain(
      "request_observation_route_classification_mismatch"
    );

    const errorInput = contractInput();
    errorInput.unhandledErrorSource = replaceOnce(
      errorInput.unhandledErrorSource,
      "path: workerObservationRouteId(input.routeTemplate),",
      "path: new URL(input.request.url).pathname,"
    );
    expect(violations(errorInput)).toContain("worker_on_error_flow_mismatch");

    const workerInput = contractInput();
    workerInput.workerSource = replaceOnce(
      workerInput.workerSource,
      "routeTemplate: routePath(c, -1),",
      "routeTemplate: new URL(c.req.raw.url).pathname,"
    );
    expect(violations(workerInput)).toContain(
      "worker_observation_call_manifest_mismatch"
    );
  });

  it("rejects semantic OpenAPI and generated client custody drift", () => {
    const openApiInput = contractInput();
    const openApi = JSON.parse(openApiInput.openApiSource);
    delete openApi.components.schemas.EnterpriseBrowserSessionSuccessEnvelope.allOf[1]
      .properties.auth.not;
    openApiInput.openApiSource = JSON.stringify(openApi);
    expect(violations(openApiInput)).toContain("session_openapi_contract_mismatch");

    const nativeInput = contractInput();
    const nativeOpenApi = JSON.parse(nativeInput.openApiSource);
    nativeOpenApi.components.schemas.EnterpriseNativeSessionSuccessEnvelope.allOf[1]
      .properties.auth.required = ["session", "snapshot"];
    nativeInput.openApiSource = JSON.stringify(nativeOpenApi);
    expect(violations(nativeInput)).toContain("session_openapi_contract_mismatch");

    const generatedInput = contractInput();
    generatedInput.apiContractSource = replaceOnce(
      generatedInput.apiContractSource,
      '"selectorHeader": "X-Digentra-Client-Platform"',
      '"selectorHeader": "X-Digentra-Client-Platform-Disabled"'
    );
    expect(violations(generatedInput)).toContain("session_generated_contract_mismatch");

    const inventedWireFieldInput = contractInput();
    inventedWireFieldInput.apiContractSource = replaceOnce(
      inventedWireFieldInput.apiContractSource,
      "auth: EnterpriseBrowserSessionAuth<Auth>;\n      success: true;",
      'auth: EnterpriseBrowserSessionAuth<Auth>;\n      custody: "browser-cookie";\n      success: true;'
    );
    expect(violations(inventedWireFieldInput)).toContain(
      "session_generated_contract_mismatch"
    );

    const extraWorkerEnvelopeInput = contractInput();
    extraWorkerEnvelopeInput.invitationRouteSource = replaceOnce(
      extraWorkerEnvelopeInput.invitationRouteSource,
      "        success: true\n      });",
      "        result: { invitation: accepted.invitation },\n        success: true\n      });"
    );
    expect(violations(extraWorkerEnvelopeInput)).toContain(
      "session_cookie_custody_mismatch"
    );
  });

  it("rejects a headerless unhandled-error response", () => {
    const input = contractInput();
    input.unhandledErrorSource = replaceOnce(
      input.unhandledErrorSource,
      "applyWorkerSecurityHeaders(response, input.config?.frameAncestors ?? \"'none'\");",
      "void response;"
    );

    expect(violations(input)).toContain("worker_on_error_flow_mismatch");
  });

  it("rejects weakening the baseline response-header contract", () => {
    const input = contractInput();
    input.responsePrimitivesSource = replaceOnce(
      input.responsePrimitivesSource,
      'response.headers.set("X-Content-Type-Options", "nosniff");',
      'response.headers.delete("X-Content-Type-Options");'
    );

    expect(violations(input)).toContain("response_security_headers_mismatch");
  });

  it("rejects browser clients advertising the native custody class", () => {
    const input = contractInput();
    input.clientRuntimeSource = replaceOnce(
      input.clientRuntimeSource,
      "if (!isBrowserRuntime()) {\n    headers[enterpriseNativeClientPlatformHeader] = \"native\";\n  }",
      "headers[enterpriseNativeClientPlatformHeader] = \"native\";"
    );

    expect(violations(input)).toContain("client_native_header_guard_mismatch");
  });

  it("rejects nesting the initial native selector under session availability", () => {
    const input = contractInput();
    input.clientRuntimeSource = replaceOnce(
      input.clientRuntimeSource,
      "if (!isBrowserRuntime()) {\n    headers[enterpriseNativeClientPlatformHeader] = \"native\";\n  }",
      "if (options.includeSession !== false && sessionIdHeader) {\n    if (!isBrowserRuntime()) {\n      headers[enterpriseNativeClientPlatformHeader] = \"native\";\n    }\n  }"
    );

    expect(violations(input)).toContain("client_native_header_guard_mismatch");
  });

  it("rejects skipped negative custody evidence", () => {
    const input = contractInput();
    input.sessionPolicyTestSource = replaceOnce(
      input.sessionPolicyTestSource,
      'it("rejects spoofed native classification when browser fetch metadata is present"',
      'it.skip("rejects spoofed native classification when browser fetch metadata is present"'
    );

    expect(violations(input)).toContain("test_evidence_manifest_mismatch");
  });

  it("rejects redirecting a consumer away from the typechecked canonical owner", () => {
    const input = contractInput();
    input.invitationRouteSource = replaceOnce(
      input.invitationRouteSource,
      'from "../../src/features/enterprise/enterpriseSessionResponsePolicy";',
      'from "../../src/features/enterprise/enterpriseSessionResponsePolicyShadow";'
    );

    const result = violations(input);
    expect(result).toContain("session_consumer_import_manifest_mismatch");
    expect(result).toContain("typechecker_owner_mismatch");
  });
});
