import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import {
  ast,
  compareJson,
  executionEvidence,
  fileDigest,
  fixture,
  mutateTest,
  nodeDigest,
  recordsEqual,
  testDigestEvidence
} from "./lms-sync-run-hydration.mjs";
import { hardenedModuleAccesses } from "./template-governance-primitives.mjs";

const gateName = "cloudflare-api-worker-report-export-create-primitives-boundary";
const moduleFilePath = "cloudflare/api-worker/reportExportCreatePrimitives.ts";
const testFilePath = "cloudflare/api-worker/reportExportCreatePrimitives.test.ts";
const workerFilePath = "cloudflare/api-worker.ts";
const writeModelFilePath = "cloudflare/api-worker/dataGovernanceWriteModel.ts";
const launchModelFilePath = "cloudflare/api-worker/launchReadinessWriteModel.ts";
const snapshotModelFilePath = "cloudflare/api-worker/snapshotReadModel.ts";
const dataExportModuleFilePath = "cloudflare/api-worker/dataExportCreatePrimitives.ts";
const integrationTestFilePath = "cloudflare/api-worker.test.ts";
const moduleSpecifier = "./api-worker/reportExportCreatePrimitives";
const modelModuleSpecifier = "./reportExportCreatePrimitives";
const valueExports = ["reportExportCreateInputFromRequest"];
const typeExports = [
  "EnterpriseReportFormat",
  "EnterpriseReportType",
  "WorkerReportExportCreateInput"
].sort();
const ownedNames = [
  ...typeExports,
  ...valueExports,
  "enterpriseReportFormats",
  "enterpriseReportTypes",
  "reportExportCreateBodyKeys",
  "reportExportInvalidRequest",
  "reportExportPeriodTimestamp"
].sort();
const expectedOwnedDeclarationManifest = {
  EnterpriseReportFormat: [`${moduleFilePath}:TypeAliasDeclaration`],
  EnterpriseReportType: [`${moduleFilePath}:TypeAliasDeclaration`],
  WorkerReportExportCreateInput: [`${moduleFilePath}:TypeAliasDeclaration`],
  enterpriseReportFormats: [
    `${moduleFilePath}:VariableDeclaration`,
    `${snapshotModelFilePath}:VariableDeclaration`
  ].sort(),
  enterpriseReportTypes: [
    `${moduleFilePath}:VariableDeclaration`,
    `${snapshotModelFilePath}:VariableDeclaration`
  ].sort(),
  reportExportCreateBodyKeys: [`${moduleFilePath}:VariableDeclaration`],
  reportExportCreateInputFromRequest: [`${moduleFilePath}:FunctionDeclaration`],
  reportExportInvalidRequest: [`${moduleFilePath}:FunctionDeclaration`],
  reportExportPeriodTimestamp: [`${moduleFilePath}:FunctionDeclaration`]
};
const expectedImports = [
  ["./aiOutboxEventPrimitives", "assertNoOutboxSecretFields", false],
  ["./requestPrimitives", "isRecord", false],
  ["./requestPrimitives", "isoTimestamp", false],
  ["./requestPrimitives", "timestampMs", false],
  ["./workerErrors", "WorkerAuthorizationError", false]
].sort(compareJson);
const expectedDeclarationDigests = {
  EnterpriseReportFormat: "bb75effc060fbd875f4982f93f0015406076799ca318355fca12b971734eaaa5",
  EnterpriseReportType: "82ecfe2a4024b70e9806225c162bb82545297791f3578a988f8ae8dae23a8c76",
  WorkerReportExportCreateInput: "0a6ca06fe1e993e11397f7212e4d9d4d3068a6a1495b71701875a116ca1079f8",
  enterpriseReportFormats: "c3f724096426ac523b191ea68f114a615a9c1658fc89d35e5aaa0a7f2ab3432b",
  enterpriseReportTypes: "ca01fa57d34231b88d160ed682b53ea4e549fef4b0a0db16704825a180b1908d",
  reportExportCreateBodyKeys: "65ac19de53c56927ed98cc9ffa20e1e6547e533978505b64a6570a4031943f1c",
  reportExportCreateInputFromRequest: "0b1dacd19c6f90f9c6774cc3fcdb681dd7b80b080a3970b469946603998c4ccf",
  reportExportInvalidRequest: "69e9f9095648c3c5e088d64ef5a0111502790c143feb2559dfa92cd6688524f8",
  reportExportPeriodTimestamp: "73883b856aa74c8fb5e47264777f3742abdfc87523709ce6b0a0dc1ea28886b0"
};
const expectedModuleSemanticDigest = "d32bb20c94b0cf574cad59c5f32000a814644357e4f39afeb3f30a54a85ab6e0";
const expectedRouteCallDigest = "4987251ed4dd65f87110ade47f1ae8becbd998c6ac4ce0b3f14cb91790a55e94";
const expectedBridgeDigests = {
  launchImport: "3d7144b6c47b1c2d14b26318541c7e0f10470b33eb4245905665213ce615d516",
  writeExport: "6818f9faf7b615c9356dc5f4ff0e68affefbb0a8f75a2b9afd47d5ef01af6dad",
  writeImport: "3d7144b6c47b1c2d14b26318541c7e0f10470b33eb4245905665213ce615d516"
};
const expectedRuntimeEmitDigests = {
  launch: "01e62d050d745cde9c57518f9fbeaf983df440293061292a920380b098b1b575",
  write: "115d428aeb1cf6de0bd76269dbe02b43ae4c7513eaf51572573ac1d8980092bd"
};
const expectedResolvedCounts = {
  EnterpriseReportFormat: 16,
  EnterpriseReportType: 17,
  WorkerReportExportCreateInput: 15,
  reportExportCreateInputFromRequest: 3
};
const expectedDirectTestDigests = {
  "accepts every report type and format without a period": "5ebff6771c89e9a42efb3deaf9de4dc7db690e7aad37da3bbb40556de6b28902",
  "enforces declared and actual 2048 character ceilings with exact error identity": "45e328127e3e535dbe8dba699371e1f25f8ac69ffd2cb4e190ab80b42fe85532",
  "enforces paired, ordered, and five-minute-bounded periods": "d73be68b7198fcaedd7afdb964b13fd11782c7c9fa6e5f038d2a799a3747cbe0",
  "fails closed when the request clock is invalid": "f43d381c66ce4d22de01605031930beb3612607e7f374819e6ed8ff050c32156",
  "normalizes paired periods and preserves optional and input semantics": "b19292412e6e79bc0ba6378ca9f004065d4521d8e3b59b35126d76a172b2cc8a",
  "rejects invalid content types, malformed JSON, and non-object or empty roots": "e3bc3fed1b16d67f48f4ee063e5e7013dab5a974089e51bd695d3ee6b2999cea",
  "rejects invalid report types and formats without normalization": "7b5e4611977bf5895c565c16f808533c4070b7a5422461e6668ad99d0c43e9b6",
  "rejects unknown, secret-shaped, and identity-shaped fields": "8ed220066f098c26e76e9ae9f125e406848a973ca3befc719e8b0f1d8196c4c0"
};
const expectedDirectExpectCounts = {
  "accepts every report type and format without a period": 2,
  "enforces declared and actual 2048 character ceilings with exact error identity": 4,
  "enforces paired, ordered, and five-minute-bounded periods": 2,
  "fails closed when the request clock is invalid": 1,
  "normalizes paired periods and preserves optional and input semantics": 5,
  "rejects invalid content types, malformed JSON, and non-object or empty roots": 1,
  "rejects invalid report types and formats without normalization": 1,
  "rejects unknown, secret-shaped, and identity-shaped fields": 1
};
const expectedTestSemanticDigest = "4a173ebb4158f154d046376190223528a16c5e529fe219d8abc96786f552ceea";
const expectedIntegrationTestDigests = {
  "creates Worker report exports through Hyperdrive with live metrics and sealed audit": "57afa565c56f8e0ee004ef486e679f7cda10a45e4f5b79f0b9e948c827065b52",
  "keeps Worker report export creation disabled by default in production config": "1bb71134b2101434e40d56c7f226ed37d8107b0da22cb50f454651af3a86c075",
  "rejects invalid Worker report export bodies before opening PostgreSQL": "3600b54af9a5a139ca43ccdad4a6dfaa05dee1f913ea4b44252af22b72aaf503",
  "rejects Worker report export creation without reports.export permission": "136e88c6df0fc6b8bc56a39ac9cb117c636777f490db582a1e706dbf17b7c85d",
  "requires a runtime session before Worker report export creation opens a transaction": "573ebacb31d3d60692b5b1fd063da515923fbd53a11fbb5cc4c247950cf71d0e",
  "rolls back Worker report export creation when audit persistence fails": "a743a5b75ef16ab7038fe876953ae07318783beae866edf99ad346060a93f3be",
  "rolls back Worker report export creation when operational persistence fails": "e386e50fd1ac5f46b68a971ffb9e27680887572a2c77053d13ae416aeb9a002b"
};

function bindingIdentifiers(name, result = []) {
  if (ts.isIdentifier(name)) result.push(name);
  if (ts.isObjectBindingPattern(name) || ts.isArrayBindingPattern(name)) {
    for (const element of name.elements) {
      if (ts.isBindingElement(element)) bindingIdentifiers(element.name, result);
    }
  }
  return result;
}

function declarations(sourceFile) {
  const result = new Map();
  function record(name, node) {
    const values = result.get(name) ?? [];
    values.push(node);
    result.set(name, values);
  }
  function visit(node) {
    if ((ts.isFunctionDeclaration(node) || ts.isTypeAliasDeclaration(node) ||
        ts.isInterfaceDeclaration(node) || ts.isClassDeclaration(node) ||
        ts.isEnumDeclaration(node)) && node.name) record(node.name.text, node);
    if (ts.isVariableDeclaration(node)) {
      for (const identifier of bindingIdentifiers(node.name)) record(identifier.text, node);
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return result;
}

function exportManifest(sourceFile) {
  const types = [];
  const values = [];
  for (const statement of sourceFile.statements) {
    if (ts.isExportDeclaration(statement)) {
      if (!statement.exportClause || !ts.isNamedExports(statement.exportClause)) {
        values.push("*");
        continue;
      }
      const target = statement.isTypeOnly ? types : values;
      for (const element of statement.exportClause.elements) {
        (element.isTypeOnly ? types : target).push(element.name.text);
      }
      continue;
    }
    if (!statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) continue;
    if (ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement)) types.push(statement.name.text);
    if (ts.isFunctionDeclaration(statement) && statement.name) values.push(statement.name.text);
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        values.push(...bindingIdentifiers(declaration.name).map((name) => name.text));
      }
    }
  }
  return { types: types.sort(), values: values.sort() };
}

function importRecords(sourceFile) {
  return sourceFile.statements.filter(ts.isImportDeclaration).flatMap((statement) => {
    if (!ts.isStringLiteral(statement.moduleSpecifier) || !statement.importClause?.namedBindings ||
        !ts.isNamedImports(statement.importClause.namedBindings)) return [];
    return statement.importClause.namedBindings.elements.map((element) => [
      statement.moduleSpecifier.text,
      element.propertyName?.text ?? element.name.text,
      Boolean(statement.importClause.isTypeOnly || element.isTypeOnly)
    ]);
  }).sort(compareJson);
}

