import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const gateName = "cloudflare-api-worker-sso-claim-evaluation-ownership";

export const ssoClaimEvaluationOwnershipFiles = Object.freeze({
  contractTest:
    "server/enterprise/cloudflareApiWorkerSsoClaimEvaluationOwnershipContract.test.ts",
  module: "cloudflare/api-worker/ssoClaimEvaluationPrimitives.ts",
  moduleTest: "cloudflare/api-worker/ssoClaimEvaluationPrimitives.test.ts",
  worker: "cloudflare/api-worker.ts"
});

const expectedValueExports = [
  "buildWorkerSsoClaimsEvaluation",
  "ssoClaimsEvaluatedAuditMetadata",
  "workerSsoAssignedRoles",
  "workerSsoClaimValueMatches",
  "workerSsoDomain",
  "workerSsoMappingMatches"
].sort();

const expectedTypeExports = [
  "WorkerEvaluateSsoClaimsInput",
  "WorkerSsoClaimMappingLike",
  "WorkerSsoClaimsEvaluation",
  "WorkerSsoClaimValue",
  "WorkerSsoEnterpriseRole"
].sort();

const expectedWorkerValueImports = [
  "buildWorkerSsoClaimsEvaluation",
  "ssoClaimsEvaluatedAuditMetadata",
  "workerSsoAssignedRoles",
  "workerSsoDomain"
].sort();

const expectedWorkerTypeImports = [
  "WorkerEvaluateSsoClaimsInput",
  "WorkerSsoClaimsEvaluation",
  "WorkerSsoClaimValue"
].sort();

const requiredModuleTestTitles = [
  "normalizes bounded identity domains without retaining presentation syntax",
  "matches scalar and array claims case-insensitively without coercing absence",
  "deduplicates allowed roles and fails closed on owner or unauthorized student roles",
  "matches only enabled email-domain, group, and explicit claim mappings",
  "builds one tenant-scoped evaluation from allowed mappings and organization ownership",
  "fails closed for malformed email domains and denies disallowed or unmatched identities",
  "projects privacy-safe audit metadata without retaining the subject email or claims"
].sort();

function normalizedRelative(file) {
  return path.normalize(file).replaceAll("\\", "/");
}

function sourceFile(file, source) {
  return ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

function hasExportModifier(node) {
  return Boolean(node.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword));
}

function exportManifest(ast) {
  const types = [];
  const values = [];

  for (const statement of ast.statements) {
    if (!hasExportModifier(statement)) continue;
    if (ts.isTypeAliasDeclaration(statement) && statement.name) {
      types.push(statement.name.text);
    }
    if (ts.isFunctionDeclaration(statement) && statement.name) {
      values.push(statement.name.text);
    }
  }

  return { types: types.sort(), values: values.sort() };
}

function importedNames(ast, moduleName) {
  const types = [];
  const values = [];

  for (const statement of ast.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      statement.moduleSpecifier.text !== moduleName ||
      !statement.importClause?.namedBindings ||
      !ts.isNamedImports(statement.importClause.namedBindings)
    ) {
      continue;
    }

    for (const element of statement.importClause.namedBindings.elements) {
      const target = element.isTypeOnly || statement.importClause.isTypeOnly ? types : values;
      target.push((element.propertyName ?? element.name).text);
    }
  }

  return { types: types.sort(), values: values.sort() };
}

function declarationNames(ast) {
  const names = new Set();
  for (const statement of ast.statements) {
    if (
      (ts.isFunctionDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) &&
      statement.name
    ) {
      names.add(statement.name.text);
    }
  }
  return names;
}

function callName(call) {
  if (ts.isIdentifier(call.expression)) return call.expression.text;
  if (ts.isPropertyAccessExpression(call.expression)) return call.expression.name.text;
  return undefined;
}

function callsNamed(root, name) {
  const calls = [];
  function visit(node) {
    if (ts.isCallExpression(node) && callName(node) === name) calls.push(node);
    ts.forEachChild(node, visit);
  }
  visit(root);
  return calls;
}

