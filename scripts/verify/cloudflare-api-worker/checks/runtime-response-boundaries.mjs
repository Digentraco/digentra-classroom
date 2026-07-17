import { createHash } from "node:crypto";
import path from "node:path";
import ts from "typescript";

const gateName = "cloudflare-api-worker-runtime-response-boundaries";

const files = {
  apiContractSource: "/src/features/enterprise/enterpriseApiContract.ts",
  apiContractTestSource: "/src/features/enterprise/enterpriseApiContract.test.ts",
  clientRuntimeSource: "/src/features/enterprise/enterpriseApiRuntime.ts",
  clientRuntimeTestSource: "/src/features/enterprise/enterpriseApiRuntime.test.ts",
  clientAuthBootstrapTestSource:
    "/src/features/enterprise/enterpriseApiAuthNativeBootstrap.test.ts",
  apiCustodyTestSource: "/server/enterprise/enterpriseApiSessionCustodyContract.test.ts",
  invitationRouteSource: "/cloudflare/api-worker/invitationAcceptWriteRoutes.ts",
  invitationRouteTestSource: "/cloudflare/api-worker/invitationAcceptWriteRoutes.test.ts",
  invitationWriteModelSource: "/cloudflare/api-worker/invitationWriteModel.ts",
  invitationWriteModelTestSource: "/cloudflare/api-worker/invitationWriteModel.test.ts",
  nodeCookieSource: "/server/enterprise/enterpriseSessionCookies.ts",
  nodeCookieTestSource: "/server/enterprise/enterpriseSessionCookies.test.ts",
  nodeRepositorySource: "/server/enterprise/enterpriseRepositoryIdentityAccess.ts",
  nodeRepositoryTestSource:
    "/server/enterprise/enterpriseRepositoryIdentityAccess.test.ts",
  nodeRouteSource: "/server/api/enterpriseIdentityAccessRoutes.ts",
  nodeRouteTestSource: "/server/api/enterpriseIdentityAccessRoutes.test.ts",
  nodeAuthorizationSource: "/server/enterprise/authorization.ts",
  nodeAuthorizationTestSource: "/server/enterprise/authorization.test.ts",
  requestObservationSource: "/cloudflare/api-worker/requestObservation.ts",
  requestObservationTestSource: "/cloudflare/api-worker/requestObservation.test.ts",
  requestPrimitivesSource: "/cloudflare/api-worker/requestPrimitives.ts",
  requestPrimitivesTestSource: "/cloudflare/api-worker/requestPrimitives.test.ts",
  responsePrimitivesSource: "/cloudflare/api-worker/responsePrimitives.ts",
  responsePrimitivesTestSource: "/cloudflare/api-worker/responsePrimitives.test.ts",
  sessionPolicySource: "/src/features/enterprise/enterpriseSessionResponsePolicy.ts",
  sessionPolicyTestSource: "/src/features/enterprise/enterpriseSessionResponsePolicy.test.ts",
  sessionPrimitivesSource: "/cloudflare/api-worker/sessionPrimitives.ts",
  sessionPrimitivesTestSource: "/cloudflare/api-worker/sessionPrimitives.test.ts",
  ssoRecoverySource: "/cloudflare/api-worker/ssoSessionCredentialRecovery.ts",
  ssoRecoveryTestSource: "/cloudflare/api-worker/ssoSessionCredentialRecovery.test.ts",
  ssoRouteSource: "/cloudflare/api-worker/ssoSessionWriteRoutes.ts",
  ssoRouteTestSource: "/cloudflare/api-worker/ssoSessionWriteRoutes.test.ts",
  ssoWriteModelSource: "/cloudflare/api-worker/ssoSessionWriteModel.ts",
  ssoWriteModelTestSource: "/cloudflare/api-worker/ssoSessionWriteModel.test.ts",
  unhandledErrorSource: "/cloudflare/api-worker/unhandledErrorResponse.ts",
  unhandledErrorTestSource: "/cloudflare/api-worker/unhandledErrorResponse.test.ts",
  workerSource: "/cloudflare/api-worker.ts",
  workerTestSource: "/cloudflare/api-worker.test.ts"
};

const relativeFiles = Object.fromEntries(
  Object.entries(files).map(([field, fileName]) => [field, fileName.slice(1)])
);

const sessionPolicyModule =
  "../../src/features/enterprise/enterpriseSessionResponsePolicy";
const clientSessionPolicyModule = "./enterpriseSessionResponsePolicy";
const requestObservationModule = "./api-worker/requestObservation";
const unhandledObservationModule = "./requestObservation";
const responsePrimitivesModule = "./api-worker/responsePrimitives";
const unhandledErrorModule = "./api-worker/unhandledErrorResponse";
const requiredFocusedTestPaths = [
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
].sort();

const expectedRawSourceDigests = {
  requestObservationSource:
    "8db442a9bde515f670d96bad9a1f357f69364b67ad887588173d310db3a2aac3",
  responsePrimitivesSource:
    "c9bd23e158be0669c9fb38b61ccf9197018baede43c7f6711ef7e3d2e907d8c5",
  sessionPolicySource:
    "8dbd04bfc9193a4a81334f4683a72865bb2d78bee8591e2fb7ad29e7f8dd96c6",
  unhandledErrorSource:
    "ae56558311c81c5f48f2160404fd18384bc96058981aab88998c6ad6a336b2bb"
};

const ownerByName = new Map([
  ["applyWorkerSecurityHeaders", files.responsePrimitivesSource],
  ["assertEnterpriseSessionCredentialDelivery", files.sessionPolicySource],
  ["enterpriseSessionCredentialCustodyForClient", files.sessionPolicySource],
  ["enterpriseNativeClientPlatformHeader", files.sessionPolicySource],
  ["enterpriseSessionResponseForClient", files.sessionPolicySource],
  ["requestIdFor", files.requestPrimitivesSource],
  ["persistWorkerSsoSessionCredentialRecovery", files.ssoRecoverySource],
  ["recoverWorkerSsoSessionCredential", files.ssoRecoverySource],
  ["scheduleRequestObservation", files.requestObservationSource],
  ["workerObservationRouteId", files.requestObservationSource],
  ["workerPreRoutingObservationRouteId", files.requestObservationSource],
  ["workerUnmatchedObservationRouteId", files.requestObservationSource],
  ["workerUnhandledErrorResponse", files.unhandledErrorSource]
]);
const ownedNames = new Set(ownerByName.keys());

const expectedSessionDeclarations = [
  "FunctionDeclaration:assertEnterpriseSessionCredentialDelivery",
  "FunctionDeclaration:enterpriseSessionCredentialCustodyForClient",
  "FunctionDeclaration:enterpriseSessionResponseForClient",
  "FunctionDeclaration:responseHeader",
  "TypeAliasDeclaration:EnterpriseSessionCredentialCustody",
  "TypeAliasDeclaration:EnterpriseIssuedSessionCredential",
  "TypeAliasDeclaration:EnterpriseSessionIssuanceResponseInput",
  "TypeAliasDeclaration:EnterpriseSessionResponseHeaderSource",
  "VariableDeclaration:browserEvidenceHeaders",
  "VariableDeclaration:enterpriseNativeClientPlatformHeader"
].sort();

const expectedSessionExports = {
  types: ["EnterpriseIssuedSessionCredential", "EnterpriseSessionCredentialCustody"].sort(),
  values: [
    "assertEnterpriseSessionCredentialDelivery",
    "enterpriseSessionCredentialCustodyForClient",
    "enterpriseNativeClientPlatformHeader",
    "enterpriseSessionResponseForClient"
  ].sort()
};

const expectedObservationExports = {
  types: ["WorkerRequestObservationConfig", "WorkerRequestObservationContext"],
  values: [
    "scheduleRequestObservation",
    "workerObservationRouteId",
    "workerPreRoutingObservationRouteId",
    "workerUnmatchedObservationRouteId"
  ].sort()
};

const expectedResponseExports = {
  types: ["WorkerEnterpriseHeaderConfig", "WorkerSafeJsonStatus"],
  values: [
    "applyEnterpriseHeaders",
    "applyWorkerHstsHeader",
    "applyWorkerSecurityHeaders",
    "defaultWorkerHstsMaxAge",
    "defaultCorsHeaders",
    "safeJson"
  ].sort()
};

const expectedUnhandledErrorExports = {
  types: ["WorkerUnhandledErrorResponseInput"],
  values: ["workerUnhandledErrorResponse"]
};

const expectedSsoRecoveryExports = {
  types: [],
  values: [
    "persistWorkerSsoSessionCredentialRecovery",
    "recoverWorkerSsoSessionCredential"
  ]
};

const expectedSecurityHeaders = {
  "Cache-Control": '"no-store"',
  "Content-Security-Policy": "`frame-ancestors ${frameAncestors}; object-src 'none'`",
  "Cross-Origin-Opener-Policy": '"same-origin"',
  "Cross-Origin-Resource-Policy": '"cross-origin"',
  "Origin-Agent-Cluster": '"?1"',
  "Permissions-Policy": '"camera=(), microphone=(), geolocation=()"',
  "Referrer-Policy": '"strict-origin-when-cross-origin"',
  "X-Content-Type-Options": '"nosniff"',
  "X-Frame-Options": '"DENY"',
  "X-Permitted-Cross-Domain-Policies": '"none"',
  "X-XSS-Protection": '"0"'
};

const requiredTestTitles = {
  apiContractTestSource: [
    "publishes exact route, selector, browser-cookie, and native-bearer semantics",
    "keeps browser and native client results structurally discriminated"
  ],
  apiCustodyTestSource: [
    "describes mutually exclusive browser-cookie and native-bearer session custody"
  ],
  clientRuntimeSource: [],
  clientRuntimeTestSource: [
    "sends the native client selector before any session exists"
  ],
  clientAuthBootstrapTestSource: [
    "sends the native selector on the initial invitation acceptance request",
    "sends the native selector on the initial demo-session request",
    "sends the native selector on the initial SSO-session request"
  ],
  invitationRouteTestSource: [
    "accepts the invitation, sets the host-only cookie, and omits the browser bearer token",
    "returns the bearer session proof only to an explicit native client"
  ],
  invitationWriteModelTestSource: [
    "replays the exact accepted session token after a lost response without credential reissue",
    "fails closed when a replayed credential has no live database-clock session authority",
    "rolls back before commit when the issued invitation session credential is expired"
  ],
  nodeCookieTestSource: [
    "fails closed instead of silently omitting invalid issued credentials"
  ],
  nodeRouteTestSource: [
    "keeps native bearer custody cookie-free across invitation and demo session issuance",
    "sets an HttpOnly secure enterprise session cookie on SSO session creation",
    "returns a session proof only to an explicit non-browser native client"
  ],
  nodeAuthorizationTestSource: [
    "does not let explicit native clients authenticate through cookie fallback"
  ],
  requestObservationTestSource: [
    "records method, trusted identity context, status, path, and latency"
  ],
  requestPrimitivesTestSource: [
    "normalizes request IDs and rejects blank, oversized, malformed, and secret-shaped values"
  ],
  responsePrimitivesTestSource: [
    "applies enterprise security and trace headers without enabling HSTS outside production"
  ],
  sessionPolicyTestSource: [
    "omits bearer session material from browser and unclassified responses",
    "rejects spoofed native classification when browser fetch metadata is present",
    "returns bearer session material only to an explicit non-browser native client"
  ],
  sessionPrimitivesTestSource: [
    "does not let explicit native clients fall back to cookie or bearer credential stores"
  ],
  ssoRecoveryTestSource: [
    "returns the byte-identical token without exposing it in the safe database response",
    "rejects a decrypted token whose hash is not the immutable session authority",
    "rejects a replayed claim while persisting a newly issued session token"
  ],
  ssoRouteTestSource: [
    "creates the SSO session, sets the host-only cookie, and omits the browser bearer token",
    "returns the bearer session proof only to an explicit native client"
  ],
  ssoWriteModelTestSource: [
    "returns one immutable credential across a serialized retry without rotating token_hash",
    "returns the immutable credential when a parallel retry waits for the first transaction to commit",
    "rolls back before commit when the issued SSO session credential is expired"
  ],
  unhandledErrorTestSource: [
    "keeps HTTPS security headers when configuration failed before middleware setup",
    "returns a redacted production response with enterprise headers and trusted telemetry"
  ],
  workerTestSource: [
    "fails closed with security headers when a route throws unexpectedly"
  ]
};

function digest(value) {
  return createHash("sha256").update(value).digest("hex");
}

function compareJson(left, right) {
  return JSON.stringify(left).localeCompare(JSON.stringify(right));
}

function recordsEqual(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function sourceFile(fileName, source) {
  return ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
}

function bindingIdentifiers(name, result = []) {
  if (ts.isIdentifier(name)) result.push(name);
  if (ts.isArrayBindingPattern(name) || ts.isObjectBindingPattern(name)) {
    for (const element of name.elements) {
      if (ts.isBindingElement(element)) bindingIdentifiers(element.name, result);
    }
  }
  return result;
}

function declarationManifest(ast) {
  const declarations = [];

  for (const statement of ast.statements) {
    if (
      (ts.isClassDeclaration(statement) ||
        ts.isEnumDeclaration(statement) ||
        ts.isFunctionDeclaration(statement) ||
        ts.isInterfaceDeclaration(statement) ||
        ts.isTypeAliasDeclaration(statement)) &&
      statement.name
    ) {
      declarations.push(`${ts.SyntaxKind[statement.kind]}:${statement.name.text}`);
    }
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        for (const identifier of bindingIdentifiers(declaration.name)) {
          declarations.push(`VariableDeclaration:${identifier.text}`);
        }
      }
    }
  }

  return declarations.sort();
}

