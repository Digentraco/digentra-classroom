import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

export const invitationCredentialCustodyFiles = Object.freeze({
  clientApi: "src/features/enterprise/enterpriseApiAuth.ts",
  clientRetry:
    "src/features/enterprise/enterpriseInvitationCreateRetryCustody.ts",
  nodeHelper: "server/enterprise/enterpriseInvitationCreateIdempotency.ts",
  nodeRepository: "server/enterprise/enterpriseRepositoryReadModels.ts",
  nodeRoute: "server/api/enterpriseIdentityAccessRoutes.ts",
  sharedContract:
    "src/features/enterprise/enterpriseInvitationCredentialRecoveryContract.ts",
  workerHelper: "cloudflare/api-worker/invitationCreateIdempotency.ts",
  workerModel: "cloudflare/api-worker/invitationWriteModel.ts",
  workerRoute: "cloudflare/api-worker/invitationCreateWriteRoutes.ts"
});

function sourceFile(fileName, source) {
  return ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
}

function calleeName(call) {
  if (ts.isIdentifier(call.expression)) return call.expression.text;
  if (ts.isPropertyAccessExpression(call.expression)) return call.expression.name.text;
  return undefined;
}

function callsNamed(root, name) {
  const matches = [];
  function visit(node) {
    if (ts.isCallExpression(node) && calleeName(node) === name) matches.push(node);
    ts.forEachChild(node, visit);
  }
  visit(root);
  return matches;
}

function propertyName(property) {
  return property.name &&
    (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))
    ? property.name.text
    : undefined;
}

function objectProperty(object, name) {
  return object.properties.find(
    (property) =>
      (ts.isPropertyAssignment(property) || ts.isShorthandPropertyAssignment(property)) &&
      propertyName(property) === name
  );
}

function callObjectArgument(call) {
  return call?.arguments.find(ts.isObjectLiteralExpression);
}

function propertyInitializer(property) {
  if (!property) return undefined;
  if (ts.isPropertyAssignment(property)) return property.initializer;
  if (ts.isShorthandPropertyAssignment(property)) return property.name;
  return undefined;
}

function containsCall(node, name) {
  return Boolean(node && callsNamed(node, name).length);
}

function containsIdentifier(node, name) {
  let present = false;
  function visit(current) {
    if (ts.isIdentifier(current) && current.text === name) present = true;
    if (!present) ts.forEachChild(current, visit);
  }
  if (node) visit(node);
  return present;
}

function hasAncestorCall(node, name) {
  let current = node.parent;
  while (current) {
    if (ts.isCallExpression(current) && calleeName(current) === name) return true;
    current = current.parent;
  }
  return false;
}

function hasAncestorProperty(node, name) {
  let current = node.parent;
  while (current) {
    if (
      (ts.isPropertyAssignment(current) || ts.isMethodDeclaration(current)) &&
      propertyName(current) === name
    ) return true;
    current = current.parent;
  }
  return false;
}

function propertyAccessMatches(node, objectName, property) {
  return Boolean(
    node &&
    ts.isPropertyAccessExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === objectName &&
    node.name.text === property
  );
}

function hasStatusComparison(root, operatorKind, status) {
  let present = false;
  function visit(node) {
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === operatorKind &&
      propertyAccessMatches(node.left, "error", "status") &&
      ts.isNumericLiteral(node.right) &&
      Number(node.right.text) === status
    ) {
      present = true;
    }
    if (!present) ts.forEachChild(node, visit);
  }
  visit(root);
  return present;
}

function pendingStatusSubjects(root) {
  const subjects = new Set();
  function visit(node) {
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken &&
      ts.isPropertyAccessExpression(node.left) &&
      node.left.name.text === "status" &&
      ts.isStringLiteral(node.right) &&
      node.right.text === "pending" &&
      ts.isIdentifier(node.left.expression)
    ) {
      subjects.add(node.left.expression.text);
    }
    ts.forEachChild(node, visit);
  }
  visit(root);
  return subjects;
}

function publicResponseForwardedExactly(workerRouteAst) {
  return callsNamed(workerRouteAst, "json").some((call) => {
    const [body, status] = call.arguments;
    return Boolean(
      body &&
      status &&
      ts.isPropertyAccessExpression(body) &&
      ts.isIdentifier(body.expression) &&
      body.expression.text === "result" &&
      body.name.text === "responseBody" &&
      ts.isPropertyAccessExpression(status) &&
      ts.isIdentifier(status.expression) &&
      status.expression.text === "result" &&
      status.name.text === "responseStatus"
    );
  });
}

