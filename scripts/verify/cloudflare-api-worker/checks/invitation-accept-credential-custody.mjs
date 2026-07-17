import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

export const invitationAcceptCredentialCustodyFiles = Object.freeze({
  workerEntrypoint: "cloudflare/api-worker.ts",
  clientApi: "src/features/enterprise/enterpriseApiAuth.ts",
  clientRetry:
    "src/features/enterprise/enterpriseInvitationAcceptRetryCustody.ts",
  migration:
    "server/db/migrations/122_sso_session_credential_recovery.sql",
  nodeAuthority:
    "server/enterprise/enterpriseInvitationSessionCredentialAuthority.ts",
  nodeHelper:
    "server/enterprise/enterpriseInvitationAcceptIdempotency.ts",
  nodeRepository: "server/enterprise/enterpriseRepositoryReadModels.ts",
  nodeRoute: "server/api/enterpriseIdentityAccessRoutes.ts",
  sharedContract:
    "src/features/enterprise/enterpriseInvitationAcceptanceIdempotencyContract.ts",
  workerHelper: "cloudflare/api-worker/invitationAcceptIdempotency.ts",
  workerConfig: "cloudflare/api-worker/workerConfig.ts",
  workerModel: "cloudflare/api-worker/invitationWriteModel.ts",
  workerRoute: "cloudflare/api-worker/invitationAcceptWriteRoutes.ts",
  workerTransaction: "cloudflare/api-worker/postgresTransaction.ts"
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
  if (root) visit(root);
  return matches;
}

function newExpressionsNamed(root, name) {
  const matches = [];
  function visit(node) {
    if (
      ts.isNewExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === name
    ) matches.push(node);
    ts.forEachChild(node, visit);
  }
  if (root) visit(root);
  return matches;
}

function propertyName(property) {
  return property.name &&
    (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))
    ? property.name.text
    : undefined;
}

function objectProperty(object, name) {
  return object?.properties.find(
    (property) =>
      (ts.isPropertyAssignment(property) || ts.isShorthandPropertyAssignment(property)) &&
      propertyName(property) === name
  );
}

function propertyInitializer(property) {
  if (!property) return undefined;
  if (ts.isPropertyAssignment(property)) return property.initializer;
  if (ts.isShorthandPropertyAssignment(property)) return property.name;
  return undefined;
}