function exportManifest(ast) {
  const types = [];
  const values = [];

  for (const statement of ast.statements) {
    const exported = statement.modifiers?.some(
      (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword
    );
    if (!exported) continue;

    if (ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) {
      types.push(statement.name.text);
    }
    if (ts.isFunctionDeclaration(statement) && statement.name) {
      values.push(statement.name.text);
    }
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        values.push(
          ...bindingIdentifiers(declaration.name).map((identifier) => identifier.text)
        );
      }
    }
  }

  return { types: types.sort(), values: values.sort() };
}

function importRecords(ast, moduleSpecifier) {
  return ast.statements
    .filter(ts.isImportDeclaration)
    .filter(
      (statement) =>
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === moduleSpecifier
    )
    .flatMap((statement) => {
      if (
        !ts.isStringLiteral(statement.moduleSpecifier) ||
        !statement.importClause?.namedBindings ||
        !ts.isNamedImports(statement.importClause.namedBindings)
      ) {
        return [];
      }

      return statement.importClause.namedBindings.elements.map((element) => [
        statement.moduleSpecifier.text,
        element.propertyName?.text ?? element.name.text,
        Boolean(statement.importClause?.isTypeOnly || element.isTypeOnly)
      ]);
    })
    .sort(compareJson);
}

function namedCalls(ast, name) {
  const calls = [];

  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === name
    ) {
      calls.push(node);
    }
    ts.forEachChild(node, visit);
  }

  visit(ast);
  return calls;
}

function functionDeclaration(ast, name) {
  return ast.statements.find(
    (statement) => ts.isFunctionDeclaration(statement) && statement.name?.text === name
  );
}

function typeAliasDeclaration(ast, name) {
  return ast.statements.find(
    (statement) => ts.isTypeAliasDeclaration(statement) && statement.name.text === name
  );
}

function typeLiteralPropertyNames(node) {
  if (!node || !ts.isTypeLiteralNode(node)) return [];

  return node.members
    .filter(ts.isPropertySignature)
    .map((member) =>
      ts.isIdentifier(member.name) || ts.isStringLiteral(member.name)
        ? member.name.text
        : ""
    )
    .filter(Boolean)
    .sort();
}

function nestedFunctionDeclaration(ast, name) {
  let declaration;

  function visit(node) {
    if (
      !declaration &&
      ts.isFunctionDeclaration(node) &&
      node.name?.text === name
    ) {
      declaration = node;
      return;
    }
    ts.forEachChild(node, visit);
  }

  visit(ast);
  return declaration;
}

function variableDeclaration(ast, name) {
  for (const statement of ast.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    const declaration = statement.declarationList.declarations.find(
      (candidate) => ts.isIdentifier(candidate.name) && candidate.name.text === name
    );
    if (declaration) return declaration;
  }

  return undefined;
}

function normalizedSqlVariable(ast, name) {
  const initializer = variableDeclaration(ast, name)?.initializer;

  if (
    !initializer ||
    (!ts.isNoSubstitutionTemplateLiteral(initializer) &&
      !ts.isStringLiteral(initializer))
  ) {
    return "";
  }

  return initializer.text.replace(/\s+/g, " ").trim().toLowerCase();
}

function sqlContainsEvery(sql, fragments) {
  return Boolean(sql) && fragments.every((fragment) =>
    sql.includes(fragment.replace(/\s+/g, " ").trim().toLowerCase())
  );
}

function credentialRecoverySqlEvidence(asts) {
  const invitationSelect = normalizedSqlVariable(
    asts.invitationWriteModelSource,
    "enterpriseInvitationAcceptReplaySessionAuthoritySql"
  );
  const ssoSelect = normalizedSqlVariable(
    asts.ssoWriteModelSource,
    "enterpriseSsoCredentialRecoverySessionForUpdateSql"
  );
  const obsoleteSsoUpdate = normalizedSqlVariable(
    asts.ssoWriteModelSource,
    "enterpriseSsoCredentialRecoveryTokenUpdateSql"
  );
  const ssoSelectFragments = [
    "from enterprise_sessions sessions",
    "join enterprise_users users",
    "on users.id = sessions.user_id",
    "and users.tenant_id = sessions.tenant_id",
    "and users.status = 'active'",
    "and users.deprovisioned_at is null",
    "and users.deleted_at is null",
    "where sessions.tenant_id = $1::uuid",
    "and sessions.user_id = $2::uuid",
    "and sessions.device_name = $3",
    "and sessions.metadata->>'source' = 'worker.sso_session'",
    "and sessions.metadata->>'credentialrecoveryfingerprint' = $4",
    "and sessions.ip_address is not distinct from $5::inet",
    "and coalesce(sessions.user_agent, '') = coalesce($6, '')",
    "and sessions.status = 'active'",
    "and sessions.revoked_at is null",
    "and sessions.expires_at > statement_timestamp()",
    "limit 2",
    "for update of sessions"
  ];

  return {
    invitation:
      sqlContainsEvery(invitationSelect, [
        "from enterprise_sessions sessions",
        "join enterprise_users users",
        "users.status = 'active'",
        "users.deprovisioned_at is null",
        "join enterprise_invitations invitations",
        "invitations.status = 'accepted'",
        "where sessions.tenant_id = $1::uuid",
        "and sessions.external_key = $2",
        "and sessions.token_hash = $4",
        "and sessions.status = 'active'",
        "and sessions.revoked_at is null",
        "and sessions.expires_at > statement_timestamp()",
        "and sessions.metadata->>'invitationid' = invitations.external_key",
        "limit 2",
        "for update of sessions, users, invitations"
      ]),
    sso:
      sqlContainsEvery(ssoSelect, ssoSelectFragments) &&
      obsoleteSsoUpdate === "" &&
      !ssoSelect.includes("created_at >=") &&
      !ssoSelect.includes("$8::timestamptz")
  };
}

function directTestTitles(ast) {
  const titles = [];

  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      ["it", "test"].includes(node.expression.text) &&
      (ts.isStringLiteral(node.arguments[0]) ||
        ts.isNoSubstitutionTemplateLiteral(node.arguments[0]))
    ) {
      titles.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  }

  visit(ast);
  return titles.sort();
}

function runtimeLoaderViolations(ast) {
  const violations = [];

  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ((ts.isIdentifier(node.expression) &&
        ["createRequire", "require"].includes(node.expression.text)) ||
        node.expression.kind === ts.SyntaxKind.ImportKeyword)
    ) {
      violations.push(ts.SyntaxKind[node.expression.kind]);
    }
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      ["module", "node:module"].includes(node.moduleSpecifier.text)
    ) {
      violations.push(node.moduleSpecifier.text);
    }
    ts.forEachChild(node, visit);
  }

  visit(ast);
  return violations;
}

function ownedRedeclarations(ast) {
  const redeclarations = [];

  function visit(node) {
    if (ts.isImportDeclaration(node) || ts.isImportSpecifier(node)) return;
    if (
      (ts.isClassDeclaration(node) ||
        ts.isEnumDeclaration(node) ||
        ts.isFunctionDeclaration(node) ||
        ts.isInterfaceDeclaration(node) ||
        ts.isTypeAliasDeclaration(node)) &&
      node.name &&
      ownedNames.has(node.name.text)
    ) {
      redeclarations.push(node.name.text);
    }
    if (ts.isVariableDeclaration(node)) {
      for (const identifier of bindingIdentifiers(node.name)) {
        if (ownedNames.has(identifier.text)) redeclarations.push(identifier.text);
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(ast);
  return [...new Set(redeclarations)].sort();
}

function sessionPolicyEvidence(ast) {
  const browserHeaders = ast.statements.find(
    (statement) =>
      ts.isVariableStatement(statement) &&
      statement.declarationList.declarations.some(
        (declaration) =>
          ts.isIdentifier(declaration.name) &&
          declaration.name.text === "browserEvidenceHeaders"
      )
  );
  const custodyClassifier = functionDeclaration(
    ast,
    "enterpriseSessionCredentialCustodyForClient"
  );
  const responsePolicy = functionDeclaration(ast, "enterpriseSessionResponseForClient");
  const deliveryValidator = functionDeclaration(
    ast,
    "assertEnterpriseSessionCredentialDelivery"
  );
  const custodyClassifierText = custodyClassifier?.getText(ast) ?? "";
  const responsePolicyText = responsePolicy?.getText(ast) ?? "";
  const deliveryValidatorText = deliveryValidator?.getText(ast) ?? "";
  const browserHeadersText = browserHeaders?.getText(ast) ?? "";
  const browserGuardIndex = custodyClassifierText.indexOf(
    "browserEvidenceHeaders.some((name) => responseHeader(source, name))"
  );
  const browserReturnIndex = custodyClassifierText.indexOf(
    'return "browser-cookie";'
  );
  const nativeClassificationIndex = custodyClassifierText.indexOf(
    'responseHeader(source, enterpriseNativeClientPlatformHeader).toLowerCase() === "native"'
  );

  return {
    browserDominance:
      browserHeadersText.includes('"origin"') &&
      browserHeadersText.includes('"sec-fetch-dest"') &&
      browserHeadersText.includes('"sec-fetch-mode"') &&
      browserHeadersText.includes('"sec-fetch-site"') &&
      browserGuardIndex >= 0 &&
      browserReturnIndex > browserGuardIndex &&
      nativeClassificationIndex > browserReturnIndex,
    nativeClassification:
      nativeClassificationIndex >= 0 &&
      custodyClassifierText.includes('? "native-bearer"') &&
      custodyClassifierText.includes(': "browser-cookie"'),
    credentialValidation:
      namedCalls(ast, "assertEnterpriseSessionCredentialDelivery").length === 1 &&
      deliveryValidatorText.includes("credential.sessionToken?.trim()") &&
      deliveryValidatorText.includes("token.length > 4096") &&
      deliveryValidatorText.includes("/[\\u0000-\\u001F\\u007F]/.test(token)") &&
      deliveryValidatorText.includes("Date.parse(credential.session.expiresAt)") &&
      deliveryValidatorText.includes("!Number.isFinite(nowMs)") &&
      deliveryValidatorText.includes("!Number.isFinite(expiresAtMs)") &&
      deliveryValidatorText.includes("expiresAtMs <= nowMs") &&
      deliveryValidatorText.includes('credential.session.status !== "active"') &&
      ast.getText().includes("status: string;") &&
      !ast.getText().includes("status?: string;") &&
      deliveryValidatorText.includes(
        'throw new Error("Enterprise session credential delivery invariant failed.")'
      ),
    tokenProjection:
      responsePolicyText.includes(
        "const sessionToken = assertEnterpriseSessionCredentialDelivery(auth, now);"
      ) &&
      responsePolicyText.includes("session: auth.session") &&
      responsePolicyText.includes("snapshot: auth.snapshot") &&
      responsePolicyText.includes(
        "auth.ssoEvaluation === undefined ? {} : { ssoEvaluation: auth.ssoEvaluation }"
      ) &&
      responsePolicyText.includes(
        'custody === "native-bearer" ? { sessionToken } : {}'
      ) &&
      !responsePolicyText.includes("...auth")
  };
}

function rawSessionTokenProperty(node) {
  return (
    (ts.isPropertyAccessExpression(node) && node.name.text === "sessionToken") ||
    (ts.isElementAccessExpression(node) &&
      ts.isStringLiteral(node.argumentExpression) &&
      node.argumentExpression.text === "sessionToken")
  );
}

function expressionContainsRawSessionToken(node, taintedIdentifiers) {
  let tainted = false;

  function visit(candidate) {
    if (tainted) return;
    if (ts.isArrowFunction(candidate) || ts.isFunctionExpression(candidate)) {
      return;
    }
    if (
      ts.isCallExpression(candidate) &&
      ((ts.isIdentifier(candidate.expression) &&
        ["enterpriseSessionTokenHash", "workerSessionTokenHash"].includes(
          candidate.expression.text
        )) ||
        (ts.isPropertyAccessExpression(candidate.expression) &&
          ["enterpriseSessionTokenHash", "workerSessionTokenHash"].includes(
            candidate.expression.name.text
          )))
    ) {
      return;
    }
    if (rawSessionTokenProperty(candidate)) {
      tainted = true;
      return;
    }
    if (
      ts.isIdentifier(candidate) &&
      taintedIdentifiers.has(candidate.text)
    ) {
      tainted = true;
      return;
    }
    ts.forEachChild(candidate, visit);
  }

  visit(node);
  return tainted;
}

export function queryPersistsRawSessionToken(ast) {
  const taintedIdentifiers = new Set();
  let changed = true;

  while (changed) {
    changed = false;

    function discover(node) {
      if (
        ts.isVariableDeclaration(node) &&
        node.initializer &&
        expressionContainsRawSessionToken(node.initializer, taintedIdentifiers)
      ) {
        for (const identifier of bindingIdentifiers(node.name)) {
          if (!taintedIdentifiers.has(identifier.text)) {
            taintedIdentifiers.add(identifier.text);
            changed = true;
          }
        }
      }
      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        ts.isIdentifier(node.left) &&
        expressionContainsRawSessionToken(node.right, taintedIdentifiers) &&
        !taintedIdentifiers.has(node.left.text)
      ) {
        taintedIdentifiers.add(node.left.text);
        changed = true;
      }
      ts.forEachChild(node, discover);
    }

    discover(ast);
  }

  const violations = [];

  function inspectSinks(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "query" &&
      node.arguments.slice(1).some((argument) =>
        expressionContainsRawSessionToken(argument, taintedIdentifiers)
      )
    ) {
      violations.push(node.getText(ast));
    }
    ts.forEachChild(node, inspectSinks);
  }

  inspectSinks(ast);
  return violations;
}

function expressionContainsTaintedIdentifier(node, taintedIdentifiers) {
  let tainted = false;

  function visit(candidate) {
    if (tainted) return;
    if (ts.isIdentifier(candidate) && taintedIdentifiers.has(candidate.text)) {
      tainted = true;
      return;
    }
    ts.forEachChild(candidate, visit);
  }

  visit(node);
  return tainted;
}

function queryPersistsRawInvitationCode(ast) {
  const taintedIdentifiers = new Set(["invitationCode"]);
  let changed = true;

  while (changed) {
    changed = false;

    function discover(node) {
      if (
        ts.isVariableDeclaration(node) &&
        node.initializer &&
        !(
          ts.isCallExpression(
            ts.isAwaitExpression(node.initializer)
              ? node.initializer.expression
              : node.initializer
          ) &&
          ts.isIdentifier(
            (ts.isAwaitExpression(node.initializer)
              ? node.initializer.expression
              : node.initializer).expression
          ) &&
          (ts.isAwaitExpression(node.initializer)
            ? node.initializer.expression
            : node.initializer).expression.text ===
            "invitationAcceptanceCodeDigest"
        ) &&
        expressionContainsTaintedIdentifier(node.initializer, taintedIdentifiers)
      ) {
        for (const identifier of bindingIdentifiers(node.name)) {
          if (!taintedIdentifiers.has(identifier.text)) {
            taintedIdentifiers.add(identifier.text);
            changed = true;
          }
        }
      }
      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        ts.isIdentifier(node.left) &&
        expressionContainsTaintedIdentifier(node.right, taintedIdentifiers) &&
        !taintedIdentifiers.has(node.left.text)
      ) {
        taintedIdentifiers.add(node.left.text);
        changed = true;
      }
      ts.forEachChild(node, discover);
    }

    discover(ast);
  }

  const violations = [];

  function inspectSinks(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "query" &&
      node.arguments.slice(1).some((argument) =>
        expressionContainsTaintedIdentifier(argument, taintedIdentifiers)
      )
    ) {
      violations.push(node.getText(ast));
    }
    ts.forEachChild(node, inspectSinks);
  }

  inspectSinks(ast);
  return violations;
}