function bindingWrites(sourceFile, names) {
  const targets = new Set(names);
  const writes = [];
  function visit(node) {
    if (ts.isBinaryExpression(node) && ts.isIdentifier(node.left) && targets.has(node.left.text) &&
        ts.isAssignmentOperator(node.operatorToken.kind)) writes.push(node.left.text);
    if ((ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
        ts.isIdentifier(node.operand) && targets.has(node.operand.text)) writes.push(node.operand.text);
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return writes;
}

function namedCallDigest(sourceFile, name) {
  const matches = [];
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === name) {
      matches.push(node);
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return matches.length === 1 ? nodeDigest(matches[0], sourceFile) : undefined;
}

function bridgeStatements(sourceFile, moduleName, kind) {
  return sourceFile.statements.filter((statement) => kind === "import"
    ? ts.isImportDeclaration(statement)
    : ts.isExportDeclaration(statement)).filter((statement) =>
    statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier) &&
    statement.moduleSpecifier.text === moduleName);
}

function bridgeEvidence(sourceFile, moduleName, includeExport) {
  const imports = bridgeStatements(sourceFile, moduleName, "import");
  const exports = includeExport ? bridgeStatements(sourceFile, moduleName, "export") : [];
  const names = (statement) => statement.exportClause && ts.isNamedExports(statement.exportClause)
    ? statement.exportClause.elements.map((element) => element.name.text).sort()
    : statement.importClause?.namedBindings && ts.isNamedImports(statement.importClause.namedBindings)
      ? statement.importClause.namedBindings.elements.map((element) => element.name.text).sort()
      : [];
  return {
    exportDigest: exports.length === 1 ? nodeDigest(exports[0], sourceFile) : undefined,
    exportNames: exports.length === 1 ? names(exports[0]) : [],
    exportTypeOnly: exports.length === 1 && exports[0].isTypeOnly,
    importDigest: imports.length === 1 ? nodeDigest(imports[0], sourceFile) : undefined,
    importNames: imports.length === 1 ? names(imports[0]) : [],
    importTypeOnly: imports.length === 1 && Boolean(imports[0].importClause?.isTypeOnly)
  };
}

function runtimeEmitDigest(source) {
  const emitted = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
  }).outputText;
  return createHash("sha256").update(emitted).digest("hex");
}

function sourceEvidence(input) {
  const moduleAst = ast(input.moduleSource, moduleFilePath, input.rootDir);
  const workerAst = ast(input.workerSource, workerFilePath, input.rootDir);
  const writeAst = ast(input.writeModelSource, writeModelFilePath, input.rootDir);
  const launchAst = ast(input.launchModelSource, launchModelFilePath, input.rootDir);
  const failures = [];
  const moduleDeclarations = declarations(moduleAst);
  const workerDeclarations = declarations(workerAst);
  const writeDeclarations = declarations(writeAst);
  const launchDeclarations = declarations(launchAst);
  const actualDigests = Object.fromEntries(ownedNames.map((name) => {
    const matches = moduleDeclarations.get(name) ?? [];
    return [name, matches.length === 1 ? nodeDigest(matches[0], moduleAst) : undefined];
  }));
  const shellImports = workerAst.statements.filter(ts.isImportDeclaration).filter((statement) =>
    ts.isStringLiteral(statement.moduleSpecifier) && statement.moduleSpecifier.text === moduleSpecifier);
  const shellNames = shellImports.flatMap((statement) =>
    statement.importClause?.namedBindings && ts.isNamedImports(statement.importClause.namedBindings)
      ? statement.importClause.namedBindings.elements.map((element) => ({
          imported: element.propertyName?.text ?? element.name.text,
          local: element.name.text,
          typeOnly: Boolean(statement.importClause.isTypeOnly || element.isTypeOnly)
        })).sort(compareJson) : []);
  const shellAccesses = hardenedModuleAccesses(workerAst, "reportExportCreatePrimitives");
  const writeAccesses = hardenedModuleAccesses(writeAst, "reportExportCreatePrimitives");
  const launchAccesses = hardenedModuleAccesses(launchAst, "reportExportCreatePrimitives");
  const writeBridge = bridgeEvidence(writeAst, modelModuleSpecifier, true);
  const launchBridge = bridgeEvidence(launchAst, modelModuleSpecifier, false);
  const routeCallDigest = namedCallDigest(workerAst, "registerWorkerReportExportCreateWriteRoutes");
  if (moduleAst.parseDiagnostics.length || workerAst.parseDiagnostics.length ||
      writeAst.parseDiagnostics.length || launchAst.parseDiagnostics.length) failures.push("source_syntax_invalid");
  if (JSON.stringify(exportManifest(moduleAst)) !== JSON.stringify({ types: typeExports, values: valueExports })) {
    failures.push("export_manifest_invalid");
  }
  if (JSON.stringify(importRecords(moduleAst)) !== JSON.stringify(expectedImports)) {
    failures.push("module_import_manifest_invalid");
  }
  const expectedShellNames = [
    { imported: "EnterpriseReportFormat", local: "EnterpriseReportFormat", typeOnly: true },
    { imported: "EnterpriseReportType", local: "EnterpriseReportType", typeOnly: true },
    { imported: "WorkerReportExportCreateInput", local: "WorkerReportExportCreateInput", typeOnly: true },
    { imported: "reportExportCreateInputFromRequest", local: "reportExportCreateInputFromRequest", typeOnly: false }
  ].sort(compareJson);
  if (shellImports.length !== 1 || JSON.stringify(shellNames) !== JSON.stringify(expectedShellNames)) {
    failures.push("shell_import_manifest_invalid");
  }
  if (shellAccesses.length !== 1 || shellAccesses[0].kind !== "static_import" ||
      shellAccesses[0].value !== moduleSpecifier) failures.push("shell_module_access_invalid");
  if (writeAccesses.length !== 2 || !writeAccesses.some((entry) => entry.kind === "static_import") ||
      !writeAccesses.some((entry) => entry.kind === "export")) failures.push("write_model_module_access_invalid");
  if (launchAccesses.length !== 1 || launchAccesses[0].kind !== "static_import" ||
      launchAccesses[0].value !== modelModuleSpecifier) failures.push("launch_model_module_access_invalid");
  if (ownedNames.some((name) => (workerDeclarations.get(name) ?? []).length)) failures.push("duplicate_shell_owner");
  if (typeExports.some((name) => (writeDeclarations.get(name) ?? []).length)) failures.push("duplicate_write_model_type_owner");
  if (typeExports.some((name) => (launchDeclarations.get(name) ?? []).length)) failures.push("duplicate_launch_model_type_owner");
  if (bindingWrites(moduleAst, valueExports).length || bindingWrites(workerAst, valueExports).length) {
    failures.push("binding_write_invalid");
  }
  for (const [name, digest] of Object.entries(expectedDeclarationDigests)) {
    if (actualDigests[name] !== digest) failures.push(`module_declaration_invalid:${name}`);
  }
  if (fileDigest(moduleAst) !== expectedModuleSemanticDigest) failures.push("module_semantic_digest_mismatch");
  if (routeCallDigest !== expectedRouteCallDigest) failures.push("route_call_manifest_invalid");
  if (writeBridge.importDigest !== expectedBridgeDigests.writeImport ||
      writeBridge.exportDigest !== expectedBridgeDigests.writeExport ||
      !writeBridge.importTypeOnly || !writeBridge.exportTypeOnly ||
      JSON.stringify(writeBridge.importNames) !== JSON.stringify(typeExports) ||
      JSON.stringify(writeBridge.exportNames) !== JSON.stringify(typeExports)) {
    failures.push("write_model_type_bridge_invalid");
  }
  if (launchBridge.importDigest !== expectedBridgeDigests.launchImport ||
      !launchBridge.importTypeOnly || launchBridge.exportDigest !== undefined ||
      JSON.stringify(launchBridge.importNames) !== JSON.stringify(typeExports)) {
    failures.push("launch_model_type_bridge_invalid");
  }
  const runtimeEmitDigests = {
    launch: runtimeEmitDigest(input.launchModelSource),
    write: runtimeEmitDigest(input.writeModelSource)
  };
  if (!recordsEqual(runtimeEmitDigests, expectedRuntimeEmitDigests)) failures.push("model_runtime_emit_invalid");
  return {
    actualDigests,
    failureCodes: [...new Set(failures)].sort(),
    launchBridge,
    moduleSemanticDigest: fileDigest(moduleAst),
    routeCallDigest,
    runtimeEmitDigests,
    shellAccesses,
    valid: failures.length === 0,
    writeAccesses,
    writeBridge
  };
}

function safeSourceEvidence(input) {
  try {
    return sourceEvidence(input);
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : String(error),
      failureCodes: ["source_analysis_error"],
      valid: false
    };
  }
}