function callObjectArgument(call) {
  return call?.arguments.find(ts.isObjectLiteralExpression);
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

function propertyAccessTextMatches(node, expected) {
  return Boolean(node && ts.isPropertyAccessExpression(node) && node.getText() === expected);
}

function ancestor(node, predicate) {
  let current = node?.parent;
  while (current) {
    if (predicate(current)) return current;
    current = current.parent;
  }
  return undefined;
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
  const source = ast.getText();

  if (
    !webDigest ||
    !nativeDigest ||
    !source.includes("pendingByFingerprint = new Map") ||
    !source.includes("inFlightByCanonicalRequest = new Map") ||
    !source.includes("inFlightByFingerprint = new Map")
  ) {
    violations.push("client_accept_retry_fingerprint_custody_missing");
  }

  if (
    ![408, 423, 425, 429].every((status) =>
      hasStatusComparison(ast, ts.SyntaxKind.EqualsEqualsEqualsToken, status)
    ) ||
    !hasStatusComparison(ast, ts.SyntaxKind.GreaterThanEqualsToken, 500) ||
    callsNamed(ast, "releaseIfCurrent").length < 2
  ) {
    violations.push("client_accept_retry_settlement_policy_missing");
  }
}

function analyzeClientApi(ast, violations) {
  const runCall = callsNamed(ast, "run").find((call) =>
    ts.isPropertyAccessExpression(call.expression) &&
    ts.isIdentifier(call.expression.expression) &&
    call.expression.expression.text === "enterpriseInvitationAcceptRetryCustody"
  );
  const operation = runCall?.arguments[1];
  const idempotencyHeader = (() => {
    let match;
    function visit(node) {
      if (
        !match &&
        ts.isPropertyAssignment(node) &&
        propertyName(node) === "Idempotency-Key"
      ) match = node.initializer;
      if (!match) ts.forEachChild(node, visit);
    }
    if (operation) visit(operation);
    return match;
  })();

  if (
    !runCall ||
    !ts.isIdentifier(runCall.arguments[0]) ||
    runCall.arguments[0].text !== "input" ||
    !operation ||
    !containsCall(operation, "enterpriseFetch") ||
    !propertyAccessMatches(idempotencyHeader, "lease", "idempotencyKey")
  ) {
    violations.push("client_accept_retry_lease_not_bound_end_to_end");
  }
}

function contextIsBound(call) {
  const object = callObjectArgument(call);
  const context = propertyInitializer(objectProperty(object, "context"));
  return Boolean(
    context &&
    ((ts.isIdentifier(context) && context.text === "context") ||
      containsCall(context, "recoveryContext"))
  );
}

function analyzeNodeHelper(ast, violations) {
  const completionCalls = callsNamed(
    ast,
    "completeEnterpriseIdempotencyKeyInTransaction"
  );
  if (
    completionCalls.length !== 1 ||
    !completionCalls.every((call) => hasAncestorProperty(call, "afterPersist"))
  ) {
    violations.push("node_accept_completion_outside_persistence_transaction");
  }

  const encryptCalls = callsNamed(
    ast,
    "encryptEnterpriseInvitationSessionCredential"
  );
  const decryptCalls = callsNamed(
    ast,
    "decryptEnterpriseInvitationSessionCredential"
  );
  if (
    encryptCalls.length !== 1 ||
    decryptCalls.length !== 1 ||
    ![...encryptCalls, ...decryptCalls].every(contextIsBound)
  ) {
    violations.push("node_accept_recovery_context_missing");
  }

  const completion = callObjectArgument(completionCalls[0]);
  const responseBody = propertyInitializer(objectProperty(completion, "responseBody"));
  const recovery = propertyInitializer(objectProperty(completion, "recovery"));
  if (
    !responseBody ||
    !ts.isIdentifier(responseBody) ||
    responseBody.text !== "safeResponse" ||
    !recovery ||
    !containsCall(recovery, "encryptEnterpriseInvitationSessionCredential") ||
    containsIdentifier(responseBody, "sessionToken")
  ) {
    violations.push("node_accept_completion_body_not_secret_free");
  }

  const claim = callObjectArgument(callsNamed(ast, "claimEnterpriseIdempotencyKey")[0]);
  const actor = propertyInitializer(objectProperty(claim, "actorExternalKey"));
  if (!actor || !ts.isIdentifier(actor) || actor.text !== "undefined") {
    violations.push("node_accept_anonymous_claim_binding_missing");
  }

  const decrypt = decryptCalls[0];
  const validate = callsNamed(ast, "validateRecoveredSessionCredential")[0];
  if (
    !decrypt ||
    !validate ||
    decrypt.getStart() >= validate.getStart() ||
    callsNamed(ast, "parseEnterpriseInvitationAcceptanceIdempotencySafeResponse").length !== 1 ||
    callsNamed(ast, "enterpriseInvitationAcceptanceIdempotencySafeResponse").length !== 1
  ) {
    violations.push("node_accept_replay_authority_chain_missing");
  }

  const replayLoad = callsNamed(ast, "loadReplaySnapshot")[0];
  const claimCall = callsNamed(ast, "claimEnterpriseIdempotencyKey")[0];
  const validationInput = callObjectArgument(validate);
  const validationSnapshot = propertyInitializer(
    objectProperty(validationInput, "baseSnapshot")
  );
  if (
    !replayLoad ||
    !claimCall ||
    replayLoad.getStart() <= claimCall.getStart() ||
    !validate ||
    replayLoad.getStart() >= validate.getStart() ||
    !validationSnapshot ||
    !ts.isIdentifier(validationSnapshot) ||
    validationSnapshot.text !== "replaySnapshot"
  ) {
    violations.push("node_accept_fresh_replay_snapshot_missing");
  }
}

function analyzeWorkerHelper(ast, violations) {
  const encryptCalls = callsNamed(ast, "encryptWorkerSecret");
  const decryptCalls = callsNamed(ast, "decryptWorkerSecret");
  const aadBound = [...encryptCalls, ...decryptCalls].every((call) => {
    const object = callObjectArgument(call);
    const additionalData = propertyInitializer(objectProperty(object, "additionalData"));
    return containsCall(
      additionalData,
      "enterpriseInvitationAcceptanceIdempotencyAdditionalData"
    );
  });
  if (encryptCalls.length !== 1 || decryptCalls.length !== 1 || !aadBound) {
    violations.push("worker_accept_recovery_aad_missing");
  }

  const completionCalls = callsNamed(ast, "completeWorkerIdempotencyKey");
  const completion = callObjectArgument(completionCalls[0]);
  const responseBody = propertyInitializer(objectProperty(completion, "responseBody"));
  const recovery = propertyInitializer(objectProperty(completion, "recovery"));
  if (
    completionCalls.length !== 1 ||
    !responseBody ||
    !ts.isIdentifier(responseBody) ||
    responseBody.text !== "safeResponse" ||
    !recovery ||
    !containsCall(recovery, "encryptWorkerSecret") ||
    containsIdentifier(responseBody, "sessionToken")
  ) {
    violations.push("worker_accept_completion_body_not_secret_free");
  }

  const claim = callObjectArgument(callsNamed(ast, "claimWorkerIdempotencyKey")[0]);
  const actor = propertyInitializer(objectProperty(claim, "actorUserUuid"));
  if (!actor || !ts.isIdentifier(actor) || actor.text !== "undefined") {
    violations.push("worker_accept_anonymous_claim_binding_missing");
  }

  const decrypt = decryptCalls[0];
  const validate = callsNamed(ast, "validateRecoveredSessionCredential")[0];
  if (
    !decrypt ||
    !validate ||
    decrypt.getStart() >= validate.getStart() ||
    ast.getText().split("enterpriseSessionProofPattern.test").length - 1 < 2 ||
    callsNamed(ast, "parseEnterpriseInvitationAcceptanceIdempotencySafeResponse").length !== 1
  ) {
    violations.push("worker_accept_replay_authority_chain_missing");
  }

  const failureCalls = callsNamed(ast, "failWorkerIdempotencyKey");
  const failureCall = failureCalls[0];
  const failureInput = callObjectArgument(failureCall);
  const catchClause = ancestor(failureCall, ts.isCatchClause);
  const guardedIf = ancestor(failureCall, ts.isIfStatement);
  const guard = guardedIf?.expression;
  const terminalThrow = catchClause?.block.statements.find(
    (statement) =>
      ts.isThrowStatement(statement) &&
      statement.expression &&
      ts.isIdentifier(statement.expression) &&
      statement.expression.text === "error" &&
      statement.getStart() > (failureCall?.getStart() ?? Number.MAX_SAFE_INTEGER)
  );
  const committedDenialGuard = Boolean(
    guard &&
    ts.isBinaryExpression(guard) &&
    guard.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword &&
    ts.isIdentifier(guard.left) &&
    guard.left.text === "error" &&
    ts.isIdentifier(guard.right) &&
    guard.right.text === "WorkerPostgresCommittedTransactionError"
  );

  if (
    failureCalls.length !== 1 ||
    !catchClause ||
    !committedDenialGuard ||
    !terminalThrow ||
    !propertyAccessTextMatches(
      propertyInitializer(objectProperty(failureInput, "client")),
      "input.client"
    ) ||
    !propertyAccessTextMatches(
      propertyInitializer(objectProperty(failureInput, "error")),
      "error.cause"
    ) ||
    !propertyAccessTextMatches(
      propertyInitializer(objectProperty(failureInput, "leaseGeneration")),
      "claim.leaseGeneration"
    ) ||
    !propertyAccessTextMatches(
      propertyInitializer(objectProperty(failureInput, "recordId")),
      "claim.recordId"
    ) ||
    !propertyAccessTextMatches(
      propertyInitializer(objectProperty(failureInput, "tenantUuid")),
      "input.tenantUuid"
    )
  ) {
    violations.push("worker_accept_committed_denial_terminalization_missing");
  }
}

function analyzeWorkerModel(ast, violations) {
  const calls = callsNamed(ast, "runWorkerInvitationAcceptIdempotency");
  const call = calls[0];
  const input = callObjectArgument(call);
  const validator = propertyInitializer(
    objectProperty(input, "validateRecoveredSessionCredential")
  );
  const source = ast.getText();

  if (
    calls.length !== 1 ||
    !call ||
    !hasAncestorCall(call, "withWorkerPostgresTransaction")
  ) {
    violations.push("worker_accept_idempotency_outside_postgres_transaction");
  }
  if (!validator || !containsCall(validator, "validateAcceptedInvitationSessionCredential")) {
    violations.push("worker_accept_live_authority_callback_missing");
  }
  if (
    !source.includes("enterpriseInvitationAcceptReplaySessionAuthoritySql") ||
    !source.includes("sessions.token_hash = $4") ||
    !source.includes("sessions.expires_at > statement_timestamp()") ||
    !source.includes("FOR UPDATE OF sessions, users")
  ) {
    violations.push("worker_accept_database_clock_authority_missing");
  }
  if (
    source.includes("recoverAcceptedInvitationSessionCredential") ||
    source.includes("session.credential_reissued") ||
    source.includes("enterpriseInvitationCredentialRecoveryTokenUpdateSql")
  ) {
    violations.push("legacy_worker_credential_reissue_path_present");
  }

  const committedDenials = newExpressionsNamed(
    ast,
    "WorkerPostgresCommittedTransactionError"
  );
  const committedDenialSources = committedDenials.map((expression) => expression.getText());
  if (
    committedDenials.length !== 2 ||
    !committedDenialSources.some((sourceText) =>
      sourceText.includes('createAuthorizationError(403, "invitation_code_invalid")')
    ) ||
    !committedDenialSources.some((sourceText) =>
      sourceText.includes('createAuthorizationError(409, "invitation_expired")')
    )
  ) {
    violations.push("worker_accept_committed_denial_contract_missing");
  }

  const failureBinding = propertyInitializer(
    objectProperty(input, "failWorkerIdempotencyKey")
  );
  if (!propertyAccessTextMatches(failureBinding, "dependencies.failWorkerIdempotencyKey")) {
    violations.push("worker_accept_failure_owner_binding_missing");
  }
}

function analyzeWorkerEntrypoint(ast, violations) {
  const calls = callsNamed(ast, "createInvitationWriteModel");
  const input = callObjectArgument(calls[0]);
  const failureBinding = propertyInitializer(
    objectProperty(input, "failWorkerIdempotencyKey")
  );

  if (
    calls.length !== 1 ||
    !failureBinding ||
    !ts.isIdentifier(failureBinding) ||
    failureBinding.text !== "failWorkerIdempotencyKey"
  ) {
    violations.push("worker_accept_failure_owner_binding_missing");
  }
}

function analyzeNodeAuthority(source, violations) {
  const required = [
    "JOIN enterprise_users users",
    "users.status = 'active'",
    "JOIN enterprise_invitations invitations",
    "invitations.status = 'accepted'",
    "sessions.token_hash = $4",
    "sessions.expires_at > statement_timestamp()",
    "FOR UPDATE OF sessions, users, invitations",
    "enterpriseSessionTokenHash(input.sessionToken)"
  ];
  if (required.some((token) => !source.includes(token))) {
    violations.push("node_accept_database_clock_authority_missing");
  }
}

function analyzeRoutes(ast, workerRouteSource, violations) {
  const nodeRun = callsNamed(ast, "runEnterpriseInvitationAcceptIdempotency");
  const nodeInput = callObjectArgument(nodeRun[0]);
  const validator = propertyInitializer(
    objectProperty(nodeInput, "validateRecoveredSessionCredential")
  );
  const replayLoader = propertyInitializer(
    objectProperty(nodeInput, "loadReplaySnapshot")
  );
  if (
    nodeRun.length !== 1 ||
    !validator ||
    !ts.isIdentifier(validator) ||
    validator.text !== "validateEnterpriseInvitationRecoveredSessionCredential" ||
    !ast.getText().includes('"x-digentra-idempotency-replayed"') ||
    !ast.getText().includes("enterpriseAuthResponseForClient")
  ) {
    violations.push("node_accept_route_custody_owner_missing");
  }
  if (
    !replayLoader ||
    !ts.isIdentifier(replayLoader) ||
    replayLoader.text !== "getEnterpriseAuthoritativeSnapshot"
  ) {
    violations.push("node_accept_fresh_replay_snapshot_missing");
  }
  if (
    !workerRouteSource.includes(
      "recoveryEncryptionKey:\n          c.env.ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY"
    ) ||
    !workerRouteSource.includes("enterpriseSessionCredentialCustodyForClient") ||
    !workerRouteSource.includes("enterpriseSessionResponseForClient")
  ) {
    violations.push("worker_accept_route_custody_owner_missing");
  }
}

function analyzeWorkerConfig(source, violations) {
  const required = [
    "const invitationAcceptWriteModelEnabled = boolEnabled(",
    "invitationCreateWriteModelEnabled || invitationAcceptWriteModelEnabled",
    "ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY is required when Worker invitation credential recovery is enabled.",
    "invitationAcceptWriteModelEnabled,"
  ];
  if (required.some((token) => !source.includes(token))) {
    violations.push("worker_accept_recovery_config_guard_missing");
  }
}

function analyzeSharedContract(source, ast, violations) {
  const required = [
    'enterpriseInvitationAcceptOperationKey = "enterprise.invitations.accept"',
    'enterpriseInvitationAcceptRoutePath = "/api/enterprise/auth/accept-invitation"',
    'enterpriseInvitationSessionCredentialRecoveryPurpose = "invitation_session_token"',
    "enterpriseInvitationSessionCredentialRecoveryWindowSeconds = 300",
    "idempotencyKey: input.idempotencyKey",
    "requestHash: input.requestHash",
    "sessionId: input.sessionId",
    "tenantExternalKey: input.tenantExternalKey"
  ];
  if (
    required.some((token) => !source.includes(token)) ||
    callsNamed(ast, "strict").length < 2 ||
    callsNamed(ast, "safeParse").length !== 1 ||
    source.includes("sessionToken: boundedAuthorityId")
  ) {
    violations.push("acceptance_exact_safe_response_contract_missing");
  }
}

function analyzeMigration(source, violations) {
  const required = [
    "actor_user_id IS NULL",
    "operation_key = 'enterprise.invitations.accept'",
    "request_path = '/api/enterprise/auth/accept-invitation'",
    "response_status = 200",
    "'invitationId', response_body #> '{result,invitationId}'",
    "'sessionId', response_body #> '{result,sessionId}'",
    "recovery_purpose = 'invitation_session_token'",
    "recovery_expires_at <= completed_at + interval '5 minutes'"
  ];
  if (required.some((token) => !source.includes(token))) {
    violations.push("acceptance_database_recovery_contract_missing");
  }
}

export function analyzeInvitationAcceptCredentialCustodySources(sources) {
  const missingFiles = Object.values(invitationAcceptCredentialCustodyFiles).filter(
    (file) => typeof sources[file] !== "string"
  );
  if (missingFiles.length) {
    return {
      missingFiles,
      valid: false,
      violations: ["invitation_accept_custody_source_missing"]
    };
  }

  const ast = Object.fromEntries(
    Object.entries(invitationAcceptCredentialCustodyFiles)
      .filter(([name]) => name !== "migration")
      .map(([, file]) => [file, sourceFile(file, sources[file])])
  );
  const violations = [];
  analyzeClientRetry(ast[invitationAcceptCredentialCustodyFiles.clientRetry], violations);
  analyzeClientApi(ast[invitationAcceptCredentialCustodyFiles.clientApi], violations);
  analyzeNodeHelper(ast[invitationAcceptCredentialCustodyFiles.nodeHelper], violations);
  analyzeWorkerHelper(ast[invitationAcceptCredentialCustodyFiles.workerHelper], violations);
  analyzeWorkerModel(ast[invitationAcceptCredentialCustodyFiles.workerModel], violations);
  analyzeWorkerEntrypoint(
    ast[invitationAcceptCredentialCustodyFiles.workerEntrypoint],
    violations
  );
  analyzeNodeAuthority(
    sources[invitationAcceptCredentialCustodyFiles.nodeAuthority],
    violations
  );
  analyzeRoutes(
    ast[invitationAcceptCredentialCustodyFiles.nodeRoute],
    sources[invitationAcceptCredentialCustodyFiles.workerRoute],
    violations
  );
  analyzeWorkerConfig(
    sources[invitationAcceptCredentialCustodyFiles.workerConfig],
    violations
  );
  analyzeSharedContract(
    sources[invitationAcceptCredentialCustodyFiles.sharedContract],
    ast[invitationAcceptCredentialCustodyFiles.sharedContract],
    violations
  );
  analyzeMigration(
    sources[invitationAcceptCredentialCustodyFiles.migration],
    violations
  );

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

function importedCallOwnership(program, checker, rootDir, consumer, callName, owner) {
  const source = program.getSourceFile(path.join(rootDir, consumer));
  const call = source && callsNamed(source, callName)[0];
  const identifier = call && ts.isIdentifier(call.expression) ? call.expression : undefined;
  const resolved = identifier && resolvedSymbolFile(checker, identifier);
  return {
    call: callName,
    consumer,
    expectedOwner: owner,
    resolvedOwner: resolved ? path.relative(rootDir, resolved).replaceAll("\\", "/") : undefined,
    valid: Boolean(
      resolved &&
      canonicalFileName(resolved) === canonicalFileName(path.join(rootDir, owner))
    )
  };
}

function importedIdentifierOwnership(
  program,
  checker,
  rootDir,
  consumer,
  identifierName,
  owner
) {
  const source = program.getSourceFile(path.join(rootDir, consumer));
  let resolved;
  function visit(node) {
    if (!resolved && ts.isIdentifier(node) && node.text === identifierName) {
      const candidate = resolvedSymbolFile(checker, node);
      if (candidate) resolved = candidate;
    }
    if (!resolved) ts.forEachChild(node, visit);
  }
  if (source) visit(source);
  return {
    call: identifierName,
    consumer,
    expectedOwner: owner,
    resolvedOwner: resolved ? path.relative(rootDir, resolved).replaceAll("\\", "/") : undefined,
    valid: Boolean(
      resolved &&
      canonicalFileName(resolved) === canonicalFileName(path.join(rootDir, owner))
    )
  };
}

export function analyzeInvitationAcceptCredentialCustodyTypeOwnership(rootDir) {
  const configPath = ts.findConfigFile(rootDir, ts.sys.fileExists, "tsconfig.json");
  if (!configPath) return { checks: [], diagnostics: ["tsconfig_missing"], valid: false };
  const config = ts.readConfigFile(configPath, ts.sys.readFile);
  if (config.error) {
    return { checks: [], diagnostics: ["tsconfig_read_failed"], valid: false };
  }
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, rootDir);
  const program = ts.createProgram({ options: parsed.options, rootNames: parsed.fileNames });
  const checker = program.getTypeChecker();
  const files = invitationAcceptCredentialCustodyFiles;
  const checks = [
    importedCallOwnership(
      program,
      checker,
      rootDir,
      files.clientApi,
      "createEnterpriseInvitationAcceptRetryCustody",
      files.clientRetry
    ),
    importedCallOwnership(
      program,
      checker,
      rootDir,
      files.workerModel,
      "runWorkerInvitationAcceptIdempotency",
      files.workerHelper
    ),
    importedCallOwnership(
      program,
      checker,
      rootDir,
      files.nodeRoute,
      "runEnterpriseInvitationAcceptIdempotency",
      files.nodeHelper
    ),
    importedIdentifierOwnership(
      program,
      checker,
      rootDir,
      files.nodeRoute,
      "validateEnterpriseInvitationRecoveredSessionCredential",
      files.nodeAuthority
    ),
    importedCallOwnership(
      program,
      checker,
      rootDir,
      files.workerHelper,
      "enterpriseInvitationAcceptanceIdempotencySafeResponse",
      files.sharedContract
    ),
    importedCallOwnership(
      program,
      checker,
      rootDir,
      files.workerHelper,
      "enterpriseInvitationAcceptanceIdempotencyAdditionalData",
      files.sharedContract
    ),
    importedCallOwnership(
      program,
      checker,
      rootDir,
      files.nodeHelper,
      "enterpriseInvitationAcceptanceIdempotencySafeResponse",
      files.sharedContract
    ),
    importedIdentifierOwnership(
      program,
      checker,
      rootDir,
      files.workerHelper,
      "WorkerPostgresCommittedTransactionError",
      files.workerTransaction
    ),
    importedIdentifierOwnership(
      program,
      checker,
      rootDir,
      files.workerModel,
      "WorkerPostgresCommittedTransactionError",
      files.workerTransaction
    ),
    importedIdentifierOwnership(
      program,
      checker,
      rootDir,
      files.nodeRoute,
      "getEnterpriseAuthoritativeSnapshot",
      files.nodeRepository
    )
  ];
  return { checks, diagnostics: [], valid: checks.every((check) => check.valid) };
}

export function readInvitationAcceptCredentialCustodySources(rootDir) {
  return Object.fromEntries(
    Object.values(invitationAcceptCredentialCustodyFiles).map((file) => [
      file,
      fs.readFileSync(path.join(rootDir, file), "utf8")
    ])
  );
}