function nodeResponseForwardedExactly(nodeRouteAst) {
  return callsNamed(nodeRouteAst, "json").some((call) => {
    const [body] = call.arguments;
    const statusCall = ts.isPropertyAccessExpression(call.expression) &&
      ts.isCallExpression(call.expression.expression)
      ? call.expression.expression
      : undefined;
    const [status] = statusCall?.arguments ?? [];

    return Boolean(
      body &&
      ts.isPropertyAccessExpression(body) &&
      ts.isIdentifier(body.expression) &&
      body.expression.text === "result" &&
      body.name.text === "responseBody" &&
      statusCall &&
      calleeName(statusCall) === "status" &&
      status &&
      ts.isNumericLiteral(status) &&
      status.text === "201"
    );
  });
}

function analyzeWorkerHelper(ast, violations) {
  const encryptCalls = callsNamed(ast, "encryptWorkerSecret");
  const decryptCalls = callsNamed(ast, "decryptWorkerSecret");
  const aadBound = [...encryptCalls, ...decryptCalls].every((call) => {
    const object = callObjectArgument(call);
    const additionalData = object && propertyInitializer(
      objectProperty(object, "additionalData")
    );
    return containsCall(additionalData, "invitationCredentialRecoveryAdditionalData");
  });

  if (encryptCalls.length !== 1 || decryptCalls.length !== 1 || !aadBound) {
    violations.push("worker_recovery_aad_missing");
  }

  const completionCalls = callsNamed(ast, "completeWorkerIdempotencyKey");
  const completionSafe = completionCalls.length === 1 && completionCalls.every((call) => {
    const object = callObjectArgument(call);
    const responseBody = object && propertyInitializer(objectProperty(object, "responseBody"));
    const recovery = object && propertyInitializer(objectProperty(object, "recovery"));
    return Boolean(
      responseBody &&
      ts.isIdentifier(responseBody) &&
      responseBody.text === "safeResponse" &&
      recovery &&
      ts.isIdentifier(recovery) &&
      recovery.text === "recovery" &&
      !containsIdentifier(responseBody, "acceptanceCode")
    );
  });

  if (!completionSafe) violations.push("worker_completion_body_not_secret_free");
  if (callsNamed(ast, "parseEnterpriseInvitationCreationSafeResponse").length !== 1) {
    violations.push("worker_replay_response_parser_missing");
  }
  if (callsNamed(ast, "enterpriseInvitationCreationSafeResponse").length !== 1) {
    violations.push("worker_safe_response_builder_missing");
  }
}

function analyzeWorkerModel(ast, violations) {
  const idempotencyCalls = callsNamed(ast, "runWorkerInvitationCreateIdempotency");
  if (
    idempotencyCalls.length !== 1 ||
    !idempotencyCalls.every((call) => hasAncestorCall(call, "withWorkerPostgresTransaction"))
  ) {
    violations.push("worker_idempotency_outside_postgres_transaction");
  }

  const authorityProperty = idempotencyCalls
    .map(callObjectArgument)
    .filter(Boolean)
    .map((object) => objectProperty(object, "assertReplayInvitationAuthority"))
    .find(Boolean);
  const authority = propertyInitializer(authorityProperty);
  const pendingSubjects = authority ? pendingStatusSubjects(authority) : new Set();
  const requiredAuthorityFields = [
    "createdAt",
    "email",
    "expiresAt",
    "id",
    "invitedById",
    "invitedByName",
    "name",
    "organizationUnitId",
    "roles",
    "tenantId"
  ];
  const authorityText = authority?.getText(ast) ?? "";

  if (
    !authority ||
    !pendingSubjects.has("replayAuthority") ||
    !pendingSubjects.has("invitation") ||
    !containsCall(authority, "timingSafeTokenMatch") ||
    requiredAuthorityFields.some((field) => !authorityText.includes(`.${field}`))
  ) {
    violations.push("worker_replay_authority_incomplete");
  }
}

