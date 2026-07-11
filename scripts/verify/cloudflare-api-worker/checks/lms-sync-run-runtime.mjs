import { createHash } from "node:crypto";
import path from "node:path";
import ts from "typescript";

const gateName = "cloudflare-api-worker-lms-sync-run-runtime-primitives-boundary";
const moduleFilePath = "cloudflare/api-worker/lmsSyncRunRuntimePrimitives.ts";
const testFilePath = "cloudflare/api-worker/lmsSyncRunRuntimePrimitives.test.ts";
const workerFilePath = "cloudflare/api-worker.ts";
const integrationTestFilePath = "cloudflare/api-worker.test.ts";
const moduleSpecifier = "./api-worker/lmsSyncRunRuntimePrimitives";
const exportedFunctionNames = [
  "applyWorkerRetriedLmsSyncRun",
  "assertAssignmentLmsSyncActorScope",
  "assignmentLmsSyncedAuditMetadata",
  "assignmentLmsSyncRetryAuditMetadata",
  "createWorkerAssignmentLmsSyncRun",
  "defaultWorkerLmsReadinessNote",
  "lmsReadinessHardenedAuditMetadata"
].sort();
const privateFunctionName = "workerHasTenantWideAssignmentLmsSyncRole";
const expectedModuleImports = [
  ["./assignmentDeliveryPrimitives", "assignmentLmsSyncPayloadError", false],
  ["./assignmentWriteModel", "WorkerLmsIntegration", true],
  ["./assignmentWriteModel", "WorkerStudentAssignment", true],
  ["./assignmentWriteModel", "WorkerTemplateAssignmentClassroom", true],
  ["./lmsSyncWriteModel", "LmsSyncRun", true],
  ["./sessionAuthority", "WorkerSessionAuthority", true]
].sort(compareJson);
const expectedModuleIdentifierCounts = {
  applyWorkerRetriedLmsSyncRun: 1,
  assertAssignmentLmsSyncActorScope: 1,
  assignmentLmsSyncedAuditMetadata: 1,
  assignmentLmsSyncRetryAuditMetadata: 1,
  createWorkerAssignmentLmsSyncRun: 1,
  defaultWorkerLmsReadinessNote: 1,
  lmsReadinessHardenedAuditMetadata: 1,
  workerHasTenantWideAssignmentLmsSyncRole: 2
};
const expectedWorkerIdentifierCounts = {
  applyWorkerRetriedLmsSyncRun: 3,
  assertAssignmentLmsSyncActorScope: 4,
  assignmentLmsSyncedAuditMetadata: 4,
  assignmentLmsSyncRetryAuditMetadata: 3,
  createWorkerAssignmentLmsSyncRun: 3,
  defaultWorkerLmsReadinessNote: 2,
  lmsReadinessHardenedAuditMetadata: 2
};
const expectedModuleFunctionDigests = {
  applyWorkerRetriedLmsSyncRun:
    "e6f4fe6361de7fddc95d54c1f55773402671ed123a52a50d6d0462b5f01bc405",
  assertAssignmentLmsSyncActorScope:
    "20bab3096c35b665ed8c177e7f27ae3a839d192463ce29f98c55163241fce15e",
  assignmentLmsSyncedAuditMetadata:
    "14c85a496d166beef4c7e027851ce55a379236ef914c335a6f87c3840cee0d2c",
  assignmentLmsSyncRetryAuditMetadata:
    "7142120219d115cfb63b43aefb4cb339501c5a3d63ad7ed2c86f375655021b96",
  createWorkerAssignmentLmsSyncRun:
    "381348e33e715d6a72b0675bba87a3a9a28983eb2d704e28a3fe9f17a3f8f381",
  defaultWorkerLmsReadinessNote:
    "6314f5c6633449ebb80aff430b2baa6706c72d160a21e3e7b7f76461cc51c0d5",
  lmsReadinessHardenedAuditMetadata:
    "74467c3ad9bfb4c7531606d343bb6ba79a7b4d08a329ab489cd8804b0637446b",
  workerHasTenantWideAssignmentLmsSyncRole:
    "51ef0246a6438d22aae7211790b0f9cbdaca0a88d770c235e503240d72a8aae8"
};
const expectedConsumerDigests = {
  hardenLmsReadinessInTransaction:
    "036072d4af2e832741b5695c80cf46a8c9f4b6aa8cd809a91442042e6f868ac2",
  retryWorkerLmsReadinessRunInTransaction:
    "47418c969cdcc46c064ce03911230a26f4d61b99750ea6d7d8dca4c7db9e1646",
  syncWorkerLmsReadinessAssignmentInTransaction:
    "b791e17d6d5fc0c8411454564ba712311636594056665621251ed7487371b6a5"
};
const expectedFactoryDigest =
  "58b6922cb584e2e96f657470f491052503568025fd8e9107d167982de3aeb234";
const expectedModuleSemanticDigest =
  "69c9d8f37f50e65c1340aedc249011389183b61124e411d8bf1bddb2889c205c";
const expectedTestSemanticDigest =
  "f24abe87f2ade961eaf59b2bf0f760cc15ecedbfc785b56739cdd9296a1beb4f";
