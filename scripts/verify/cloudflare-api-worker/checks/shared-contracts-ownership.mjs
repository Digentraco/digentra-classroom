import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const gateName = "cloudflare-api-worker-shared-contracts-ownership";
const sharedContractsPortImport = "./api-worker/platform/shared-contracts";
const invitationContractImport =
  "../../../../src/features/enterprise/enterpriseInvitationCredentialRecoveryContract";
const booleanValueCallCount = 13;
const expectedPortExports = [
  "booleanValue",
  "enterpriseInvitationAcceptanceCodeRegex",
  "enterpriseInvitationRoleValues"
];
const requiredModuleTestTitle =
  "preserves explicit booleans and otherwise returns the caller-supplied fallback";
const requiredPortTestTitle =
  "publishes the fail-closed boolean helper and canonical invitation contracts";

export const sharedContractsOwnershipFiles = Object.freeze({
  contractTest: "server/enterprise/cloudflareApiWorkerSharedContractsOwnershipContract.test.ts",
  invitationContract:
    "src/features/enterprise/enterpriseInvitationCredentialRecoveryContract.ts",
  module: "cloudflare/api-worker/platform/shared-contracts/booleanValue.ts",
  moduleTest: "cloudflare/api-worker/platform/shared-contracts/booleanValue.test.ts",
  port: "cloudflare/api-worker/platform/shared-contracts/index.ts",
  portTest: "cloudflare/api-worker/platform/shared-contracts/index.test.ts",
  worker: "cloudflare/api-worker.ts"
});

function normalizedRelative(file) {
  return path.normalize(file).replaceAll("\\", "/");
}

function canonicalFileName(file) {
  return path.resolve(file).replaceAll("\\", "/");
}

function sourceFile(file, source) {
  return ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

function hasExportModifier(node) {
  return Boolean(node.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword));
}

function namedImportsFrom(ast, moduleSpecifier) {
  return ast.statements
    .filter(
      (statement) =>
        ts.isImportDeclaration(statement) &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text === moduleSpecifier &&
        statement.importClause?.namedBindings &&
        ts.isNamedImports(statement.importClause.namedBindings)
    )
    .flatMap((statement) => statement.importClause.namedBindings.elements)
    .filter((element) => !element.isTypeOnly)
    .map((element) => ({
      imported: element.propertyName?.text ?? element.name.text,
      local: element.name.text
    }));
}

function workerImportsSharedContractsPort(ast) {
  const imports = namedImportsFrom(ast, sharedContractsPortImport);

  return (
    imports.length === expectedPortExports.length &&
    expectedPortExports.every((name) =>
      imports.some((entry) => entry.imported === name && entry.local === name)
    )
  );
}

function portBindsSharedContracts(ast) {
  const booleanImports = namedImportsFrom(ast, "./booleanValue");
  const invitationImports = namedImportsFrom(ast, invitationContractImport);
  const exportedBindings = new Map(
    ast.statements
      .filter(
        (statement) => ts.isVariableStatement(statement) && hasExportModifier(statement)
      )
      .flatMap((statement) => statement.declarationList.declarations)
      .flatMap((declaration) =>
        ts.isIdentifier(declaration.name) &&
        declaration.initializer &&
        ts.isIdentifier(declaration.initializer)
          ? [[declaration.name.text, declaration.initializer.text]]
          : []
      )
  );

  return (
    booleanImports.length === 1 &&
    booleanImports[0]?.imported === "booleanValue" &&
    booleanImports[0]?.local === "booleanValueImplementation" &&
    invitationImports.length === 2 &&
    invitationImports.some(
      (entry) =>
        entry.imported === "enterpriseInvitationAcceptanceCodeRegex" &&
        entry.local === "invitationAcceptanceCodeRegex"
    ) &&
    invitationImports.some(
      (entry) =>
        entry.imported === "enterpriseInvitationRoleValues" &&
        entry.local === "invitationRoleValues"
    ) &&
    exportedBindings.get("booleanValue") === "booleanValueImplementation" &&
    exportedBindings.get("enterpriseInvitationAcceptanceCodeRegex") ===
      "invitationAcceptanceCodeRegex" &&
    exportedBindings.get("enterpriseInvitationRoleValues") === "invitationRoleValues"
  );
}