function analyzeNodeHelper(ast, violations) {
  const completionCalls = callsNamed(ast, "completeEnterpriseIdempotencyKeyInTransaction");
  if (
    completionCalls.length !== 1 ||
    !completionCalls.every((call) => hasAncestorProperty(call, "afterPersist"))
  ) {
    violations.push("node_completion_outside_after_persist_transaction");
  }

  const encryptCalls = callsNamed(ast, "encryptEnterpriseInvitationAcceptanceCode");
  const decryptCalls = callsNamed(ast, "decryptEnterpriseInvitationAcceptanceCode");
  const contextBound = [...encryptCalls, ...decryptCalls].every((call) => {
    const object = callObjectArgument(call);
    const context = object && propertyInitializer(objectProperty(object, "context"));
    return Boolean(context && ts.isIdentifier(context) && context.text === "context");
  });
  if (encryptCalls.length !== 1 || decryptCalls.length !== 1 || !contextBound) {
    violations.push("node_recovery_context_missing");
  }

  const pendingSubjects = pendingStatusSubjects(ast);
  if (
    !pendingSubjects.has("authority") ||
    !pendingSubjects.has("publicInvitation") ||
    callsNamed(ast, "parseEnterpriseInvitationCreationSafeResponse").length !== 1
  ) {
    violations.push("node_replay_authority_incomplete");
  }

  const replayLoad = callsNamed(ast, "loadReplaySnapshot")[0];
  const claimCall = callsNamed(ast, "claimEnterpriseIdempotencyKey")[0];
  const authorityCall = callsNamed(ast, "assertReplayInvitationAuthority").find(
    (call) => callObjectArgument(call)
  );
  const authorityInput = authorityCall && callObjectArgument(authorityCall);
  const authoritySnapshot = authorityInput && propertyInitializer(
    objectProperty(authorityInput, "baseSnapshot")
  );
  if (
    !replayLoad ||
    !claimCall ||
    replayLoad.getStart() <= claimCall.getStart() ||
    !authorityCall ||
    replayLoad.getStart() >= authorityCall.getStart() ||
    !authoritySnapshot ||
    !ts.isIdentifier(authoritySnapshot) ||
    authoritySnapshot.text !== "replaySnapshot"
  ) {
    violations.push("node_fresh_replay_snapshot_missing");
  }
}

function analyzeClientRetry(ast, violations) {
  const webDigest = callsNamed(ast, "digest").some((call) =>
    ts.isStringLiteral(call.arguments[0]) && call.arguments[0].text === "SHA-256"
  );
  const nativeDigest = callsNamed(ast, "digestStringAsync").some((call) => {
    const algorithm = call.arguments[0];
    return Boolean(
      algorithm &&
      ts.isPropertyAccessExpression(algorithm) &&
      algorithm.name.text === "SHA256"
    );
  });
  const mapOwners = new Set();
  function findMapOwners(node) {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer &&
      ts.isNewExpression(node.initializer) &&
      ts.isIdentifier(node.initializer.expression) &&
      node.initializer.expression.text === "Map"
    ) {
      mapOwners.add(node.name.text);
    }
    ts.forEachChild(node, findMapOwners);
  }
  findMapOwners(ast);

  if (
    !webDigest ||
    !nativeDigest ||
    !mapOwners.has("pendingByFingerprint") ||
    !mapOwners.has("inFlightByCanonicalRequest") ||
    !mapOwners.has("inFlightByFingerprint")
  ) {
    violations.push("client_retry_fingerprint_custody_missing");
  }

  const exactRetryStatuses = [408, 423, 425, 429].every((status) =>
    hasStatusComparison(ast, ts.SyntaxKind.EqualsEqualsEqualsToken, status)
  );
  const serverOutcomeUnknown = hasStatusComparison(
    ast,
    ts.SyntaxKind.GreaterThanEqualsToken,
    500
  );
  const retentionChecks = callsNamed(ast, "retainInvitationCreateIdempotencyKey");
  const releaseCalls = callsNamed(ast, "releaseIfCurrent");
  const runMethod = (() => {
    let found;
    function visit(node) {
      if (ts.isMethodDeclaration(node) && propertyName(node) === "run") found = node;
      if (!found) ts.forEachChild(node, visit);
    }
    visit(ast);
    return found;
  })();
  const returnedInFlightOwners = new Set();
  function findInFlightReturn(node) {
    if (ts.isReturnStatement(node) && node.expression) {
      const expression = ts.isAsExpression(node.expression)
        ? node.expression.expression
        : node.expression;
      if (
        ts.isIdentifier(expression) &&
        ["canonicalInFlight", "fingerprintInFlight"].includes(expression.text)
      ) {
        returnedInFlightOwners.add(expression.text);
      }
    }
    ts.forEachChild(node, findInFlightReturn);
  }
  if (runMethod) findInFlightReturn(runMethod);
  const coalescesInFlight = Boolean(
    runMethod &&
    containsIdentifier(runMethod, "inFlightByCanonicalRequest") &&
    containsIdentifier(runMethod, "inFlightByFingerprint") &&
    containsIdentifier(runMethod, "operationPromise") &&
    returnedInFlightOwners.has("canonicalInFlight") &&
    returnedInFlightOwners.has("fingerprintInFlight")
  );

  if (
    !exactRetryStatuses ||
    !serverOutcomeUnknown ||
    retentionChecks.length !== 1 ||
    releaseCalls.length < 2 ||
    !coalescesInFlight
  ) {
    violations.push("client_retry_settlement_policy_missing");
  }
}