const expectedDirectTestDigests = {
  "allows every tenant-wide role and the classroom teacher":
    "6881b7263a47bb9ae5ec51d67258082eb00acfaf23f55ff6993ad17b12f2eeb9",
  "builds exact LMS readiness audit metadata":
    "f345a71f62f6fae405a4db754049f151d1551b2e3dedccc1612c2d20466879da",
  "builds exact sync and retry audit metadata":
    "96a3548f3714a1e046d48b1b883193ec3ecfd10c3888e6637467332f09b6915e",
  "builds the established readiness note":
    "a17bf46e24317475510994eadc40604614440f214a3f007480fbc1995a2174f6",
  "builds the exact first-attempt sync run with a controlled UUID suffix":
    "8a305b42bf9549b66786bf8c7c840a4891e475db9545722a6019d07a6bcb3d01",
  "projects a retry without stale failure fields or source mutation":
    "3361c537d38c5628da01f05758dcaab932b0d411e66ac0670dda12b38b7dbdf4",
  "rejects a teacher outside the assignment classroom":
    "fddcbf553affaa1f250a447a99b65713b9b573e7b4578ff54154b715674ce4be"
};
const expectedIntegrationTestDigests = {
  "hardens Worker LMS readiness through one serializable PostgreSQL transaction":
    "30bfdc9d4fea54dea6c97ecba61cceb97e475311adebafaa113bf8a7cce3c486",
  "keeps Worker LMS readiness hardening disabled by default in production config":
    "83b9765173c81aee39ad0f78064657c245da6edf5f63e7f6d0b7fd7a7cd287af",
  "rejects Worker assignment LMS sync writes for teachers outside the assignment classroom":
    "3295cafb3ddf1c35ba61010076445d5449dd831e61d99c3b991ed5f654db01c8",
  "retries Worker LMS sync state through Hyperdrive with queue record and sealed audit":
    "e42ff7767544171de6ca25335025c72218dee0a7224bf7ad1ace5cf171bcfe4f",
  "rolls back Worker LMS readiness hardening when operational persistence fails":
    "297f9a012b8d61b3824d754df0ec821c572f9363f874f98a4b8bc4a8119381c2",
  "syncs Worker assignment LMS state through Hyperdrive with queue record and sealed audit":
    "606d387d018488b8e149a33b9c7386f3b06a089ad60e5d32511f4b7c147dcb6b"
};
const expectedFactoryInjections = [
  "applyWorkerRetriedLmsSyncRun",
  "assertAssignmentLmsSyncActorScope",
  "assignmentLmsSyncedAuditMetadata",
  "assignmentLmsSyncRetryAuditMetadata",
  "createWorkerAssignmentLmsSyncRun"
].sort();
const printer = ts.createPrinter({
  newLine: ts.NewLineKind.LineFeed,
  removeComments: true
});

function compareJson(left, right) {
  return JSON.stringify(left).localeCompare(JSON.stringify(right));
}

function recordsEqual(left, right) {
  return JSON.stringify(Object.entries(left).sort(compareJson)) ===
    JSON.stringify(Object.entries(right).sort(compareJson));
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function ast(source, filePath, rootDir) {
  return ts.createSourceFile(
    path.resolve(rootDir, filePath),
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
}

function nodeDigest(node, sourceFile) {
  return node
    ? sha256(printer.printNode(ts.EmitHint.Unspecified, node, sourceFile))
    : undefined;
}

function fileDigest(sourceFile) {
  return sha256(printer.printFile(sourceFile));
}

function functionDeclarations(sourceFile, names) {
  return Object.fromEntries(names.map((name) => {
    const matches = sourceFile.statements.filter(
      (statement) => ts.isFunctionDeclaration(statement) && statement.name?.text === name
    );
    return [name, matches.length === 1 ? matches[0] : undefined];
  }));
}

function functionDigests(sourceFile, names) {
  const declarations = functionDeclarations(sourceFile, names);
  return Object.fromEntries(
    Object.entries(declarations).map(([name, declaration]) => [
      name,
      nodeDigest(declaration, sourceFile)
    ])
  );
}

function importRecords(sourceFile) {
  return sourceFile.statements
    .filter(ts.isImportDeclaration)
    .flatMap((statement) => {
      if (
        !ts.isStringLiteral(statement.moduleSpecifier) ||
        !statement.importClause?.namedBindings ||
        !ts.isNamedImports(statement.importClause.namedBindings)
      ) return [];
      return statement.importClause.namedBindings.elements.map((element) => [
        statement.moduleSpecifier.text,
        element.propertyName?.text ?? element.name.text,
        statement.importClause.isTypeOnly || element.isTypeOnly
      ]);
    })
    .sort(compareJson);
}

function identifierCounts(sourceFile, names) {
  const counts = Object.fromEntries(names.map((name) => [name, 0]));
  function visit(node) {
    if (ts.isIdentifier(node) && Object.hasOwn(counts, node.text)) {
      counts[node.text] += 1;
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return counts;
}

function bindingWrites(sourceFile, names) {
  const writes = [];
  const expected = new Set(names);
  function visit(node) {
    if (
      ts.isBinaryExpression(node) &&
      ts.isIdentifier(node.left) &&
      expected.has(node.left.text) &&
      node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
      node.operatorToken.kind <= ts.SyntaxKind.LastAssignment
    ) writes.push(node.left.text);
    if (
      (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
      ts.isIdentifier(node.operand) &&
      expected.has(node.operand.text)
    ) writes.push(node.operand.text);
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return writes;
}

function moduleAccesses(sourceFile) {
  const accesses = [];
  const initializers = new Map();
  function collectInitializers(node) {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer
    ) initializers.set(node.name.text, node.initializer);
    ts.forEachChild(node, collectInitializers);
  }
  collectInitializers(sourceFile);
  function staticString(node, seen = new Set()) {
    if (!node) return undefined;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      return node.text;
    }
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.PlusToken
    ) {
      const left = staticString(node.left, seen);
      const right = staticString(node.right, seen);
      return left !== undefined && right !== undefined ? `${left}${right}` : undefined;
    }
    if (ts.isIdentifier(node) && !seen.has(node.text)) {
      const initializer = initializers.get(node.text);
      return initializer
        ? staticString(initializer, new Set([...seen, node.text]))
        : undefined;
    }
    return undefined;
  }
  function requireDerived(node, seen = new Set()) {
    if (!node) return false;
    if (ts.isIdentifier(node) && node.text === "require") return true;
    if (ts.isIdentifier(node) && !seen.has(node.text)) {
      const initializer = initializers.get(node.text);
      return initializer
        ? requireDerived(initializer, new Set([...seen, node.text]))
        : false;
    }
    return false;
  }
  function targetLike(node) {
    return staticString(node)?.includes("lmsSyncRunRuntimePrimitives") ||
      node?.getText(sourceFile).includes("lmsSyncRunRuntimePrimitives");
  }
  for (const statement of sourceFile.statements) {
    if (
      (ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) &&
      statement.moduleSpecifier &&
      targetLike(statement.moduleSpecifier)
    ) {
      accesses.push({
        kind: ts.isImportDeclaration(statement) ? "static_import" : "static_export",
        value: ts.isStringLiteral(statement.moduleSpecifier)
          ? statement.moduleSpecifier.text
          : statement.moduleSpecifier.getText(sourceFile)
      });
    }
  }
  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        requireDerived(node.expression)) &&
      targetLike(node.arguments[0])
    ) {
      accesses.push({ kind: "dynamic_access", value: node.arguments[0].getText(sourceFile) });
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return accesses;
}

function factoryEvidence(workerAst) {
  const calls = [];
  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "createLmsSyncWriteModel"
    ) calls.push(node);
    ts.forEachChild(node, visit);
  }
  visit(workerAst);
  const call = calls.length === 1 ? calls[0] : undefined;
  const argument = call?.arguments[0];
  const injections = argument && ts.isObjectLiteralExpression(argument)
    ? argument.properties
        .filter(ts.isShorthandPropertyAssignment)
        .map((property) => property.name.text)
        .filter((name) => expectedFactoryInjections.includes(name))
        .sort()
    : [];
  let statement = call;
  while (statement && !ts.isVariableStatement(statement)) statement = statement.parent;
  return {
    callCount: calls.length,
    digest: statement ? nodeDigest(statement, workerAst) : undefined,
    injections,
    valid:
      calls.length === 1 &&
      argument &&
      ts.isObjectLiteralExpression(argument) &&
      !argument.properties.some(ts.isSpreadAssignment) &&
      JSON.stringify(injections) === JSON.stringify(expectedFactoryInjections) &&
      nodeDigest(statement, workerAst) === expectedFactoryDigest
  };
}