function ownershipEvidence({ rootDir, typeOwnershipContext }) {
  try {
    const { checker, error, program } = typeOwnershipContext ?? {};
    if (error || !checker || !program) return { error: error ?? "context_missing", valid: false };
    const canonicalPath = path.resolve(rootDir, moduleFilePath);
    const canonicalSource = program.getSourceFile(canonicalPath);
    const moduleSymbol = canonicalSource && checker.getSymbolAtLocation(canonicalSource);
    if (!canonicalSource || !moduleSymbol) return { valid: false };
    const exports = new Map(checker.getExportsOfModule(moduleSymbol).map((symbol) => [symbol.name, symbol]));
    const canonicalNames = [...typeExports, ...valueExports];
    const counts = Object.fromEntries(canonicalNames.map((name) => [name, 0]));
    const locations = Object.fromEntries(canonicalNames.map((name) => [name, []]));
    const ownedDeclarations = Object.fromEntries(ownedNames.map((name) => [name, []]));
    const accesses = [];
    const bindingMutations = [];
    const semanticCloneFailures = [];
    const alternateExportFailures = [];
    const importOwnerFailures = [];
    function unalias(symbol, seen = new Set()) {
      if (!symbol || !(symbol.flags & ts.SymbolFlags.Alias) || seen.has(symbol)) return symbol;
      return unalias(checker.getAliasedSymbol(symbol), new Set([...seen, symbol]));
    }
    const assignedExpressions = new Map();
    const collectionAddExpressions = new Map();
    for (const sourceFile of program.getSourceFiles()) {
      const relative = path.relative(rootDir, sourceFile.fileName);
      if (!relative.startsWith(`cloudflare${path.sep}`) || relative.endsWith(".test.ts") ||
          relative.endsWith(".d.ts")) continue;
      function collect(node) {
        if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
            ts.isIdentifier(node.left)) {
          const symbol = checker.getSymbolAtLocation(node.left);
          if (symbol) {
            const values = assignedExpressions.get(symbol) ?? [];
            values.push(node.right);
            assignedExpressions.set(symbol, values);
          }
        }
        if (ts.isCallExpression(node) && node.arguments.length === 1 &&
            (ts.isPropertyAccessExpression(node.expression) ||
              ts.isElementAccessExpression(node.expression))) {
          const name = ts.isPropertyAccessExpression(node.expression)
            ? node.expression.name.text
            : node.expression.argumentExpression &&
              (ts.isStringLiteral(node.expression.argumentExpression) ||
                ts.isNoSubstitutionTemplateLiteral(node.expression.argumentExpression))
              ? node.expression.argumentExpression.text
              : undefined;
          if (name === "add" && ts.isIdentifier(unwrap(node.expression.expression))) {
            const symbol = checker.getSymbolAtLocation(unwrap(node.expression.expression));
            if (symbol) {
              const values = collectionAddExpressions.get(symbol) ?? [];
              values.push(node.arguments[0]);
              collectionAddExpressions.set(symbol, values);
            }
          }
        }
        ts.forEachChild(node, collect);
      }
      collect(sourceFile);
    }
    function unwrap(node) {
      while (node && (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) ||
        ts.isTypeAssertionExpression(node) || ts.isSatisfiesExpression(node) ||
        ts.isNonNullExpression(node))) node = node.expression;
      return node;
    }
    function ownerIdentifiers(node) {
      if (ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node) ||
          ts.isClassDeclaration(node) || ts.isFunctionDeclaration(node) ||
          ts.isEnumDeclaration(node)) return node.name && ts.isIdentifier(node.name) ? [node.name] : [];
      return ts.isVariableDeclaration(node) ? bindingIdentifiers(node.name) : [];
    }
    function accessPropertyName(node) {
      if (ts.isPropertyAccessExpression(node)) return node.name.text;
      if (ts.isElementAccessExpression(node) && node.argumentExpression) {
        const argument = unwrap(node.argumentExpression);
        if (ts.isStringLiteral(argument) || ts.isNoSubstitutionTemplateLiteral(argument) ||
            ts.isNumericLiteral(argument)) return argument.text;
      }
      return undefined;
    }
    function propertyValueExpressions(input, key, seen = new Set()) {
      const node = unwrap(input);
      if (!node || seen.has(node)) return [];
      const next = new Set([...seen, node]);
      if (ts.isObjectLiteralExpression(node)) {
        return node.properties.flatMap((property) => {
          if (ts.isSpreadAssignment(property)) {
            return propertyValueExpressions(property.expression, key, next);
          }
          if (staticPropertyName(property.name) !== key) return [];
          if (ts.isPropertyAssignment(property)) return [property.initializer];
          if (ts.isShorthandPropertyAssignment(property)) return [property.name];
          return [];
        });
      }
      if (ts.isIdentifier(node)) {
        const observed = checker.getSymbolAtLocation(node);
        const symbol = unalias(observed);
        if (!symbol || seen.has(symbol)) return [];
        const symbolSeen = new Set([...next, symbol]);
        return [
          ...(assignedExpressions.get(observed) ?? []),
          ...(assignedExpressions.get(symbol) ?? []),
          ...(symbol.declarations ?? []).flatMap((declaration) =>
            ts.isVariableDeclaration(declaration) && declaration.initializer
              ? [declaration.initializer] : [])
        ].flatMap((expression) => propertyValueExpressions(expression, key, symbolSeen));
      }
      if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
        const nestedKey = accessPropertyName(node);
        return nestedKey === undefined ? []
          : propertyValueExpressions(node.expression, nestedKey, next)
            .flatMap((expression) => propertyValueExpressions(expression, key, next));
      }
      if (ts.isConditionalExpression(node)) {
        return [
          ...propertyValueExpressions(node.whenTrue, key, next),
          ...propertyValueExpressions(node.whenFalse, key, next)
        ];
      }
      return [];
    }
    function collectionStringValues(input, seen = new Set()) {
      const node = unwrap(input);
      if (!node) return [];
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
      if (ts.isArrayLiteralExpression(node)) {
        return [...new Set(node.elements.flatMap((element) =>
          ts.isSpreadElement(element)
            ? collectionStringValues(element.expression, seen)
            : collectionStringValues(element, seen)))].sort();
      }
      if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "Set" &&
          node.arguments?.length === 1) return collectionStringValues(node.arguments[0], seen);
      if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
        const key = accessPropertyName(node);
        return key === undefined ? [] : [...new Set(
          propertyValueExpressions(node.expression, key, seen)
            .flatMap((expression) => collectionStringValues(expression, seen))
        )].sort();
      }
      if (!ts.isIdentifier(node)) return [];
      const observed = checker.getSymbolAtLocation(node);
      const symbol = unalias(observed);
      if (!symbol || seen.has(symbol)) return [];
      const next = new Set([...seen, symbol]);
      return [...new Set([
        ...(assignedExpressions.get(observed) ?? []).flatMap((expression) => collectionStringValues(expression, next)),
        ...(assignedExpressions.get(symbol) ?? []).flatMap((expression) => collectionStringValues(expression, next)),
        ...(collectionAddExpressions.get(observed) ?? []).flatMap((expression) => collectionStringValues(expression, next)),
        ...(collectionAddExpressions.get(symbol) ?? []).flatMap((expression) => collectionStringValues(expression, next)),
        ...(symbol.declarations ?? []).flatMap((declaration) =>
          ts.isVariableDeclaration(declaration) && declaration.initializer
            ? collectionStringValues(declaration.initializer, next)
            : ts.isVariableDeclaration(declaration) &&
                ts.isVariableDeclarationList(declaration.parent) &&
                ts.isForOfStatement(declaration.parent.parent)
              ? collectionStringValues(declaration.parent.parent.expression, next)
              : [])
      ])].sort();
    }
    function memberPropertyNames(members) {
      return members.flatMap((member) => {
        const name = member.name;
        return name && (ts.isIdentifier(name) || ts.isStringLiteral(name) ||
          ts.isNoSubstitutionTemplateLiteral(name)) ? [name.text] : [];
      });
    }
    function declarationProperties(node, seen = new Set()) {
      if (seen.has(node)) return [];
      const next = new Set([...seen, node]);
      if (ts.isTypeAliasDeclaration(node)) return typeProperties(node.type, next);
      if (!ts.isInterfaceDeclaration(node)) return [];
      return [
        ...memberPropertyNames(node.members),
        ...(node.heritageClauses ?? []).flatMap((clause) => clause.types.flatMap((type) => {
          const symbol = unalias(checker.getSymbolAtLocation(type.expression));
          return (symbol?.declarations ?? []).flatMap((declaration) =>
            declarationProperties(declaration, next));
        }))
      ];
    }
    function typeProperties(type, seen = new Set()) {
      if (ts.isParenthesizedTypeNode(type)) return typeProperties(type.type, seen);
      if (ts.isTypeLiteralNode(type)) return memberPropertyNames(type.members);
      if (ts.isIntersectionTypeNode(type) || ts.isUnionTypeNode(type)) {
        return type.types.flatMap((member) => typeProperties(member, seen));
      }
      if (ts.isTypeReferenceNode(type)) {
        const symbol = unalias(checker.getSymbolAtLocation(type.typeName));
        if (!symbol || seen.has(symbol)) return [];
        const next = new Set([...seen, symbol]);
        return (symbol.declarations ?? []).flatMap((declaration) =>
          declarationProperties(declaration, next));
      }
      return [];
    }
    function declaredProperties(node) {
      return [...new Set(declarationProperties(node))].sort();
    }
    function typeStringVocabulary(type, seen = new Set()) {
      if (ts.isParenthesizedTypeNode(type)) return typeStringVocabulary(type.type, seen);
      if (ts.isLiteralTypeNode(type) && ts.isStringLiteral(type.literal)) return [type.literal.text];
      if (ts.isUnionTypeNode(type) || ts.isIntersectionTypeNode(type)) {
        return type.types.flatMap((member) => typeStringVocabulary(member, seen));
      }
      if (ts.isTypeReferenceNode(type)) {
        const symbol = unalias(checker.getSymbolAtLocation(type.typeName));
        if (!symbol || seen.has(symbol)) return [];
        const next = new Set([...seen, symbol]);
        return (symbol.declarations ?? []).flatMap((declaration) =>
          ts.isTypeAliasDeclaration(declaration)
            ? typeStringVocabulary(declaration.type, next) : []);
      }
      return [];
    }
    function unionVocabulary(node) {
      return ts.isTypeAliasDeclaration(node)
        ? [...new Set(typeStringVocabulary(node.type))].sort()
        : [];
    }
    function staticPropertyName(name) {
      if (name && (ts.isIdentifier(name) || ts.isStringLiteral(name) ||
          ts.isNoSubstitutionTemplateLiteral(name))) return name.text;
      if (name && ts.isComputedPropertyName(name) &&
          (ts.isStringLiteral(name.expression) || ts.isNoSubstitutionTemplateLiteral(name.expression))) {
        return name.expression.text;
      }
      return undefined;
    }
    function propertyNames(node) {
      const names = [];
      function visit(current) {
        if (current !== node && (ts.isFunctionDeclaration(current) || ts.isFunctionExpression(current) ||
            ts.isArrowFunction(current) || ts.isMethodDeclaration(current))) return;
        if (ts.isPropertyAccessExpression(current)) names.push(current.name.text);
        if (ts.isElementAccessExpression(current) && current.argumentExpression &&
            (ts.isStringLiteral(current.argumentExpression) ||
              ts.isNoSubstitutionTemplateLiteral(current.argumentExpression))) {
          names.push(current.argumentExpression.text);
        }
        if (ts.isBindingElement(current) && ts.isObjectBindingPattern(current.parent)) {
          const name = staticPropertyName(current.propertyName ?? current.name);
          if (name) names.push(name);
        }
        if (ts.isShorthandPropertyAssignment(current) || ts.isPropertyAssignment(current)) {
          const name = staticPropertyName(current.name);
          if (name) names.push(name);
        }
        ts.forEachChild(current, visit);
      }
      visit(node);
      return new Set(names);
    }
    function callableTargets(input, seen = new Set()) {
      const node = unwrap(input);
      if (!node || seen.has(node)) return [];
      const next = new Set([...seen, node]);
      if (ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) ||
          ts.isArrowFunction(node) || ts.isMethodDeclaration(node) ||
          ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node)) return [node];
      const symbol = unalias(checker.getSymbolAtLocation(node));
      if (!symbol || seen.has(symbol)) return [];
      const symbolSeen = new Set([...next, symbol]);
      return (symbol.declarations ?? []).flatMap((declaration) => {
        if (ts.isFunctionDeclaration(declaration) || ts.isMethodDeclaration(declaration) ||
            ts.isGetAccessorDeclaration(declaration) || ts.isSetAccessorDeclaration(declaration)) {
          return [declaration];
        }
        if (ts.isVariableDeclaration(declaration) && declaration.initializer) {
          return callableTargets(declaration.initializer, symbolSeen);
        }
        if (ts.isPropertyAssignment(declaration)) {
          return callableTargets(declaration.initializer, symbolSeen);
        }
        return [];
      });
    }
    function semanticPropertyNames(node, seen = new Set()) {
      if (seen.has(node)) return new Set();
      const next = new Set([...seen, node]);
      const names = propertyNames(node);
      function visit(current) {
        if (current !== node && (ts.isFunctionDeclaration(current) ||
            ts.isFunctionExpression(current) || ts.isArrowFunction(current) ||
            ts.isMethodDeclaration(current) || ts.isGetAccessorDeclaration(current) ||
            ts.isSetAccessorDeclaration(current))) return;
        if (ts.isCallExpression(current)) {
          for (const target of callableTargets(current.expression, next)) {
            for (const name of semanticPropertyNames(target, next)) names.add(name);
          }
        }
        ts.forEachChild(current, visit);
      }
      visit(node);
      return names;
    }
    function callableName(node) {
      if (node.name) return staticPropertyName(node.name) ?? "";
      if ((ts.isFunctionExpression(node) || ts.isArrowFunction(node)) &&
          ts.isVariableDeclaration(node.parent) && ts.isIdentifier(node.parent.name)) return node.parent.name.text;
      if ((ts.isFunctionExpression(node) || ts.isArrowFunction(node)) &&
          ts.isPropertyAssignment(node.parent)) return staticPropertyName(node.parent.name) ?? "";
      if ((ts.isFunctionExpression(node) || ts.isArrowFunction(node)) &&
          ts.isBinaryExpression(node.parent) && node.parent.right === node &&
          ts.isIdentifier(node.parent.left)) return node.parent.left.text;
      return "";
    }
    function callAndNumberEvidence(node) {
      const calls = new Set();
      const numbers = [];
      function staticNumber(current) {
        const unwrapped = unwrap(current);
        if (ts.isNumericLiteral(unwrapped)) return Number(unwrapped.text);
        if (ts.isPrefixUnaryExpression(unwrapped) &&
            [ts.SyntaxKind.MinusToken, ts.SyntaxKind.PlusToken].includes(unwrapped.operator)) {
          const value = staticNumber(unwrapped.operand);
          return value === undefined ? undefined
            : unwrapped.operator === ts.SyntaxKind.MinusToken ? -value : value;
        }
        if (!ts.isBinaryExpression(unwrapped)) return undefined;
        const left = staticNumber(unwrapped.left);
        const right = staticNumber(unwrapped.right);
        if (left === undefined || right === undefined) return undefined;
        if (unwrapped.operatorToken.kind === ts.SyntaxKind.PlusToken) return left + right;
        if (unwrapped.operatorToken.kind === ts.SyntaxKind.MinusToken) return left - right;
        if (unwrapped.operatorToken.kind === ts.SyntaxKind.AsteriskToken) return left * right;
        if (unwrapped.operatorToken.kind === ts.SyntaxKind.SlashToken && right !== 0) return left / right;
        return undefined;
      }
      function visit(current) {
        if (current !== node && (ts.isFunctionDeclaration(current) || ts.isFunctionExpression(current) ||
            ts.isArrowFunction(current) || ts.isMethodDeclaration(current))) return;
        if (ts.isCallExpression(current) && ts.isIdentifier(current.expression)) calls.add(current.expression.text);
        const numericValue = staticNumber(current);
        if (numericValue !== undefined && Number.isFinite(numericValue)) numbers.push(numericValue);
        ts.forEachChild(current, visit);
      }
      visit(node);
      return { calls, numbers };
    }
    const bodyFields = ["format", "periodEnd", "periodStart", "reportType"].sort();
    const reportVocabulary = [
      "access_review_evidence",
      "audit_activity",
      "capacity_planning",
      "enterprise_evidence_bundle",
      "launch_evidence",
      "launch_operations",
      "procurement_readiness",
      "renewal_evidence",
      "trust_evidence",
      "usage_summary"
    ];
    const formatVocabulary = ["csv", "json"];
    const same = (left, right) => JSON.stringify(left) === JSON.stringify([...right].sort());
    function declarationOwnerKey(relative, node) {
      return node.name && ts.isIdentifier(node.name) ? `${relative}:${node.name.text}` : undefined;
    }
    function isTopLevelDeclaration(node) {
      if (ts.isTypeAliasDeclaration(node) || ts.isFunctionDeclaration(node)) {
        return ts.isSourceFile(node.parent);
      }
      return ts.isVariableDeclaration(node) && ts.isVariableDeclarationList(node.parent) &&
        ts.isVariableStatement(node.parent.parent) && ts.isSourceFile(node.parent.parent.parent);
    }
    function allowedOwner(relative, node, name) {
      const key = declarationOwnerKey(relative, node);
      if (isTopLevelDeclaration(node) && key === `${moduleFilePath}:${name}`) return true;
      return isTopLevelDeclaration(node) && relative === snapshotModelFilePath &&
        ["enterpriseReportFormats", "enterpriseReportTypes"].includes(name) &&
        key === `${snapshotModelFilePath}:${name}`;
    }
    const allowedFormatVocabularyOwners = new Set([
      `${dataExportModuleFilePath}:dataExportFormats`,
      `${moduleFilePath}:enterpriseReportFormats`,
      `${snapshotModelFilePath}:dataExportFormats`,
      `${snapshotModelFilePath}:enterpriseReportFormats`
    ]);
    const allowedFormatTypeOwners = new Set([
      `${dataExportModuleFilePath}:DataExportFormat`,
      `${moduleFilePath}:EnterpriseReportFormat`
    ]);
    function allowedFormatOwner(relative, node, owners) {
      const key = declarationOwnerKey(relative, node);
      return isTopLevelDeclaration(node) && key !== undefined && owners.has(key);
    }
    function inspectCollectionClone(relative, node, values) {
      if (same(values, bodyFields) && !allowedOwner(relative, node, "reportExportCreateBodyKeys")) {
        semanticCloneFailures.push(`${relative}:${node.getStart()}:report_export_body_keys`);
      }
      if (same(values, reportVocabulary) && !allowedOwner(relative, node, "enterpriseReportTypes")) {
        semanticCloneFailures.push(`${relative}:${node.getStart()}:report_export_type_vocabulary`);
      }
      if (same(values, formatVocabulary) &&
          !allowedFormatOwner(relative, node, allowedFormatVocabularyOwners)) {
        semanticCloneFailures.push(`${relative}:${node.getStart()}:report_export_format_vocabulary`);
      }
    }
    function inspectSemanticClone(relative, node) {
      if (ts.isVariableDeclaration(node) && node.initializer) {
        inspectCollectionClone(
          relative,
          node,
          ts.isIdentifier(node.name) ? collectionStringValues(node.name) : collectionStringValues(node.initializer)
        );
      }
      if (ts.isPropertyAssignment(node)) {
        inspectCollectionClone(relative, node, collectionStringValues(node.initializer));
      }
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
        inspectCollectionClone(relative, node, collectionStringValues(node.right));
      }
      if (ts.isCallExpression(node) && node.arguments.length === 1 &&
          (ts.isPropertyAccessExpression(node.expression) ||
            ts.isElementAccessExpression(node.expression)) &&
          accessPropertyName(node.expression) === "add") {
        inspectCollectionClone(relative, node, collectionStringValues(node.expression.expression));
      }
      if (ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node)) {
        const properties = declaredProperties(node);
        if (same(properties, bodyFields) && !allowedOwner(relative, node, "WorkerReportExportCreateInput")) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:report_export_input_contract`);
        }
        const vocabulary = unionVocabulary(node);
        if (same(vocabulary, reportVocabulary) && !allowedOwner(relative, node, "EnterpriseReportType")) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:report_export_type_contract`);
        }
        if (same(vocabulary, formatVocabulary) &&
            !allowedFormatOwner(relative, node, allowedFormatTypeOwners)) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:report_export_format_contract`);
        }
      }
      if (ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) ||
          ts.isArrowFunction(node) || ts.isMethodDeclaration(node) ||
          ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node)) {
        const directNames = propertyNames(node);
        const names = semanticPropertyNames(node);
        const fieldCount = bodyFields.filter((name) => names.has(name)).length;
        const hasRequestParameter = node.parameters.some((parameter) =>
          parameter.type?.getText(parameter.getSourceFile()) === "Request" ||
          checker.typeToString(checker.getTypeAtLocation(parameter)) === "Request");
        const hasBodySink = ["arrayBuffer", "blob", "formData", "json", "text"].some((name) => names.has(name));
        const normalizedName = callableName(node).replace(/[^a-z0-9]/giu, "").toLowerCase();
        const reportDomainContext = normalizedName.includes("reportexport") ||
          relative.replace(/[^a-z0-9]/giu, "").toLowerCase().includes("reportexport");
        const explicitDecoder = reportDomainContext && hasRequestParameter && hasBodySink;
        if (((fieldCount === bodyFields.length && (hasRequestParameter || hasBodySink)) || explicitDecoder) &&
            !allowedOwner(relative, node, "reportExportCreateInputFromRequest")) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:report_export_request_parser`);
        }
        const helper = callAndNumberEvidence(node);
        if (reportDomainContext && helper.calls.has("isoTimestamp") && helper.calls.has("timestampMs") &&
            helper.numbers.includes(300_000) && directNames.has("trim") &&
            !allowedOwner(relative, node, "reportExportPeriodTimestamp")) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:report_export_period_helper`);
        }
      }
    }
    for (const sourceFile of program.getSourceFiles()) {
      const relative = path.relative(rootDir, sourceFile.fileName);
      if (!relative.startsWith(`cloudflare${path.sep}`) || relative.endsWith(".test.ts") ||
          relative.endsWith(".d.ts")) continue;
      accesses.push(...hardenedModuleAccesses(sourceFile, "reportExportCreatePrimitives").map((entry) => ({
        ...entry,
        path: relative
      })));
      function visit(node) {
        inspectSemanticClone(relative, node);
        for (const identifier of ownerIdentifiers(node)) {
          if (Object.hasOwn(ownedDeclarations, identifier.text)) {
            ownedDeclarations[identifier.text].push(`${relative}:${ts.SyntaxKind[node.kind]}`);
          }
        }
        if (ts.isIdentifier(node) && Object.hasOwn(counts, node.text)) {
          const observed = ts.isShorthandPropertyAssignment(node.parent)
            ? checker.getShorthandAssignmentValueSymbol(node.parent)
            : checker.getSymbolAtLocation(node);
          if (unalias(observed) === exports.get(node.text)) {
            counts[node.text] += 1;
            locations[node.text].push(`${relative}:${ts.SyntaxKind[node.parent.kind]}`);
          }
        }
        if (ts.isBinaryExpression(node) && ts.isIdentifier(node.left) &&
            ts.isAssignmentOperator(node.operatorToken.kind) &&
            unalias(checker.getSymbolAtLocation(node.left)) === exports.get("reportExportCreateInputFromRequest")) {
          bindingMutations.push(`${relative}:${node.getStart(sourceFile)}`);
        }
        ts.forEachChild(node, visit);
      }
      visit(sourceFile);
    }
    for (const values of Object.values(ownedDeclarations)) values.sort();
    for (const sourceFile of program.getSourceFiles()) {
      const relative = path.relative(rootDir, sourceFile.fileName);
      if (!relative.startsWith(`cloudflare${path.sep}`) || relative.endsWith(".test.ts") ||
          relative.endsWith(".d.ts")) continue;
      const sourceSymbol = checker.getSymbolAtLocation(sourceFile);
      if (!sourceSymbol) continue;
      for (const exported of checker.getExportsOfModule(sourceSymbol)) {
        const target = unalias(exported);
        const canonicalName = canonicalNames.find((name) => target === exports.get(name));
        if (!canonicalName) continue;
        const allowed = relative === moduleFilePath ||
          (relative === writeModelFilePath && typeExports.includes(canonicalName) &&
            exported.name === canonicalName);
        if (!allowed) alternateExportFailures.push(`${relative}:${exported.name}`);
      }
    }
    const expectedImportOwners = {
      WorkerAuthorizationError: ["cloudflare/api-worker/workerErrors.ts", false],
      assertNoOutboxSecretFields: ["cloudflare/api-worker/aiOutboxEventPrimitives.ts", false],
      isRecord: ["cloudflare/api-worker/requestPrimitives.ts", false],
      isoTimestamp: ["cloudflare/api-worker/requestPrimitives.ts", false],
      timestampMs: ["cloudflare/api-worker/requestPrimitives.ts", false]
    };
    for (const statement of canonicalSource.statements) {
      if (!ts.isImportDeclaration(statement) || !statement.importClause?.namedBindings ||
          !ts.isNamedImports(statement.importClause.namedBindings)) continue;
      for (const element of statement.importClause.namedBindings.elements) {
        const expected = expectedImportOwners[element.name.text];
        if (!expected) continue;
        const symbol = unalias(checker.getSymbolAtLocation(element.name));
        const owners = [...new Set((symbol?.declarations ?? []).map((declaration) =>
          path.relative(rootDir, declaration.getSourceFile().fileName)))];
        const typeOnly = Boolean(statement.importClause.isTypeOnly || element.isTypeOnly);
        if (owners.length !== 1 || owners[0] !== expected[0] || typeOnly !== expected[1]) {
          importOwnerFailures.push(element.name.text);
        }
      }
    }
    const normalizedAccesses = accesses.map((entry) => [entry.path, entry.kind, entry.value]).sort(compareJson);
    const expectedAccesses = [
      [launchModelFilePath, "static_import", modelModuleSpecifier],
      [workerFilePath, "static_import", moduleSpecifier],
      [writeModelFilePath, "export", modelModuleSpecifier],
      [writeModelFilePath, "static_import", modelModuleSpecifier]
    ].sort(compareJson);
    semanticCloneFailures.sort();
    alternateExportFailures.sort();
    bindingMutations.sort();
    return {
      accesses: normalizedAccesses,
      alternateExportFailures,
      bindingMutations,
      counts,
      importOwnerFailures: importOwnerFailures.sort(),
      locations,
      ownedDeclarations,
      semanticCloneFailures,
      valid: recordsEqual(counts, expectedResolvedCounts) &&
        recordsEqual(ownedDeclarations, expectedOwnedDeclarationManifest) &&
        JSON.stringify(normalizedAccesses) === JSON.stringify(expectedAccesses) &&
        alternateExportFailures.length === 0 && bindingMutations.length === 0 &&
        importOwnerFailures.length === 0 && semanticCloneFailures.length === 0
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error), valid: false };
  }
}

function wholeProgramNegativeFixtureEvidence({ rootDir, typeOwnershipContext }) {
  try {
    const { program } = typeOwnershipContext ?? {};
    if (!program) return { valid: false };
    const options = program.getCompilerOptions();
    const base = path.resolve(rootDir, "cloudflare/api-worker");
    const paths = Object.fromEntries([
      "loader", "reflect", "reflectAlias", "global", "globalAlias", "moduleAlias",
      "arrayDestructuredLoader", "moduleDestructuredLoader", "objectLoader",
      "arrayIndexLoader", "nestedObjectLoader", "computedObjectLoader",
      "createRequireDestructuredLoader", "objectAssignLoader", "reflectGetLoader",
      "loaderStability", "owner", "alias",
      "bodyClone", "assignedBodyClone", "addedBodyClone", "loopAddedBodyClone",
      "objectFormatClone", "typeClone", "formatClone", "aliasedFormatTypeClone",
      "intersectionInputClone", "extendedInputClone", "shadow", "helper", "helperLiteral",
      "helperStability",
      "parser", "recursiveParser", "nestedParser", "destructuring", "opaque", "stability"
    ].map((name) => [name, path.join(base, `report-export-${name}-fixture.ts`)]));
    paths.helperStability = path.join(base, "unrelated-timestamp-normalizer-fixture.ts");
    const virtualSources = new Map([
      [paths.loader, `