function invitationCredentialAuthorityEvidence(asts) {
  const generation = nestedFunctionDeclaration(
    asts.invitationWriteModelSource,
    "generatedWorkerInvitationCode"
  );
  const digestDeclaration = nestedFunctionDeclaration(
    asts.invitationWriteModelSource,
    "invitationAcceptanceCodeDigest"
  );
  const assertion = nestedFunctionDeclaration(
    asts.invitationWriteModelSource,
    "assertInvitationAcceptanceCode"
  );
  const generationText = generation?.getText(asts.invitationWriteModelSource) ?? "";
  const digestText = digestDeclaration?.getText(asts.invitationWriteModelSource) ?? "";
  const assertionText = assertion?.getText(asts.invitationWriteModelSource) ?? "";
  const modelText = asts.invitationWriteModelSource.getText();
  const testText = asts.invitationWriteModelTestSource.getText();
  const failureLimiterIndex = assertionText.indexOf(
    "await dependencies.enforceInvitationFailureRateLimit({"
  );
  const committedFailureIndex = assertionText.indexOf(
    "throw new WorkerPostgresCommittedTransactionError("
  );
  const rawSqlSinks = queryPersistsRawInvitationCode(
    asts.invitationWriteModelSource
  );
  const generationValid =
    generationText.includes("new Uint8Array(16)") &&
    generationText.includes("crypto.getRandomValues(bytes)") &&
    generationText.includes('padStart(2, "0")') &&
    generationText.includes(".toUpperCase()");
  const digestValid =
    digestText.includes("sha256Hex(code.trim().toUpperCase())") &&
    modelText.includes("const tokenPreview = await invitationAcceptanceCodeDigest(invitationCode);") &&
    modelText.includes("acceptanceCode: invitationCode") &&
    rawSqlSinks.length === 0;
  const failureBudgetValid =
    assertionText.includes("invitationCodeDigestIsCanonical(input.storedDigest)") &&
    assertionText.includes("timingSafeTokenMatch(providedDigest, input.storedDigest)") &&
    failureLimiterIndex >= 0 &&
    committedFailureIndex > failureLimiterIndex &&
    assertionText.includes(
      'dependencies.createAuthorizationError(403, "invitation_code_invalid")'
    );
  const testsValid = [
    "returns a one-time 128-bit invitation code while persisting only its SHA-256 digest",
    "rejects with 403 when the acceptance code does not match",
    "fails closed without consuming the invitation when the failure budget is unavailable"
  ].every((title) => Boolean(directTestCallback(asts.invitationWriteModelTestSource, title))) &&
    testText.includes("expect(client.queries.at(-1)?.text).toBe(\"COMMIT\")") &&
    testText.includes(
      "expect(JSON.stringify(client.queries)).not.toContain(result.responseBody.result.acceptanceCode)"
    );

  return {
    digestValid,
    failureBudgetValid,
    generationValid,
    rawSqlSinks,
    testsValid,
    valid: generationValid && digestValid && failureBudgetValid && testsValid
  };
}

function credentialDeliveryEvidence(asts) {
  const invitationRouteText = asts.invitationRouteSource.getText();
  const ssoRecoveryText = asts.ssoRecoverySource.getText();
  const ssoRouteText = asts.ssoRouteSource.getText();
  const invitationModelText = asts.invitationWriteModelSource.getText();
  const ssoModelText = asts.ssoWriteModelSource.getText();
  const nodeCookieText = asts.nodeCookieSource.getText();
  const nodeRepositoryText = asts.nodeRepositorySource.getText();
  const sessionPrimitivesText = asts.sessionPrimitivesSource.getText();
  const recoverySql = credentialRecoverySqlEvidence(asts);
  const routeFailClosed =
    invitationRouteText.includes("const sessionCookie = input.sessionCookieHeader({") &&
    invitationRouteText.includes("if (!sessionCookie?.trim()) {") &&
    invitationRouteText.includes(
      'throw new Error("Enterprise session credential delivery invariant failed.")'
    ) &&
    ssoRouteText.includes("let sessionCookie: string | undefined;") &&
    ssoRouteText.includes('if (sessionCredentialCustody === "browser-cookie") {') &&
    ssoRouteText.includes("sessionCookie = input.sessionCookieHeader({") &&
    ssoRouteText.includes("if (!sessionCookie?.trim()) {") &&
    ssoRouteText.includes(
      'throw new Error("Enterprise session credential delivery invariant failed.")'
    );
  const validatorCallCounts = {
    invitationModel: namedCalls(
      asts.invitationWriteModelSource,
      "assertEnterpriseSessionCredentialDelivery"
    ).length,
    nodeCookie: namedCalls(
      asts.nodeCookieSource,
      "assertEnterpriseSessionCredentialDelivery"
    ).length,
    nodeRepository: namedCalls(
      asts.nodeRepositorySource,
      "assertEnterpriseSessionCredentialDelivery"
    ).length,
    sessionPrimitives: namedCalls(
      asts.sessionPrimitivesSource,
      "assertEnterpriseSessionCredentialDelivery"
    ).length,
    ssoModel: namedCalls(
      asts.ssoWriteModelSource,
      "assertEnterpriseSessionCredentialDelivery"
    ).length
  };
  const validatorCallsValid = recordsEqual(validatorCallCounts, {
    invitationModel: 1,
    nodeCookie: 1,
    nodeRepository: 3,
    sessionPrimitives: 1,
    ssoModel: 2
  });
  const cookieAndRepositoryValid =
    nodeCookieText.includes("const token = assertEnterpriseSessionCredentialDelivery(auth, now)") &&
    nodeCookieText.includes("return Math.max(1, Math.floor(") &&
    sessionPrimitivesText.includes(
      "const sessionToken = assertEnterpriseSessionCredentialDelivery(input, input.now)"
    ) &&
    nodeRepositoryText.includes("assertEnterpriseSessionCredentialDelivery(resultWithToken)");
  const invitationRecoveryValid =
    recoverySql.invitation &&
    invitationModelText.includes("enterprise_invitation_accept_replay_session_authority") &&
    invitationModelText.includes("runWorkerInvitationAcceptIdempotency") &&
    invitationModelText.includes("validateAcceptedInvitationSessionCredential") &&
    !invitationModelText.includes("enterprise_invitation_credential_recovery_token_update") &&
    !invitationModelText.includes('action: "session.credential_reissued"');
  const ssoSnapshotIndex = ssoRouteText.indexOf(
    "const snapshot = await input.readSnapshot({"
  );
  const ssoCookieDeliveryIndex = ssoRouteText.indexOf(
    'c.header("Set-Cookie"'
  );
  const ssoRecoveryValid =
    recoverySql.sso &&
    ssoModelText.includes("enterprise_sso_credential_recovery_session_for_update") &&
    !ssoModelText.includes("enterprise_sso_credential_recovery_token_update") &&
    !ssoModelText.includes("enterpriseSsoCredentialRecoveryTokenUpdateSql") &&
    ssoModelText.includes("credentialRecoveryFingerprint: recoveryFingerprint") &&
    ssoModelText.includes('"sso_credential_recovery_ambiguous"') &&
    ssoModelText.includes('action: "session.credential_recovered"') &&
    namedCalls(
      asts.ssoWriteModelSource,
      "persistWorkerSsoSessionCredentialRecovery"
    ).length === 1 &&
    namedCalls(
      asts.ssoWriteModelSource,
      "recoverWorkerSsoSessionCredential"
    ).length === 1 &&
    namedCalls(asts.ssoRecoverySource, "claimRecovery").length === 2 &&
    namedCalls(asts.ssoRecoverySource, "additionalData").length === 2 &&
    namedCalls(asts.ssoRecoverySource, "encryptWorkerSecret").length === 1 &&
    namedCalls(asts.ssoRecoverySource, "decryptWorkerSecret").length === 1 &&
    namedCalls(asts.ssoRecoverySource, "workerSessionTokenHash").length === 2 &&
    namedCalls(asts.ssoRecoverySource, "timingSafeTokenMatch").length === 2 &&
    ssoRecoveryText.includes(
      '"ENTERPRISE_SSO_SESSION_RECOVERY_ENCRYPTION_KEY"'
    ) &&
    ssoRecoveryText.includes("enterpriseSsoSessionRecoverySafeResponse({") &&
    ssoRecoveryText.includes("parseEnterpriseSsoSessionRecoverySafeResponse(") &&
    ssoRecoveryText.includes("enterpriseSsoSessionCredentialRecoveryWindowSeconds") &&
    ssoRecoveryText.includes("enterpriseSsoSessionCredentialRecoveryPurpose") &&
    ssoSnapshotIndex >= 0 &&
    ssoCookieDeliveryIndex > ssoSnapshotIndex;
  const rawSessionTokenPersistenceValid =
    queryPersistsRawSessionToken(asts.invitationWriteModelSource).length === 0 &&
    queryPersistsRawSessionToken(asts.ssoWriteModelSource).length === 0;
  const recoveryValid =
    invitationRecoveryValid &&
    ssoRecoveryValid &&
    rawSessionTokenPersistenceValid;

  return {
    recoverySql,
    recoveryValid,
    invitationRecoveryValid,
    rawSessionTokenPersistenceValid,
    routeFailClosed,
    ssoRecoveryValid,
    validatorCallCounts,
    valid:
      routeFailClosed &&
      validatorCallsValid &&
      cookieAndRepositoryValid &&
      recoveryValid
  };
}

function propertyCalls(ast, name) {
  const calls = [];

  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === name
    ) {
      calls.push(node);
    }
    ts.forEachChild(node, visit);
  }

  visit(ast);
  return calls;
}

function guardedByCustody(call, ast, custodyName) {
  for (let current = call.parent; current; current = current.parent) {
    if (ts.isIfStatement(current)) {
      return current.expression.getText(ast).includes(
        `${custodyName} === "browser-cookie"`
      );
    }
    if (ts.isFunctionLike(current)) break;
  }

  return false;
}