function sourceEvidence({ moduleSource, rootDir, workerSource }) {
  const moduleAst = ast(moduleSource, moduleFilePath, rootDir);
  const workerAst = ast(workerSource, workerFilePath, rootDir);
  const moduleNames = [...exportedFunctionNames, privateFunctionName];
  const actualExports = moduleAst.statements
    .filter(ts.isFunctionDeclaration)
    .filter((statement) =>
      statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
    )
    .map((statement) => statement.name?.text)
    .filter(Boolean)
    .sort();
  const shellImports = workerAst.statements.filter(
    (statement) =>
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      statement.moduleSpecifier.text === moduleSpecifier
  );
  const shellImportBindings = shellImports.length === 1 &&
    shellImports[0].importClause?.namedBindings &&
    ts.isNamedImports(shellImports[0].importClause.namedBindings)
      ? shellImports[0].importClause.namedBindings.elements.map((element) => ({
          imported: element.propertyName?.text ?? element.name.text,
          local: element.name.text,
          typeOnly: shellImports[0].importClause.isTypeOnly || element.isTypeOnly
        })).sort(compareJson)
      : [];
  const expectedShellBindings = exportedFunctionNames.map((name) => ({
    imported: name,
    local: name,
    typeOnly: false
  })).sort(compareJson);
  const localDeclarations = workerAst.statements
    .filter(ts.isFunctionDeclaration)
    .map((statement) => statement.name?.text)
    .filter((name) => name && moduleNames.includes(name));
  const accesses = moduleAccesses(workerAst);
  const moduleFunctionDigests = functionDigests(moduleAst, moduleNames);
  const consumerDigests = functionDigests(workerAst, Object.keys(expectedConsumerDigests));
  const factory = factoryEvidence(workerAst);
  const failures = [];
  if (moduleAst.parseDiagnostics.length || workerAst.parseDiagnostics.length) {
    failures.push("parse_invalid");
  }
  if (JSON.stringify(actualExports) !== JSON.stringify(exportedFunctionNames)) {
    failures.push("export_manifest_invalid");
  }
  if (JSON.stringify(importRecords(moduleAst)) !== JSON.stringify(expectedModuleImports)) {
    failures.push("module_import_manifest_invalid");
  }
  if (JSON.stringify(shellImportBindings) !== JSON.stringify(expectedShellBindings)) {
    failures.push("shell_import_manifest_invalid");
  }
  if (
    accesses.length !== 1 ||
    accesses[0].kind !== "static_import" ||
    accesses[0].value !== moduleSpecifier
  ) failures.push("module_access_invalid");
  if (localDeclarations.length) failures.push("duplicate_shell_declaration");
  if (
    !recordsEqual(identifierCounts(moduleAst, moduleNames), expectedModuleIdentifierCounts)
  ) failures.push("module_identifier_counts_invalid");
  if (
    !recordsEqual(
      identifierCounts(workerAst, exportedFunctionNames),
      expectedWorkerIdentifierCounts
    )
  ) failures.push("worker_identifier_counts_invalid");
  if (
    bindingWrites(moduleAst, moduleNames).length ||
    bindingWrites(workerAst, exportedFunctionNames).length
  ) failures.push("binding_write_invalid");
  for (const [name, expectedDigest] of Object.entries(expectedModuleFunctionDigests)) {
    if (moduleFunctionDigests[name] !== expectedDigest) {
      failures.push(`module_declaration_invalid:${name}`);
    }
  }
  for (const [name, expectedDigest] of Object.entries(expectedConsumerDigests)) {
    if (consumerDigests[name] !== expectedDigest) {
      failures.push(`consumer_declaration_invalid:${name}`);
    }
  }
  if (!factory.valid) failures.push("factory_injection_invalid");
  return {
    accesses,
    consumerDigests,
    factory,
    failureCodes: [...new Set(failures)].sort(),
    moduleFunctionDigests,
    moduleSemanticDigest: fileDigest(moduleAst),
    valid: failures.length === 0
  };
}