import { createRequire as createHiddenReportRequire } from "node:module";
import * as hiddenNodeModule from "node:module";
export {};
const reportPrefix = "./reportExportCreate";
const reportPath = reportPrefix + "Primitives";
const loadReport = require;
loadReport(reportPath);
void import(reportPath);
const boundReport = require.bind(null);
boundReport(reportPath);
function hiddenReportLoader(value: string) { return require(value); }
const hiddenArrowReportLoad = (value: string) => require(value);
const hiddenCreatedReportRequire = createHiddenReportRequire(import.meta.url);
const hiddenNamespaceReportRequire = hiddenNodeModule.createRequire(import.meta.url);
hiddenReportLoader(reportPath);
hiddenArrowReportLoad(reportPath);
hiddenCreatedReportRequire(reportPath);
hiddenNamespaceReportRequire(reportPath);
`],
      [paths.reflect, `Reflect.apply(require, undefined, ["./reportExportCreatePrimitives"]);`],
      [paths.reflectAlias, `const runtimeReflect = Reflect; runtimeReflect.apply(require, undefined, ["./reportExportCreatePrimitives"]);`],
      [paths.global, `(globalThis as typeof globalThis & { require(id: string): unknown }).require("./reportExportCreatePrimitives");`],
      [paths.globalAlias, `const runtimeGlobal = globalThis as typeof globalThis & { require(id: string): unknown }; runtimeGlobal.require("./reportExportCreatePrimitives");`],
      [paths.moduleAlias, `const runtimeModule = module; runtimeModule.require("./reportExportCreatePrimitives");`],
      [paths.arrayDestructuredLoader, `export {}; const [load] = [require]; load("./reportExportCreatePrimitives");`],
      [paths.moduleDestructuredLoader, `export {}; const { require: load } = module; load("./reportExportCreatePrimitives");`],
      [paths.objectLoader, `export {}; const box = { load: require }; box.load("./reportExportCreatePrimitives");`],
      [paths.arrayIndexLoader, `[require][0]("./reportExportCreatePrimitives");`],
      [paths.nestedObjectLoader, `const box = { inner: { load: require } }; box.inner.load("./reportExportCreatePrimitives");`],
      [paths.computedObjectLoader, `const key = "load"; const box = { [key]: require }; box[key]("./reportExportCreatePrimitives");`],
      [paths.createRequireDestructuredLoader, `