function analyzeClientApi(ast, violations) {
  const factory = callsNamed(ast, "createEnterpriseInvitationCreateRetryCustody")[0];
  const factoryOptions = factory && callObjectArgument(factory);
  const createKey = factoryOptions && propertyInitializer(
    objectProperty(factoryOptions, "createKey")
  );
  const fingerprint = factoryOptions && propertyInitializer(
    objectProperty(factoryOptions, "fingerprint")
  );
  const custodyRun = callsNamed(ast, "run").find((call) =>
    ts.isPropertyAccessExpression(call.expression) &&
    ts.isIdentifier(call.expression.expression) &&
    call.expression.expression.text === "enterpriseInvitationCreateRetryCustody"
  );
  const runInput = custodyRun?.arguments[0];
  const runOperation = custodyRun?.arguments[1];
  const fetchCall = runOperation && callsNamed(runOperation, "enterpriseFetch")[0];
  const parseCall = runOperation && callsNamed(runOperation, "parseEnterpriseContractResponse")[0];
  const idempotencyHeader = (() => {
    let initializer;
    function visit(node) {
      if (
        ts.isPropertyAssignment(node) &&
        propertyName(node) === "Idempotency-Key"
      ) {
        initializer = node.initializer;
      }
      if (!initializer) ts.forEachChild(node, visit);
    }
    visit(ast);
    return initializer;
  })();

  if (
    !factory ||
    !containsCall(createKey, "enterpriseIdempotencyKey") ||
    !fingerprint ||
    !ts.isIdentifier(fingerprint) ||
    fingerprint.text !== "enterpriseInvitationCreateRequestFingerprint"
  ) {
    violations.push("client_retry_owner_missing");
  }
  if (
    !custodyRun ||
    !runInput ||
    !ts.isIdentifier(runInput) ||
    runInput.text !== "input" ||
    !runOperation ||
    !fetchCall ||
    !parseCall ||
    !propertyAccessMatches(idempotencyHeader, "lease", "idempotencyKey")
  ) {
    violations.push("client_retry_lease_not_bound_end_to_end");
  }
}

export function analyzeInvitationCredentialCustodySources(sources) {
  const missingFiles = Object.values(invitationCredentialCustodyFiles).filter(
    (file) => typeof sources[file] !== "string"
  );
  const violations = [];

  if (missingFiles.length) {
    return { missingFiles, valid: false, violations: ["custody_source_missing"] };
  }

  const ast = Object.fromEntries(
    Object.values(invitationCredentialCustodyFiles).map((file) => [
      file,
      sourceFile(file, sources[file])
    ])
  );
  analyzeWorkerHelper(ast[invitationCredentialCustodyFiles.workerHelper], violations);
  analyzeWorkerModel(ast[invitationCredentialCustodyFiles.workerModel], violations);
  analyzeNodeHelper(ast[invitationCredentialCustodyFiles.nodeHelper], violations);
  analyzeClientRetry(ast[invitationCredentialCustodyFiles.clientRetry], violations);
  analyzeClientApi(ast[invitationCredentialCustodyFiles.clientApi], violations);

  if (!publicResponseForwardedExactly(ast[invitationCredentialCustodyFiles.workerRoute])) {
    violations.push("worker_route_response_shape_reconstructed");
  }
  const nodeRouteAst = ast[invitationCredentialCustodyFiles.nodeRoute];
  const nodeRunCalls = callsNamed(nodeRouteAst, "runEnterpriseInvitationCreateIdempotency");
  const nodeRunInput = callObjectArgument(nodeRunCalls[0]);
  const replayLoader = nodeRunInput && propertyInitializer(
    objectProperty(nodeRunInput, "loadReplaySnapshot")
  );
  if (nodeRunCalls.length !== 1) {
    violations.push("node_route_idempotency_owner_missing");
  }
  if (
    !replayLoader ||
    !ts.isIdentifier(replayLoader) ||
    replayLoader.text !== "getEnterpriseAuthoritativeSnapshot"
  ) {
    violations.push("node_fresh_replay_snapshot_missing");
  }
  if (!nodeResponseForwardedExactly(nodeRouteAst)) {
    violations.push("node_route_response_shape_reconstructed");
  }

  const sharedContractAst = ast[invitationCredentialCustodyFiles.sharedContract];
  if (
    callsNamed(sharedContractAst, "object").length < 3 ||
    callsNamed(sharedContractAst, "strict").length < 3 ||
    callsNamed(sharedContractAst, "safeParse").length < 2
  ) {
    violations.push("shared_exact_response_schema_missing");
  }

  return {
    missingFiles,
    valid: violations.length === 0,
    violations: [...new Set(violations)].sort()
  };
}