function responseUsesCustody(ast, custodyName) {
  const calls = namedCalls(ast, "enterpriseSessionResponseForClient");

  return (
    calls.length === 1 &&
    calls[0].arguments[0]?.getText(ast) === custodyName
  );
}

function sessionConsumerCustodyEvidence(asts) {
  const workerConsumers = [asts.invitationRouteSource, asts.ssoRouteSource];
  const workerValid = workerConsumers.every((ast) => {
    const classifiers = namedCalls(
      ast,
      "enterpriseSessionCredentialCustodyForClient"
    );
    const cookieCalls = propertyCalls(ast, "sessionCookieHeader");

    return (
      classifiers.length === 1 &&
      cookieCalls.length === 1 &&
      guardedByCustody(cookieCalls[0], ast, "sessionCredentialCustody") &&
      responseUsesCustody(ast, "sessionCredentialCustody")
    );
  });
  const nodeClassifiers = namedCalls(
    asts.nodeRouteSource,
    "enterpriseSessionCredentialCustodyForClient"
  );
  const nodeCookieCalls = namedCalls(
    asts.nodeRouteSource,
    "setEnterpriseSessionTokenCookie"
  );

  return {
    valid:
      workerValid &&
      recordsEqual(
        successfulRouteResponseKeys(
          asts.invitationRouteSource,
          "/api/enterprise/auth/accept-invitation"
        ),
        ["auth", "success"]
      ) &&
      nodeClassifiers.length === 1 &&
      nodeCookieCalls.length === 1 &&
      guardedByCustody(nodeCookieCalls[0], asts.nodeRouteSource, "custody") &&
      responseUsesCustody(asts.nodeRouteSource, "custody")
  };
}

function successfulRouteResponseKeys(ast, routePath) {
  let keys = [];

  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "post" &&
      ts.isStringLiteral(node.arguments[0]) &&
      node.arguments[0].text === routePath &&
      node.arguments[1]
    ) {
      function visitHandler(handlerNode) {
        if (
          ts.isCallExpression(handlerNode) &&
          ts.isPropertyAccessExpression(handlerNode.expression) &&
          handlerNode.expression.name.text === "json" &&
          ts.isObjectLiteralExpression(handlerNode.arguments[0])
        ) {
          const names = handlerNode.arguments[0].properties
            .map((property) =>
              "name" in property &&
              (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))
                ? property.name.text
                : ""
            )
            .filter(Boolean)
            .sort();

          if (names.includes("auth") && names.includes("success")) {
            keys = names;
          }
        }
        ts.forEachChild(handlerNode, visitHandler);
      }

      visitHandler(node.arguments[1]);
      return;
    }
    ts.forEachChild(node, visit);
  }

  visit(ast);
  return keys;
}

function sessionProofCustodyEvidence(asts) {
  return [asts.sessionPrimitivesSource, asts.nodeAuthorizationSource].every((ast) => {
    const declaration = functionDeclaration(ast, "requestSessionProof");
    const text = declaration?.getText(ast) ?? "";
    const explicitReturn = text.indexOf("if (explicitProof)");
    const nativeGuard = text.indexOf(
      'enterpriseSessionCredentialCustodyForClient(request) === "native-bearer"'
    );
    const cookieRead = text.indexOf("enterpriseSessionTokenFromCookie(request)");

    return explicitReturn >= 0 && nativeGuard > explicitReturn && cookieRead > nativeGuard;
  });
}

function observationEvidence(ast) {
  const declaration = functionDeclaration(ast, "scheduleRequestObservation");
  const text = declaration?.getText(ast) ?? "";
  const jsonCalls = [];

  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === "JSON" &&
      node.expression.name.text === "stringify"
    ) {
      jsonCalls.push(node);
    }
    ts.forEachChild(node, visit);
  }

  visit(ast);
  const jsonObject = jsonCalls[0]?.arguments[0];
  const properties = jsonObject && ts.isObjectLiteralExpression(jsonObject)
    ? jsonObject.properties
        .flatMap((property) => {
          if (!ts.isPropertyAssignment(property) || !property.name) return [];
          const name = ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)
            ? property.name.text
            : property.name.getText(ast);
          return [[name, property.initializer.getText(ast)]];
        })
        .sort(compareJson)
    : [];
  const expectedProperties = [
    ["durationMs", "Math.max(0, Date.now() - input.startedAt)"],
    ["identityContext", '"enterprise_audit_log"'],
    ["level", '"info"'],
    ["method", "input.method.trim().toUpperCase()"],
    ["path", "workerObservationRouteId(input.routeTemplate)"],
    ["releaseChannel", "input.config.releaseChannel"],
    ["requestId", "input.requestId"],
    ["service", "input.serviceName"],
    ["status", "input.status"],
    ["timestamp", "new Date().toISOString()"]
  ].sort(compareJson);

  const routeClassifier = functionDeclaration(ast, "workerObservationRouteId");
  const routeClassifierText = routeClassifier?.getText(ast) ?? "";
  const routeTemplatePatternText =
    variableDeclaration(ast, "workerObservationRouteTemplatePattern")?.getText(ast) ?? "";
  const sensitiveRoutePatternText =
    variableDeclaration(ast, "workerObservationSensitiveRoutePattern")?.getText(ast) ?? "";

  return {
    methodNormalized: text.includes("input.method.trim().toUpperCase()"),
    routeClassification:
      routeTemplatePatternText.includes("{0,239}") &&
      sensitiveRoutePatternText.includes("sk-") &&
      sensitiveRoutePatternText.includes("AIza") &&
      sensitiveRoutePatternText.includes("ghp_") &&
      sensitiveRoutePatternText.includes("github_pat_") &&
      sensitiveRoutePatternText.includes("(?:AKIA|ASIA)") &&
      routeClassifierText.includes("routeTemplate?.trim()") &&
      routeClassifierText.includes("workerPreRoutingObservationRouteId") &&
      routeClassifierText.includes("workerUnmatchedObservationRouteId") &&
      routeClassifierText.includes("workerObservationRouteTemplatePattern.test(candidate)") &&
      routeClassifierText.includes("!workerObservationSensitiveRoutePattern.test(candidate)") &&
      routeClassifierText.includes("redactEnterpriseKnownCredentialText(") &&
      routeClassifierText.includes(": workerUnmatchedObservationRouteId") &&
      !text.includes("new URL("),
    schema: recordsEqual(properties, expectedProperties),
    scheduled:
      text.includes("input.context.waitUntil(") &&
      text.includes("Promise.resolve().then(() => {")
  };
}

function responseHeaderEvidence(ast) {
  const baseline = functionDeclaration(ast, "applyWorkerSecurityHeaders");
  const enterprise = functionDeclaration(ast, "applyEnterpriseHeaders");
  const headerRecords = [];

  if (baseline?.body) {
    function visit(node) {
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === "set" &&
        node.arguments.length === 2 &&
        ts.isStringLiteral(node.arguments[0])
      ) {
        headerRecords.push([
          node.arguments[0].text,
          node.arguments[1].getText(ast)
        ]);
      }
      ts.forEachChild(node, visit);
    }
    visit(baseline.body);
  }

  const expectedRecords = Object.entries(expectedSecurityHeaders).sort(compareJson);
  const enterpriseText = enterprise?.getText(ast) ?? "";
  const baselineCallIndex = enterpriseText.indexOf(
    "applyWorkerSecurityHeaders(response, config.frameAncestors);"
  );
  const enterpriseHeaderIndex = enterpriseText.indexOf(
    'response.headers.set("X-Digentra-Edge"'
  );

  return {
    baselineDominatesEnterprise:
      baselineCallIndex >= 0 && enterpriseHeaderIndex > baselineCallIndex,
    headers: headerRecords.sort(compareJson),
    valid: recordsEqual(headerRecords.sort(compareJson), expectedRecords)
  };
}

function unhandledErrorEvidence(ast) {
  const declaration = functionDeclaration(ast, "workerUnhandledErrorResponse");
  const text = declaration?.getText(ast) ?? "";
  const safeJsonIndex = text.indexOf("const response = safeJson(");
  const baselineIndex = text.indexOf("applyWorkerSecurityHeaders(response");
  const requestIdIndex = text.indexOf(
    'response.headers.set("X-Digentra-Request-Id", input.requestId);'
  );
  const hstsIndex = text.indexOf("applyWorkerHstsHeader(response");
  const enterpriseIndex = text.indexOf(
    "applyEnterpriseHeaders(response, input.config, input.requestId);"
  );
  const returnIndex = text.lastIndexOf("return response;");
  const requiredLogFragments = [
    "durationMs: Math.max(0, Date.now() - input.startedAt)",
    'error: "api_worker_unhandled_error"',
    'identityContext: "enterprise_audit_log"',
    'level: "error"',
    "method: input.request.method.trim().toUpperCase()",
    "path: workerObservationRouteId(input.routeTemplate)",
    "status: 500",
    "timestamp: new Date().toISOString()"
  ];

  return {
    valid:
      Boolean(declaration) &&
      requiredLogFragments.every((fragment) => text.includes(fragment)) &&
      !text.includes("new URL(input.request.url).pathname") &&
      safeJsonIndex >= 0 &&
      baselineIndex > safeJsonIndex &&
      requestIdIndex > baselineIndex &&
      hstsIndex > requestIdIndex &&
      text.includes('new URL(input.request.url).protocol === "https:"') &&
      text.includes("!input.config || input.config.isProduction") &&
      enterpriseIndex > hstsIndex &&
      returnIndex > enterpriseIndex
  };
}

function safeErrorTypeEvidence(ast) {
  const declaration = functionDeclaration(ast, "safeErrorType");

  if (!declaration?.body) {
    return { forbiddenReferences: ["missing"], valid: false };
  }

  const forbiddenReferences = [];
  const returnExpressions = [];

  function visit(node) {
    if (
      ts.isPropertyAccessExpression(node) &&
      ["cause", "message", "stack"].includes(node.name.text)
    ) {
      forbiddenReferences.push(node.name.text);
    }
    if (
      ts.isCallExpression(node) &&
      ((ts.isIdentifier(node.expression) && node.expression.text === "String") ||
        (ts.isPropertyAccessExpression(node.expression) &&
          ts.isIdentifier(node.expression.expression) &&
          node.expression.expression.text === "JSON" &&
          node.expression.name.text === "stringify")) &&
      node.arguments.some((argument) => argument.getText(ast) === "error")
    ) {
      forbiddenReferences.push(node.expression.getText(ast));
    }
    if (ts.isReturnStatement(node) && node.expression) {
      returnExpressions.push(node.expression.getText(ast));
    }
    ts.forEachChild(node, visit);
  }

  visit(declaration.body);

  return {
    forbiddenReferences: [...new Set(forbiddenReferences)].sort(),
    valid:
      forbiddenReferences.length === 0 &&
      returnExpressions.length === 1 &&
      returnExpressions[0] ===
        "error instanceof Error && error.name ? error.name : typeof error"
  };
}

function workerOnErrorEvidence(ast) {
  const calls = [];

  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === "app" &&
      node.expression.name.text === "onError"
    ) {
      calls.push(node);
    }
    ts.forEachChild(node, visit);
  }

  visit(ast);
  const text = calls[0]?.getText(ast) ?? "";
  const requiredFragments = [
    "return workerUnhandledErrorResponse({",
    'config: c.get("config") as ApiWorkerConfig | undefined',
    "error,",
    "request: c.req.raw,",
    'requestId: c.get("requestId") ?? requestIdFor(c.req.raw)',
    "routeTemplate: routePath(c, -1),",
    "safeErrorType,",
    "serviceName,",
    'startedAt: c.get("startedAt") ?? Date.now()'
  ];

  return {
    count: calls.length,
    valid:
      calls.length === 1 &&
      namedCalls(ast, "workerUnhandledErrorResponse").length === 1 &&
      requiredFragments.every((fragment) => text.includes(fragment))
  };
}

function observationCallEvidence(ast) {
  const calls = namedCalls(ast, "scheduleRequestObservation");
  const records = calls.map((call) => {
    const argument = call.arguments[0];
    if (!ts.isObjectLiteralExpression(argument)) return [];

    return argument.properties
      .flatMap((property) => {
        if (!ts.isPropertyAssignment(property) && !ts.isShorthandPropertyAssignment(property)) {
          return [];
        }
        const name = property.name.getText(ast);
        const value = ts.isShorthandPropertyAssignment(property)
          ? property.name.text
          : property.initializer.getText(ast);
        return [[name, value]];
      })
      .sort(compareJson);
  });
  const expectedNames = [
    "config",
    "context",
    "method",
    "requestId",
    "routeTemplate",
    "serviceName",
    "startedAt",
    "status"
  ].sort();

  return {
    calls: calls.length,
    routeTemplates: records.flatMap((record) =>
      record
        .filter(([name]) => name === "routeTemplate")
        .map(([, value]) => value)
    ),
    valid:
      calls.length === 2 &&
      records.every(
        (record) =>
          recordsEqual(
            record.map(([name]) => name).sort(),
            expectedNames
          ) &&
          record.some(([name, value]) => name === "method" && value.includes("method")) &&
          record.some(([name, value]) => name === "serviceName" && value === "serviceName")
      ) &&
      records.some((record) =>
        record.some(
          ([name, value]) =>
            name === "routeTemplate" && value === "workerPreRoutingObservationRouteId"
        )
      ) &&
      records.some((record) =>
        record.some(
          ([name, value]) => name === "routeTemplate" && value === "routePath(c, -1)"
        )
      )
  };
}