import * as nodeModuleTools from "node:module";
const { createRequire: makeRequire } = nodeModuleTools;
const load = makeRequire(import.meta.url);
load("./reportExportCreatePrimitives");
`],
      [paths.objectAssignLoader, `Object.assign({}, { load: require }).load("./reportExportCreatePrimitives");`],
      [paths.reflectGetLoader, `Reflect.get({ load: require }, "load")("./reportExportCreatePrimitives");`],
      [paths.loaderStability, `import * as nodeModuleTools from "node:module"; nodeModuleTools.isBuiltin("node:fs");`],
      [paths.owner, `
export type EnterpriseReportFormat = "drift";
export type EnterpriseReportType = "drift";
export type WorkerReportExportCreateInput = { drift: true };
export const enterpriseReportFormats = new Set(["drift"]);
export const enterpriseReportTypes = new Set(["drift"]);
export const reportExportCreateBodyKeys = new Set(["drift"]);
export function reportExportInvalidRequest() { return new Error("drift"); }
export function reportExportPeriodTimestamp() { return "drift"; }
export async function reportExportCreateInputFromRequest(_request: Request, _now: Date) { return { drift: true }; }
`],
      [paths.alias, `
import type { EnterpriseReportFormat, EnterpriseReportType, WorkerReportExportCreateInput } from "./reportExportCreatePrimitives";
import { reportExportCreateInputFromRequest } from "./reportExportCreatePrimitives";
export { reportExportCreateInputFromRequest as alternateReportParser };
export type { EnterpriseReportFormat as AlternateReportFormat, EnterpriseReportType as AlternateReportType, WorkerReportExportCreateInput as AlternateReportInput };
`],
      [paths.bodyClone, `
const fieldsA = ["format", "periodEnd"];
const fieldsB = ["periodStart", "reportType"];
const hiddenFields = new Set([...fieldsA, ...fieldsB]);
type HiddenReportInput = { format: string; periodEnd?: string; periodStart?: string; reportType: string };
void hiddenFields; void (null as HiddenReportInput | null);
`],
      [paths.assignedBodyClone, `
let hiddenFields: Set<string>;
hiddenFields = new Set(["format", "periodEnd", "periodStart", "reportType"]);
void hiddenFields;
`],
      [paths.addedBodyClone, `
const hiddenFields = new Set<string>();
hiddenFields.add("format");
hiddenFields.add("periodEnd");
hiddenFields.add("periodStart");
hiddenFields.add("reportType");
void hiddenFields;
`],
      [paths.loopAddedBodyClone, `
const hiddenFields = new Set<string>();
for (const key of ["format", "periodEnd", "periodStart", "reportType"]) hiddenFields.add(key);
void hiddenFields;
`],
      [paths.objectFormatClone, `
const hiddenCollections = { formats: new Set(["json", "csv"]) };
void hiddenCollections;
`],
      [paths.typeClone, `
const reportTypesA = ["usage_summary", "audit_activity", "capacity_planning", "launch_operations", "access_review_evidence"];
const hiddenReportTypes = new Set([...reportTypesA, "launch_evidence", "renewal_evidence", "trust_evidence", "procurement_readiness", "enterprise_evidence_bundle"]);
type HiddenReportType = "usage_summary" | "audit_activity" | "capacity_planning" | "launch_operations" | "access_review_evidence" | "launch_evidence" | "renewal_evidence" | "trust_evidence" | "procurement_readiness" | "enterprise_evidence_bundle";
void hiddenReportTypes; void (null as HiddenReportType | null);
`],
      [paths.formatClone, `
const formatPart = ["json"];
const hiddenFormats = new Set([...formatPart, "csv"]);
type HiddenReportFormat = "json" | "csv";
void hiddenFormats; void (null as HiddenReportFormat | null);
`],
      [paths.aliasedFormatTypeClone, `
type JsonFormat = "json";
type CsvFormat = "csv";
type HiddenReportFormat = JsonFormat | CsvFormat;
void (null as HiddenReportFormat | null);
`],
      [paths.intersectionInputClone, `
type ReportFieldsA = { format: string; periodEnd?: string };
type ReportFieldsB = { periodStart?: string; reportType: string };
type HiddenReportInput = ReportFieldsA & ReportFieldsB;
void (null as HiddenReportInput | null);
`],
      [paths.extendedInputClone, `
interface ReportFieldsA { format: string; periodEnd?: string }
interface ReportFieldsB { periodStart?: string; reportType: string }
interface HiddenReportInput extends ReportFieldsA, ReportFieldsB {}
void (null as HiddenReportInput | null);
`],
      [paths.shadow, `
function shadowedAllowedOwnerNames() {
  const enterpriseReportFormats = new Set(["json", "csv"]);
  type EnterpriseReportFormat = "json" | "csv";
  void enterpriseReportFormats; void (null as EnterpriseReportFormat | null);
}
void shadowedAllowedOwnerNames;
`],
      [paths.helper, `
import { isoTimestamp, timestampMs } from "./requestPrimitives";
function hiddenReportExportPeriod(value: unknown, nowMs: number) {
  if (typeof value !== "string") throw new Error("invalid");
  const parsed = isoTimestamp(value.trim());
  if (parsed && timestampMs(parsed)! > nowMs + 5 * 60 * 1000) throw new Error("future");
  return parsed;
}
void hiddenReportExportPeriod;
`],
      [paths.helperLiteral, `
import { isoTimestamp, timestampMs } from "./requestPrimitives";
function hiddenReportExportPeriod(value: unknown, nowMs: number) {
  if (typeof value !== "string") throw new Error("invalid");
  const parsed = isoTimestamp(value.trim());
  if (parsed && timestampMs(parsed)! > nowMs + 300_000) throw new Error("future");
  return parsed;
}
void hiddenReportExportPeriod;
`],
      [paths.helperStability, `
import { isoTimestamp, timestampMs } from "./requestPrimitives";
function unrelatedTimestampNormalizer(value: unknown, nowMs: number) {
  if (typeof value !== "string") return undefined;
  const parsed = isoTimestamp(value.trim());
  if (parsed && timestampMs(parsed)! > nowMs + 300_000) return undefined;
  return parsed;
}
void unrelatedTimestampNormalizer;
`],
      [paths.parser, `
async function permissiveReportParser(request: Request) {
  const parsed = await request.json() as Record<string, unknown>;
  return { format: parsed.format, periodEnd: parsed.periodEnd, periodStart: parsed.periodStart, reportType: parsed.reportType };
}
void permissiveReportParser;
`],
      [paths.recursiveParser, `
function projectReport(parsed: Record<string, unknown>) {
  return { format: parsed.format, periodEnd: parsed.periodEnd, periodStart: parsed.periodStart, reportType: parsed.reportType };
}
async function decode(request: Request) { return projectReport(await request.json() as Record<string, unknown>); }
void decode;
`],
      [paths.nestedParser, `
async function decode(request: Request) {
  return ((parsed: Record<string, unknown>) => ({
    format: parsed.format,
    periodEnd: parsed.periodEnd,
    periodStart: parsed.periodStart,
    reportType: parsed.reportType
  }))(await request.json() as Record<string, unknown>);
}
void decode;
`],
      [paths.destructuring, `
async function hiddenDecoder(request: Request) {
  const { format, periodEnd, periodStart, reportType } = await request.json() as Record<string, unknown>;
  return { format, periodEnd, periodStart, reportType };
}
void hiddenDecoder;
`],
      [paths.opaque, `async function decode(request: Request) { return request.json(); } void decode;`],
      [paths.stability, `