function canonicalFileName(fileName) {
  return path.resolve(fileName).replaceAll("\\", "/");
}

function resolvedSymbolFile(checker, identifier) {
  let symbol = checker.getSymbolAtLocation(identifier);
  if (symbol && (symbol.flags & ts.SymbolFlags.Alias)) {
    symbol = checker.getAliasedSymbol(symbol);
  }
  return symbol?.declarations?.[0]?.getSourceFile().fileName;
}

function importedCallOwnership(program, checker, rootDir, file, callName, owner) {
  const source = program.getSourceFile(path.join(rootDir, file));
  const call = source && callsNamed(source, callName)[0];
  const identifier = call && ts.isIdentifier(call.expression) ? call.expression : undefined;
  const resolved = identifier && resolvedSymbolFile(checker, identifier);
  return {
    call: callName,
    consumer: file,
    expectedOwner: owner,
    resolvedOwner: resolved ? path.relative(rootDir, resolved).replaceAll("\\", "/") : undefined,
    valid: Boolean(resolved && canonicalFileName(resolved) === canonicalFileName(path.join(rootDir, owner)))
  };
}

export function analyzeInvitationCredentialCustodyTypeOwnership(rootDir) {
  const configPath = ts.findConfigFile(rootDir, ts.sys.fileExists, "tsconfig.json");
  if (!configPath) {
    return { checks: [], diagnostics: ["tsconfig_missing"], valid: false };
  }
  const config = ts.readConfigFile(configPath, ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, rootDir);
  const program = ts.createProgram({
    options: parsed.options,
    rootNames: parsed.fileNames
  });
  const checker = program.getTypeChecker();
  const checks = [
    importedCallOwnership(
      program,
      checker,
      rootDir,
      invitationCredentialCustodyFiles.clientApi,
      "createEnterpriseInvitationCreateRetryCustody",
      invitationCredentialCustodyFiles.clientRetry
    ),
    importedCallOwnership(
      program,
      checker,
      rootDir,
      invitationCredentialCustodyFiles.workerModel,
      "runWorkerInvitationCreateIdempotency",
      invitationCredentialCustodyFiles.workerHelper
    ),
    importedCallOwnership(
      program,
      checker,
      rootDir,
      invitationCredentialCustodyFiles.nodeRoute,
      "runEnterpriseInvitationCreateIdempotency",
      invitationCredentialCustodyFiles.nodeHelper
    ),
    importedCallOwnership(
      program,
      checker,
      rootDir,
      invitationCredentialCustodyFiles.workerHelper,
      "enterpriseInvitationCreationSafeResponse",
      invitationCredentialCustodyFiles.sharedContract
    ),
    importedCallOwnership(
      program,
      checker,
      rootDir,
      invitationCredentialCustodyFiles.nodeHelper,
      "enterpriseInvitationCreationSafeResponse",
      invitationCredentialCustodyFiles.sharedContract
    ),
    importedCallOwnership(
      program,
      checker,
      rootDir,
      invitationCredentialCustodyFiles.nodeRoute,
      "getEnterpriseAuthoritativeSnapshot",
      invitationCredentialCustodyFiles.nodeRepository
    )
  ];

  return {
    checks,
    diagnostics: [],
    valid: checks.every((check) => check.valid)
  };
}

export function readInvitationCredentialCustodySources(rootDir) {
  return Object.fromEntries(
    Object.values(invitationCredentialCustodyFiles).map((file) => [
      file,
      fs.readFileSync(path.join(rootDir, file), "utf8")
    ])
  );
}