function clientGuardEvidence(ast, source) {
  const enterpriseHeadersDeclaration = functionDeclaration(ast, "enterpriseHeaders");
  const sessionRetryDeclaration = functionDeclaration(ast, "headersWithRuntimeSession");
  const isNativeGuard = (statement, requiredStatement) =>
    ts.isIfStatement(statement) &&
    statement.expression.getText(ast) === "!isBrowserRuntime()" &&
    statement.thenStatement.getText(ast).includes(requiredStatement);
  const initialTopLevelGuards =
    enterpriseHeadersDeclaration?.body?.statements.filter((statement) =>
      isNativeGuard(
        statement,
        'headers[enterpriseNativeClientPlatformHeader] = "native"'
      )
    ) ?? [];
  const retryTopLevelGuards =
    sessionRetryDeclaration?.body?.statements.filter((statement) =>
      isNativeGuard(
        statement,
        'nextHeaders.set(enterpriseNativeClientPlatformHeader, "native")'
      )
    ) ?? [];
  const identifierOccurrences = source.match(/enterpriseNativeClientPlatformHeader/g)?.length ?? 0;

  return {
    guardedUses: initialTopLevelGuards.length + retryTopLevelGuards.length,
    initialTopLevelGuards: initialTopLevelGuards.length,
    retryTopLevelGuards: retryTopLevelGuards.length,
    valid:
      initialTopLevelGuards.length === 1 &&
      retryTopLevelGuards.length === 1 &&
      identifierOccurrences === 3
  };
}

function requestIdEvidence(ast) {
  const declaration = functionDeclaration(ast, "requestIdFor");
  const text = declaration?.getText(ast) ?? "";
  const requestIdPattern = ast.statements.find(
    (statement) =>
      ts.isVariableStatement(statement) &&
      statement.declarationList.declarations.some(
        (declaration) =>
          ts.isIdentifier(declaration.name) &&
          declaration.name.text === "workerRequestIdPattern"
      )
  );
  const sensitivePattern = ast.statements.find(
    (statement) =>
      ts.isVariableStatement(statement) &&
      statement.declarationList.declarations.some(
        (declaration) =>
          ts.isIdentifier(declaration.name) &&
          declaration.name.text === "workerSensitiveRequestIdPattern"
      )
  );
  const sensitivePatternDeclaration = sensitivePattern?.declarationList.declarations.find(
    (declaration) =>
      ts.isIdentifier(declaration.name) &&
      declaration.name.text === "workerSensitiveRequestIdPattern"
  );
  const sensitivePatternLiteral = sensitivePatternDeclaration?.initializer;
  let sensitiveRegex;

  if (sensitivePatternLiteral && ts.isRegularExpressionLiteral(sensitivePatternLiteral)) {
    const raw = sensitivePatternLiteral.getText(ast);
    const delimiter = raw.lastIndexOf("/");

    try {
      sensitiveRegex = new RegExp(raw.slice(1, delimiter), raw.slice(delimiter + 1));
    } catch {
      sensitiveRegex = undefined;
    }
  }

  const embeddedCredentialShapes = [
    `traceAIza${"a".repeat(24)}`,
    `traceghp_${"a".repeat(36)}`,
    `tracegithub_pat_${"a".repeat(16)}_${"b".repeat(20)}`,
    `traceAKIA${"A".repeat(16)}`,
    `traceASIA${"A".repeat(16)}`
  ];
  const embeddedCredentialCoverage = Boolean(
    sensitiveRegex &&
      embeddedCredentialShapes.every((candidate) => {
        sensitiveRegex.lastIndex = 0;
        return sensitiveRegex.test(candidate);
      })
  );

  return {
    embeddedCredentialCoverage,
    valid:
      Boolean(declaration && requestIdPattern && sensitivePattern) &&
      embeddedCredentialCoverage &&
      text.includes('request.headers.get("X-Digentra-Request-Id")?.trim()') &&
      text.includes("workerRequestIdPattern.test(candidate)") &&
      text.includes("!workerSensitiveRequestIdPattern.test(candidate)") &&
      text.includes('`api_${crypto.randomUUID()}`')
  };
}

function positiveExpectation(ast, input, scope = ast) {
  let matched = false;

  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === input.matcher &&
      !node.expression.expression.getText(ast).includes(".not")
    ) {
      const text = node.getText(ast);

      if (
        text.includes(input.actual) &&
        (input.expected === undefined || text.includes(input.expected))
      ) {
        matched = true;
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(scope);
  return matched;
}

function directTestCallback(ast, title) {
  let callback;

  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      ["it", "test"].includes(node.expression.text) &&
      (ts.isStringLiteral(node.arguments[0]) ||
        ts.isNoSubstitutionTemplateLiteral(node.arguments[0])) &&
      node.arguments[0].text === title &&
      (ts.isArrowFunction(node.arguments[1]) || ts.isFunctionExpression(node.arguments[1]))
    ) {
      callback = node.arguments[1];
      return;
    }
    ts.forEachChild(node, visit);
  }

  visit(ast);
  return callback;
}

function focusedExecutionEvidence(commandPaths) {
  const normalized = [...new Set(commandPaths ?? [])].sort();
  const missing = requiredFocusedTestPaths.filter((testPath) => !normalized.includes(testPath));

  return { missing, valid: missing.length === 0 };
}

function literalExpressionValue(node) {
  if (!node) return undefined;
  if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) {
    return literalExpressionValue(node.expression);
  }
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (ts.isArrayLiteralExpression(node)) {
    return node.elements.map((element) => literalExpressionValue(element));
  }
  if (ts.isObjectLiteralExpression(node)) {
    const result = {};
    for (const property of node.properties) {
      if (!ts.isPropertyAssignment(property)) return undefined;
      const name =
        ts.isIdentifier(property.name) ||
        ts.isStringLiteral(property.name) ||
        ts.isNumericLiteral(property.name)
          ? property.name.text
          : undefined;
      if (!name) return undefined;
      result[name] = literalExpressionValue(property.initializer);
    }
    return result;
  }

  return undefined;
}

const expectedGeneratedSessionIssuanceContract = {
  browser: {
    custody: "browser-cookie",
    responseBodySessionToken: false,
    responseCookie: "__Host-digentra-enterprise-session-token"
  },
  native: {
    custody: "native-bearer",
    requestHeaderValue: "native",
    responseBodyPath: "auth.sessionToken",
    responseBodySessionToken: true,
    responseCookie: false
  },
  paths: [
    "/api/enterprise/auth/accept-invitation",
    "/api/enterprise/auth/demo-session",
    "/api/enterprise/auth/sso-session"
  ],
  selectorHeader: "X-Digentra-Client-Platform",
  unclassified: "browser-cookie"
};

function generatedContractEvidence(ast) {
  const contract = literalExpressionValue(
    variableDeclaration(ast, "ENTERPRISE_SESSION_ISSUANCE_CONTRACT")?.initializer
  );
  const source = ast.getText();
  const exports = exportManifest(ast);
  const requiredTypes = [
    "EnterpriseBrowserSessionAuth",
    "EnterpriseNativeSessionAuth",
    "EnterpriseSessionIssuanceClientResult",
    "EnterpriseSessionIssuancePath"
  ];
  const clientResult = typeAliasDeclaration(
    ast,
    "EnterpriseSessionIssuanceClientResult"
  );
  const clientResultMembers = clientResult && ts.isUnionTypeNode(clientResult.type)
    ? clientResult.type.types.map(typeLiteralPropertyNames)
    : [];

  return {
    valid:
      recordsEqual(contract, expectedGeneratedSessionIssuanceContract) &&
      requiredTypes.every((name) => exports.types.includes(name)) &&
      source.includes('Omit<Auth, "sessionToken"> & { sessionToken?: never }') &&
      source.includes('Omit<Auth, "sessionToken"> & { sessionToken: string }') &&
      recordsEqual(clientResultMembers, [
        ["auth", "success"],
        ["auth", "success"]
      ]) &&
      source.includes("(typeof ENTERPRISE_SESSION_ISSUANCE_CONTRACT.paths)[number]")
  };
}

function openApiCustodyEvidence(source) {
  try {
    const openApi = JSON.parse(source);
    const routes = [
      ["/api/enterprise/auth/accept-invitation", "200"],
      ["/api/enterprise/auth/demo-session", "201"],
      ["/api/enterprise/auth/sso-session", "201"]
    ];
    const expectedParameter = {
      description:
        "Set to native only by non-browser clients to receive auth.sessionToken instead of a browser session cookie.",
      in: "header",
      name: "X-Digentra-Client-Platform",
      required: false,
      schema: { enum: ["native"], type: "string" }
    };
    const expectedCustody = {
      browser: {
        responseBodySessionToken: false,
        responseCookie: "__Host-digentra-enterprise-session-token"
      },
      native: {
        requestHeaderValue: "native",
        responseBodyPath: "auth.sessionToken",
        responseCookie: false
      },
      selectorHeader: "X-Digentra-Client-Platform",
      unclassified: "browser"
    };
    const validRoutes = routes.every(([route, status]) => {
      const operation = openApi.paths?.[route]?.post;
      const response = operation?.responses?.[status];

      return (
        operation?.parameters?.some((parameter) => recordsEqual(parameter, expectedParameter)) &&
        response?.content?.["application/json"]?.schema?.$ref ===
          "#/components/schemas/EnterpriseSessionIssuanceSuccessEnvelope" &&
        response?.headers?.["Set-Cookie"]?.schema?.type === "string" &&
        recordsEqual(operation?.["x-digentra-session-credential-custody"], expectedCustody)
      );
    });
    const schemas = openApi.components?.schemas ?? {};
    const safeAuthProperties = {
      session: { additionalProperties: true, type: "object" },
      snapshot: { additionalProperties: true, type: "object" },
      ssoEvaluation: { additionalProperties: true, type: "object" }
    };
    const expectedBrowserSchema = {
      allOf: [
        { $ref: "#/components/schemas/EnterpriseSuccessEnvelope" },
        {
          additionalProperties: false,
          properties: {
            auth: {
              additionalProperties: false,
              not: { required: ["sessionToken"] },
              properties: safeAuthProperties,
              required: ["session", "snapshot"],
              type: "object"
            },
            success: { const: true }
          },
          required: ["success", "auth"],
          type: "object"
        }
      ]
    };
    const expectedNativeSchema = {
      allOf: [
        { $ref: "#/components/schemas/EnterpriseSuccessEnvelope" },
        {
          additionalProperties: false,
          properties: {
            auth: {
              additionalProperties: false,
              properties: {
                ...safeAuthProperties,
                sessionToken: { minLength: 1, readOnly: true, type: "string" }
              },
              required: ["session", "snapshot", "sessionToken"],
              type: "object"
            },
            success: { const: true }
          },
          required: ["success", "auth"],
          type: "object"
        }
      ]
    };

    return {
      valid:
        validRoutes &&
        recordsEqual(
          schemas.EnterpriseBrowserSessionSuccessEnvelope,
          expectedBrowserSchema
        ) &&
        recordsEqual(
          schemas.EnterpriseNativeSessionSuccessEnvelope,
          expectedNativeSchema
        ) &&
        recordsEqual(schemas.EnterpriseSessionIssuanceSuccessEnvelope, {
          oneOf: [
            { $ref: "#/components/schemas/EnterpriseBrowserSessionSuccessEnvelope" },
            { $ref: "#/components/schemas/EnterpriseNativeSessionSuccessEnvelope" }
          ]
        })
    };
  } catch {
    return { valid: false };
  }
}

function typeCheckerOwnership(input) {
  const virtualSources = new Map(
    Object.entries(files).map(([field, fileName]) => [fileName, input[field]])
  );
  const normalize = (fileName) => path.posix.normalize(fileName.replaceAll("\\", "/"));
  const options = {
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Node10,
    noLib: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ES2022
  };
  const host = {
    fileExists(fileName) {
      return virtualSources.has(normalize(fileName));
    },
    getCanonicalFileName(fileName) {
      return normalize(fileName);
    },
    getCurrentDirectory() {
      return "/";
    },
    getDefaultLibFileName() {
      return "/lib.d.ts";
    },
    getNewLine() {
      return "\n";
    },
    getSourceFile(fileName, languageVersion) {
      const normalized = normalize(fileName);
      const source = virtualSources.get(normalized);
      return source === undefined
        ? undefined
        : ts.createSourceFile(normalized, source, languageVersion, true, ts.ScriptKind.TS);
    },
    readFile(fileName) {
      return virtualSources.get(normalize(fileName));
    },
    useCaseSensitiveFileNames() {
      return true;
    },
    writeFile() {}
  };
  const program = ts.createProgram([...virtualSources.keys()], options, host);
  const checker = program.getTypeChecker();
  const mismatches = [];
  let resolvedReferences = 0;

  for (const [fileName] of virtualSources) {
    const ast = program.getSourceFile(fileName);
    if (!ast) {
      mismatches.push(`${fileName}:missing_source`);
      continue;
    }

    function visit(node) {
      if (ts.isIdentifier(node) && ownedNames.has(node.text)) {
        const expectedOwner = ownerByName.get(node.text);
        if (fileName === expectedOwner) {
          ts.forEachChild(node, visit);
          return;
        }

        let symbol = checker.getSymbolAtLocation(node);
        if (symbol?.flags & ts.SymbolFlags.Alias) {
          try {
            symbol = checker.getAliasedSymbol(symbol);
          } catch {
            symbol = undefined;
          }
        }

        const declarationPaths = [
          ...new Set(
            (symbol?.declarations ?? []).map((declaration) =>
              normalize(declaration.getSourceFile().fileName)
            )
          )
        ];
        if (declarationPaths.length !== 1 || declarationPaths[0] !== expectedOwner) {
          mismatches.push(`${fileName}:${node.text}`);
        } else {
          resolvedReferences += 1;
        }
      }
      ts.forEachChild(node, visit);
    }

    visit(ast);
  }

  return {
    mismatches: [...new Set(mismatches)].sort(),
    resolvedReferences
  };
}