function testDigestEvidence({ expectedDigests, rootDir, source, sourcePath, suiteTitle }) {
  const fileName = path.resolve(rootDir, sourcePath);
  const compilerOptions = {
    module: ts.ModuleKind.ESNext,
    noLib: true,
    noResolve: true,
    target: ts.ScriptTarget.Latest
  };
  const compilerHost = ts.createCompilerHost(compilerOptions, true);
  compilerHost.fileExists = (candidate) => path.resolve(candidate) === fileName;
  compilerHost.readFile = (candidate) =>
    path.resolve(candidate) === fileName ? source : undefined;
  compilerHost.getSourceFile = (candidate, languageVersion) =>
    path.resolve(candidate) === fileName
      ? ts.createSourceFile(candidate, source, languageVersion, true, ts.ScriptKind.TS)
      : undefined;
  compilerHost.writeFile = () => {};
  const program = ts.createProgram([fileName], compilerOptions, compilerHost);
  const sourceFile = program.getSourceFile(fileName);
  if (!sourceFile) return { reason: "source_file_missing", valid: false };
  const checker = program.getTypeChecker();
  const calls = new Map(Object.keys(expectedDigests).map((title) => [title, []]));
  const vitestImportNodes = new Map(
    ["describe", "expect", "it", "vi"].map((name) => [name, []])
  );
  for (const statement of sourceFile.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      statement.moduleSpecifier.text !== "vitest" ||
      !statement.importClause?.namedBindings ||
      !ts.isNamedImports(statement.importClause.namedBindings)
    ) continue;
    for (const element of statement.importClause.namedBindings.elements) {
      if (
        !element.isTypeOnly &&
        !element.propertyName &&
        vitestImportNodes.has(element.name.text)
      ) vitestImportNodes.get(element.name.text).push(element.name);
    }
  }
  const vitestSymbols = new Map(
    [...vitestImportNodes.entries()].map(([name, nodes]) => [
      name,
      nodes.length === 1 ? checker.getSymbolAtLocation(nodes[0]) : undefined
    ])
  );
  const bindingMismatches = [];
  const replacementCalls = [];
  const replacementMethods = new Set(["doMock", "doUnmock", "mock", "unmock"]);
  function sameVitestSymbol(identifier) {
    return checker.getSymbolAtLocation(identifier) === vitestSymbols.get(identifier.text);
  }
  function derivesFromVi(node, seen = new Set()) {
    if (ts.isIdentifier(node)) {
      const symbol = checker.getSymbolAtLocation(node);
      if (symbol === vitestSymbols.get("vi")) return true;
      if (!symbol || seen.has(symbol)) return false;
      const nextSeen = new Set([...seen, symbol]);
      return (symbol.declarations ?? []).some((declaration) =>
        ts.isVariableDeclaration(declaration) &&
        declaration.initializer &&
        derivesFromVi(declaration.initializer, nextSeen)
      );
    }
    return false;
  }
  function replacementMethod(node, seen = new Set()) {
    if (ts.isPropertyAccessExpression(node) && derivesFromVi(node.expression)) {
      return replacementMethods.has(node.name.text) ? node.name.text : undefined;
    }
    if (ts.isElementAccessExpression(node) && derivesFromVi(node.expression)) {
      const name = node.argumentExpression &&
        (ts.isStringLiteral(node.argumentExpression) ||
          ts.isNoSubstitutionTemplateLiteral(node.argumentExpression))
          ? node.argumentExpression.text
          : undefined;
      return name && replacementMethods.has(name) ? name : undefined;
    }
    if (ts.isIdentifier(node)) {
      const symbol = checker.getSymbolAtLocation(node);
      if (!symbol || seen.has(symbol)) return undefined;
      const nextSeen = new Set([...seen, symbol]);
      for (const declaration of symbol.declarations ?? []) {
        if (ts.isVariableDeclaration(declaration) && declaration.initializer) {
          const method = replacementMethod(declaration.initializer, nextSeen);
          if (method) return method;
        }
        if (
          ts.isBindingElement(declaration) &&
          ts.isObjectBindingPattern(declaration.parent) &&
          ts.isVariableDeclaration(declaration.parent.parent) &&
          declaration.parent.parent.initializer &&
          derivesFromVi(declaration.parent.parent.initializer)
        ) {
          const name = declaration.propertyName &&
            ts.isIdentifier(declaration.propertyName)
              ? declaration.propertyName.text
              : declaration.name && ts.isIdentifier(declaration.name)
                ? declaration.name.text
                : undefined;
          if (name && replacementMethods.has(name)) return name;
        }
      }
    }
    return undefined;
  }
  function visit(node, ancestorTitles = [], activeTestTitle) {
    if (ts.isCallExpression(node)) {
      const method = replacementMethod(node.expression);
      if (method) replacementCalls.push(`${method}:${node.getStart(sourceFile)}`);
    }
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "describe" &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      const callback = node.arguments[1];
      if (
        callback &&
        (ts.isArrowFunction(callback) || ts.isFunctionExpression(callback)) &&
        ts.isBlock(callback.body)
      ) {
        if (node.arguments[0].text === suiteTitle && !sameVitestSymbol(node.expression)) {
          bindingMismatches.push(`describe:${suiteTitle}`);
        }
        visit(callback.body, [...ancestorTitles, node.arguments[0].text], activeTestTitle);
        return;
      }
    }
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      (node.expression.text === "it" || node.expression.text === "test") &&
      ancestorTitles.includes(suiteTitle) &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0]) &&
      calls.has(node.arguments[0].text)
    ) {
      if (!sameVitestSymbol(node.expression)) {
        bindingMismatches.push(`it:${node.arguments[0].text}`);
      }
      calls.get(node.arguments[0].text).push(node);
      const callback = node.arguments[1];
      if (
        callback &&
        (ts.isArrowFunction(callback) || ts.isFunctionExpression(callback)) &&
        ts.isBlock(callback.body)
      ) {
        visit(callback.body, ancestorTitles, node.arguments[0].text);
        return;
      }
    }
    if (
      activeTestTitle &&
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "expect" &&
      !sameVitestSymbol(node.expression)
    ) bindingMismatches.push(`expect:${activeTestTitle}`);
    ts.forEachChild(node, (child) => visit(child, ancestorTitles, activeTestTitle));
  }
  visit(sourceFile);
  const actualDigests = Object.fromEntries([...calls.entries()].map(([title, matches]) => [
    title,
    matches.length === 1 ? nodeDigest(matches[0], sourceFile) : undefined
  ]));
  return {
    actualDigests,
    bindingMismatches,
    fileSemanticDigest: fileDigest(sourceFile),
    replacementCalls,
    vitestImportCounts: Object.fromEntries(
      [...vitestImportNodes.entries()].map(([name, nodes]) => [name, nodes.length])
    ),
    valid:
      program.getSyntacticDiagnostics(sourceFile).length === 0 &&
      [...calls.values()].every((matches) => matches.length === 1) &&
      [...vitestSymbols.values()].every(Boolean) &&
      bindingMismatches.length === 0 &&
      replacementCalls.length === 0 &&
      JSON.stringify(actualDigests) === JSON.stringify(expectedDigests)
  };
}