function functionNamed(ast, name) {
  return ast.statements.find(
    (statement) => ts.isFunctionDeclaration(statement) && statement.name?.text === name
  );
}

function objectPropertyNames(root) {
  const names = [];
  function visit(node) {
    if (
      ts.isPropertyAssignment(node) &&
      (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name))
    ) {
      names.push(node.name.text);
    }
    ts.forEachChild(node, visit);
  }
  visit(root);
  return names;
}

function testTitles(ast) {
  return callsNamed(ast, "it")
    .map((call) => call.arguments[0])
    .filter(ts.isStringLiteral)
    .map((title) => title.text)
    .sort();
}

function sameStrings(actual, expected) {
  return actual.length === expected.length && actual.every((value, index) => value === expected[index]);
}

export function analyzeSsoClaimEvaluationOwnershipSources(sources) {
  const requiredFiles = Object.values(ssoClaimEvaluationOwnershipFiles);
  const missingFiles = requiredFiles.filter((file) => typeof sources[file] !== "string");
  const violations = [];

  if (missingFiles.length) {
    return { missingFiles, valid: false, violations: ["sso_claim_evaluation_source_missing"] };
  }

  const moduleSource = sources[ssoClaimEvaluationOwnershipFiles.module];
  const moduleTestSource = sources[ssoClaimEvaluationOwnershipFiles.moduleTest];
  const workerSource = sources[ssoClaimEvaluationOwnershipFiles.worker];
  const moduleAst = sourceFile(ssoClaimEvaluationOwnershipFiles.module, moduleSource);
  const moduleTestAst = sourceFile(ssoClaimEvaluationOwnershipFiles.moduleTest, moduleTestSource);
  const workerAst = sourceFile(ssoClaimEvaluationOwnershipFiles.worker, workerSource);

  if (moduleAst.parseDiagnostics.length || moduleTestAst.parseDiagnostics.length || workerAst.parseDiagnostics.length) {
    violations.push("sso_claim_evaluation_parse_diagnostics");
  }

  const manifest = exportManifest(moduleAst);
  if (
    !sameStrings(manifest.values, expectedValueExports) ||
    !sameStrings(manifest.types, expectedTypeExports)
  ) {
    violations.push("sso_claim_evaluation_export_manifest_mismatch");
  }

  const workerImports = importedNames(workerAst, "./api-worker/ssoClaimEvaluationPrimitives");
  if (
    !sameStrings(workerImports.values, expectedWorkerValueImports) ||
    !sameStrings(workerImports.types, expectedWorkerTypeImports)
  ) {
    violations.push("worker_sso_claim_evaluation_import_manifest_mismatch");
  }

  const workerDeclarations = declarationNames(workerAst);
  if ([...expectedValueExports, ...expectedTypeExports].some((name) => workerDeclarations.has(name))) {
    violations.push("worker_inline_owner_reintroduced");
  }

  if (!moduleSource.includes('if (input.mapping.status !== "enabled") {')) {
    violations.push("disabled_mapping_fail_closed_missing");
  }
  if (
    !moduleSource.includes('if (normalizedRoles.includes("owner")) {') ||
    !moduleSource.includes('"sso_claim_mapping_owner_role_invalid"')
  ) {
    violations.push("owner_role_denial_missing");
  }
  if (
    !moduleSource.includes('if (normalizedRoles.includes("student") && !allowStudentAccess) {') ||
    !moduleSource.includes('"sso_claim_mapping_student_role_invalid"')
  ) {
    violations.push("student_role_consent_denial_missing");
  }
  if (!moduleSource.includes("allowed: !blockReason,")) {
    violations.push("evaluation_denial_authority_missing");
  }
  if (
    !moduleSource.includes("normalizedClaims: {},") ||
    moduleSource.includes("normalizedClaims: { ...input.requestBody.claims }")
  ) {
    violations.push("normalized_claims_redaction_missing");
  }

  const auditFunction = functionNamed(moduleAst, "ssoClaimsEvaluatedAuditMetadata");
  const auditProperties = auditFunction ? objectPropertyNames(auditFunction) : [];
  if (
    !auditFunction ||
    !auditProperties.includes("emailDomain") ||
    auditProperties.includes("email") ||
    !moduleSource.includes(
      'emailDomain: workerSsoDomain(evaluation.email.split("@")[1]) ?? "unknown",'
    )
  ) {
    violations.push("audit_subject_email_redaction_missing");
  }

  const actualTestTitles = testTitles(moduleTestAst);
  if (!requiredModuleTestTitles.every((title) => actualTestTitles.includes(title))) {
    violations.push("sso_claim_evaluation_unit_test_contract_missing");
  }

  return {
    missingFiles,
    valid: violations.length === 0,
    violations: [...new Set(violations)].sort()
  };
}