function testEvidence(asts, input) {
  const failures = [];
  const counts = {};

  for (const [field, expectedTitles] of Object.entries(requiredTestTitles)) {
    if (expectedTitles.length === 0) continue;
    const titles = directTestTitles(asts[field]);
    counts[field] = titles.length;
    for (const title of expectedTitles) {
      if (!titles.includes(title)) failures.push(`${field}:${title}`);
    }
  }

  const requiredFragments = {
    apiContractTestSource: [
      "ENTERPRISE_SESSION_ISSUANCE_CONTRACT",
      'expect(browser).not.toHaveProperty("custody")',
      '.toEqualTypeOf<"auth" | "success">()',
      "satisfies EnterpriseSessionIssuanceClientResult<Auth>"
    ],
    apiCustodyTestSource: [
      '"x-digentra-session-credential-custody"',
      '"#/components/schemas/EnterpriseSessionIssuanceSuccessEnvelope"',
      "expectedBrowserSchema",
      "expectedNativeSchema",
      'not: { required: ["sessionToken"] }',
      'required: ["session", "snapshot", "sessionToken"]'
    ],
    clientRuntimeSource: [
      'headers[enterpriseNativeClientPlatformHeader] = "native"',
      'nextHeaders.set(enterpriseNativeClientPlatformHeader, "native")'
    ],
    clientRuntimeTestSource: [
      'runtime.enterpriseHeaders(true, { includeSession: false })',
      'expect(headers.get("x-digentra-client-platform")).toBe("native")',
      'expect(headers.get("x-digentra-session-id")).toBeNull()'
    ],
    clientAuthBootstrapTestSource: [
      '"/api/enterprise/auth/accept-invitation"',
      '"/api/enterprise/auth/demo-session"',
      '"/api/enterprise/auth/sso-session"',
      'expect(requests[0].headers.get("x-digentra-client-platform")).toBe("native")',
      'expect(requests[0].headers.get("x-digentra-session-id")).toBeNull()',
      'expect(requests[0].headers.get("x-digentra-session-token")).toBeNull()'
    ],
    invitationRouteTestSource: [
      "expect(JSON.stringify(body)).not.toContain(acceptedResult().sessionToken)",
      '"X-Digentra-Client-Platform": "native"',
      'expect(harness.responseHeaders.has("Set-Cookie")).toBe(false)',
      'expect(body).not.toHaveProperty("result")'
    ],
    invitationWriteModelTestSource: [
      "replays the exact accepted session token after a lost response without credential reissue",
      "not.toContain(sessionToken)",
      "credential_recovery_token_update",
      'toBe("ROLLBACK")'
    ],
    nodeCookieTestSource: [
      "setEnterpriseSessionTokenCookie(responseMock().response, auth as never)",
      "Enterprise session credential delivery invariant failed"
    ],
    nodeRepositorySource: [
      "assertEnterpriseSessionCredentialDelivery(resultWithToken)"
    ],
    nodeRouteTestSource: [
      'not.toHaveProperty("auth.sessionToken")',
      '"x-digentra-client-platform": "native"',
      'expect(headers.has("Set-Cookie")).toBe(false)'
    ],
    nodeAuthorizationTestSource: [
      '"x-digentra-client-platform": "native"',
      'toThrow("Signed enterprise session proof is required.")'
    ],
    requestObservationTestSource: [
      'identityContext: "enterprise_audit_log"',
      'method: "POST"',
      'level: "info"',
      '"/users/alice@example.com"',
      'Array.from({ length: 5 }, () => "/[unmatched]")'
    ],
    requestPrimitivesTestSource: [
      '`sk-proj-${"a".repeat(32)}`',
      '`dst1.${"a".repeat(32)}.${"b".repeat(43)}`',
      '`traceAIza${"a".repeat(24)}`',
      '`traceghp_${"a".repeat(36)}`',
      '`tracegithub_pat_${"a".repeat(16)}_${"b".repeat(20)}`',
      '`traceAKIA${"A".repeat(16)}`',
      '`traceASIA${"A".repeat(16)}`',
      'toMatch(/^api_[0-9a-f-]{36}$/)'
    ],
    responsePrimitivesTestSource: [
      '"object-src \'none\'"',
      '"Cross-Origin-Opener-Policy"',
      '"X-Content-Type-Options"'
    ],
    sessionPolicyTestSource: [
      "Sec-Fetch-Dest",
      "Sec-Fetch-Mode",
      "Sec-Fetch-Site",
      "not.toHaveProperty(\"sessionToken\")",
      "fails closed when issued session credentials are missing, blank, inactive, or expired",
      "projects only the explicit auth response allowlist",
      'accessToken: "access-token-must-not-escape"',
      'idToken: "id-token-must-not-escape"',
      'refreshToken: "refresh-token-must-not-escape"'
    ],
    sessionPrimitivesTestSource: [
      '"X-Digentra-Client-Platform": "native"',
      ").toBeUndefined()"
    ],
    ssoRecoveryTestSource: [
      "expect(JSON.stringify(completion?.responseBody)).not.toContain(sessionToken)",
      "expect(completion?.recovery?.ciphertext).not.toContain(sessionToken)",
      "expect(recovered).toBe(sessionToken)",
      'code: "sso_session_credential_recovery_authority_mismatch"',
      'code: "sso_session_credential_recovery_conflict"'
    ],
    ssoRouteTestSource: [
      "expect(JSON.stringify(body)).not.toContain(authResult().sessionToken)",
      '"X-Digentra-Client-Platform": "native"',
      'expect(harness.responseHeaders.has("Set-Cookie")).toBe(false)',
      'expect(snapshotHarness.responseHeaders.has("Set-Cookie")).toBe(false)'
    ],
    ssoWriteModelTestSource: [
      "expect(retry.sessionToken).toBe(first.sessionToken)",
      "await secondReachedEmailLock",
      "expect(first.sessionToken).toBe(second.sessionToken)",
      'query.text.includes("credential_recovery_token_update")',
      '"session.credential_recovered"',
      'toBe("ROLLBACK")'
    ],
    unhandledErrorTestSource: [
      'error: "api_worker_unhandled_error"',
      'identityContext: "enterprise_audit_log"',
      '"sensitive database failure detail"',
      'expect(entry.path).toBe("/[unmatched]")',
      "not.toContain(secretPath)"
    ],
    workerTestSource: [
      'error: "internal_error"',
      'identityContext: "enterprise_audit_log"',
      '"sensitive database failure detail"'
    ]
  };

  for (const [field, fragments] of Object.entries(requiredFragments)) {
    for (const fragment of fragments) {
      if (!input[field].includes(fragment)) failures.push(`${field}:fragment:${fragment}`);
    }
  }

  const configFailureHstsTest = directTestCallback(
    asts.unhandledErrorTestSource,
    "keeps HTTPS security headers when configuration failed before middleware setup"
  );
  if (
    !configFailureHstsTest ||
    !positiveExpectation(asts.unhandledErrorTestSource, {
      actual: 'response.headers.get("Strict-Transport-Security")',
      expected: '"includeSubDomains"',
      matcher: "toContain"
    }, configFailureHstsTest)
  ) {
    failures.push("unhandledErrorTestSource:hsts_positive_expectation");
  }

  return { counts, failures, valid: failures.length === 0 };
}