function executionEvidence(behaviorReport, filePath, titles) {
  const files = behaviorReport?.testFileResults?.filter((file) => file.path === filePath) ?? [];
  const assertions = files.length === 1 ? files[0].assertions : [];
  const matches = titles.map((title) => assertions.filter((assertion) => assertion.title === title));
  return {
    executedTestCount: matches.filter((items) => items.length === 1).length,
    valid:
      behaviorReport?.valid === true &&
      files.length === 1 &&
      matches.every((items) => items.length === 1 && items[0].status === "passed")
  };
}

function resolvedOwnershipEvidence({ rootDir, typeOwnershipContext }) {
  try {
    const { checker, error, program } = typeOwnershipContext ?? {};
    if (error || !checker || !program) return { error: error ?? "context_missing", valid: false };
    const canonicalPath = path.resolve(rootDir, moduleFilePath);
    const canonicalSource = program.getSourceFile(canonicalPath);
    const moduleSymbol = canonicalSource ? checker.getSymbolAtLocation(canonicalSource) : undefined;
    if (!canonicalSource || !moduleSymbol) return { valid: false };
    const exportsByName = new Map(
      checker.getExportsOfModule(moduleSymbol).map((symbol) => [symbol.name, symbol])
    );
    const referenceCounts = Object.fromEntries(exportedFunctionNames.map((name) => [name, 0]));
    const referenceLocations = Object.fromEntries(exportedFunctionNames.map((name) => [name, []]));
    const importOwnerFailures = [];
    const moduleReferences = [];
    const dynamicModuleAccesses = [];
    const compilerOptions = program.getCompilerOptions();
    function unaliased(symbol) {
      return symbol && (symbol.flags & ts.SymbolFlags.Alias) ? checker.getAliasedSymbol(symbol) : symbol;
    }
    function resolvesToCanonical(specifier, containingFile) {
      const resolved = ts.resolveModuleName(
        specifier,
        containingFile,
        compilerOptions,
        ts.sys
      ).resolvedModule?.resolvedFileName;
      return Boolean(
        resolved &&
        path.resolve(resolved).replace(/\.d\.ts$/, ".ts") === canonicalPath
      );
    }
    function staticStrings(node, seen = new Set()) {
      if (!node) return [];
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
        return [node.text];
      }
      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.PlusToken
      ) {
        const left = staticStrings(node.left, seen);
        const right = staticStrings(node.right, seen);
        return left.flatMap((leftValue) =>
          right.map((rightValue) => `${leftValue}${rightValue}`)
        );
      }
      if (ts.isIdentifier(node)) {
        const symbol = checker.getSymbolAtLocation(node);
        if (!symbol || seen.has(symbol)) return [];
        const nextSeen = new Set([...seen, symbol]);
        return (symbol.declarations ?? []).flatMap((declaration) =>
          ts.isVariableDeclaration(declaration) && declaration.initializer
            ? staticStrings(declaration.initializer, nextSeen)
            : []
        );
      }
      return [];
    }
    function requireDerived(node, seen = new Set()) {
      if (ts.isIdentifier(node) && node.text === "require") return true;
      const symbol = checker.getSymbolAtLocation(node);
      if (!symbol || seen.has(symbol)) return false;
      const nextSeen = new Set([...seen, symbol]);
      return (symbol.declarations ?? []).some((declaration) =>
        ts.isVariableDeclaration(declaration) &&
        declaration.initializer &&
        requireDerived(declaration.initializer, nextSeen)
      );
    }
    for (const sourceFile of program.getSourceFiles()) {
      const relativeFile = path.relative(rootDir, sourceFile.fileName);
      if (
        !relativeFile.startsWith(`cloudflare${path.sep}`) ||
        relativeFile.endsWith(".test.ts") ||
        relativeFile.endsWith(".d.ts")
      ) continue;
      function visit(node) {
        if (
          (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
          node.moduleSpecifier &&
          ts.isStringLiteral(node.moduleSpecifier) &&
          resolvesToCanonical(node.moduleSpecifier.text, sourceFile.fileName)
        ) {
          moduleReferences.push(
            `${relativeFile}:${ts.SyntaxKind[node.kind]}:${node.moduleSpecifier.text}`
          );
        }
        if (ts.isCallExpression(node) && node.arguments[0]) {
          const isLoader =
            node.expression.kind === ts.SyntaxKind.ImportKeyword ||
            requireDerived(node.expression);
          if (isLoader) {
            const specifiers = staticStrings(node.arguments[0]);
            const resolvesToTarget = specifiers.some((specifier) =>
              resolvesToCanonical(specifier, sourceFile.fileName)
            );
            const unresolvedTargetLike =
              specifiers.length === 0 &&
              node.arguments[0]
                .getText(sourceFile)
                .includes("lmsSyncRunRuntimePrimitives");
            if (resolvesToTarget || unresolvedTargetLike) {
              dynamicModuleAccesses.push(
                `${relativeFile}:${node.getStart(sourceFile)}`
              );
            }
          }
        }
        if (ts.isIdentifier(node) && Object.hasOwn(referenceCounts, node.text)) {
          const observed = unaliased(checker.getSymbolAtLocation(node));
          const canonical = exportsByName.get(node.text);
          if (canonical && observed === canonical) {
            referenceCounts[node.text] += 1;
            referenceLocations[node.text].push(
              `${relativeFile}:${ts.SyntaxKind[node.parent.kind]}`
            );
          }
        }
        ts.forEachChild(node, visit);
      }
      visit(sourceFile);
    }
    for (const locations of Object.values(referenceLocations)) locations.sort();
    moduleReferences.sort();
    dynamicModuleAccesses.sort();
    const expectedResolvedCounts = {
      applyWorkerRetriedLmsSyncRun: 3,
      assertAssignmentLmsSyncActorScope: 4,
      assignmentLmsSyncedAuditMetadata: 4,
      assignmentLmsSyncRetryAuditMetadata: 3,
      createWorkerAssignmentLmsSyncRun: 3,
      defaultWorkerLmsReadinessNote: 3,
      lmsReadinessHardenedAuditMetadata: 3
    };
    const expectedOwners = {
      LmsSyncRun: "cloudflare/api-worker/lmsSyncWriteModel.ts",
      WorkerLmsIntegration: "cloudflare/api-worker/assignmentWriteModel.ts",
      WorkerSessionAuthority: "cloudflare/api-worker/sessionAuthority.ts",
      WorkerStudentAssignment: "cloudflare/api-worker/assignmentWriteModel.ts",
      WorkerTemplateAssignmentClassroom: "cloudflare/api-worker/assignmentWriteModel.ts"
    };
    for (const statement of canonicalSource.statements) {
      if (
        !ts.isImportDeclaration(statement) ||
        !statement.importClause?.namedBindings ||
        !ts.isNamedImports(statement.importClause.namedBindings)
      ) continue;
      for (const element of statement.importClause.namedBindings.elements) {
        if (!Object.hasOwn(expectedOwners, element.name.text)) continue;
        const symbol = unaliased(checker.getSymbolAtLocation(element.name));
        const owners = [...new Set((symbol?.declarations ?? []).map((declaration) =>
          path.relative(rootDir, declaration.getSourceFile().fileName)
        ))];
        if (
          owners.length !== 1 ||
          owners[0] !== expectedOwners[element.name.text] ||
          !(statement.importClause.isTypeOnly || element.isTypeOnly)
        ) importOwnerFailures.push(element.name.text);
      }
    }
    const missingExports = exportedFunctionNames.filter((name) => !exportsByName.has(name));
    return {
      expectedResolvedCounts,
      dynamicModuleAccesses,
      importOwnerFailures,
      missingExports,
      moduleReferences,
      referenceCounts,
      referenceLocations,
      valid:
        missingExports.length === 0 &&
        recordsEqual(referenceCounts, expectedResolvedCounts) &&
        importOwnerFailures.length === 0 &&
        JSON.stringify(moduleReferences) === JSON.stringify([
          `${workerFilePath}:ImportDeclaration:${moduleSpecifier}`
        ]) &&
        dynamicModuleAccesses.length === 0
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error), valid: false };
  }
}

