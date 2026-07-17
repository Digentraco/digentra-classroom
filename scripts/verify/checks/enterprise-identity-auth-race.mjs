import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

export const enterpriseIdentityAuthRaceFiles = Object.freeze({
  authorization:
    "server/enterprise/enterpriseInvitationCreateAuthorization.ts",
  config: "server/db/config.ts",
  integration: "server/db/verifyEnterpriseDatabase.ts",
  pool: "server/db/pool.ts",
  runtime: "server/db/enterpriseIdentityAuthRaceVerifier.ts",
  writer: "server/enterprise/enterprisePostgresIdentityWrites.ts"
});

function parseSource(fileName, source) {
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

function functionNamed(root, name) {
  let match;

  function visit(node) {
    if (
      !match &&
      ts.isFunctionDeclaration(node) &&
      node.name?.text === name
    ) {
      match = node;
      return;
    }
    if (!match) ts.forEachChild(node, visit);
  }

  visit(root);
  return match;
}

function variableNamed(root, name) {
  let match;

  function visit(node) {
    if (
      !match &&
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === name
    ) {
      match = node;
      return;
    }
    if (!match) ts.forEachChild(node, visit);
  }

  visit(root);
  return match;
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

function propertyChain(node) {
  if (ts.isIdentifier(node)) return node.text;
  if (ts.isPropertyAccessExpression(node)) {
    const owner = propertyChain(node.expression);
    return owner ? `${owner}.${node.name.text}` : undefined;
  }
  return undefined;
}

function callsByPropertyChain(root, chain) {
  return callsNamed(root, chain.split(".").at(-1)).filter(
    (call) => propertyChain(call.expression) === chain
  );
}

function containsCall(root, name) {
  return callsNamed(root, name).length > 0;
}

function queryCalls(root, receiver) {
  return callsByPropertyChain(root, `${receiver}.query`);
}

function queryText(call) {
  return call?.arguments[0]?.getText() ?? "";
}

function hasQuery(root, receiver, ...fragments) {
  return queryCalls(root, receiver).some((call) => {
    const text = queryText(call);
    return fragments.every((fragment) => text.includes(fragment));
  });
}

function findTryWithFinallyCall(root, callName) {
  let match = false;

  function visit(node) {
    if (
      ts.isTryStatement(node) &&
      node.finallyBlock &&
      callsNamed(node.finallyBlock, callName).length === 1
    ) {
      match = true;
    }
    if (!match) ts.forEachChild(node, visit);
  }

  if (root) visit(root);
  return match;
}

function awaitIdentifierPosition(root, identifier) {
  let position;

  function visit(node) {
    if (
      position === undefined &&
      ts.isAwaitExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === identifier
    ) {
      position = node.getStart();
    }
    if (position === undefined) ts.forEachChild(node, visit);
  }

  if (root) visit(root);
  return position;
}

function scenarioNames(root) {
  const declaration = variableNamed(root, "requiredRaceScenarios");
  const initializer = declaration?.initializer;
  if (!initializer || !ts.isArrayLiteralExpression(initializer)) return [];
  return initializer.elements
    .filter(ts.isStringLiteral)
    .map((element) => element.text)
    .sort();
}

function analyzeRuntime(ast, violations) {
  const evaluator = functionNamed(ast, "evaluateEnterpriseIdentityAuthRaceEvidence");
  const prepare = functionNamed(ast, "prepareRaceFixture");
  const cleanup = functionNamed(ast, "cleanupRaceFixture");
  const readState = functionNamed(ast, "readRaceState");
  const race = functionNamed(ast, "runDeprovisionRace");
  const roleRace = functionNamed(ast, "runInvitationCreateRoleRevokeRace");
  const verifier = functionNamed(ast, "verifyEnterpriseIdentityAuthDeprovisionRaces");

  if (
    !evaluator ||
    !prepare ||
    !cleanup ||
    !readState ||
    !race ||
    !roleRace ||
    !verifier
  ) {
    violations.push("race_runtime_function_missing");
    return;
  }

  const writerCalls = callsNamed(race, "persistEnterpriseIdentityMutationDeltaToPostgres");
  const writerInput = callObjectArgument(writerCalls[0]);
  const writerClient = propertyInitializer(objectProperty(writerInput, "client"));
  if (
    writerCalls.length !== 1 ||
    !writerClient ||
    !ts.isIdentifier(writerClient) ||
    writerClient.text !== "auth"
  ) {
    violations.push("runtime_writer_call_missing");
  }

  const roleRaceWriterCalls = callsNamed(
    roleRace,
    "persistEnterpriseIdentityMutationDeltaToPostgres"
  );
  const roleRaceWriterInput = callObjectArgument(roleRaceWriterCalls[0]);
  const roleRaceWriterClient = propertyInitializer(
    objectProperty(roleRaceWriterInput, "client")
  );
  const beforePersist = propertyInitializer(
    objectProperty(roleRaceWriterInput, "beforePersist")
  );
  if (
    roleRaceWriterCalls.length !== 1 ||
    !roleRaceWriterClient ||
    !ts.isIdentifier(roleRaceWriterClient) ||
    roleRaceWriterClient.text !== "auth" ||
    !beforePersist ||
    !containsCall(
      beforePersist,
      "verifyEnterpriseInvitationCreateAuthorizationInTransaction"
    )
  ) {
    violations.push("invitation_create_authorization_revalidation_missing");
  }

  if (callsByPropertyChain(race, "input.runtimePool.connect").length !== 3) {
    violations.push("runtime_pool_connection_count_invalid");
  }
  if (callsByPropertyChain(roleRace, "input.runtimePool.connect").length !== 3) {
    violations.push("role_race_pool_connection_count_invalid");
  }
  if (
    callsByPropertyChain(prepare, "input.fixturePool.connect").length !== 1 ||
    callsByPropertyChain(cleanup, "input.fixturePool.connect").length !== 1 ||
    callsByPropertyChain(readState, "input.runtimePool.connect").length !== 1
  ) {
    violations.push("runtime_fixture_pool_separation_invalid");
  }

  const lockWait = functionNamed(ast, "waitForRowLock");
  if (!lockWait || !hasQuery(lockWait, "observer", "FROM pg_stat_activity", "pid = $1")) {
    violations.push("postgres_lock_observation_missing");
  }
  if (!lockWait?.getText().includes('wait_event_type === "Lock"')) {
    violations.push("postgres_lock_wait_type_missing");
  }

  if (!findTryWithFinallyCall(race, "cleanupRaceFixture")) {
    violations.push("race_cleanup_not_finally_owned");
  }
  if (!findTryWithFinallyCall(roleRace, "cleanupRaceFixture")) {
    violations.push("role_race_cleanup_not_finally_owned");
  }

  const lockCall = callsNamed(race, "waitForRowLock")[0];
  const commitCall = queryCalls(race, "locker").find((call) => queryText(call).includes('"COMMIT"'));
  const authOutcomeAwait = awaitIdentifierPosition(race, "authOutcome");
  if (
    !lockCall ||
    !commitCall ||
    authOutcomeAwait === undefined ||
    !(lockCall.getStart() < commitCall.getStart() && commitCall.getStart() < authOutcomeAwait)
  ) {
    violations.push("race_lock_commit_order_invalid");
  }

  const roleLockCall = callsNamed(roleRace, "waitForRowLock")[0];
  const roleCommitCall = queryCalls(roleRace, "locker").find((call) =>
    queryText(call).includes('"COMMIT"')
  );
  const roleAuthOutcomeAwait = awaitIdentifierPosition(roleRace, "authOutcome");
  if (
    !roleLockCall ||
    !roleCommitCall ||
    roleAuthOutcomeAwait === undefined ||
    !(
      roleLockCall.getStart() < roleCommitCall.getStart() &&
      roleCommitCall.getStart() < roleAuthOutcomeAwait
    )
  ) {
    violations.push("role_race_lock_commit_order_invalid");
  }

  if (
    !hasQuery(race, "locker", '"BEGIN"') ||
    !hasQuery(race, "locker", "UPDATE enterprise_users", "status = 'deprovisioned'") ||
    !hasQuery(race, "auth", '"BEGIN"') ||
    !hasQuery(race, "auth", "SET LOCAL lock_timeout") ||
    !hasQuery(race, "auth", '"ROLLBACK"')
  ) {
    violations.push("race_transaction_protocol_missing");
  }
  if (
    !hasQuery(roleRace, "locker", '"BEGIN"') ||
    !hasQuery(
      roleRace,
      "locker",
      "DELETE FROM enterprise_user_roles",
      "role = 'owner'",
      "RETURNING role"
    ) ||
    !hasQuery(roleRace, "auth", '"BEGIN"') ||
    !hasQuery(roleRace, "auth", "SET LOCAL lock_timeout") ||
    !hasQuery(roleRace, "auth", '"ROLLBACK"')
  ) {
    violations.push("role_race_transaction_protocol_missing");
  }

  const evaluatorText = evaluator.getText();
  if (!evaluatorText.includes("scenario.authErrorStatus !== 409")) {
    violations.push("conflict_status_contract_missing");
  }
  if (
    !evaluatorText.includes('scenario.userStatus !== "deprovisioned"') ||
    !evaluatorText.includes("!scenario.userDeprovisionedAtPresent") ||
    !evaluatorText.includes("scenario.sessionCount !== 0") ||
    !evaluatorText.includes('scenario.invitationStatus !== "pending"')
  ) {
    violations.push("post_race_authority_evidence_missing");
  }
  if (
    !evaluatorText.includes('name === "invitation_create_after_role_revoke"') ||
    !evaluatorText.includes('scenario.userStatus !== "active"') ||
    !evaluatorText.includes("scenario.sessionCount !== 1") ||
    !evaluatorText.includes("scenario.roleCount !== 0") ||
    !evaluatorText.includes("scenario.invitationStatus !== undefined") ||
    !readState.getText().includes("FROM enterprise_user_roles")
  ) {
    violations.push("role_race_post_authority_evidence_missing");
  }

  if (
    JSON.stringify(scenarioNames(ast)) !==
    JSON.stringify([
      "invitation_accept_after_deprovision",
      "invitation_create_after_role_revoke",
      "sso_after_deprovision"
    ])
  ) {
    violations.push("required_race_scenarios_missing");
  }

  const cleanupText = cleanup.getText();
  if (
    !cleanupText.includes("DELETE FROM enterprise_sessions WHERE tenant_id = $1 AND id = $2") ||
    !cleanupText.includes("DELETE FROM enterprise_invitations WHERE tenant_id = $1 AND id = $2") ||
    !cleanupText.includes("DELETE FROM enterprise_user_roles WHERE tenant_id = $1 AND user_id = $2") ||
    !cleanupText.includes("DELETE FROM enterprise_users WHERE tenant_id = $1 AND id = $2") ||
    !cleanupText.includes("deletedUser.rowCount !== 1") ||
    cleanupText.includes("LIKE 'race_")
  ) {
    violations.push("exact_fixture_cleanup_contract_missing");
  }

  const verifierText = verifier.getText();
  if (
    !containsCall(verifier, "legacyIdToUuid") ||
    !verifierText.includes("expectedTenantId !== input.tenantId") ||
    callsNamed(verifier, "runInvitationCreateRoleRevokeRace").length !== 1
  ) {
    violations.push("tenant_uuid_authority_missing");
  }
}

function analyzeIntegration(ast, violations) {
  const check = functionNamed(ast, "checkIdentityAuthDeprovisionRacePostgres");
  if (!check) {
    violations.push("database_live_gate_missing");
    return;
  }

  const fixturePoolDeclaration = variableNamed(check, "fixturePool");
  const fixturePoolInitializer = fixturePoolDeclaration?.initializer;
  if (
    !fixturePoolInitializer ||
    !containsCall(fixturePoolInitializer, "createPostgresPool") ||
    !containsCall(fixturePoolInitializer, "loadDatabaseRoleDrillConfig")
  ) {
    violations.push("fixture_pool_authority_invalid");
  }

  const verificationCall = callsNamed(check, "verifyEnterpriseIdentityAuthDeprovisionRaces")[0];
  const input = callObjectArgument(verificationCall);
  const runtimePool = propertyInitializer(objectProperty(input, "runtimePool"));
  const fixturePool = propertyInitializer(objectProperty(input, "fixturePool"));
  if (
    !runtimePool ||
    !containsCall(runtimePool, "getPostgresPool")
  ) {
    violations.push("runtime_pool_authority_invalid");
  }
  if (!fixturePool || !ts.isIdentifier(fixturePool) || fixturePool.text !== "fixturePool") {
    violations.push("fixture_pool_binding_invalid");
  }

  if (!findTryWithFinallyCall(check, "end")) {
    violations.push("fixture_pool_cleanup_missing");
  }

  const checkText = check.getText();
  const evidenceCalls = [
    ...callsNamed(check, "passed"),
    ...callsNamed(check, "failed")
  ].filter((call) =>
    ts.isStringLiteral(call.arguments[0]) &&
    call.arguments[0].text === "identity-auth-deprovision-race-postgres"
  );
  const evidenceFields = evidenceCalls.flatMap((call) => {
    const object = callObjectArgument(call);
    return object?.properties.map(propertyName).filter(Boolean) ?? [];
  });
  if (
    checkText.includes("error.message") ||
    evidenceFields.includes("tenantExternalKey") ||
    evidenceFields.includes("error") ||
    !checkText.includes('failureCode: "identity_auth_race_execution_failed"') ||
    !checkText.includes("tenantScoped: true")
  ) {
    violations.push("race_evidence_redaction_invalid");
  }

  const sourceText = ast.getText();
  if (
    !sourceText.includes('"identity-auth-deprovision-race-postgres"') ||
    !sourceText.includes("checkIdentityAuthDeprovisionRacePostgres")
  ) {
    violations.push("database_live_gate_registration_missing");
  }
}

function analyzeWriter(ast, violations) {
  const persistInvitationDeltas = functionNamed(ast, "persistInvitationDeltaRows");
  const invitationCompareAndSwap = persistInvitationDeltas && queryCalls(
    persistInvitationDeltas,
    "client"
  ).find((call) =>
    queryText(call).includes("enterprise_auth_invitation_delta_compare_and_swap")
  );
  const compareAndSwapText = queryText(invitationCompareAndSwap);

  if (
    !persistInvitationDeltas ||
    !invitationCompareAndSwap ||
    !compareAndSwapText.includes("token_preview = CASE") ||
    !compareAndSwapText.includes(
      "WHEN $10 = 'revoked' THEN enterprise_invitations.token_preview"
    ) ||
    !compareAndSwapText.includes("ELSE $11") ||
    compareAndSwapText.includes("token_preview = $11")
  ) {
    violations.push("invitation_revoke_digest_preservation_missing");
  }
}

export function analyzeEnterpriseIdentityAuthRaceSources(sources) {
  const missingFiles = [
    enterpriseIdentityAuthRaceFiles.runtime,
    enterpriseIdentityAuthRaceFiles.integration,
    enterpriseIdentityAuthRaceFiles.writer
  ].filter((file) => typeof sources[file] !== "string");

  if (missingFiles.length) {
    return {
      missingFiles,
      valid: false,
      violations: ["identity_auth_race_source_missing"]
    };
  }

  const violations = [];
  analyzeRuntime(
    parseSource(
      enterpriseIdentityAuthRaceFiles.runtime,
      sources[enterpriseIdentityAuthRaceFiles.runtime]
    ),
    violations
  );
  analyzeIntegration(
    parseSource(
      enterpriseIdentityAuthRaceFiles.integration,
      sources[enterpriseIdentityAuthRaceFiles.integration]
    ),
    violations
  );
  analyzeWriter(
    parseSource(
      enterpriseIdentityAuthRaceFiles.writer,
      sources[enterpriseIdentityAuthRaceFiles.writer]
    ),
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

function callOwnershipInFunction(
  program,
  checker,
  rootDir,
  consumer,
  functionName,
  callName,
  expectedOwner
) {
  const source = program.getSourceFile(path.join(rootDir, consumer));
  const ownerFunction = source && functionNamed(source, functionName);
  const call = ownerFunction && callsNamed(ownerFunction, callName)[0];
  const identifier = call && ts.isIdentifier(call.expression) ? call.expression : undefined;
  const resolved = identifier && resolvedSymbolFile(checker, identifier);

  return {
    call: callName,
    consumer,
    expectedOwner,
    functionName,
    resolvedOwner: resolved
      ? path.relative(rootDir, resolved).replaceAll("\\", "/")
      : undefined,
    valid: Boolean(
      resolved &&
      canonicalFileName(resolved) === canonicalFileName(path.join(rootDir, expectedOwner))
    )
  };
}

export function analyzeEnterpriseIdentityAuthRaceTypeOwnership(rootDir) {
  const configPath = ts.findConfigFile(rootDir, ts.sys.fileExists, "tsconfig.json");
  if (!configPath) {
    return { checks: [], diagnostics: ["tsconfig_missing"], valid: false };
  }

  const config = ts.readConfigFile(configPath, ts.sys.readFile);
  if (config.error) {
    return { checks: [], diagnostics: ["tsconfig_read_failed"], valid: false };
  }
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, rootDir);
  const program = ts.createProgram({
    options: parsed.options,
    rootNames: parsed.fileNames
  });
  const checker = program.getTypeChecker();
  const checks = [
    callOwnershipInFunction(
      program,
      checker,
      rootDir,
      enterpriseIdentityAuthRaceFiles.runtime,
      "runDeprovisionRace",
      "persistEnterpriseIdentityMutationDeltaToPostgres",
      enterpriseIdentityAuthRaceFiles.writer
    ),
    callOwnershipInFunction(
      program,
      checker,
      rootDir,
      enterpriseIdentityAuthRaceFiles.runtime,
      "runInvitationCreateRoleRevokeRace",
      "persistEnterpriseIdentityMutationDeltaToPostgres",
      enterpriseIdentityAuthRaceFiles.writer
    ),
    callOwnershipInFunction(
      program,
      checker,
      rootDir,
      enterpriseIdentityAuthRaceFiles.runtime,
      "runInvitationCreateRoleRevokeRace",
      "verifyEnterpriseInvitationCreateAuthorizationInTransaction",
      enterpriseIdentityAuthRaceFiles.authorization
    ),
    callOwnershipInFunction(
      program,
      checker,
      rootDir,
      enterpriseIdentityAuthRaceFiles.integration,
      "checkIdentityAuthDeprovisionRacePostgres",
      "verifyEnterpriseIdentityAuthDeprovisionRaces",
      enterpriseIdentityAuthRaceFiles.runtime
    ),
    callOwnershipInFunction(
      program,
      checker,
      rootDir,
      enterpriseIdentityAuthRaceFiles.integration,
      "checkIdentityAuthDeprovisionRacePostgres",
      "loadDatabaseRoleDrillConfig",
      enterpriseIdentityAuthRaceFiles.config
    ),
    callOwnershipInFunction(
      program,
      checker,
      rootDir,
      enterpriseIdentityAuthRaceFiles.integration,
      "checkIdentityAuthDeprovisionRacePostgres",
      "createPostgresPool",
      enterpriseIdentityAuthRaceFiles.pool
    ),
    callOwnershipInFunction(
      program,
      checker,
      rootDir,
      enterpriseIdentityAuthRaceFiles.integration,
      "checkIdentityAuthDeprovisionRacePostgres",
      "getPostgresPool",
      enterpriseIdentityAuthRaceFiles.pool
    )
  ];

  return {
    checks,
    diagnostics: [],
    valid: checks.every((check) => check.valid)
  };
}

export function readEnterpriseIdentityAuthRaceSources(rootDir) {
  return Object.fromEntries(
    Object.values(enterpriseIdentityAuthRaceFiles).map((file) => [
      file,
      fs.readFileSync(path.join(rootDir, file), "utf8")
    ])
  );
}