export function analyzeRuntimeResponseBoundaries(input) {
  const asts = Object.fromEntries(
    Object.entries(files).map(([field, fileName]) => [
      field,
      sourceFile(fileName, input[field] ?? "")
    ])
  );
  const violations = [];
  const sessionEvidence = sessionPolicyEvidence(asts.sessionPolicySource);
  const credentialDelivery = credentialDeliveryEvidence(asts);
  const invitationCredentialAuthority = invitationCredentialAuthorityEvidence(asts);
  const sessionConsumers = sessionConsumerCustodyEvidence(asts);
  const sessionProofCustody = sessionProofCustodyEvidence(asts);
  const observation = observationEvidence(asts.requestObservationSource);
  const requestId = requestIdEvidence(asts.requestPrimitivesSource);
  const responseHeaders = responseHeaderEvidence(asts.responsePrimitivesSource);
  const unhandledError = unhandledErrorEvidence(asts.unhandledErrorSource);
  const safeErrorType = safeErrorTypeEvidence(asts.workerSource);
  const onError = workerOnErrorEvidence(asts.workerSource);
  const observationCalls = observationCallEvidence(asts.workerSource);
  const clientGuard = clientGuardEvidence(
    asts.clientRuntimeSource,
    input.clientRuntimeSource
  );
  const focusedExecution = focusedExecutionEvidence(input.behaviorTestCommandPaths);
  const openApiCustody = openApiCustodyEvidence(input.openApiSource);
  const generatedContract = generatedContractEvidence(asts.apiContractSource);
  const tests = testEvidence(asts, input);
  const typeChecker = typeCheckerOwnership(input);

  for (const [field, expectedDigest] of Object.entries(expectedRawSourceDigests)) {
    if (digest(input[field]) !== expectedDigest) {
      violations.push(`${field.replace(/Source$/, "")}_source_digest_mismatch`);
    }
  }

  if (
    !recordsEqual(
      declarationManifest(asts.sessionPolicySource),
      expectedSessionDeclarations
    ) ||
    !recordsEqual(exportManifest(asts.sessionPolicySource), expectedSessionExports)
  ) {
    violations.push("session_owner_manifest_mismatch");
  }
  if (!recordsEqual(exportManifest(asts.requestObservationSource), expectedObservationExports)) {
    violations.push("request_observation_export_manifest_mismatch");
  }
  if (!recordsEqual(exportManifest(asts.responsePrimitivesSource), expectedResponseExports)) {
    violations.push("response_primitives_export_manifest_mismatch");
  }
  if (!recordsEqual(exportManifest(asts.unhandledErrorSource), expectedUnhandledErrorExports)) {
    violations.push("unhandled_error_export_manifest_mismatch");
  }
  if (!recordsEqual(exportManifest(asts.ssoRecoverySource), expectedSsoRecoveryExports)) {
    violations.push("sso_credential_recovery_owner_manifest_mismatch");
  }
  if (!sessionEvidence.browserDominance) {
    violations.push("session_browser_dominance_mismatch");
  }
  if (!sessionEvidence.nativeClassification) {
    violations.push("session_native_classification_mismatch");
  }
  if (!sessionEvidence.tokenProjection) {
    violations.push("session_token_projection_mismatch");
  }
  if (!sessionEvidence.credentialValidation || !credentialDelivery.valid) {
    violations.push("session_credential_delivery_mismatch");
  }
  if (!credentialDelivery.recoveryValid) {
    violations.push("session_credential_recovery_mismatch");
  }
  if (!invitationCredentialAuthority.valid) {
    violations.push("invitation_credential_authority_mismatch");
  }
  if (!sessionConsumers.valid) {
    violations.push("session_cookie_custody_mismatch");
  }
  if (!sessionProofCustody) {
    violations.push("session_proof_custody_mismatch");
  }
  if (!observation.schema) {
    violations.push("request_observation_schema_mismatch");
  }
  if (!observation.routeClassification) {
    violations.push("request_observation_route_classification_mismatch");
  }
  if (!observation.methodNormalized) {
    violations.push("request_method_normalization_mismatch");
  }
  if (!requestId.valid) {
    violations.push("request_id_normalization_mismatch");
  }
  if (!observation.scheduled) {
    violations.push("request_observation_scheduling_mismatch");
  }
  if (!responseHeaders.valid || !responseHeaders.baselineDominatesEnterprise) {
    violations.push("response_security_headers_mismatch");
  }
  if (!onError.valid) {
    violations.push("worker_on_error_flow_mismatch");
  }
  if (!unhandledError.valid) {
    violations.push("worker_on_error_flow_mismatch");
  }
  if (!safeErrorType.valid) {
    violations.push("worker_error_type_redaction_mismatch");
  }
  if (!observationCalls.valid) {
    violations.push("worker_observation_call_manifest_mismatch");
  }
  if (!clientGuard.valid) {
    violations.push("client_native_header_guard_mismatch");
  }
  if (!focusedExecution.valid) {
    violations.push("focused_test_execution_manifest_mismatch");
  }
  if (!openApiCustody.valid) {
    violations.push("session_openapi_contract_mismatch");
  }
  if (!generatedContract.valid) {
    violations.push("session_generated_contract_mismatch");
  }

  const sessionConsumerImports = [
    [
      asts.invitationRouteSource,
      sessionPolicyModule,
      ["enterpriseSessionCredentialCustodyForClient", "enterpriseSessionResponseForClient"]
    ],
    [
      asts.ssoRouteSource,
      sessionPolicyModule,
      ["enterpriseSessionCredentialCustodyForClient", "enterpriseSessionResponseForClient"]
    ],
    [
      asts.nodeRouteSource,
      sessionPolicyModule,
      ["enterpriseSessionCredentialCustodyForClient", "enterpriseSessionResponseForClient"]
    ],
    [
      asts.sessionPrimitivesSource,
      sessionPolicyModule,
      [
        "assertEnterpriseSessionCredentialDelivery",
        "enterpriseSessionCredentialCustodyForClient"
      ]
    ],
    [
      asts.nodeAuthorizationSource,
      sessionPolicyModule,
      ["enterpriseSessionCredentialCustodyForClient"]
    ],
    [
      asts.clientRuntimeSource,
      clientSessionPolicyModule,
      ["enterpriseNativeClientPlatformHeader"]
    ]
  ];
  if (
    sessionConsumerImports.some(([ast, moduleSpecifier, names]) =>
      !recordsEqual(
        importRecords(ast, moduleSpecifier),
        names.map((name) => [moduleSpecifier, name, false]).sort(compareJson)
      )
    )
  ) {
    violations.push("session_consumer_import_manifest_mismatch");
  }

  const validatorConsumerImports = [
    [
      asts.invitationWriteModelSource,
      sessionPolicyModule,
      [[sessionPolicyModule, "assertEnterpriseSessionCredentialDelivery", false]]
    ],
    [
      asts.ssoWriteModelSource,
      sessionPolicyModule,
      [[sessionPolicyModule, "assertEnterpriseSessionCredentialDelivery", false]]
    ],
    [
      asts.nodeRepositorySource,
      sessionPolicyModule,
      [[sessionPolicyModule, "assertEnterpriseSessionCredentialDelivery", false]]
    ],
    [
      asts.nodeCookieSource,
      sessionPolicyModule,
      [
        [sessionPolicyModule, "EnterpriseIssuedSessionCredential", true],
        [sessionPolicyModule, "assertEnterpriseSessionCredentialDelivery", false]
      ].sort(compareJson)
    ]
  ];
  if (
    validatorConsumerImports.some(
      ([ast, moduleSpecifier, expected]) =>
        !recordsEqual(importRecords(ast, moduleSpecifier), expected)
    )
  ) {
    violations.push("session_credential_validator_import_manifest_mismatch");
  }

  const sessionCallCounts = {
    invitation: namedCalls(
      asts.invitationRouteSource,
      "enterpriseSessionResponseForClient"
    ).length,
    node: namedCalls(asts.nodeRouteSource, "enterpriseSessionResponseForClient").length,
    sso: namedCalls(asts.ssoRouteSource, "enterpriseSessionResponseForClient").length
  };
  if (
    sessionCallCounts.invitation !== 1 ||
    sessionCallCounts.node !== 1 ||
    sessionCallCounts.sso !== 1
  ) {
    violations.push("session_consumer_call_manifest_mismatch");
  }

  if (
    !recordsEqual(
      importRecords(asts.workerSource, requestObservationModule),
      [
        [requestObservationModule, "scheduleRequestObservation", false],
        [requestObservationModule, "workerPreRoutingObservationRouteId", false]
      ].sort(compareJson)
    ) ||
    !recordsEqual(importRecords(asts.workerSource, responsePrimitivesModule), [
      [responsePrimitivesModule, "applyEnterpriseHeaders", false],
      [responsePrimitivesModule, "defaultCorsHeaders", false],
      [responsePrimitivesModule, "safeJson", false]
    ]) ||
    !recordsEqual(importRecords(asts.workerSource, unhandledErrorModule), [
      [unhandledErrorModule, "workerUnhandledErrorResponse", false]
    ]) ||
    !recordsEqual(
      importRecords(asts.unhandledErrorSource, unhandledObservationModule),
      [[unhandledObservationModule, "workerObservationRouteId", false]]
    ) ||
    !recordsEqual(importRecords(asts.workerSource, "hono/route"), [
      ["hono/route", "routePath", false]
    ])
  ) {
    violations.push("worker_response_import_manifest_mismatch");
  }

  const consumerFields = [
    "apiContractSource",
    "clientRuntimeSource",
    "invitationRouteSource",
    "invitationWriteModelSource",
    "nodeCookieSource",
    "nodeRepositorySource",
    "nodeAuthorizationSource",
    "nodeRouteSource",
    "sessionPrimitivesSource",
    "ssoRouteSource",
    "ssoWriteModelSource",
    "workerSource"
  ];
  const redeclarations = consumerFields.flatMap((field) =>
    ownedRedeclarations(asts[field]).map((name) => `${field}:${name}`)
  );
  if (redeclarations.length > 0) {
    violations.push("owned_runtime_name_redeclaration");
  }

  const ownerFields = [
    "requestPrimitivesSource",
    "requestObservationSource",
    "responsePrimitivesSource",
    "sessionPolicySource",
    "ssoRecoverySource",
    "unhandledErrorSource"
  ];
  if (ownerFields.some((field) => runtimeLoaderViolations(asts[field]).length > 0)) {
    violations.push("runtime_owner_loader_forbidden");
  }
  if (!tests.valid) {
    violations.push("test_evidence_manifest_mismatch");
  }
  if (
    Object.values(asts).some((ast) => ast.parseDiagnostics.length > 0)
  ) {
    violations.push("source_parse_diagnostics_present");
  }
  if (typeChecker.mismatches.length > 0) {
    violations.push("typechecker_owner_mismatch");
  }

  return {
    evidence: {
      clientNativeHeaderGuards: clientGuard.guardedUses,
      clientNativeInitialHeaderGuards: clientGuard.initialTopLevelGuards,
      credentialDeliveryValidatorCalls: credentialDelivery.validatorCallCounts,
      credentialRecoverySql: credentialDelivery.recoverySql,
      credentialRecoveryValid: credentialDelivery.recoveryValid,
      invitationCredentialRecoveryValid:
        credentialDelivery.invitationRecoveryValid,
      rawSessionTokenPersistenceValid:
        credentialDelivery.rawSessionTokenPersistenceValid,
      ssoCredentialRecoveryValid: credentialDelivery.ssoRecoveryValid,
      focusedTestPathsValidated:
        requiredFocusedTestPaths.length - focusedExecution.missing.length,
      focusedTestPathFailures: focusedExecution.missing,
      generatedSessionContractValidated: generatedContract.valid,
      invitationCredentialAuthority: {
        digestValid: invitationCredentialAuthority.digestValid,
        failureBudgetValid: invitationCredentialAuthority.failureBudgetValid,
        generationValid: invitationCredentialAuthority.generationValid,
        rawSqlSinkCount: invitationCredentialAuthority.rawSqlSinks.length,
        testsValid: invitationCredentialAuthority.testsValid
      },
      nativeSessionConsumers:
        sessionConsumerImports.length + validatorConsumerImports.length,
      openApiSessionCustodyValidated: openApiCustody.valid,
      requestIdEmbeddedCredentialShapesValidated:
        requestId.embeddedCredentialCoverage ? 5 : 0,
      requestObservationCalls: observationCalls.calls,
      safeErrorTypeForbiddenReferences: safeErrorType.forbiddenReferences,
      resolvedOwnerReferences: typeChecker.resolvedReferences,
      securityHeaderCount: responseHeaders.headers.length,
      sessionCallCounts,
      sessionPolicyDirectTests:
        tests.counts.sessionPolicyTestSource ?? 0,
      testEvidenceFailures: tests.failures,
      typeCheckerMismatches: typeChecker.mismatches
    },
    valid: violations.length === 0,
    violations: [...new Set(violations)].sort()
  };
}

function replaceFixture(source, target, replacement) {
  const index = source.indexOf(target);
  if (index < 0) return { changed: false, source };

  return {
    changed: true,
    source: source.slice(0, index) + replacement + source.slice(index + target.length)
  };
}