function replacedFixture(label, target, source, from, to, expectedFailureCodes) {
  const mutated = source.replace(from, to);
  return { changed: mutated !== source, expectedFailureCodes, label, mutated, target };
}

function mutateTestCase(source, sourcePath, rootDir, title, from, to) {
  const sourceFile = ast(source, sourcePath, rootDir);
  let target;
  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      (node.expression.text === "it" || node.expression.text === "test") &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0]) &&
      node.arguments[0].text === title
    ) target = node;
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  if (!target) return source;
  const original = source.slice(target.getStart(sourceFile), target.end);
  const mutated = original.replace(from, to);
  return mutated === original
    ? source
    : `${source.slice(0, target.getStart(sourceFile))}${mutated}${source.slice(target.end)}`;
}

export function checkApiWorkerLmsSyncRunRuntimePrimitivesBoundary(input) {
  const canonical = sourceEvidence(input);
  const directTests = testDigestEvidence({
    expectedDigests: expectedDirectTestDigests,
    rootDir: input.rootDir,
    source: input.testSource,
    sourcePath: testFilePath,
    suiteTitle: "LMS sync run runtime primitives"
  });
  const integrationTests = testDigestEvidence({
    expectedDigests: expectedIntegrationTestDigests,
    rootDir: input.rootDir,
    source: input.integrationTestSource,
    sourcePath: integrationTestFilePath,
    suiteTitle: "Cloudflare API Worker"
  });
  const directExecution = executionEvidence(
    input.behaviorReport,
    testFilePath,
    Object.keys(expectedDirectTestDigests)
  );
  const integrationExecution = executionEvidence(
    input.behaviorReport,
    integrationTestFilePath,
    Object.keys(expectedIntegrationTestDigests)
  );
  const ownership = resolvedOwnershipEvidence(input);
  const fixtures = [
    replacedFixture("missing_export", "module", input.moduleSource,
      "export function defaultWorkerLmsReadinessNote", "function defaultWorkerLmsReadinessNote",
      ["export_manifest_invalid"]),
    { changed: true, expectedFailureCodes: ["export_manifest_invalid"], label: "extra_export",
      mutated: `${input.moduleSource}\nexport function unexpectedLmsRuntime() { return true; }\n`, target: "module" },
    replacedFixture("export_private_role", "module", input.moduleSource,
      "function workerHasTenantWideAssignmentLmsSyncRole", "export function workerHasTenantWideAssignmentLmsSyncRole",
      ["export_manifest_invalid"]),
    { changed: true, expectedFailureCodes: ["duplicate_shell_declaration"], label: "duplicate_shell_declaration",
      mutated: `${input.workerSource}\nfunction defaultWorkerLmsReadinessNote() { return \"drift\"; }\n`, target: "worker" },
    replacedFixture("aliased_shell_import", "worker", input.workerSource,
      "applyWorkerRetriedLmsSyncRun,", "applyWorkerRetriedLmsSyncRun as retryLmsRun,",
      ["shell_import_manifest_invalid"]),
    { changed: true, expectedFailureCodes: ["module_access_invalid"], label: "namespace_import",
      mutated: `${input.workerSource}\nimport * as lmsRuntime from \"${moduleSpecifier}\";\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["module_access_invalid"], label: "dynamic_import",
      mutated: `${input.workerSource}\nvoid import(\"${moduleSpecifier}\");\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["module_access_invalid"], label: "commonjs_access",
      mutated: `${input.workerSource}\nrequire(\"${moduleSpecifier}\");\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["module_access_invalid"], label: "computed_dynamic_import",
      mutated: `${input.workerSource}\nvoid import(\"./api-worker/\" + \"lmsSyncRunRuntimePrimitives\");\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["module_access_invalid"], label: "split_computed_dynamic_import",
      mutated: `${input.workerSource}\nconst lmsRuntimePath = \"./api-worker/lmsSyncRunRuntime\" + \"Primitives\";\nvoid import(lmsRuntimePath);\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["module_access_invalid"], label: "require_alias_loader",
      mutated: `${input.workerSource}\nconst loadLmsRuntime = require;\nconst lmsRuntimeAliasPath = \"./api-worker/lmsSyncRunRuntime\" + \"Primitives\";\nloadLmsRuntime(lmsRuntimeAliasPath);\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["module_access_invalid"], label: "export_star_access",
      mutated: `${input.workerSource}\nexport * from \"${moduleSpecifier}\";\n`, target: "worker" },
    replacedFixture("alternate_module_path", "worker", input.workerSource, moduleSpecifier,
      "./api-worker/../api-worker/lmsSyncRunRuntimePrimitives", ["module_access_invalid"]),
    replacedFixture("canonical_type_owner_drift", "module", input.moduleSource,
      'from "./assignmentWriteModel";', 'from "./submissionWriteModel";',
      ["module_import_manifest_invalid"]),
    replacedFixture("type_only_import_drift", "module", input.moduleSource,
      'import type { LmsSyncRun } from "./lmsSyncWriteModel";',
      'import { LmsSyncRun } from "./lmsSyncWriteModel";', ["module_import_manifest_invalid"]),
    { changed: true, expectedFailureCodes: ["binding_write_invalid"], label: "imported_binding_write",
      mutated: `${input.workerSource}\ndefaultWorkerLmsReadinessNote = () => \"drift\";\n`, target: "worker" },
    replacedFixture("role_drift", "module", input.moduleSource, 'role === "curriculum_lead"',
      'role === "teacher"', [`module_declaration_invalid:${privateFunctionName}`]),
    replacedFixture("teacher_scope_drift", "module", input.moduleSource,
      "input.classroom.teacherExternalKey !== input.authority.userExternalKey",
      "input.classroom.teacherExternalKey === input.authority.userExternalKey",
      ["module_declaration_invalid:assertAssignmentLmsSyncActorScope"]),
    replacedFixture("create_attempt_drift", "module", input.moduleSource, "attempt: 1,", "attempt: 2,",
      ["module_declaration_invalid:createWorkerAssignmentLmsSyncRun"]),
    replacedFixture("create_uuid_result_drift", "module", input.moduleSource,
      "crypto.randomUUID().slice(0, 8)", "crypto.randomUUID().slice(0, 4)",
      ["module_declaration_invalid:createWorkerAssignmentLmsSyncRun"]),
    replacedFixture("retry_error_field_retention", "module", input.moduleSource,
      "    errorMessage: _errorMessage,\n", "",
      ["module_declaration_invalid:applyWorkerRetriedLmsSyncRun"]),
    replacedFixture("retry_next_at_field_retention", "module", input.moduleSource,
      "    nextRetryAt: _nextRetryAt,\n", "",
      ["module_declaration_invalid:applyWorkerRetriedLmsSyncRun"]),
    replacedFixture("retry_attempt_drift", "module", input.moduleSource,
      "attempt: input.run.attempt + 1", "attempt: input.run.attempt + 2",
      ["module_declaration_invalid:applyWorkerRetriedLmsSyncRun"]),
    replacedFixture("sync_audit_field_drift", "module", input.moduleSource,
      "lmsExternalUrl: input.externalUrl", "lmsExternalUrl: input.integration.id",
      ["module_declaration_invalid:assignmentLmsSyncedAuditMetadata"]),
    replacedFixture("retry_audit_field_drift", "module", input.moduleSource,
      "attempt: input.nextAttempt", "attempt: input.nextAttempt + 1",
      ["module_declaration_invalid:assignmentLmsSyncRetryAuditMetadata"]),
    replacedFixture("default_note_drift", "module", input.moduleSource,
      "retryable sync issues and ready classroom assignments were reconciled.",
      "sync issues were ignored.", ["module_declaration_invalid:defaultWorkerLmsReadinessNote"]),
    replacedFixture("readiness_count_drift", "module", input.moduleSource,
      "retriedRuns: input.retriedRunIds.length", "retriedRuns: 0",
      ["module_declaration_invalid:lmsReadinessHardenedAuditMetadata"]),
    replacedFixture("missing_sync_call", "worker", input.workerSource,
      "const lmsSyncRun = createWorkerAssignmentLmsSyncRun({",
      "const lmsSyncRun = ({", ["consumer_declaration_invalid:syncWorkerLmsReadinessAssignmentInTransaction"]),
    replacedFixture("extra_retry_call", "worker", input.workerSource,
      "const retriedRun = applyWorkerRetriedLmsSyncRun({",
      "applyWorkerRetriedLmsSyncRun(input);\n  const retriedRun = applyWorkerRetriedLmsSyncRun({",
      ["consumer_declaration_invalid:retryWorkerLmsReadinessRunInTransaction"]),
    replacedFixture("detached_create_result", "worker", input.workerSource,
      "const lmsSyncRun = createWorkerAssignmentLmsSyncRun({",
      "const ignoredLmsSyncRun = createWorkerAssignmentLmsSyncRun({",
      ["consumer_declaration_invalid:syncWorkerLmsReadinessAssignmentInTransaction"]),
    replacedFixture("factory_injection_drift", "worker", input.workerSource,
      "  createWorkerAssignmentLmsSyncRun,\n  hardenLmsReadinessInTransaction,",
      "  createWorkerAssignmentLmsSyncRun: () => { throw new Error(\"drift\"); },\n  hardenLmsReadinessInTransaction,",
      ["factory_injection_invalid"]),
    replacedFixture("hardening_consumer_drift", "worker", input.workerSource,
      "metadata: lmsReadinessHardenedAuditMetadata({",
      "metadata: { note },", ["consumer_declaration_invalid:hardenLmsReadinessInTransaction"])
  ];
  const fixtureFailures = fixtures.flatMap((fixture) => {
    if (!fixture.changed) return [`${fixture.label}:not_changed`];
    if (!fixture.expectedFailureCodes?.length) return [`${fixture.label}:missing_expectation`];
    const evidence = sourceEvidence({
      ...input,
      moduleSource: fixture.target === "module" ? fixture.mutated : input.moduleSource,
      workerSource: fixture.target === "worker" ? fixture.mutated : input.workerSource
    });
    return fixture.expectedFailureCodes
      .filter((code) => !evidence.failureCodes.includes(code))
      .map((code) => `${fixture.label}:missing:${code}`);
  });
  const invalidDirectEvidence = testDigestEvidence({
    expectedDigests: expectedDirectTestDigests,
    rootDir: input.rootDir,
    source: input.testSource.replace(
      'describe("LMS sync run runtime primitives"',
      'describe("comment-only LMS runtime evidence"'
    ),
    sourcePath: testFilePath,
    suiteTitle: "LMS sync run runtime primitives"
  });
  const invalidVitestBindingEvidence = testDigestEvidence({
    expectedDigests: expectedDirectTestDigests,
    rootDir: input.rootDir,
    source: input.testSource.replace(
      'import { afterEach, describe, expect, it, vi } from "vitest";',
      'import { afterEach, describe, expect, it as realIt, vi } from "vitest";\nconst it = (...args) => realIt(...args);'
    ),
    sourcePath: testFilePath,
    suiteTitle: "LMS sync run runtime primitives"
  });
  const invalidModuleReplacementAliasEvidence = testDigestEvidence({
    expectedDigests: expectedDirectTestDigests,
    rootDir: input.rootDir,
    source: `${input.testSource}\nconst replaceLmsRuntime = vi.mock;\nreplaceLmsRuntime(\"./lmsSyncRunRuntimePrimitives\", () => ({}));\n`,
    sourcePath: testFilePath,
    suiteTitle: "LMS sync run runtime primitives"
  });
  const invalidModuleReplacementDestructureEvidence = testDigestEvidence({
    expectedDigests: expectedDirectTestDigests,
    rootDir: input.rootDir,
    source: `${input.testSource}\nconst { mock: replaceLmsRuntime } = vi;\nreplaceLmsRuntime(\"./lmsSyncRunRuntimePrimitives\", () => ({}));\n`,
    sourcePath: testFilePath,
    suiteTitle: "LMS sync run runtime primitives"
  });
  const invalidIntegrationEvidence = testDigestEvidence({
    expectedDigests: expectedIntegrationTestDigests,
    rootDir: input.rootDir,
    source: mutateTestCase(
      input.integrationTestSource,
      integrationTestFilePath,
      input.rootDir,
      "rejects Worker assignment LMS sync writes for teachers outside the assignment classroom",
      'error: "teacher_assignment_scope_denied"',
      'error: "drifted_teacher_scope_code"'
    ),
    sourcePath: integrationTestFilePath,
    suiteTitle: "Cloudflare API Worker"
  });
  const failures = [];
  if (!canonical.valid) failures.push("canonical_source_invalid");
  if (canonical.moduleSemanticDigest !== expectedModuleSemanticDigest) {
    failures.push("module_semantic_digest_mismatch");
  }
  if (!ownership.valid) failures.push("resolved_symbol_ownership_invalid");
  if (!directTests.valid || directTests.fileSemanticDigest !== expectedTestSemanticDigest) {
    failures.push("direct_test_evidence_invalid");
  }
  if (!integrationTests.valid) failures.push("integration_test_evidence_invalid");
  if (!directExecution.valid) failures.push("direct_test_execution_invalid");
  if (!integrationExecution.valid) failures.push("integration_test_execution_invalid");
  if (fixtureFailures.length) failures.push("negative_fixture_invalid");
  if (invalidDirectEvidence.valid) failures.push("comment_only_fixture_accepted");
  if (invalidVitestBindingEvidence.valid) failures.push("fake_vitest_binding_fixture_accepted");
  if (invalidModuleReplacementAliasEvidence.valid) {
    failures.push("module_replacement_alias_fixture_accepted");
  }
  if (invalidModuleReplacementDestructureEvidence.valid) {
    failures.push("module_replacement_destructure_fixture_accepted");
  }
  if (invalidIntegrationEvidence.valid) failures.push("integration_fixture_accepted");
  if (failures.length) {
    return {
      details: {
        canonical,
        directExecution,
        directTests,
        failures,
        fixtureFailures,
        integrationExecution,
        integrationTests,
        ownership
      },
      name: gateName,
      required: true,
      status: "failed"
    };
  }
  return {
    details: {
      canonicalFactoryValidated: true,
      canonicalTypeOwnershipValidated: true,
      consumerDigests: canonical.consumerDigests,
      directTestsValidated: directExecution.executedTestCount,
      integrationTestsValidated: integrationExecution.executedTestCount,
      module: moduleFilePath,
      moduleSemanticDigest: canonical.moduleSemanticDigest,
      negativeFixtureLabels: [
        ...fixtures.map((fixture) => fixture.label).sort(),
        "comment_only_direct_test_evidence",
        "fake_vitest_binding_evidence",
        "module_replacement_alias_evidence",
        "module_replacement_destructure_evidence",
        "integration_scope_assertion_drift"
      ],
      negativeFixturesValidated: fixtures.length + 5,
      sourceNegativeFixturesValidated: fixtures.length,
      testSemanticDigest: directTests.fileSemanticDigest,
      tests: testFilePath
    },
    name: gateName,
    required: true,
    status: "passed"
  };
}