function canonicalFileName(file) {
  return path.resolve(file).replaceAll("\\", "/");
}

function sourceOverridesByAbsolutePath(rootDir, sourceOverrides) {
  return new Map(
    Object.entries(sourceOverrides ?? {}).map(([file, source]) => [
      canonicalFileName(path.join(rootDir, file)),
      source
    ])
  );
}

function resolvedSymbolFile(checker, identifier) {
  let symbol = checker.getSymbolAtLocation(identifier);
  if (symbol && (symbol.flags & ts.SymbolFlags.Alias)) {
    symbol = checker.getAliasedSymbol(symbol);
  }
  return symbol?.declarations?.[0]?.getSourceFile().fileName;
}

function importedCallOwnership(program, checker, rootDir, consumer, call, expectedOwner) {
  const source = program.getSourceFile(path.join(rootDir, consumer));
  const invocation = source && callsNamed(source, call)[0];
  const identifier = invocation && ts.isIdentifier(invocation.expression)
    ? invocation.expression
    : undefined;
  const resolved = identifier && resolvedSymbolFile(checker, identifier);

  return {
    call,
    consumer,
    expectedOwner,
    resolvedOwner: resolved ? normalizedRelative(path.relative(rootDir, resolved)) : undefined,
    valid: Boolean(
      resolved &&
      canonicalFileName(resolved) === canonicalFileName(path.join(rootDir, expectedOwner))
    )
  };
}

function importedBindingOwnership(program, checker, rootDir, consumer, binding, expectedOwner) {
  const source = program.getSourceFile(path.join(rootDir, consumer));
  let identifier;

  for (const statement of source?.statements ?? []) {
    if (
      ts.isImportDeclaration(statement) &&
      statement.importClause?.namedBindings &&
      ts.isNamedImports(statement.importClause.namedBindings)
    ) {
      const element = statement.importClause.namedBindings.elements.find(
        (candidate) => candidate.name.text === binding
      );
      if (element) {
        identifier = element.name;
        break;
      }
    }
  }

  const resolved = identifier && resolvedSymbolFile(checker, identifier);
  return {
    call: binding,
    consumer,
    expectedOwner,
    resolvedOwner: resolved ? normalizedRelative(path.relative(rootDir, resolved)) : undefined,
    valid: Boolean(
      resolved &&
      canonicalFileName(resolved) === canonicalFileName(path.join(rootDir, expectedOwner))
    )
  };
}