export function checkApiWorkerRuntimeResponseBoundaries(input) {
  const canonical = analyzeRuntimeResponseBoundaries(input);
  const fixtures = [
    {
      code: "invitation_credential_authority_mismatch",
      field: "invitationWriteModelSource",
      label: "invitation_public_code_projection_replaced_with_digest",
      replacement: "acceptanceCode: tokenPreview",
      target: "acceptanceCode: invitationCode"
    },
    {
      code: "invitation_credential_authority_mismatch",
      field: "invitationWriteModelSource",
      label: "invitation_code_entropy_reduced",
      replacement: "new Uint8Array(4)",
      target: "new Uint8Array(16)"
    },
    {
      code: "invitation_credential_authority_mismatch",
      field: "invitationWriteModelSource",
      label: "invitation_code_digest_normalization_removed",
      replacement: "sha256Hex(code.trim())",
      target: "sha256Hex(code.trim().toUpperCase())"
    },
    {
      code: "invitation_credential_authority_mismatch",
      field: "invitationWriteModelSource",
      label: "raw_invitation_code_persisted",
      replacement:
        "JSON.stringify(input.requestBody.roles),\n          invitationCode,\n          expiresAt,",
      target:
        "JSON.stringify(input.requestBody.roles),\n          tokenPreview,\n          expiresAt,"
    },
    {
      code: "invitation_credential_authority_mismatch",
      field: "invitationWriteModelSource",
      label: "invitation_failure_budget_rolled_back",
      replacement:
        'throw dependencies.createAuthorizationError(403, "invitation_code_invalid");',
      target:
        'throw new WorkerPostgresCommittedTransactionError(\n      dependencies.createAuthorizationError(403, "invitation_code_invalid")\n    );'
    },
    {
      code: "session_browser_dominance_mismatch",
      field: "sessionPolicySource",
      label: "browser_evidence_bypass",
      replacement: "if (false) {",
      target: "if (browserEvidenceHeaders.some((name) => responseHeader(source, name))) {"
    },
    {
      code: "session_native_classification_mismatch",
      field: "sessionPolicySource",
      label: "unclassified_token_exposure",
      replacement: '? "browser-cookie"',
      target: '? "native-bearer"'
    },
    {
      code: "session_consumer_call_manifest_mismatch",
      field: "ssoRouteSource",
      label: "sso_policy_bypass",
      replacement: "auth: ((...args) => args[1])(",
      target: "auth: enterpriseSessionResponseForClient("
    },
    {
      code: "session_credential_delivery_mismatch",
      field: "sessionPolicySource",
      label: "credential_expiry_validation_removed",
      replacement: "false ||",
      target: "expiresAtMs <= nowMs ||"
    },
    {
      code: "session_token_projection_mismatch",
      field: "sessionPolicySource",
      label: "unexpected_auth_fields_spread",
      replacement: "...auth,",
      target: "session: auth.session,"
    },
    {
      code: "session_credential_delivery_mismatch",
      field: "invitationRouteSource",
      label: "empty_cookie_delivery_accepted",
      replacement: "if (false) {",
      target: "if (!sessionCookie?.trim()) {"
    },
    {
      code: "session_credential_recovery_mismatch",
      field: "ssoWriteModelSource",
      label: "sso_recovery_fingerprint_unbound",
      replacement: 'credentialRecoveryFingerprint: "disabled",',
      target: "credentialRecoveryFingerprint: recoveryFingerprint,"
    },
    {
      code: "session_credential_recovery_mismatch",
      field: "ssoRecoverySource",
      label: "sso_recovery_ciphertext_aad_removed",
      replacement: 'additionalData: "unbound",',
      target:
        "additionalData: additionalData({\n          common: input,\n          recordId: claim.recordId,\n          requestHash: context.requestHash\n        }),"
    },
    {
      code: "session_credential_recovery_mismatch",
      field: "ssoRecoverySource",
      label: "sso_recovery_immutable_hash_check_bypassed",
      replacement:
        "input.session.sessionTokenHash,\n      input.session.sessionTokenHash",
      target:
        "await workerSessionTokenHash(sessionToken),\n      input.session.sessionTokenHash"
    },
    {
      code: "session_credential_recovery_mismatch",
      field: "ssoRouteSource",
      label: "sso_cookie_published_before_snapshot",
      replacement:
        'c.header("Set-Cookie", sessionCookie ?? "");\n      const snapshot = await input.readSnapshot({',
      target: "const snapshot = await input.readSnapshot({"
    },
    {
      code: "session_credential_recovery_mismatch",
      field: "ssoWriteModelSource",
      label: "sso_token_hash_rotation_reintroduced",
      replacement:
        "const enterpriseSsoCredentialRecoveryTokenUpdateSql = `\nUPDATE enterprise_sessions SET token_hash = $3\n`;\nconst enterpriseSsoCredentialRecoverySessionForUpdateSql = `",
      target: "const enterpriseSsoCredentialRecoverySessionForUpdateSql = `"
    },
    {
      code: "typechecker_owner_mismatch",
      field: "ssoWriteModelSource",
      label: "sso_recovery_owner_redirected",
      replacement: 'from "./ssoSessionCredentialRecoveryShadow";',
      target: 'from "./ssoSessionCredentialRecovery";'
    },
    {
      code: "session_credential_recovery_mismatch",
      field: "invitationWriteModelSource",
      label: "invitation_recovery_tenant_predicate_removed",
      replacement: "WHERE sessions.external_key = $2",
      target: "WHERE sessions.tenant_id = $1::uuid\n  AND sessions.external_key = $2"
    },
    {
      code: "session_credential_recovery_mismatch",
      field: "ssoWriteModelSource",
      label: "sso_recovery_sql_fingerprint_removed",
      replacement: "",
      target: "  AND sessions.metadata->>'credentialRecoveryFingerprint' = $4\n"
    },
    {
      code: "session_credential_recovery_mismatch",
      field: "ssoWriteModelSource",
      label: "sso_recovery_row_lock_removed",
      replacement: "LIMIT 2\n`;",
      target: "LIMIT 2\nFOR UPDATE OF sessions\n`;"
    },
    {
      code: "session_credential_recovery_mismatch",
      field: "invitationWriteModelSource",
      label: "invitation_credential_reissue_reintroduced",
      replacement:
        'void { action: "session.credential_reissued" };\n\n    return {\n      invitation,\n      session,\n      sessionToken: input.sessionToken\n    };',
      target:
        'return {\n      invitation,\n      session,\n      sessionToken: input.sessionToken\n    };'
    },
    {
      code: "session_credential_recovery_mismatch",
      field: "invitationWriteModelSource",
      label: "raw_recovery_token_persisted",
      replacement: "issuedSession.sessionToken,",
      target: "issuedSession.sessionTokenHash,"
    },
    {
      code: "session_cookie_custody_mismatch",
      field: "invitationRouteSource",
      label: "native_cookie_reintroduced",
      replacement: "if (true) {",
      target: 'if (sessionCredentialCustody === "browser-cookie") {'
    },
    {
      code: "session_proof_custody_mismatch",
      field: "sessionPrimitivesSource",
      label: "native_cookie_fallback_reintroduced",
      replacement: 'if (false) {',
      target:
        'if (enterpriseSessionCredentialCustodyForClient(request) === "native-bearer") {'
    },
    {
      code: "request_id_normalization_mismatch",
      field: "requestPrimitivesSource",
      label: "raw_request_id_reflection",
      replacement: "? candidate\n    : candidate;",
      target: '? candidate\n    : `api_${crypto.randomUUID()}`;'
    },
    {
      code: "request_id_normalization_mismatch",
      field: "requestPrimitivesSource",
      label: "embedded_google_credential_bypass",
      replacement: "AIza_disabled",
      target: "AIza"
    },
    {
      code: "request_id_normalization_mismatch",
      field: "requestPrimitivesSource",
      label: "embedded_github_classic_credential_bypass",
      replacement: "ghp_disabled_",
      target: "ghp_"
    },
    {
      code: "request_id_normalization_mismatch",
      field: "requestPrimitivesSource",
      label: "embedded_github_fine_grained_credential_bypass",
      replacement: "github_pat_disabled_",
      target: "github_pat_"
    },
    {
      code: "request_id_normalization_mismatch",
      field: "requestPrimitivesSource",
      label: "embedded_aws_credential_bypass",
      replacement: "(?:AKID|ASID)",
      target: "(?:AKIA|ASIA)"
    },
    {
      code: "request_observation_schema_mismatch",
      field: "requestObservationSource",
      label: "spoofable_identity_context",
      replacement: 'identityContext: "request_header",',
      target: 'identityContext: "enterprise_audit_log",'
    },
    {
      code: "request_observation_route_classification_mismatch",
      field: "requestObservationSource",
      label: "secret_route_classifier_removed",
      replacement: "true",
      target: "!workerObservationSensitiveRoutePattern.test(candidate)"
    },
    {
      code: "request_observation_schema_mismatch",
      field: "requestObservationSource",
      label: "raw_observation_route_logged",
      replacement: "path: input.routeTemplate,",
      target: "path: workerObservationRouteId(input.routeTemplate),"
    },
    {
      code: "worker_on_error_flow_mismatch",
      field: "unhandledErrorSource",
      label: "raw_unhandled_path_logged",
      replacement: "path: new URL(input.request.url).pathname,",
      target: "path: workerObservationRouteId(input.routeTemplate),"
    },
    {
      code: "worker_error_type_redaction_mismatch",
      field: "workerSource",
      label: "exception_message_exposed_as_error_type",
      replacement: "return error instanceof Error ? error.message : typeof error;",
      target: "return error instanceof Error && error.name ? error.name : typeof error;"
    },
    {
      code: "worker_observation_call_manifest_mismatch",
      field: "workerSource",
      label: "raw_worker_route_logged",
      replacement: "routeTemplate: new URL(c.req.raw.url).pathname,",
      target: "routeTemplate: routePath(c, -1),"
    },
    {
      code: "request_method_normalization_mismatch",
      field: "requestObservationSource",
      label: "raw_method_logging",
      replacement: "method: input.method,",
      target: "method: input.method.trim().toUpperCase(),"
    },
    {
      code: "worker_on_error_flow_mismatch",
      field: "unhandledErrorSource",
      label: "headerless_unhandled_error",
      replacement: "void response;",
      target:
        "applyWorkerSecurityHeaders(response, input.config?.frameAncestors ?? \"'none'\");"
    },
    {
      code: "worker_on_error_flow_mismatch",
      field: "unhandledErrorSource",
      label: "config_failure_hsts_removed",
      replacement: "void response;",
      target: "applyWorkerHstsHeader(response, input.config?.hstsMaxAge);"
    },
    {
      code: "test_evidence_manifest_mismatch",
      field: "unhandledErrorTestSource",
      label: "negative_hsts_assertion_misclassified",
      replacement:
        'expect(response.headers.get("X-Digentra-Request-Id")).toBe("api_unhandled_module_002");\n    expect(response.headers.has("Strict-Transport-Security")).toBe(false);',
      target:
        'expect(response.headers.get("X-Digentra-Request-Id")).toBe("api_unhandled_module_002");\n    expect(response.headers.get("Strict-Transport-Security")).toContain("includeSubDomains");'
    },
    {
      code: "response_security_headers_mismatch",
      field: "responsePrimitivesSource",
      label: "nosniff_removed",
      replacement: 'response.headers.delete("X-Content-Type-Options");',
      target: 'response.headers.set("X-Content-Type-Options", "nosniff");'
    },
    {
      code: "client_native_header_guard_mismatch",
      field: "clientRuntimeSource",
      label: "browser_native_spoof",
      replacement: 'headers[enterpriseNativeClientPlatformHeader] = "native";',
      target:
        'if (!isBrowserRuntime()) {\n    headers[enterpriseNativeClientPlatformHeader] = "native";\n  }'
    },
    {
      code: "client_native_header_guard_mismatch",
      field: "clientRuntimeSource",
      label: "native_initial_header_nested_under_session",
      replacement:
        'if (options.includeSession !== false && sessionIdHeader) {\n    if (!isBrowserRuntime()) {\n      headers[enterpriseNativeClientPlatformHeader] = "native";\n    }\n  }',
      target:
        'if (!isBrowserRuntime()) {\n    headers[enterpriseNativeClientPlatformHeader] = "native";\n  }'
    },
    {
      code: "test_evidence_manifest_mismatch",
      field: "sessionPolicyTestSource",
      label: "negative_custody_test_skipped",
      replacement:
        'it.skip("rejects spoofed native classification when browser fetch metadata is present"',
      target:
        'it("rejects spoofed native classification when browser fetch metadata is present"'
    },
    {
      code: "session_consumer_import_manifest_mismatch",
      field: "invitationRouteSource",
      label: "alternate_session_owner",
      replacement:
        'from "../../src/features/enterprise/enterpriseSessionResponsePolicyShadow";',
      target:
        'from "../../src/features/enterprise/enterpriseSessionResponsePolicy";'
    },
    {
      code: "owned_runtime_name_redeclaration",
      field: "workerSource",
      label: "duplicate_observation_owner",
      replacement:
        "function scheduleRequestObservation(): void {}\nexport default workerEntrypoint;",
      target: "export default workerEntrypoint;"
    },
    {
      code: "session_openapi_contract_mismatch",
      field: "openApiSource",
      label: "openapi_session_custody_removed",
      replacement: '"x-digentra-session-credential-custody-disabled": {',
      target: '"x-digentra-session-credential-custody": {'
    },
    {
      code: "session_generated_contract_mismatch",
      field: "apiContractSource",
      label: "generated_selector_header_drift",
      replacement: '"selectorHeader": "X-Digentra-Client-Platform-Disabled"',
      target: '"selectorHeader": "X-Digentra-Client-Platform"'
    }
  ];
  const fixtureFailures = [];

  for (const fixture of fixtures) {
    const mutated = replaceFixture(
      input[fixture.field],
      fixture.target,
      fixture.replacement
    );
    if (!mutated.changed) {
      fixtureFailures.push(`${fixture.label}:not_changed`);
      continue;
    }

    const result = analyzeRuntimeResponseBoundaries({
      ...input,
      [fixture.field]: mutated.source
    });
    if (!result.violations.includes(fixture.code)) {
      fixtureFailures.push(
        `${fixture.label}:${result.violations.join(",") || "no_failure"}`
      );
    }
  }

  const aliasSeed = replaceFixture(
    input.invitationWriteModelSource,
    "const sessionMetadata = {",
    "const aliasedRawSessionCredential = issuedSession.sessionToken;\n        const sessionMetadata = {"
  );
  const aliasSink = replaceFixture(
    aliasSeed.source,
    "issuedSession.sessionTokenHash,",
    "aliasedRawSessionCredential,"
  );
  if (!aliasSeed.changed || !aliasSink.changed) {
    fixtureFailures.push("aliased_raw_recovery_token_persisted:not_changed");
  } else {
    const aliasResult = analyzeRuntimeResponseBoundaries({
      ...input,
      invitationWriteModelSource: aliasSink.source
    });
    if (!aliasResult.violations.includes("session_credential_recovery_mismatch")) {
      fixtureFailures.push(
        `aliased_raw_recovery_token_persisted:${aliasResult.violations.join(",") || "no_failure"}`
      );
    }
  }

  const invitationAliasSeed = replaceFixture(
    input.invitationWriteModelSource,
    "const tokenPreview = await invitationAcceptanceCodeDigest(invitationCode);",
    "const tokenPreview = await invitationAcceptanceCodeDigest(invitationCode);\n        const aliasedInvitationCode = invitationCode;"
  );
  const invitationAliasSink = replaceFixture(
    invitationAliasSeed.source,
    "JSON.stringify(input.requestBody.roles),\n          tokenPreview,\n          expiresAt,",
    "JSON.stringify(input.requestBody.roles),\n          aliasedInvitationCode,\n          expiresAt,"
  );
  if (!invitationAliasSeed.changed || !invitationAliasSink.changed) {
    fixtureFailures.push("aliased_raw_invitation_code_persisted:not_changed");
  } else {
    const invitationAliasResult = analyzeRuntimeResponseBoundaries({
      ...input,
      invitationWriteModelSource: invitationAliasSink.source
    });
    if (
      !invitationAliasResult.violations.includes(
        "invitation_credential_authority_mismatch"
      )
    ) {
      fixtureFailures.push(
        `aliased_raw_invitation_code_persisted:${invitationAliasResult.violations.join(",") || "no_failure"}`
      );
    }
  }

  const executionResult = analyzeRuntimeResponseBoundaries({
    ...input,
    behaviorTestCommandPaths: (input.behaviorTestCommandPaths ?? []).filter(
      (testPath) => testPath !== requiredFocusedTestPaths[0]
    )
  });
  if (!executionResult.violations.includes("focused_test_execution_manifest_mismatch")) {
    fixtureFailures.push(
      `focused_test_execution_removed:${executionResult.violations.join(",") || "no_failure"}`
    );
  }

  if (!canonical.valid || fixtureFailures.length > 0) {
    return {
      details: {
        evidence: canonical.evidence,
        fixtureFailures,
        violations: canonical.violations
      },
      name: gateName,
      required: true,
      status: "failed"
    };
  }

  return {
    details: {
      ...canonical.evidence,
      negativeFixtureLabels: [
        ...fixtures.map((fixture) => fixture.label),
        "aliased_raw_recovery_token_persisted",
        "aliased_raw_invitation_code_persisted",
        "focused_test_execution_removed"
      ].sort(),
      negativeFixturesValidated: fixtures.length + 3,
      owners: [
        relativeFiles.requestPrimitivesSource,
        relativeFiles.requestObservationSource,
        relativeFiles.responsePrimitivesSource,
        relativeFiles.sessionPolicySource,
        relativeFiles.ssoRecoverySource,
        relativeFiles.unhandledErrorSource
      ],
      typeCheckerValidated: true
    },
    name: gateName,
    required: true,
    status: "passed"
  };
}