import * as nodeModuleTools from "node:module";
nodeModuleTools.isBuiltin("node:fs");
function unrelatedFormatter(input: { format: string; periodEnd?: string; periodStart?: string; reportType: string }) {
  const { format, periodEnd, periodStart, reportType } = input;
  return { format, periodEnd, periodStart, reportType };
}
const unrelatedFormats = new Set(["json", "xml"]);
void unrelatedFormatter; void unrelatedFormats;
`]
    ]);
    for (const [filePath, source] of virtualSources) {
      virtualSources.set(filePath, `export {};\n${source}`);
    }
    const host = ts.createCompilerHost(options, true);
    const originalFileExists = host.fileExists.bind(host);
    const originalReadFile = host.readFile.bind(host);
    const originalGetSourceFile = host.getSourceFile.bind(host);
    host.fileExists = (fileName) => virtualSources.has(path.resolve(fileName)) || originalFileExists(fileName);
    host.readFile = (fileName) => virtualSources.get(path.resolve(fileName)) ?? originalReadFile(fileName);
    host.getSourceFile = (fileName, languageVersion, onError, shouldCreateNewSourceFile) =>
      virtualSources.has(path.resolve(fileName))
        ? ts.createSourceFile(fileName, virtualSources.get(path.resolve(fileName)), languageVersion, true, ts.ScriptKind.TS)
        : originalGetSourceFile(fileName, languageVersion, onError, shouldCreateNewSourceFile);
    const fixtureProgram = ts.createProgram([...program.getRootFileNames(), ...virtualSources.keys()], options, host);
    const evidence = ownershipEvidence({
      rootDir,
      typeOwnershipContext: { checker: fixtureProgram.getTypeChecker(), program: fixtureProgram }
    });
    const relative = (name) => path.relative(rootDir, paths[name]);
    const failuresFor = (name, suffix) => evidence.semanticCloneFailures?.some((entry) =>
      entry.startsWith(`${relative(name)}:`) && entry.endsWith(`:${suffix}`));
    const accessFor = (name) => evidence.accesses?.some((entry) =>
      entry[0] === relative(name) && entry[1] === "loader" &&
      entry[2] === "./reportExportCreatePrimitives");
    const loaderFixtureNames = [
      "reflect", "reflectAlias", "global", "globalAlias", "moduleAlias",
      "arrayDestructuredLoader", "moduleDestructuredLoader", "objectLoader",
      "arrayIndexLoader", "nestedObjectLoader", "computedObjectLoader",
      "createRequireDestructuredLoader", "objectAssignLoader", "reflectGetLoader"
    ];
    const diagnosticCount = ts.getPreEmitDiagnostics(fixtureProgram).length;
    return {
      diagnosticCount,
      evidence,
      fixtureCount: virtualSources.size,
      loaderFixtureCount: loaderFixtureNames.length + 1,
      valid: evidence.valid === false && diagnosticCount === 0 &&
        virtualSources.size === Object.keys(paths).length &&
        evidence.accesses?.filter((entry) => entry[0] === relative("loader") &&
          ["loader", "loader_factory"].includes(entry[1])).length >= 6 &&
        loaderFixtureNames.every(accessFor) &&
        !evidence.accesses?.some((entry) => entry[0] === relative("loaderStability")) &&
        ownedNames.every((name) => evidence.ownedDeclarations?.[name]?.some((entry) =>
          entry.startsWith(`${relative("owner")}:`))) &&
        evidence.alternateExportFailures?.filter((entry) =>
          entry.startsWith(`${relative("alias")}:`)).length === 4 &&
        failuresFor("bodyClone", "report_export_body_keys") &&
        failuresFor("bodyClone", "report_export_input_contract") &&
        failuresFor("assignedBodyClone", "report_export_body_keys") &&
        failuresFor("addedBodyClone", "report_export_body_keys") &&
        failuresFor("loopAddedBodyClone", "report_export_body_keys") &&
        failuresFor("objectFormatClone", "report_export_format_vocabulary") &&
        failuresFor("typeClone", "report_export_type_vocabulary") &&
        failuresFor("typeClone", "report_export_type_contract") &&
        failuresFor("formatClone", "report_export_format_vocabulary") &&
        failuresFor("formatClone", "report_export_format_contract") &&
        failuresFor("aliasedFormatTypeClone", "report_export_format_contract") &&
        failuresFor("intersectionInputClone", "report_export_input_contract") &&
        failuresFor("extendedInputClone", "report_export_input_contract") &&
        failuresFor("shadow", "report_export_format_vocabulary") &&
        failuresFor("shadow", "report_export_format_contract") &&
        failuresFor("helper", "report_export_period_helper") &&
        failuresFor("helperLiteral", "report_export_period_helper") &&
        failuresFor("parser", "report_export_request_parser") &&
        failuresFor("recursiveParser", "report_export_request_parser") &&
        failuresFor("nestedParser", "report_export_request_parser") &&
        failuresFor("destructuring", "report_export_request_parser") &&
        failuresFor("opaque", "report_export_request_parser") &&
        !evidence.semanticCloneFailures?.some((entry) =>
          entry.startsWith(`${relative("helperStability")}:`)) &&
        !evidence.semanticCloneFailures?.some((entry) => entry.startsWith(`${relative("stability")}:`))
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error), valid: false };
  }
}

function reportFreshnessEvidence(rootDir, report) {
  const generatedAtMs = Date.parse(report?.generatedAt ?? "");
  try {
    const newestSourceMtimeMs = Math.max(...[
      dataExportModuleFilePath,
      integrationTestFilePath,
      launchModelFilePath,
      moduleFilePath,
      snapshotModelFilePath,
      testFilePath,
      workerFilePath,
      writeModelFilePath
    ].map((filePath) => fs.statSync(path.resolve(rootDir, filePath)).mtimeMs));
    return {
      generatedAt: report?.generatedAt,
      generatedAtMs,
      newestSourceMtimeMs,
      valid: Number.isFinite(generatedAtMs) && generatedAtMs >= newestSourceMtimeMs
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error), valid: false };
  }
}

export function checkApiWorkerReportExportCreatePrimitivesBoundary(input) {
  const canonical = safeSourceEvidence(input);
  const ownership = ownershipEvidence(input);
  const wholeProgramNegativeFixture = wholeProgramNegativeFixtureEvidence(input);
  const directTests = testDigestEvidence({
    expectedDigests: expectedDirectTestDigests,
    expectedExpectCounts: expectedDirectExpectCounts,
    rootDir: input.rootDir,
    source: input.testSource,
    sourcePath: testFilePath,
    suiteTitle: "reportExportCreatePrimitives"
  });
  const integrationTests = testDigestEvidence({
    expectedDigests: expectedIntegrationTestDigests,
    rootDir: input.rootDir,
    source: input.integrationTestSource,
    sourcePath: integrationTestFilePath,
    suiteTitle: "Cloudflare API Worker"
  });
  const directExecution = executionEvidence(input.behaviorReport, testFilePath, Object.keys(expectedDirectTestDigests));
  const integrationExecution = executionEvidence(
    input.behaviorReport,
    integrationTestFilePath,
    Object.keys(expectedIntegrationTestDigests)
  );
  const reportFreshness = reportFreshnessEvidence(input.rootDir, input.behaviorReport);
  const fixtures = [
    fixture("missing_export", "module", input.moduleSource, "export async function reportExportCreateInputFromRequest", "async function reportExportCreateInputFromRequest", ["export_manifest_invalid"]),
    fixture("extra_export", "module", input.moduleSource, "function reportExportInvalidRequest", "export function reportExportInvalidRequest", ["export_manifest_invalid"]),
    fixture("export_private_helper", "module", input.moduleSource, "function reportExportPeriodTimestamp", "export function reportExportPeriodTimestamp", ["export_manifest_invalid"]),
    fixture("report_type_drift", "module", input.moduleSource, '  | "enterprise_evidence_bundle";', '  | "enterprise_evidence_bundle"\n  | "all_reports";', ["module_declaration_invalid:EnterpriseReportType"]),
    fixture("format_type_drift", "module", input.moduleSource, '"json" | "csv"', '"json" | "csv" | "xlsx"', ["module_declaration_invalid:EnterpriseReportFormat"]),
    fixture("input_type_drift", "module", input.moduleSource, "  reportType: EnterpriseReportType;\n};", "  reportType: EnterpriseReportType;\n  tenantId?: string;\n};", ["module_declaration_invalid:WorkerReportExportCreateInput"]),
    fixture("body_key_added", "module", input.moduleSource, '  "reportType"\n]);', '  "reportType",\n  "tenantId"\n]);', ["module_declaration_invalid:reportExportCreateBodyKeys"]),
    fixture("body_key_removed", "module", input.moduleSource, '  "periodEnd",\n', "", ["module_declaration_invalid:reportExportCreateBodyKeys"]),
    fixture("report_vocabulary_drift", "module", input.moduleSource, '  "enterprise_evidence_bundle"\n]);', '  "enterprise_evidence_bundle",\n  "all_reports"\n]);', ["module_declaration_invalid:enterpriseReportTypes"]),
    fixture("format_vocabulary_drift", "module", input.moduleSource, '["json", "csv"]', '["json", "csv", "xlsx"]', ["module_declaration_invalid:enterpriseReportFormats"]),
    fixture("error_status_drift", "module", input.moduleSource, 'new WorkerAuthorizationError(400, "invalid_request_body")', 'new WorkerAuthorizationError(403, "invalid_request_body")', ["module_declaration_invalid:reportExportInvalidRequest"]),
    fixture("error_code_drift", "module", input.moduleSource, 'new WorkerAuthorizationError(400, "invalid_request_body")', 'new WorkerAuthorizationError(400, "invalid_report_export")', ["module_declaration_invalid:reportExportInvalidRequest"]),
    fixture("period_type_guard_removed", "module", input.moduleSource, '  if (typeof value !== "string") {', "  if (false) {", ["module_declaration_invalid:reportExportPeriodTimestamp"]),
    fixture("period_trim_removed", "module", input.moduleSource, "isoTimestamp(value.trim())", "isoTimestamp(value)", ["module_declaration_invalid:reportExportPeriodTimestamp"]),
    fixture("future_window_drift", "module", input.moduleSource, "nowMs + 5 * 60 * 1000", "nowMs + 10 * 60 * 1000", ["module_declaration_invalid:reportExportPeriodTimestamp"]),
    fixture("invalid_clock_guard_removed", "module", input.moduleSource, '  if (!Number.isFinite(nowMs)) {\n    throw reportExportInvalidRequest();\n  }\n\n', "", ["module_declaration_invalid:reportExportCreateInputFromRequest"]),
    fixture("declared_limit_drift", "module", input.moduleSource, "Number(contentLength) > 2048", "Number(contentLength) > 4096", ["module_declaration_invalid:reportExportCreateInputFromRequest"]),
    fixture("actual_limit_drift", "module", input.moduleSource, "rawBody.length > 2048", "rawBody.length > 4096", ["module_declaration_invalid:reportExportCreateInputFromRequest"]),
    fixture("content_type_drift", "module", input.moduleSource, '!contentType.includes("application/json")', '!contentType.includes("text/plain")', ["module_declaration_invalid:reportExportCreateInputFromRequest"]),
    fixture("empty_body_fallback_drift", "module", input.moduleSource, "rawBody.trim() ? JSON.parse(rawBody) as unknown : {}", "rawBody.trim() ? JSON.parse(rawBody) as unknown : { format: \"json\", reportType: \"usage_summary\" }", ["module_declaration_invalid:reportExportCreateInputFromRequest"]),
    fixture("root_validation_removed", "module", input.moduleSource, "    !isRecord(parsed) ||\n", "", ["module_declaration_invalid:reportExportCreateInputFromRequest"]),
    fixture("key_validation_removed", "module", input.moduleSource, "    Object.keys(parsed).some((key) => !reportExportCreateBodyKeys.has(key))", "    false", ["module_declaration_invalid:reportExportCreateInputFromRequest"]),
    fixture("secret_validation_removed", "module", input.moduleSource, "  assertNoOutboxSecretFields(parsed, reportExportInvalidRequest);\n", "", ["module_declaration_invalid:reportExportCreateInputFromRequest"]),
    fixture("report_type_validation_removed", "module", input.moduleSource, "  if (!enterpriseReportTypes.has(parsed.reportType as EnterpriseReportType)) {", "  if (false) {", ["module_declaration_invalid:reportExportCreateInputFromRequest"]),
    fixture("format_validation_removed", "module", input.moduleSource, "  if (!enterpriseReportFormats.has(parsed.format as EnterpriseReportFormat)) {", "  if (false) {", ["module_declaration_invalid:reportExportCreateInputFromRequest"]),
    fixture("pair_guard_removed", "module", input.moduleSource, "  if (Boolean(periodStart) !== Boolean(periodEnd)) {", "  if (false) {", ["module_declaration_invalid:reportExportCreateInputFromRequest"]),
    fixture("order_guard_removed", "module", input.moduleSource, "    (timestampMs(periodStart) ?? Number.POSITIVE_INFINITY) >", "    false && (timestampMs(periodStart) ?? Number.POSITIVE_INFINITY) >", ["module_declaration_invalid:reportExportCreateInputFromRequest"]),
    fixture("route_wiring_drift", "worker", input.workerSource, "    inputFromRequest: reportExportCreateInputFromRequest,", "    inputFromRequest: async () => ({ format: \"json\", reportType: \"usage_summary\" }),", ["route_call_manifest_invalid"]),
    fixture("duplicate_shell_parser", "worker", input.workerSource, "function assignmentCreationPayloadError", "async function reportExportCreateInputFromRequest(_request: Request, _now: Date) { return {}; }\n\nfunction assignmentCreationPayloadError", ["duplicate_shell_owner"]),
    fixture("duplicate_shell_type", "worker", input.workerSource, "type PolicyAction =", 'type EnterpriseReportFormat = "json" | "csv";\n\ntype PolicyAction =', ["duplicate_shell_owner"]),
    fixture("dynamic_import", "worker", input.workerSource, "export default workerEntrypoint;", `void import("${moduleSpecifier}");\nexport default workerEntrypoint;`, ["shell_module_access_invalid"]),
    fixture("require_loader", "worker", input.workerSource, "export default workerEntrypoint;", `require("${moduleSpecifier}");\nexport default workerEntrypoint;`, ["shell_module_access_invalid"]),
    fixture("module_require_loader", "worker", input.workerSource, "export default workerEntrypoint;", `module.require("${moduleSpecifier}");\nexport default workerEntrypoint;`, ["shell_module_access_invalid"]),
    fixture("split_require_alias", "worker", input.workerSource, "export default workerEntrypoint;", `const hiddenReportPrefix = "./api-worker/reportExportCreate";\nconst hiddenReportLoad = require;\nhiddenReportLoad(hiddenReportPrefix + "Primitives");\nexport default workerEntrypoint;`, ["shell_module_access_invalid"]),
    fixture("arrow_require_wrapper", "worker", input.workerSource, "export default workerEntrypoint;", `const hiddenReportLoad = (value: string) => require(value);\nhiddenReportLoad("${moduleSpecifier}");\nexport default workerEntrypoint;`, ["shell_module_access_invalid"]),
    fixture("object_method_require_wrapper", "worker", input.workerSource, "export default workerEntrypoint;", `const hiddenReportLoader = { load(value: string) { return require(value); } };\nhiddenReportLoader.load("${moduleSpecifier}");\nexport default workerEntrypoint;`, ["shell_module_access_invalid"]),
    fixture("assigned_require_wrapper", "worker", input.workerSource, "export default workerEntrypoint;", `let hiddenReportLoad: (value: string) => unknown;\nhiddenReportLoad = (value: string) => require(value);\nhiddenReportLoad("${moduleSpecifier}");\nexport default workerEntrypoint;`, ["shell_module_access_invalid"]),
    fixture("computed_require_bind", "worker", input.workerSource, "export default workerEntrypoint;", `const hiddenReportLoad = require["bind"](null);\nhiddenReportLoad("${moduleSpecifier}");\nexport default workerEntrypoint;`, ["shell_module_access_invalid"]),
    fixture("namespace_create_require_loader", "worker", input.workerSource, "export default workerEntrypoint;", `import * as hiddenNodeModule from "node:module";\nconst hiddenReportRequire = hiddenNodeModule.createRequire(import.meta.url);\nhiddenReportRequire("${moduleSpecifier}");\nexport default workerEntrypoint;`, ["shell_module_access_invalid"]),
    fixture("default_create_require_loader", "worker", input.workerSource, "export default workerEntrypoint;", `import hiddenNodeModule from "node:module";\nconst hiddenReportRequire = hiddenNodeModule.createRequire(import.meta.url);\nhiddenReportRequire("${moduleSpecifier}");\nexport default workerEntrypoint;`, ["shell_module_access_invalid"]),
    fixture("import_equals_module_loader", "worker", input.workerSource, "export default workerEntrypoint;", `import hiddenNodeModule = require("node:module");\nconst hiddenReportRequire = hiddenNodeModule.createRequire(import.meta.url);\nhiddenReportRequire("${moduleSpecifier}");\nexport default workerEntrypoint;`, ["shell_module_access_invalid"]),
    fixture("reflect_require_loader", "worker", input.workerSource, "export default workerEntrypoint;", `Reflect.apply(require, undefined, ["${moduleSpecifier}"]);\nexport default workerEntrypoint;`, ["shell_module_access_invalid"]),
    fixture("global_require_loader", "worker", input.workerSource, "export default workerEntrypoint;", `(globalThis as typeof globalThis & { require(id: string): unknown }).require("${moduleSpecifier}");\nexport default workerEntrypoint;`, ["shell_module_access_invalid"]),
    fixture("global_alias_require_loader", "worker", input.workerSource, "export default workerEntrypoint;", `const runtimeGlobal = globalThis as typeof globalThis & { require(id: string): unknown };\nruntimeGlobal.require("${moduleSpecifier}");\nexport default workerEntrypoint;`, ["shell_module_access_invalid"]),
    fixture("imported_binding_write", "worker", input.workerSource, "export default workerEntrypoint;", "reportExportCreateInputFromRequest = async () => ({ format: \"json\", reportType: \"usage_summary\" });\nexport default workerEntrypoint;", ["binding_write_invalid"]),
    fixture("write_model_import_removed", "writeModel", input.writeModelSource, 'import type {\n  EnterpriseReportFormat,\n  EnterpriseReportType,\n  WorkerReportExportCreateInput\n} from "./reportExportCreatePrimitives";\n', "", ["write_model_module_access_invalid", "write_model_type_bridge_invalid"]),
    fixture("write_model_export_removed", "writeModel", input.writeModelSource, 'export type {\n  EnterpriseReportFormat,\n  EnterpriseReportType,\n  WorkerReportExportCreateInput\n} from "./reportExportCreatePrimitives";\n', "", ["write_model_module_access_invalid", "write_model_type_bridge_invalid"]),
    fixture("write_model_local_type_duplicate", "writeModel", input.writeModelSource, "export type ReportExportStatus", 'export type EnterpriseReportType = "usage_summary";\nexport type ReportExportStatus', ["duplicate_write_model_type_owner"]),
    fixture("launch_model_import_removed", "launchModel", input.launchModelSource, 'import type {\n  EnterpriseReportFormat,\n  EnterpriseReportType,\n  WorkerReportExportCreateInput\n} from "./reportExportCreatePrimitives";\n', "", ["launch_model_module_access_invalid", "launch_model_type_bridge_invalid"]),
    fixture("launch_model_local_type_duplicate", "launchModel", input.launchModelSource, "type LaunchWorkOrderCategory =", 'type EnterpriseReportType = "usage_summary";\ntype LaunchWorkOrderCategory =', ["duplicate_launch_model_type_owner"])
  ];
  const fixtureFailures = fixtures.flatMap((item) => {
    if (!item.changed) return [`${item.label}:not_changed`];
    const evidence = safeSourceEvidence({
      ...input,
      launchModelSource: item.target === "launchModel" ? item.mutated : input.launchModelSource,
      moduleSource: item.target === "module" ? item.mutated : input.moduleSource,
      workerSource: item.target === "worker" ? item.mutated : input.workerSource,
      writeModelSource: item.target === "writeModel" ? item.mutated : input.writeModelSource
    });
    const observed = new Set(evidence.failureCodes);
    return [
      ...(evidence.failureCodes.includes("source_syntax_invalid") ? [`${item.label}:syntax_invalid`] : []),
      ...item.expectedFailureCodes.filter((code) => !observed.has(code)).map((code) => `${item.label}:missing:${code}`)
    ];
  });
  const invalidComment = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace('describe("reportExportCreatePrimitives"', 'describe("comment-only report export evidence"'), sourcePath: testFilePath, suiteTitle: "reportExportCreatePrimitives" });
  const invalidVitest = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace('import { describe, expect, it, vi } from "vitest";', 'import { describe, expect, it as realIt, vi } from "vitest";\nconst it = (...args) => realIt(...args);'), sourcePath: testFilePath, suiteTitle: "reportExportCreatePrimitives" });
  const invalidReplacement = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: `${input.testSource}\nvi["mock"]("./reportExportCreatePrimitives", () => ({}));\n`, sourcePath: testFilePath, suiteTitle: "reportExportCreatePrimitives" });
  const firstTitle = "accepts every report type and format without a period";
  const invalidSkipped = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace(`it("${firstTitle}"`, `it.skip("${firstTitle}"`), sourcePath: testFilePath, suiteTitle: "reportExportCreatePrimitives" });
  const invalidConditionalSuite = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace('describe("reportExportCreatePrimitives", () => {', 'if (false) {\ndescribe("reportExportCreatePrimitives", () => {').replace(/\n\}\);\s*$/, "\n});\n}"), sourcePath: testFilePath, suiteTitle: "reportExportCreatePrimitives" });
  const assertion = 'expect(text).toHaveBeenCalledOnce();';
  const invalidConditionalAssertion = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace(assertion, `if (false) { ${assertion} }`), sourcePath: testFilePath, suiteTitle: "reportExportCreatePrimitives" });
  const invalidLoopAssertion = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace(assertion, `for (; false;) { ${assertion} }`), sourcePath: testFilePath, suiteTitle: "reportExportCreatePrimitives" });
  const invalidSpreadLoopAssertion = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace(assertion, `for (const _ of [...[]]) { ${assertion} }`), sourcePath: testFilePath, suiteTitle: "reportExportCreatePrimitives" });
  const invalidUnreachableAssertion = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace(assertion, `return;\n    ${assertion}`), sourcePath: testFilePath, suiteTitle: "reportExportCreatePrimitives" });
  function recalibratedTestEvidence(source) {
    const probe = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source, sourcePath: testFilePath, suiteTitle: "reportExportCreatePrimitives" });
    return testDigestEvidence({ expectedDigests: probe.actualDigests, expectedExpectCounts: probe.expectCounts, rootDir: input.rootDir, source, sourcePath: testFilePath, suiteTitle: "reportExportCreatePrimitives" });
  }
  const invalidNestedCallableAssertion = recalibratedTestEvidence(input.testSource.replace(assertion, `function neverCalled() { ${assertion} }\n    void neverCalled;`));
  const invalidEmptyCallbackAssertion = recalibratedTestEvidence(input.testSource.replace(assertion, `([] as unknown[]).forEach(() => { ${assertion} });`));
  const invalidEarlyExitAssertion = recalibratedTestEvidence(input.testSource.replace(assertion, `if (true) return;\n    ${assertion}`));
  const invalidDynamicExitAssertion = recalibratedTestEvidence(input.testSource.replace(assertion, `if (Date.now() > 0) return;\n    ${assertion}`));
  const invalidTryExitAssertion = recalibratedTestEvidence(input.testSource.replace(assertion, `try { return; } finally {}\n    ${assertion}`));
  const invalidDoExitAssertion = recalibratedTestEvidence(input.testSource.replace(assertion, `do { return; } while (false);\n    ${assertion}`));
  const invalidShortCircuitAssertion = recalibratedTestEvidence(input.testSource.replace(assertion, `false && expect(text).toHaveBeenCalledOnce();`));
  const invalidTimeoutAssertion = recalibratedTestEvidence(input.testSource.replace(assertion, `setTimeout(() => { ${assertion} }, 0);`));
  const invalidPromiseCallbackAssertion = recalibratedTestEvidence(input.testSource.replace(assertion, `Promise.resolve().then(() => { ${assertion} });`));
  const invalidMethodAssertion = recalibratedTestEvidence(input.testSource.replace(assertion, `({ run() { ${assertion} } });`));
  const invalidGetterAssertion = recalibratedTestEvidence(input.testSource.replace(assertion, `({ get value() { ${assertion} return true; } });`));
  const invalidSetterAssertion = recalibratedTestEvidence(input.testSource.replace(assertion, `({ set value(_value: boolean) { ${assertion} } });`));
  const invalidNestedBlockReturnAssertion = recalibratedTestEvidence(input.testSource.replace(assertion, `{ return; ${assertion} }`));
  const invalidLabeledBreakAssertion = recalibratedTestEvidence(input.testSource.replace(assertion, `skipAssertion: { break skipAssertion; ${assertion} }`));
  const invalidLoopBreakAssertion = recalibratedTestEvidence(input.testSource.replace(assertion, `for (const _item of [1]) { break; ${assertion} }`));
  const invalidLoopContinueAssertion = recalibratedTestEvidence(input.testSource.replace(assertion, `for (const _item of [1]) { continue; ${assertion} }`));
  const invalidDynamicContinueAssertion = recalibratedTestEvidence(input.testSource.replace(assertion, `for (const _item of [1]) { if (Date.now() > 0) continue; ${assertion} }`));
  const invalidBoundReplacement = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: `${input.testSource}\nvi.doMock.bind(vi)("./reportExportCreatePrimitives", () => ({}));\n`, sourcePath: testFilePath, suiteTitle: "reportExportCreatePrimitives" });
  const invalidSpreadReplacement = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: `${input.testSource}\n({ ...vi }).doMock("./reportExportCreatePrimitives", () => ({}));\n`, sourcePath: testFilePath, suiteTitle: "reportExportCreatePrimitives" });
  const invalidReflectReplacement = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: `${input.testSource}\nReflect.apply(vi.doMock, vi, ["./reportExportCreatePrimitives", () => ({})]);\n`, sourcePath: testFilePath, suiteTitle: "reportExportCreatePrimitives" });
  const invalidObjectReplacement = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: `${input.testSource}\nconst replacementBox = { method: vi.doMock }; replacementBox.method("./reportExportCreatePrimitives", () => ({}));\n`, sourcePath: testFilePath, suiteTitle: "reportExportCreatePrimitives" });
  const invalidArrayReplacement = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: `${input.testSource}\n[vi.doMock][0]("./reportExportCreatePrimitives", () => ({}));\n`, sourcePath: testFilePath, suiteTitle: "reportExportCreatePrimitives" });
  const invalidDestructuredReplacement = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: `${input.testSource}\nconst [hiddenReplacement] = [vi.doMock]; hiddenReplacement("./reportExportCreatePrimitives", () => ({}));\n`, sourcePath: testFilePath, suiteTitle: "reportExportCreatePrimitives" });
  const invalidComputedReplacement = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: `${input.testSource}\nconst replacementKey = "method"; const replacementBox = { [replacementKey]: vi.doMock }; replacementBox[replacementKey]("./reportExportCreatePrimitives", () => ({}));\n`, sourcePath: testFilePath, suiteTitle: "reportExportCreatePrimitives" });
  const invalidNestedObjectReplacement = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: `${input.testSource}\nconst replacementBox = { inner: { method: vi.doMock } }; replacementBox.inner.method("./reportExportCreatePrimitives", () => ({}));\n`, sourcePath: testFilePath, suiteTitle: "reportExportCreatePrimitives" });
  const invalidFunctionReplacement = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: `${input.testSource}\nfunction hiddenReplacement() { return vi.doMock; } hiddenReplacement()("./reportExportCreatePrimitives", () => ({}));\n`, sourcePath: testFilePath, suiteTitle: "reportExportCreatePrimitives" });
  const invalidArrowReplacement = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: `${input.testSource}\nconst hiddenReplacement = () => vi.doMock; hiddenReplacement()("./reportExportCreatePrimitives", () => ({}));\n`, sourcePath: testFilePath, suiteTitle: "reportExportCreatePrimitives" });
  const invalidObjectAssignReplacement = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: `${input.testSource}\nObject.assign({}, { method: vi.doMock }).method("./reportExportCreatePrimitives", () => ({}));\n`, sourcePath: testFilePath, suiteTitle: "reportExportCreatePrimitives" });
  const invalidReflectGetReplacement = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: `${input.testSource}\n(Reflect.get({ method: vi.doMock }, "method") as typeof vi.doMock)("./reportExportCreatePrimitives", () => ({}));\n`, sourcePath: testFilePath, suiteTitle: "reportExportCreatePrimitives" });
  const invalidIntegration = testDigestEvidence({ expectedDigests: expectedIntegrationTestDigests, rootDir: input.rootDir, source: mutateTest(input.integrationTestSource, input.rootDir, integrationTestFilePath, "rejects invalid Worker report export bodies before opening PostgreSQL", "expect(createPostgresClient).not.toHaveBeenCalled();", "expect(createPostgresClient).toHaveBeenCalled();"), sourcePath: integrationTestFilePath, suiteTitle: "Cloudflare API Worker" });
  const staleReportFreshness = reportFreshnessEvidence(input.rootDir, { ...input.behaviorReport, generatedAt: "1970-01-01T00:00:00.000Z" });
  const missingPlacement = (evidence, prefix) => !evidence.placementFailures.some((failure) =>
    failure.startsWith(prefix));
  const replacementAccepted = (evidence, method) =>
    evidence.valid || !evidence.replacements.includes(method);
  const compositeFixtureChecks = [
    { accepted: invalidComment.valid, label: "comment_only" },
    { accepted: invalidVitest.valid || invalidVitest.mismatches.length === 0, label: "fake_vitest" },
    { accepted: replacementAccepted(invalidReplacement, "mock"), label: "module_replacement" },
    { accepted: invalidSkipped.valid, label: "skipped_test" },
    { accepted: invalidConditionalSuite.valid || missingPlacement(invalidConditionalSuite, "suite_not_top_level:"), label: "conditional_suite" },
    { accepted: invalidConditionalAssertion.valid || missingPlacement(invalidConditionalAssertion, "conditional_expect:"), label: "conditional_assertion" },
    { accepted: invalidLoopAssertion.valid || missingPlacement(invalidLoopAssertion, "conditional_expect:"), label: "conditional_loop_assertion" },
    { accepted: invalidSpreadLoopAssertion.valid || missingPlacement(invalidSpreadLoopAssertion, "conditional_expect:"), label: "empty_spread_loop_assertion" },
    { accepted: invalidUnreachableAssertion.valid || missingPlacement(invalidUnreachableAssertion, "unreachable_expect:"), label: "unreachable_assertion" },
    { accepted: invalidNestedCallableAssertion.valid || missingPlacement(invalidNestedCallableAssertion, "nested_callable_expect:"), label: "nested_callable_assertion_with_recalibrated_digest" },
    { accepted: invalidEmptyCallbackAssertion.valid || missingPlacement(invalidEmptyCallbackAssertion, "empty_callback_expect:"), label: "empty_callback_assertion_with_recalibrated_digest" },
    { accepted: invalidEarlyExitAssertion.valid || missingPlacement(invalidEarlyExitAssertion, "unreachable_expect:"), label: "early_exit_assertion_with_recalibrated_digest" },
    { accepted: invalidIntegration.valid, label: "integration_pre_db_drift" },
    { accepted: staleReportFreshness.valid, label: "stale_execution_report" },
    { accepted: !wholeProgramNegativeFixture.valid, label: "whole_program_loader_owner_clone_parser_and_stability" },
    { accepted: replacementAccepted(invalidBoundReplacement, "doMock"), label: "bound_module_replacement" },
    { accepted: replacementAccepted(invalidSpreadReplacement, "doMock"), label: "spread_module_replacement" },
    { accepted: replacementAccepted(invalidReflectReplacement, "doMock"), label: "reflect_module_replacement" },
    { accepted: replacementAccepted(invalidObjectReplacement, "doMock"), label: "object_module_replacement" },
    { accepted: replacementAccepted(invalidArrayReplacement, "doMock"), label: "array_module_replacement" },
    { accepted: replacementAccepted(invalidDestructuredReplacement, "doMock"), label: "destructured_module_replacement" },
    { accepted: replacementAccepted(invalidComputedReplacement, "doMock"), label: "computed_module_replacement" },
    { accepted: replacementAccepted(invalidNestedObjectReplacement, "doMock"), label: "nested_object_module_replacement" },
    { accepted: replacementAccepted(invalidFunctionReplacement, "doMock"), label: "function_module_replacement" },
    { accepted: replacementAccepted(invalidArrowReplacement, "doMock"), label: "arrow_module_replacement" },
    { accepted: replacementAccepted(invalidObjectAssignReplacement, "doMock"), label: "object_assign_module_replacement" },
    { accepted: replacementAccepted(invalidReflectGetReplacement, "doMock"), label: "reflect_get_module_replacement" },
    { accepted: invalidDynamicExitAssertion.valid || missingPlacement(invalidDynamicExitAssertion, "unreachable_expect:"), label: "dynamic_exit_assertion_with_recalibrated_digest" },
    { accepted: invalidTryExitAssertion.valid || missingPlacement(invalidTryExitAssertion, "unreachable_expect:"), label: "try_exit_assertion_with_recalibrated_digest" },
    { accepted: invalidDoExitAssertion.valid || missingPlacement(invalidDoExitAssertion, "unreachable_expect:"), label: "do_exit_assertion_with_recalibrated_digest" },
    { accepted: invalidShortCircuitAssertion.valid || missingPlacement(invalidShortCircuitAssertion, "conditional_expect:"), label: "short_circuit_assertion_with_recalibrated_digest" },
    { accepted: invalidTimeoutAssertion.valid || missingPlacement(invalidTimeoutAssertion, "nested_callable_expect:"), label: "timeout_assertion_with_recalibrated_digest" },
    { accepted: invalidPromiseCallbackAssertion.valid || missingPlacement(invalidPromiseCallbackAssertion, "nested_callable_expect:"), label: "promise_callback_assertion_with_recalibrated_digest" },
    { accepted: invalidMethodAssertion.valid || missingPlacement(invalidMethodAssertion, "nested_callable_expect:"), label: "method_assertion_with_recalibrated_digest" },
    { accepted: invalidGetterAssertion.valid || missingPlacement(invalidGetterAssertion, "nested_callable_expect:"), label: "getter_assertion_with_recalibrated_digest" },
    { accepted: invalidSetterAssertion.valid || missingPlacement(invalidSetterAssertion, "nested_callable_expect:"), label: "setter_assertion_with_recalibrated_digest" },
    { accepted: invalidNestedBlockReturnAssertion.valid || missingPlacement(invalidNestedBlockReturnAssertion, "unreachable_expect:"), label: "nested_block_return_assertion_with_recalibrated_digest" },
    { accepted: invalidLabeledBreakAssertion.valid || missingPlacement(invalidLabeledBreakAssertion, "unreachable_expect:"), label: "labeled_break_assertion_with_recalibrated_digest" },
    { accepted: invalidLoopBreakAssertion.valid || missingPlacement(invalidLoopBreakAssertion, "unreachable_expect:"), label: "loop_break_assertion_with_recalibrated_digest" },
    { accepted: invalidLoopContinueAssertion.valid || missingPlacement(invalidLoopContinueAssertion, "unreachable_expect:"), label: "loop_continue_assertion_with_recalibrated_digest" },
    { accepted: invalidDynamicContinueAssertion.valid || missingPlacement(invalidDynamicContinueAssertion, "unreachable_expect:"), label: "dynamic_continue_assertion_with_recalibrated_digest" }
  ];
  const recalibratedReachabilityFixtureLabels = compositeFixtureChecks
    .map((item) => item.label)
    .filter((label) => label.endsWith("_with_recalibrated_digest"));
  const failures = [];
  if (!canonical.valid) failures.push("canonical_source_invalid");
  if (!ownership.valid) failures.push("resolved_symbol_ownership_invalid");
  if (!wholeProgramNegativeFixture.valid) failures.push("whole_program_negative_fixture_invalid");
  if (!directTests.valid || directTests.fileSemanticDigest !== expectedTestSemanticDigest) failures.push("direct_test_evidence_invalid");
  if (!integrationTests.valid) failures.push("integration_test_evidence_invalid");
  if (!directExecution.valid) failures.push("direct_test_execution_invalid");
  if (!integrationExecution.valid) failures.push("integration_test_execution_invalid");
  if (!reportFreshness.valid) failures.push("test_execution_report_stale");
  if (fixtureFailures.length) failures.push("negative_fixture_invalid");
  if (compositeFixtureChecks.length !== 41 ||
      recalibratedReachabilityFixtureLabels.length !== 17) failures.push("fixture_catalog_invalid");
  failures.push(...compositeFixtureChecks.filter((item) => item.accepted)
    .map((item) => `${item.label}_fixture_accepted`));
  if (failures.length) {
    return {
      details: {
        canonical,
        compositeFixtureFailures: compositeFixtureChecks.filter((item) => item.accepted)
          .map((item) => item.label),
        directExecution,
        directTests,
        failures,
        fixtureFailures,
        integrationExecution,
        integrationTests,
        ownership,
        reachabilityFixtures: {
          earlyExit: invalidEarlyExitAssertion,
          emptyCallback: invalidEmptyCallbackAssertion,
          nestedCallable: invalidNestedCallableAssertion
        },
        reportFreshness,
        staleReportFreshness,
        wholeProgramNegativeFixture
      },
      name: gateName,
      required: true,
      status: "failed"
    };
  }
  return {
    details: {
      analysisStabilityFixturesValidated: 3,
      compositeNegativeFixturesValidated: compositeFixtureChecks.length,
      directTestsValidated: directExecution.executedTestCount,
      integrationTestsValidated: integrationExecution.executedTestCount,
      module: moduleFilePath,
      moduleSemanticDigest: canonical.moduleSemanticDigest,
      negativeFixtureLabels: [
        ...fixtures.map((item) => item.label).sort(),
        ...compositeFixtureChecks.map((item) => item.label).sort()
      ].sort(),
      negativeFixturesValidated: fixtures.length + compositeFixtureChecks.length,
      reachabilityNegativeFixturesValidated: recalibratedReachabilityFixtureLabels.length,
      sourceNegativeFixturesValidated: fixtures.length,
      testSemanticDigest: directTests.fileSemanticDigest,
      tests: testFilePath,
      wholeProgramLoaderFixturesValidated: wholeProgramNegativeFixture.loaderFixtureCount,
      wholeProgramReferenceCounts: ownership.counts,
      wholeProgramVirtualFixturesValidated: wholeProgramNegativeFixture.fixtureCount
    },
    name: gateName,
    required: true,
    status: "passed"
  };
}