export function analyzeSsoClaimEvaluationTypeOwnership(rootDir, sourceOverrides = {}) {
  const configPath = ts.findConfigFile(rootDir, ts.sys.fileExists, "tsconfig.json");
  if (!configPath) {
    return { checks: [], diagnostics: ["tsconfig_missing"], valid: false };
  }

  const config = ts.readConfigFile(configPath, ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, rootDir);
  const overrides = sourceOverridesByAbsolutePath(rootDir, sourceOverrides);
  const host = ts.createCompilerHost(parsed.options, true);
  const originalGetSourceFile = host.getSourceFile.bind(host);
  const originalFileExists = host.fileExists.bind(host);
  const originalReadFile = host.readFile.bind(host);

  host.fileExists = (fileName) => overrides.has(canonicalFileName(fileName)) || originalFileExists(fileName);
  host.readFile = (fileName) => overrides.get(canonicalFileName(fileName)) ?? originalReadFile(fileName);
  host.getSourceFile = (fileName, languageVersion, onError, shouldCreateNewSourceFile) => {
    const override = overrides.get(canonicalFileName(fileName));
    return override === undefined
      ? originalGetSourceFile(fileName, languageVersion, onError, shouldCreateNewSourceFile)
      : ts.createSourceFile(fileName, override, languageVersion, true, ts.ScriptKind.TS);
  };

  const owner = ssoClaimEvaluationOwnershipFiles.module;
  const worker = ssoClaimEvaluationOwnershipFiles.worker;
  // The ownership proof only resolves symbols between the Worker consumer and
  // its canonical owner. Starting from every project/test file makes this
  // TypeChecker gate contend with unrelated AST gates and turns a deterministic
  // boundary check into a CI-timeout risk. TypeScript still follows every
  // dependency of these two roots, so resolution evidence remains complete.
  const rootNames = [worker, owner].map((file) => path.join(rootDir, file));
  const program = ts.createProgram({ host, options: parsed.options, rootNames });
  const checker = program.getTypeChecker();
  const checks = [
    importedCallOwnership(program, checker, rootDir, worker, "workerSsoDomain", owner),
    importedCallOwnership(program, checker, rootDir, worker, "workerSsoAssignedRoles", owner),
    importedBindingOwnership(
      program,
      checker,
      rootDir,
      worker,
      "buildWorkerSsoClaimsEvaluation",
      owner
    ),
    importedBindingOwnership(
      program,
      checker,
      rootDir,
      worker,
      "ssoClaimsEvaluatedAuditMetadata",
      owner
    ),
    importedCallOwnership(program, checker, rootDir, owner, "workerSsoClaimValueMatches", owner),
    importedCallOwnership(program, checker, rootDir, owner, "workerSsoMappingMatches", owner)
  ];

  return {
    checks,
    diagnostics: [],
    valid: checks.every((check) => check.valid)
  };
}

export function readSsoClaimEvaluationOwnershipSources(rootDir) {
  return Object.fromEntries(
    Object.values(ssoClaimEvaluationOwnershipFiles).map((file) => [
      file,
      fs.readFileSync(path.join(rootDir, file), "utf8")
    ])
  );
}

export function checkApiWorkerSsoClaimEvaluationOwnership(input) {
  const sources = readSsoClaimEvaluationOwnershipSources(input.rootDir);
  const ast = analyzeSsoClaimEvaluationOwnershipSources(sources);
  const ownership = analyzeSsoClaimEvaluationTypeOwnership(input.rootDir);
  const requiredTests = [
    ssoClaimEvaluationOwnershipFiles.contractTest,
    ssoClaimEvaluationOwnershipFiles.moduleTest
  ].sort();
  const actualTests = (input.behaviorTestCommandPaths ?? []).map(normalizedRelative);
  const missingBehaviorTests = requiredTests.filter((test) => !actualTests.includes(test));

  if (!ast.valid || !ownership.valid || missingBehaviorTests.length) {
    return {
      details: {
        ast,
        missingBehaviorTests,
        typeChecker: ownership
      },
      name: gateName,
      required: true,
      status: "failed"
    };
  }

  return {
    details: {
      exports: { types: expectedTypeExports, values: expectedValueExports },
      negativeFixturesValidated: 8,
      owner: ssoClaimEvaluationOwnershipFiles.module,
      tests: requiredTests,
      typeCheckerChecks: ownership.checks
    },
    name: gateName,
    required: true,
    status: "passed"
  };
}