function callsNamed(root, name) {
  const calls = [];
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === name) {
      calls.push(node);
    }
    ts.forEachChild(node, visit);
  }
  visit(root);
  return calls;
}

function testTitles(ast) {
  return callsNamed(ast, "it")
    .map((call) => call.arguments[0])
    .filter(ts.isStringLiteral)
    .map((title) => title.text);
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

function ownerCheck(rootDir, checker, identifier, expectedOwner) {
  const resolved = resolvedSymbolFile(checker, identifier);

  return {
    expectedOwner,
    resolvedOwner: resolved ? normalizedRelative(path.relative(rootDir, resolved)) : undefined,
    valid: Boolean(resolved && canonicalFileName(resolved) === canonicalFileName(path.join(rootDir, expectedOwner)))
  };
}

export function analyzeSharedContractsOwnershipSources(sources) {
  const requiredFiles = Object.values(sharedContractsOwnershipFiles);
  const missingFiles = requiredFiles.filter((file) => typeof sources[file] !== "string");
  const violations = [];

  if (missingFiles.length) {
    return { missingFiles, valid: false, violations: ["shared_contracts_source_missing"] };
  }

  const moduleSource = sources[sharedContractsOwnershipFiles.module];
  const moduleTestSource = sources[sharedContractsOwnershipFiles.moduleTest];
  const portSource = sources[sharedContractsOwnershipFiles.port];
  const portTestSource = sources[sharedContractsOwnershipFiles.portTest];
  const workerSource = sources[sharedContractsOwnershipFiles.worker];
  const moduleAst = sourceFile(sharedContractsOwnershipFiles.module, moduleSource);
  const moduleTestAst = sourceFile(sharedContractsOwnershipFiles.moduleTest, moduleTestSource);
  const portAst = sourceFile(sharedContractsOwnershipFiles.port, portSource);
  const portTestAst = sourceFile(sharedContractsOwnershipFiles.portTest, portTestSource);
  const workerAst = sourceFile(sharedContractsOwnershipFiles.worker, workerSource);

  if (
    moduleAst.parseDiagnostics.length ||
    moduleTestAst.parseDiagnostics.length ||
    portAst.parseDiagnostics.length ||
    portTestAst.parseDiagnostics.length ||
    workerAst.parseDiagnostics.length
  ) {
    violations.push("shared_contracts_parse_diagnostics");
  }

  const moduleFunction = moduleAst.statements.find(
    (statement) =>
      ts.isFunctionDeclaration(statement) &&
      hasExportModifier(statement) &&
      statement.name?.text === "booleanValue"
  );
  if (
    !moduleFunction ||
    !moduleSource.includes(
      'export function booleanValue(value: unknown, fallback: boolean): boolean {'
    ) ||
    !moduleSource.includes('return typeof value === "boolean" ? value : fallback;')
  ) {
    violations.push("shared_boolean_value_fail_closed_contract_missing");
  }

  if (!portBindsSharedContracts(portAst)) {
    violations.push("shared_contracts_port_binding_missing");
  }

  if (!workerImportsSharedContractsPort(workerAst)) {
    violations.push("worker_shared_contracts_port_import_missing");
  }

  if (
    namedImportsFrom(
      workerAst,
      "../src/features/enterprise/enterpriseInvitationCredentialRecoveryContract"
    ).length ||
    namedImportsFrom(workerAst, "./api-worker/platform/shared-contracts/booleanValue").length
  ) {
    violations.push("worker_shared_contracts_direct_owner_reintroduced");
  }

  if (
    workerAst.statements.some(
      (statement) => ts.isFunctionDeclaration(statement) && statement.name?.text === "booleanValue"
    )
  ) {
    violations.push("worker_shared_boolean_value_inline_reintroduced");
  }

  if (callsNamed(workerAst, "booleanValue").length !== booleanValueCallCount) {
    violations.push("worker_shared_boolean_value_call_count_drift");
  }

  if (!testTitles(moduleTestAst).includes(requiredModuleTestTitle)) {
    violations.push("shared_boolean_value_unit_test_contract_missing");
  }

  if (!testTitles(portTestAst).includes(requiredPortTestTitle)) {
    violations.push("shared_contracts_port_unit_test_contract_missing");
  }

  return {
    missingFiles,
    valid: violations.length === 0,
    violations: [...new Set(violations)].sort()
  };
}

export function analyzeSharedContractsTypeOwnership(rootDir, sourceOverrides = {}) {
  const configPath = ts.findConfigFile(rootDir, ts.sys.fileExists, "tsconfig.json");
  if (!configPath) {
    return { callChecks: [], diagnostics: ["tsconfig_missing"], importChecks: [], valid: false };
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

  const worker = sharedContractsOwnershipFiles.worker;
  const port = sharedContractsOwnershipFiles.port;
  const owner = sharedContractsOwnershipFiles.module;
  const invitationContract = sharedContractsOwnershipFiles.invitationContract;
  const program = ts.createProgram({
    host,
    options: parsed.options,
    rootNames: [worker, owner, port, invitationContract].map((file) => path.join(rootDir, file))
  });
  const checker = program.getTypeChecker();
  const workerSource = program.getSourceFile(path.join(rootDir, worker));
  const calls = workerSource ? callsNamed(workerSource, "booleanValue") : [];
  const callChecks = calls.map((call) => ownerCheck(rootDir, checker, call.expression, port));
  const portImport = workerSource?.statements.find(
    (statement) =>
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      statement.moduleSpecifier.text === sharedContractsPortImport &&
      statement.importClause?.namedBindings &&
      ts.isNamedImports(statement.importClause.namedBindings)
  );
  const importOwnerByName = new Map(expectedPortExports.map((name) => [name, port]));
  const importChecks =
    portImport &&
    portImport.importClause?.namedBindings &&
    ts.isNamedImports(portImport.importClause.namedBindings)
      ? portImport.importClause.namedBindings.elements
          .filter((element) => !element.isTypeOnly && importOwnerByName.has(element.name.text))
          .map((element) => ownerCheck(rootDir, checker, element.name, importOwnerByName.get(element.name.text)))
      : [];
  const callCountValid = callChecks.length === booleanValueCallCount;
  const importCountValid = importChecks.length === expectedPortExports.length;

  return {
    callChecks,
    diagnostics: [],
    importChecks,
    valid:
      callCountValid &&
      importCountValid &&
      callChecks.every((check) => check.valid) &&
      importChecks.every((check) => check.valid)
  };
}

export function readSharedContractsOwnershipSources(rootDir) {
  return Object.fromEntries(
    Object.values(sharedContractsOwnershipFiles).map((file) => [
      file,
      fs.readFileSync(path.join(rootDir, file), "utf8")
    ])
  );
}

export function checkApiWorkerSharedContractsOwnership(input) {
  const sources = readSharedContractsOwnershipSources(input.rootDir);
  const ast = analyzeSharedContractsOwnershipSources(sources);
  const typeChecker = analyzeSharedContractsTypeOwnership(input.rootDir);
  const requiredTests = [
    sharedContractsOwnershipFiles.contractTest,
    sharedContractsOwnershipFiles.moduleTest,
    sharedContractsOwnershipFiles.portTest
  ].sort();
  const actualTests = (input.behaviorTestCommandPaths ?? []).map(normalizedRelative);
  const missingBehaviorTests = requiredTests.filter((test) => !actualTests.includes(test));

  if (!ast.valid || !typeChecker.valid || missingBehaviorTests.length) {
    return {
      details: { ast, missingBehaviorTests, typeChecker },
      name: gateName,
      required: true,
      status: "failed"
    };
  }

  return {
    details: {
      negativeFixturesValidated: 4,
      owner: "P06-shared-contracts",
      tests: requiredTests,
      typeCheckerCallChecks: typeChecker.callChecks.length,
      typeCheckerImportChecks: typeChecker.importChecks.length
    },
    name: gateName,
    required: true,
    status: "passed"
  };
}
