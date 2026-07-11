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

const gateName = "cloudflare-api-worker-data-export-create-primitives-boundary";
const moduleFilePath = "cloudflare/api-worker/dataExportCreatePrimitives.ts";
const testFilePath = "cloudflare/api-worker/dataExportCreatePrimitives.test.ts";
const workerFilePath = "cloudflare/api-worker.ts";
const writeModelFilePath = "cloudflare/api-worker/dataGovernanceWriteModel.ts";
const launchReadinessModelFilePath = "cloudflare/api-worker/launchReadinessWriteModel.ts";
const snapshotModelFilePath = "cloudflare/api-worker/snapshotReadModel.ts";
const integrationTestFilePath = "cloudflare/api-worker.test.ts";
const moduleSpecifier = "./api-worker/dataExportCreatePrimitives";
const writeModelModuleSpecifier = "./dataExportCreatePrimitives";
const valueExports = ["dataExportCreateInputFromRequest"];
const typeExports = ["DataExportFormat", "DataExportScope", "WorkerDataExportCreateInput"].sort();
const ownedNames = [
  ...typeExports,
  ...valueExports,
  "dataExportCreateBodyKeys",
  "dataExportCreateInvalidRequest",
  "dataExportFormats",
  "dataExportScopes"
].sort();
const allowedFormatVocabularyOwners = new Set([
  `${moduleFilePath}:dataExportFormats`,
  `${snapshotModelFilePath}:dataExportFormats`,
  `${snapshotModelFilePath}:enterpriseReportFormats`,
  `${workerFilePath}:enterpriseReportFormats`
]);
const allowedFormatTypeOwners = new Set([
  `${launchReadinessModelFilePath}:EnterpriseReportFormat`,
  `${moduleFilePath}:DataExportFormat`,
  `${workerFilePath}:EnterpriseReportFormat`,
  `${writeModelFilePath}:EnterpriseReportFormat`
]);
const expectedOwnedDeclarationManifest = {
  DataExportFormat: [`${moduleFilePath}:TypeAliasDeclaration`],
  DataExportScope: [`${moduleFilePath}:TypeAliasDeclaration`],
  WorkerDataExportCreateInput: [`${moduleFilePath}:TypeAliasDeclaration`],
  dataExportCreateBodyKeys: [`${moduleFilePath}:VariableDeclaration`],
  dataExportCreateInputFromRequest: [`${moduleFilePath}:FunctionDeclaration`],
  dataExportCreateInvalidRequest: [`${moduleFilePath}:FunctionDeclaration`],
  dataExportFormats: [
    `${moduleFilePath}:VariableDeclaration`,
    `${snapshotModelFilePath}:VariableDeclaration`
  ].sort(),
  dataExportScopes: [
    `${moduleFilePath}:VariableDeclaration`,
    `${snapshotModelFilePath}:VariableDeclaration`
  ].sort()
};
const expectedImports = [
  ["./aiOutboxEventPrimitives", "assertNoOutboxSecretFields", false],
  ["./requestPrimitives", "isRecord", false],
  ["./studentIdentityPrimitives", "workerStudentIdentifier", false],
  ["./workerErrors", "WorkerAuthorizationError", false]
].sort(compareJson);
const expectedDeclarationDigests = {
  DataExportFormat: "51838d9fd123b7ae75b228573b247f4d5c242178b0e732bf8c807b9f5827e7f9",
  DataExportScope: "c52994c6082d3f74722506700b9876691335a751a28d14c139ec6f605c369be8",
  WorkerDataExportCreateInput: "47f83721e01b424fff9ce0b6496fa0c99d390bb4cbbdb1e2aab64e90f742441e",
  dataExportCreateBodyKeys: "34718466272c0f3b8ee5073ca481c3ef4692d7a9c083e309450242398832f5ab",
  dataExportCreateInputFromRequest: "9fb347f2209f0d7ef5f386e5a7b1e7a739dc50fb714821ce86622c8a012fb381",
  dataExportCreateInvalidRequest: "16e13962d12d22d874650154a9fe2dcc8147bc0fa5ead77d4f832a0865da7bb0",
  dataExportFormats: "60bdc6f7f27b904c46f08aec53235e2c80aff4834d26f6776894537964705bc9",
  dataExportScopes: "1ef980dad6627a35aa55e190745d8bced388bfdc828aa8b5809099091e3ae172"
};
const expectedModuleSemanticDigest = "07d29ef430ff1e8203de0233296aa0d2872c0ed94f864b766d558fed47ef1e53";
const expectedRouteCallDigest = "c8c31f8cb429a5ebcb33543042087fbc1573375e138dea988c58efe88f0a9705";
const expectedWriteModelBridgeDigests = {
  export: "92bf70bccd7a25a39c20d9ca0e710aaeb8d5cb37b93c198f1d024dc39a3ff520",
  import: "7aaed8abfdb30b746b95a801a6a60e69b89b56565df5e6942838423a0fbaba4a"
};
const expectedResolvedCounts = {
  DataExportFormat: 8,
  DataExportScope: 8,
  WorkerDataExportCreateInput: 9,
  dataExportCreateInputFromRequest: 3
};
const expectedDirectTestDigests = {
  "accepts every scope and format with exact optional semantics": "58e3d6dddee25263ff3c5154e3c04cb3ceceb92d3baa2f8971e869dbda5fec71",
  "enforces declared and actual 2048 character ceilings with exact error identity": "47a68ecd771815b000e5cf91cac66ae3729fad2b31a252600af7a8bc986edc0e",
  "enforces students-only and mutually exclusive scope filters": "7876debce1f4e24ddd372eaf5ca5d8dfe0008c3a350a95c7ac997219e45a74ae",
  "parses trimmed student and organization filters without mutation": "00cdd548e1b65a3832ad3edbda1535880503b03884d7fc296d775595cd8ed2a0",
  "rejects invalid content types, malformed JSON, and non-object or empty roots": "37d0d21fab53b8502a0a566bcfb719e740e49a6ba967284245d691b34fb38a35",
  "rejects invalid scopes, formats, and identifiers": "b0e73c332b780705a14e50e0d97e5d880ca00653ddf88032ab511e2b04c9ff8d",
  "rejects unknown, secret-shaped, and identity-shaped fields": "05b98da72b34ed2db18145f5c7006ad0128a55d2da142c00fe16be55c294d1b3"
};
const expectedDirectExpectCounts = {
  "accepts every scope and format with exact optional semantics": 3,
  "enforces declared and actual 2048 character ceilings with exact error identity": 4,
  "enforces students-only and mutually exclusive scope filters": 2,
  "parses trimmed student and organization filters without mutation": 5,
  "rejects invalid content types, malformed JSON, and non-object or empty roots": 1,
  "rejects invalid scopes, formats, and identifiers": 1,
  "rejects unknown, secret-shaped, and identity-shaped fields": 1
};
const expectedTestSemanticDigest = "a74479bfd67711d6e222f5d3baad217c658107bd0221af488ee68f19ba1a401b";
const expectedIntegrationTestDigests = {
  "creates Worker data exports through Hyperdrive with live counts and sealed audit": "286a8c6b74cd04e1659f93e07ab2cb6cd693bc90f7c3fad7205340779ee5ba2f",
  "keeps Worker data export creation disabled by default in production config": "256fd3475c1bbec8f67f5cd3465c29829252f50e6d836fa817b0adf2bfb38727",
  "rate-limits Worker data export creation before scope, export, or audit writes": "37fa9b8abb1fa500aab284c8df400563123f85b363c976c2db69ee44ea077f2a",
  "rejects invalid Worker data export creation bodies before opening PostgreSQL": "a481b74efa742b6466730dad5b536d8b0481318401d1eeec02805bff4f0e1c47",
  "rejects Worker data export creation when PostgreSQL marks the session revoked before scope or audit writes": "4856d7d146bbdf1d6d59969ca6cba400c98ef0e68e4432afc65dcafc8507afcd",
  "rejects Worker data export creation when spoofed tenant headers conflict with the PostgreSQL session proof": "e4b90b4e900cf694bd5d445c3675b7482138e35f743c7eeaaed9eba463d8b4eb",
  "rejects Worker data export creation when the student scope reference is missing": "be780e981e0e71256b4f8f8e1240f0cbca0c57762821876c92715898da43c53d",
  "rejects Worker data export creation without data.manage permission": "b6753ed62f9ca862bace6e12c2f2c11cdd69996f5f88215075a98acc025d5f42",
  "requires a runtime session before Worker data export creation opens a transaction": "6c8bf17a7332a2c0b44fc638d3ac6a7526d429a73fe279ad08dff9f48a957feb",
  "rolls back Worker data export creation when audit persistence fails": "13b0507b79409a609b958b35dcd1819bef308914ea0d74d8c0678d77847ac403",
  "rolls back Worker data export creation when operational persistence fails": "5d05fc56689f701f2798ed9d3d832fc73e73087ee65b5c29caa36a30d3216ccc"
};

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
  for (const statement of sourceFile.statements) {
    if ((ts.isFunctionDeclaration(statement) || ts.isTypeAliasDeclaration(statement) ||
        ts.isInterfaceDeclaration(statement) || ts.isClassDeclaration(statement) ||
        ts.isEnumDeclaration(statement)) && statement.name) result.set(statement.name.text, statement);
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        for (const name of bindingIdentifiers(declaration.name)) result.set(name.text, declaration);
      }
    }
  }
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

function typeBridgeEvidence(sourceFile) {
  const imports = sourceFile.statements.filter(ts.isImportDeclaration).filter((statement) =>
    ts.isStringLiteral(statement.moduleSpecifier) && statement.moduleSpecifier.text === writeModelModuleSpecifier);
  const exports = sourceFile.statements.filter(ts.isExportDeclaration).filter((statement) =>
    statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier) &&
    statement.moduleSpecifier.text === writeModelModuleSpecifier);
  const names = (statement) => statement.exportClause && ts.isNamedExports(statement.exportClause)
    ? statement.exportClause.elements.map((element) => element.name.text).sort() : [];
  return {
    exportDigest: exports.length === 1 ? nodeDigest(exports[0], sourceFile) : undefined,
    exportNames: exports.length === 1 ? names(exports[0]) : [],
    exportTypeOnly: exports.length === 1 && exports[0].isTypeOnly,
    importDigest: imports.length === 1 ? nodeDigest(imports[0], sourceFile) : undefined,
    importNames: imports.length === 1 && imports[0].importClause?.namedBindings &&
      ts.isNamedImports(imports[0].importClause.namedBindings)
      ? imports[0].importClause.namedBindings.elements.map((element) => element.name.text).sort() : [],
    importTypeOnly: imports.length === 1 && Boolean(imports[0].importClause?.isTypeOnly)
  };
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

function bindingWrites(sourceFile, names) {
  const targets = new Set(names);
  const result = [];
  function visit(node) {
    if (ts.isBinaryExpression(node) && ts.isIdentifier(node.left) && targets.has(node.left.text) &&
        ts.isAssignmentOperator(node.operatorToken.kind)) result.push(node.left.text);
    if ((ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
        ts.isIdentifier(node.operand) && targets.has(node.operand.text)) result.push(node.operand.text);
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return result;
}

function sourceEvidence(input) {
  const moduleAst = ast(input.moduleSource, moduleFilePath, input.rootDir);
  const workerAst = ast(input.workerSource, workerFilePath, input.rootDir);
  const writeModelAst = ast(input.writeModelSource, writeModelFilePath, input.rootDir);
  const moduleDeclarations = declarations(moduleAst);
  const workerDeclarations = declarations(workerAst);
  const writeModelDeclarations = declarations(writeModelAst);
  const actualDigests = Object.fromEntries(ownedNames.map((name) => [
    name,
    moduleDeclarations.has(name) ? nodeDigest(moduleDeclarations.get(name), moduleAst) : undefined
  ]));
  const bridge = typeBridgeEvidence(writeModelAst);
  const routeCallDigest = namedCallDigest(workerAst, "registerWorkerDataExportCreateWriteRoutes");
  const workerAccesses = hardenedModuleAccesses(workerAst, "dataExportCreatePrimitives");
  const writeModelAccesses = hardenedModuleAccesses(writeModelAst, "dataExportCreatePrimitives");
  const shellImports = workerAst.statements.filter(ts.isImportDeclaration).filter((statement) =>
    ts.isStringLiteral(statement.moduleSpecifier) && statement.moduleSpecifier.text === moduleSpecifier);
  const shellNames = shellImports.flatMap((statement) =>
    statement.importClause?.namedBindings && ts.isNamedImports(statement.importClause.namedBindings)
      ? statement.importClause.namedBindings.elements.map((element) => ({
          imported: element.propertyName?.text ?? element.name.text,
          local: element.name.text,
          typeOnly: Boolean(statement.importClause.isTypeOnly || element.isTypeOnly)
        })) : []).sort(compareJson);
  const failures = [];
  if (moduleAst.parseDiagnostics.length || workerAst.parseDiagnostics.length || writeModelAst.parseDiagnostics.length) {
    failures.push("source_syntax_invalid");
  }
  if (JSON.stringify(exportManifest(moduleAst)) !== JSON.stringify({ types: typeExports, values: valueExports })) {
    failures.push("export_manifest_invalid");
  }
  if (JSON.stringify(importRecords(moduleAst)) !== JSON.stringify(expectedImports)) {
    failures.push("module_import_manifest_invalid");
  }
  if (shellImports.length !== 1 || JSON.stringify(shellNames) !== JSON.stringify([{
    imported: "dataExportCreateInputFromRequest",
    local: "dataExportCreateInputFromRequest",
    typeOnly: false
  }])) failures.push("shell_import_manifest_invalid");
  if (workerAccesses.length !== 1 || workerAccesses[0].kind !== "static_import" ||
      workerAccesses[0].value !== moduleSpecifier) failures.push("shell_module_access_invalid");
  if (writeModelAccesses.length !== 2 || !writeModelAccesses.some((entry) => entry.kind === "static_import") ||
      !writeModelAccesses.some((entry) => entry.kind === "export")) {
    failures.push("write_model_module_access_invalid");
  }
  if (ownedNames.some((name) => workerDeclarations.has(name))) failures.push("duplicate_shell_owner");
  if (typeExports.some((name) => writeModelDeclarations.has(name))) failures.push("duplicate_write_model_type_owner");
  if (bindingWrites(moduleAst, valueExports).length || bindingWrites(workerAst, valueExports).length) {
    failures.push("binding_write_invalid");
  }
  for (const [name, digest] of Object.entries(expectedDeclarationDigests)) {
    if (actualDigests[name] !== digest) failures.push(`module_declaration_invalid:${name}`);
  }
  if (fileDigest(moduleAst) !== expectedModuleSemanticDigest) failures.push("module_semantic_digest_mismatch");
  if (routeCallDigest !== expectedRouteCallDigest) failures.push("route_call_manifest_invalid");
  if (bridge.importDigest !== expectedWriteModelBridgeDigests.import ||
      bridge.exportDigest !== expectedWriteModelBridgeDigests.export ||
      !bridge.importTypeOnly || !bridge.exportTypeOnly ||
      JSON.stringify(bridge.importNames) !== JSON.stringify(typeExports) ||
      JSON.stringify(bridge.exportNames) !== JSON.stringify(typeExports)) {
    failures.push("write_model_type_bridge_invalid");
  }
  return {
    actualDigests,
    bridge,
    failureCodes: [...new Set(failures)].sort(),
    moduleSemanticDigest: fileDigest(moduleAst),
    routeCallDigest,
    valid: failures.length === 0,
    workerAccesses,
    writeModelAccesses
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
    const unalias = (symbol) => symbol && (symbol.flags & ts.SymbolFlags.Alias)
      ? checker.getAliasedSymbol(symbol) : symbol;
    const assignedExpressions = new Map();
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
      if (!ts.isIdentifier(node)) return [];
      const observed = checker.getSymbolAtLocation(node);
      const symbol = unalias(observed);
      if (!symbol || seen.has(symbol)) return [];
      const next = new Set([...seen, symbol]);
      return [...new Set([
        ...(assignedExpressions.get(observed) ?? []).flatMap((expression) => collectionStringValues(expression, next)),
        ...(assignedExpressions.get(symbol) ?? []).flatMap((expression) => collectionStringValues(expression, next)),
        ...(symbol.declarations ?? []).flatMap((declaration) =>
          ts.isVariableDeclaration(declaration) && declaration.initializer
            ? collectionStringValues(declaration.initializer, next) : [])
      ])].sort();
    }
    function declaredProperties(node) {
      const members = ts.isInterfaceDeclaration(node) ? node.members
        : ts.isTypeAliasDeclaration(node) && ts.isTypeLiteralNode(node.type) ? node.type.members : [];
      return members.flatMap((member) => {
        const name = member.name;
        return name && (ts.isIdentifier(name) || ts.isStringLiteral(name) ||
          ts.isNoSubstitutionTemplateLiteral(name)) ? [name.text] : [];
      }).sort();
    }
    function unionVocabulary(node) {
      if (!ts.isTypeAliasDeclaration(node) || !ts.isUnionTypeNode(node.type)) return [];
      return node.type.types.flatMap((type) =>
        ts.isLiteralTypeNode(type) && ts.isStringLiteral(type.literal) ? [type.literal.text] : []).sort();
    }
    function propertyNames(node) {
      const names = [];
      function staticPropertyName(name) {
        if (name && (ts.isIdentifier(name) || ts.isStringLiteral(name) ||
            ts.isNoSubstitutionTemplateLiteral(name))) return name.text;
        if (name && ts.isComputedPropertyName(name) &&
            (ts.isStringLiteral(name.expression) ||
              ts.isNoSubstitutionTemplateLiteral(name.expression))) return name.expression.text;
        return undefined;
      }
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
    function callableName(node) {
      if (node.name && (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name) ||
          ts.isNoSubstitutionTemplateLiteral(node.name))) return node.name.text;
      if ((ts.isFunctionExpression(node) || ts.isArrowFunction(node)) &&
          ts.isVariableDeclaration(node.parent) && ts.isIdentifier(node.parent.name)) {
        return node.parent.name.text;
      }
      if ((ts.isFunctionExpression(node) || ts.isArrowFunction(node)) &&
          ts.isPropertyAssignment(node.parent) &&
          (ts.isIdentifier(node.parent.name) || ts.isStringLiteral(node.parent.name) ||
            ts.isNoSubstitutionTemplateLiteral(node.parent.name))) return node.parent.name.text;
      if ((ts.isFunctionExpression(node) || ts.isArrowFunction(node)) &&
          ts.isBinaryExpression(node.parent) && node.parent.right === node &&
          ts.isIdentifier(node.parent.left)) return node.parent.left.text;
      return "";
    }
    const bodyFields = ["format", "organizationUnitId", "scope", "studentId"].sort();
    const scopeVocabulary = ["audit", "resources", "students", "tenant"];
    const formatVocabulary = ["csv", "json"];
    const same = (left, right) => JSON.stringify(left) === JSON.stringify([...right].sort());
    function allowedOwner(relative, node, name) {
      const identifier = node.name && ts.isIdentifier(node.name) ? node.name.text : undefined;
      if (relative === moduleFilePath && identifier === name) return true;
      return relative === snapshotModelFilePath &&
        ["dataExportFormats", "dataExportScopes"].includes(name) && identifier === name;
    }
    function declarationOwnerKey(relative, node) {
      return node.name && ts.isIdentifier(node.name) ? `${relative}:${node.name.text}` : undefined;
    }
    function isTopLevelDeclaration(node) {
      if (ts.isTypeAliasDeclaration(node)) return ts.isSourceFile(node.parent);
      return ts.isVariableDeclaration(node) && ts.isVariableDeclarationList(node.parent) &&
        ts.isVariableStatement(node.parent.parent) && ts.isSourceFile(node.parent.parent.parent);
    }
    function allowedFormatVocabularyOwner(relative, node) {
      const key = declarationOwnerKey(relative, node);
      return isTopLevelDeclaration(node) && key !== undefined && allowedFormatVocabularyOwners.has(key);
    }
    function allowedFormatTypeOwner(relative, node) {
      const key = declarationOwnerKey(relative, node);
      return isTopLevelDeclaration(node) && key !== undefined && allowedFormatTypeOwners.has(key);
    }
    function inspectSemanticClone(relative, node) {
      if (ts.isVariableDeclaration(node) && node.initializer) {
        const values = collectionStringValues(node.initializer);
        if (same(values, bodyFields) && !allowedOwner(relative, node, "dataExportCreateBodyKeys")) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:data_export_body_keys`);
        }
        if (same(values, scopeVocabulary) && !allowedOwner(relative, node, "dataExportScopes")) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:data_export_scope_vocabulary`);
        }
        if (same(values, formatVocabulary) && !allowedFormatVocabularyOwner(relative, node)) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:data_export_format_vocabulary`);
        }
      }
      if (ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node)) {
        const properties = declaredProperties(node);
        if (same(properties, bodyFields) && !allowedOwner(relative, node, "WorkerDataExportCreateInput")) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:data_export_input_contract`);
        }
        const vocabulary = unionVocabulary(node);
        if (same(vocabulary, scopeVocabulary) && !allowedOwner(relative, node, "DataExportScope")) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:data_export_scope_type`);
        }
        if (same(vocabulary, formatVocabulary) && !allowedFormatTypeOwner(relative, node)) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:data_export_format_type`);
        }
      }
      if (ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) ||
          ts.isArrowFunction(node) || ts.isMethodDeclaration(node)) {
        const names = propertyNames(node);
        const fieldCount = bodyFields.filter((name) => names.has(name)).length;
        const hasRequestParameter = node.parameters.some((parameter) =>
          parameter.type?.getText(parameter.getSourceFile()) === "Request" ||
          checker.typeToString(checker.getTypeAtLocation(parameter)) === "Request");
        const hasBodySink = ["arrayBuffer", "blob", "formData", "json", "text"].some((name) => names.has(name));
        const normalizedName = callableName(node).replace(/[^a-z0-9]/giu, "").toLowerCase();
        const explicitDataExportBodyDecoder = normalizedName.includes("dataexport") &&
          hasRequestParameter && hasBodySink;
        if (((fieldCount === bodyFields.length && (hasRequestParameter || hasBodySink)) ||
            explicitDataExportBodyDecoder) &&
            !allowedOwner(relative, node, "dataExportCreateInputFromRequest")) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:data_export_request_parser`);
        }
      }
    }
    for (const sourceFile of program.getSourceFiles()) {
      const relative = path.relative(rootDir, sourceFile.fileName);
      if (!relative.startsWith(`cloudflare${path.sep}`) || relative.endsWith(".test.ts") ||
          relative.endsWith(".d.ts")) continue;
      accesses.push(...hardenedModuleAccesses(sourceFile, "dataExportCreatePrimitives").map((entry) => ({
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
            unalias(checker.getSymbolAtLocation(node.left)) === exports.get("dataExportCreateInputFromRequest")) {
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
          (relative === writeModelFilePath && typeExports.includes(canonicalName) && exported.name === canonicalName);
        if (!allowed) alternateExportFailures.push(`${relative}:${exported.name}`);
      }
    }
    const expectedImportOwners = {
      WorkerAuthorizationError: ["cloudflare/api-worker/workerErrors.ts", false],
      assertNoOutboxSecretFields: ["cloudflare/api-worker/aiOutboxEventPrimitives.ts", false],
      isRecord: ["cloudflare/api-worker/requestPrimitives.ts", false],
      workerStudentIdentifier: ["cloudflare/api-worker/studentIdentityPrimitives.ts", false]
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
      [workerFilePath, "static_import", moduleSpecifier],
      [writeModelFilePath, "export", writeModelModuleSpecifier],
      [writeModelFilePath, "static_import", writeModelModuleSpecifier]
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
    const loaderPath = path.join(base, "data-export-loader-negative-fixture.ts");
    const reflectLoaderPath = path.join(base, "data-export-reflect-loader-negative-fixture.ts");
    const globalLoaderPath = path.join(base, "data-export-global-loader-negative-fixture.ts");
    const globalAliasLoaderPath = path.join(base, "data-export-global-alias-loader-negative-fixture.ts");
    const loaderStabilityPath = path.join(base, "data-export-loader-stability-fixture.ts");
    const ownerPath = path.join(base, "data-export-owner-negative-fixture.ts");
    const aliasPath = path.join(base, "data-export-alias-negative-fixture.ts");
    const clonePath = path.join(base, "data-export-clone-negative-fixture.ts");
    const formatClonePath = path.join(base, "data-export-format-clone-negative-fixture.ts");
    const shadowOwnerPath = path.join(base, "data-export-shadow-owner-negative-fixture.ts");
    const parserPath = path.join(base, "data-export-parser-negative-fixture.ts");
    const destructuringParserPath = path.join(base, "data-export-destructuring-parser-negative-fixture.ts");
    const opaqueParserPath = path.join(base, "data-export-opaque-parser-negative-fixture.ts");
    const stabilityPath = path.join(base, "data-export-stability-fixture.ts");
    const virtualSources = new Map([
      [loaderPath, `
import { createRequire as createHiddenDataExportRequire } from "node:module";
import * as hiddenNodeModule from "node:module";
export {};
const loadDataExport = require;
const dataExportPrefix = "./dataExportCreate";
const dataExportPath = dataExportPrefix + "Primitives";
loadDataExport(dataExportPath);
void import(dataExportPath);
const boundDataExport = require.bind(null);
boundDataExport(dataExportPath);
function hiddenDataExportLoader(value: string) { return require(value); }
const hiddenArrowDataExportLoad = (value: string) => require(value);
const hiddenCreatedDataExportRequire = createHiddenDataExportRequire(import.meta.url);
const hiddenNamespaceDataExportRequire = hiddenNodeModule.createRequire(import.meta.url);
hiddenDataExportLoader(dataExportPath);
hiddenArrowDataExportLoad(dataExportPath);
hiddenCreatedDataExportRequire(dataExportPath);
hiddenNamespaceDataExportRequire(dataExportPath);
`],
      [reflectLoaderPath, `
Reflect.apply(require, undefined, ["./dataExportCreatePrimitives"]);
`],
      [globalLoaderPath, `
(globalThis as typeof globalThis & { require(id: string): unknown })
  .require("./dataExportCreatePrimitives");
`],
      [globalAliasLoaderPath, `
const runtimeGlobal = globalThis as typeof globalThis & { require(id: string): unknown };
runtimeGlobal.require("./dataExportCreatePrimitives");
`],
      [loaderStabilityPath, `
import * as nodeModuleTools from "node:module";
nodeModuleTools.isBuiltin("node:fs");
`],
      [ownerPath, `
export type DataExportFormat = "drift";
export type DataExportScope = "drift";
export type WorkerDataExportCreateInput = { drift: true };
export const dataExportCreateBodyKeys = new Set(["drift"]);
export const dataExportFormats = new Set(["drift"]);
export const dataExportScopes = new Set(["drift"]);
export function dataExportCreateInvalidRequest() { return new Error("drift"); }
export async function dataExportCreateInputFromRequest(_request: Request) { return { drift: true }; }
`],
      [aliasPath, `
import type { DataExportFormat, DataExportScope, WorkerDataExportCreateInput } from "./dataExportCreatePrimitives";
import { dataExportCreateInputFromRequest } from "./dataExportCreatePrimitives";
export { dataExportCreateInputFromRequest as alternateDataExportParser };
export type { DataExportFormat as AlternateDataExportFormat, DataExportScope as AlternateDataExportScope, WorkerDataExportCreateInput as AlternateDataExportInput };
`],
      [clonePath, `
const exportFieldsA = ["format", "organizationUnitId"];
const exportFieldsB = ["scope", "studentId"];
const hiddenExportFields = new Set([...exportFieldsA, ...exportFieldsB]);
const exportScopesA = ["tenant", "resources"];
const hiddenExportScopes = new Set([...exportScopesA, "students", "audit"]);
type HiddenExportInput = { format: "json" | "csv"; organizationUnitId?: string; scope: "tenant" | "resources" | "students" | "audit"; studentId?: string };
void hiddenExportFields;
void hiddenExportScopes;
void (null as HiddenExportInput | null);
`],
      [formatClonePath, `
const formatPart = ["json"];
const hiddenAllowedValues = new Set([...formatPart, "csv"]);
type HiddenAllowedFormat = "json" | "csv";
void hiddenAllowedValues;
void (null as HiddenAllowedFormat | null);
`],
      [shadowOwnerPath, `
function shadowedAllowedOwnerNames() {
  const enterpriseReportFormats = new Set(["json", "csv"]);
  type EnterpriseReportFormat = "json" | "csv";
  void enterpriseReportFormats;
  void (null as EnterpriseReportFormat | null);
}
void shadowedAllowedOwnerNames;
`],
      [parserPath, `
async function permissiveExportParser(request: Request) {
  const parsed = await request.json() as { format?: string; organizationUnitId?: string; scope?: string; studentId?: string };
  return { format: parsed.format, organizationUnitId: parsed.organizationUnitId, scope: parsed.scope, studentId: parsed.studentId };
}
void permissiveExportParser;
`],
      [destructuringParserPath, `
async function hiddenDecoder(request: Request) {
  const { format, organizationUnitId, scope, studentId } =
    await request.json() as Record<string, unknown>;
  return { format, organizationUnitId, scope, studentId };
}
void hiddenDecoder;
`],
      [opaqueParserPath, `
async function hiddenDataExportDecoder(request: Request) {
  return request.json();
}
void hiddenDataExportDecoder;
`],
      [stabilityPath, `
function unrelatedExportFormatter(input: {
  format: string;
  organizationUnitId?: string;
  scope: string;
  studentId?: string;
}) {
  const { format, organizationUnitId, scope, studentId } = input;
  return { format, organizationUnitId, scope, studentId };
}
const reportExportFormats = new Set(["json", "xml"]);
void unrelatedExportFormatter;
void reportExportFormats;
`]
    ]);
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
    const fixtureProgram = ts.createProgram(
      [...program.getRootFileNames(), ...virtualSources.keys()],
      options,
      host
    );
    const evidence = ownershipEvidence({
      rootDir,
      typeOwnershipContext: { checker: fixtureProgram.getTypeChecker(), program: fixtureProgram }
    });
    const relative = (filePath) => path.relative(rootDir, filePath);
    const loaderRelative = relative(loaderPath);
    const reflectLoaderRelative = relative(reflectLoaderPath);
    const globalLoaderRelative = relative(globalLoaderPath);
    const globalAliasLoaderRelative = relative(globalAliasLoaderPath);
    const loaderStabilityRelative = relative(loaderStabilityPath);
    const ownerRelative = relative(ownerPath);
    const aliasRelative = relative(aliasPath);
    const cloneRelative = relative(clonePath);
    const formatCloneRelative = relative(formatClonePath);
    const shadowOwnerRelative = relative(shadowOwnerPath);
    const parserRelative = relative(parserPath);
    const destructuringParserRelative = relative(destructuringParserPath);
    const opaqueParserRelative = relative(opaqueParserPath);
    const stabilityRelative = relative(stabilityPath);
    const legitimateFormatOwnerPaths = [
      launchReadinessModelFilePath,
      moduleFilePath,
      snapshotModelFilePath,
      workerFilePath,
      writeModelFilePath
    ];
    const diagnosticCount = ts.getPreEmitDiagnostics(fixtureProgram).length;
    return {
      diagnosticCount,
      evidence,
      valid: evidence.valid === false && diagnosticCount === 0 &&
        evidence.accesses?.filter((entry) => entry[0] === loaderRelative &&
          ["loader", "loader_factory"].includes(entry[1])).length >= 6 &&
        evidence.accesses?.some((entry) => entry[0] === reflectLoaderRelative &&
          entry[1] === "loader" && entry[2] === "./dataExportCreatePrimitives") &&
        evidence.accesses?.some((entry) => entry[0] === globalLoaderRelative &&
          entry[1] === "loader" && entry[2] === "./dataExportCreatePrimitives") &&
        evidence.accesses?.some((entry) => entry[0] === globalAliasLoaderRelative &&
          entry[1] === "loader" && entry[2] === "./dataExportCreatePrimitives") &&
        !evidence.accesses?.some((entry) => entry[0] === loaderStabilityRelative) &&
        ownedNames.every((name) => evidence.ownedDeclarations?.[name]?.some((entry) =>
          entry.startsWith(`${ownerRelative}:`))) &&
        evidence.alternateExportFailures?.filter((entry) => entry.startsWith(`${aliasRelative}:`)).length === 4 &&
        evidence.semanticCloneFailures?.filter((entry) => entry.startsWith(`${cloneRelative}:`)).length >= 3 &&
        evidence.semanticCloneFailures?.some((entry) =>
          entry.startsWith(`${formatCloneRelative}:`) && entry.endsWith(":data_export_format_vocabulary")) &&
        evidence.semanticCloneFailures?.some((entry) =>
          entry.startsWith(`${formatCloneRelative}:`) && entry.endsWith(":data_export_format_type")) &&
        evidence.semanticCloneFailures?.some((entry) =>
          entry.startsWith(`${shadowOwnerRelative}:`) && entry.endsWith(":data_export_format_vocabulary")) &&
        evidence.semanticCloneFailures?.some((entry) =>
          entry.startsWith(`${shadowOwnerRelative}:`) && entry.endsWith(":data_export_format_type")) &&
        evidence.semanticCloneFailures?.some((entry) =>
          entry.startsWith(`${parserRelative}:`) && entry.endsWith(":data_export_request_parser")) &&
        evidence.semanticCloneFailures?.some((entry) =>
          entry.startsWith(`${destructuringParserRelative}:`) && entry.endsWith(":data_export_request_parser")) &&
        evidence.semanticCloneFailures?.some((entry) =>
          entry.startsWith(`${opaqueParserRelative}:`) && entry.endsWith(":data_export_request_parser")) &&
        !evidence.semanticCloneFailures?.some((entry) =>
          legitimateFormatOwnerPaths.some((ownerPath) => entry.startsWith(`${ownerPath}:`)) &&
          (entry.endsWith(":data_export_format_vocabulary") || entry.endsWith(":data_export_format_type"))) &&
        !evidence.semanticCloneFailures?.some((entry) => entry.startsWith(`${stabilityRelative}:`))
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error), valid: false };
  }
}

function reportFreshnessEvidence(rootDir, report) {
  const generatedAtMs = Date.parse(report?.generatedAt ?? "");
  try {
    const newestSourceMtimeMs = Math.max(...[
      integrationTestFilePath,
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

export function checkApiWorkerDataExportCreatePrimitivesBoundary(input) {
  const canonical = safeSourceEvidence(input);
  const ownership = ownershipEvidence(input);
  const wholeProgramNegativeFixture = wholeProgramNegativeFixtureEvidence(input);
  const directTests = testDigestEvidence({
    expectedDigests: expectedDirectTestDigests,
    expectedExpectCounts: expectedDirectExpectCounts,
    rootDir: input.rootDir,
    source: input.testSource,
    sourcePath: testFilePath,
    suiteTitle: "dataExportCreatePrimitives"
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
  const reportFreshness = reportFreshnessEvidence(input.rootDir, input.behaviorReport);
  const fixtures = [
    fixture("missing_export", "module", input.moduleSource, "export async function dataExportCreateInputFromRequest", "async function dataExportCreateInputFromRequest", ["export_manifest_invalid"]),
    fixture("extra_export", "module", input.moduleSource, "function dataExportCreateInvalidRequest", "export function dataExportCreateInvalidRequest", ["export_manifest_invalid"]),
    fixture("scope_type_drift", "module", input.moduleSource, '"tenant" | "resources" | "students" | "audit"', '"tenant" | "resources" | "students" | "audit" | "all"', ["module_declaration_invalid:DataExportScope"]),
    fixture("format_type_drift", "module", input.moduleSource, '"json" | "csv"', '"json" | "csv" | "xlsx"', ["module_declaration_invalid:DataExportFormat"]),
    fixture("input_type_drift", "module", input.moduleSource, "  studentId?: string;\n};", "  studentId?: string;\n  tenantId?: string;\n};", ["module_declaration_invalid:WorkerDataExportCreateInput"]),
    fixture("body_key_added", "module", input.moduleSource, '  "studentId"\n]);', '  "studentId",\n  "tenantId"\n]);', ["module_declaration_invalid:dataExportCreateBodyKeys"]),
    fixture("body_key_removed", "module", input.moduleSource, '  "organizationUnitId",\n', "", ["module_declaration_invalid:dataExportCreateBodyKeys"]),
    fixture("scope_vocabulary_drift", "module", input.moduleSource, '  "audit"\n]);', '  "audit",\n  "all"\n]);', ["module_declaration_invalid:dataExportScopes"]),
    fixture("format_vocabulary_drift", "module", input.moduleSource, '["json", "csv"]', '["json", "csv", "xlsx"]', ["module_declaration_invalid:dataExportFormats"]),
    fixture("error_status_drift", "module", input.moduleSource, 'new WorkerAuthorizationError(400, "invalid_request_body")', 'new WorkerAuthorizationError(403, "invalid_request_body")', ["module_declaration_invalid:dataExportCreateInvalidRequest"]),
    fixture("error_code_drift", "module", input.moduleSource, 'new WorkerAuthorizationError(400, "invalid_request_body")', 'new WorkerAuthorizationError(400, "invalid_data_export")', ["module_declaration_invalid:dataExportCreateInvalidRequest"]),
    fixture("declared_limit_drift", "module", input.moduleSource, "Number(contentLength) > 2048", "Number(contentLength) > 4096", ["module_declaration_invalid:dataExportCreateInputFromRequest"]),
    fixture("actual_limit_drift", "module", input.moduleSource, "rawBody.length > 2048", "rawBody.length > 4096", ["module_declaration_invalid:dataExportCreateInputFromRequest"]),
    fixture("content_type_drift", "module", input.moduleSource, '!contentType.includes("application/json")', '!contentType.includes("text/plain")', ["module_declaration_invalid:dataExportCreateInputFromRequest"]),
    fixture("empty_body_fallback_drift", "module", input.moduleSource, "rawBody.trim() ? JSON.parse(rawBody) as unknown : {}", "rawBody.trim() ? JSON.parse(rawBody) as unknown : { format: \"json\", scope: \"tenant\" }", ["module_declaration_invalid:dataExportCreateInputFromRequest"]),
    fixture("root_validation_removed", "module", input.moduleSource, "    !isRecord(parsed) ||\n", "", ["module_declaration_invalid:dataExportCreateInputFromRequest"]),
    fixture("key_validation_removed", "module", input.moduleSource, "    Object.keys(parsed).some((key) => !dataExportCreateBodyKeys.has(key))", "    false", ["module_declaration_invalid:dataExportCreateInputFromRequest"]),
    fixture("secret_validation_removed", "module", input.moduleSource, "  assertNoOutboxSecretFields(parsed, dataExportCreateInvalidRequest);\n", "", ["module_declaration_invalid:dataExportCreateInputFromRequest"]),
    fixture("scope_validation_removed", "module", input.moduleSource, "  if (!dataExportScopes.has(parsed.scope as DataExportScope)) {", "  if (false) {", ["module_declaration_invalid:dataExportCreateInputFromRequest"]),
    fixture("format_validation_removed", "module", input.moduleSource, "  if (!dataExportFormats.has(parsed.format as DataExportFormat)) {", "  if (false) {", ["module_declaration_invalid:dataExportCreateInputFromRequest"]),
    fixture("student_identifier_bypass", "module", input.moduleSource, "    : workerStudentIdentifier(parsed.studentId);", "    : String(parsed.studentId);", ["module_declaration_invalid:dataExportCreateInputFromRequest"]),
    fixture("organization_identifier_bypass", "module", input.moduleSource, "      : workerStudentIdentifier(parsed.organizationUnitId);", "      : String(parsed.organizationUnitId);", ["module_declaration_invalid:dataExportCreateInputFromRequest"]),
    fixture("cross_scope_guard_removed", "module", input.moduleSource, '  if ((studentId || organizationUnitId) && parsed.scope !== "students") {', "  if (false) {", ["module_declaration_invalid:dataExportCreateInputFromRequest"]),
    fixture("mutual_exclusion_removed", "module", input.moduleSource, "  if (studentId && organizationUnitId) {", "  if (false) {", ["module_declaration_invalid:dataExportCreateInputFromRequest"]),
    fixture("route_wiring_drift", "worker", input.workerSource, "    inputFromRequest: dataExportCreateInputFromRequest,", "    inputFromRequest: async () => ({ format: \"json\", scope: \"tenant\" }),", ["route_call_manifest_invalid"]),
    fixture("duplicate_shell_parser", "worker", input.workerSource, "function reportExportPeriodTimestamp", "async function dataExportCreateInputFromRequest(_request: Request) { return {}; }\n\nfunction reportExportPeriodTimestamp", ["duplicate_shell_owner"]),
    fixture("duplicate_shell_type", "worker", input.workerSource, "type EnterpriseReportType =", 'type DataExportScope = "tenant" | "resources" | "students" | "audit";\n\ntype EnterpriseReportType =', ["duplicate_shell_owner"]),
    fixture("dynamic_import", "worker", input.workerSource, "export default workerEntrypoint;", `void import("${moduleSpecifier}");\nexport default workerEntrypoint;`, ["shell_module_access_invalid"]),
    fixture("require_loader", "worker", input.workerSource, "export default workerEntrypoint;", `require("${moduleSpecifier}");\nexport default workerEntrypoint;`, ["shell_module_access_invalid"]),
    fixture("module_require_loader", "worker", input.workerSource, "export default workerEntrypoint;", `module.require("${moduleSpecifier}");\nexport default workerEntrypoint;`, ["shell_module_access_invalid"]),
    fixture("split_require_alias", "worker", input.workerSource, "export default workerEntrypoint;", `const hiddenDataExportPrefix = "./api-worker/dataExportCreate";\nconst hiddenDataExportSuffix = "Primitives";\nconst hiddenDataExportLoad = require;\nhiddenDataExportLoad(hiddenDataExportPrefix + hiddenDataExportSuffix);\nexport default workerEntrypoint;`, ["shell_module_access_invalid"]),
    fixture("arrow_require_wrapper", "worker", input.workerSource, "export default workerEntrypoint;", `const hiddenDataExportLoad = (value: string) => require(value);\nhiddenDataExportLoad("${moduleSpecifier}");\nexport default workerEntrypoint;`, ["shell_module_access_invalid"]),
    fixture("object_method_require_wrapper", "worker", input.workerSource, "export default workerEntrypoint;", `const hiddenDataExportLoader = { load(value: string) { return require(value); } };\nhiddenDataExportLoader.load("${moduleSpecifier}");\nexport default workerEntrypoint;`, ["shell_module_access_invalid"]),
    fixture("assigned_require_wrapper", "worker", input.workerSource, "export default workerEntrypoint;", `let hiddenDataExportLoad: (value: string) => unknown;\nhiddenDataExportLoad = (value: string) => require(value);\nhiddenDataExportLoad("${moduleSpecifier}");\nexport default workerEntrypoint;`, ["shell_module_access_invalid"]),
    fixture("computed_require_bind", "worker", input.workerSource, "export default workerEntrypoint;", `const hiddenDataExportLoad = require["bind"](null);\nhiddenDataExportLoad("${moduleSpecifier}");\nexport default workerEntrypoint;`, ["shell_module_access_invalid"]),
    fixture("namespace_create_require_loader", "worker", input.workerSource, "export default workerEntrypoint;", `import * as hiddenNodeModule from "node:module";\nconst hiddenDataExportRequire = hiddenNodeModule.createRequire(import.meta.url);\nhiddenDataExportRequire("${moduleSpecifier}");\nexport default workerEntrypoint;`, ["shell_module_access_invalid"]),
    fixture("default_create_require_loader", "worker", input.workerSource, "export default workerEntrypoint;", `import hiddenNodeModule from "node:module";\nconst hiddenDataExportRequire = hiddenNodeModule.createRequire(import.meta.url);\nhiddenDataExportRequire("${moduleSpecifier}");\nexport default workerEntrypoint;`, ["shell_module_access_invalid"]),
    fixture("import_equals_module_loader", "worker", input.workerSource, "export default workerEntrypoint;", `import hiddenNodeModule = require("node:module");\nconst hiddenDataExportRequire = hiddenNodeModule.createRequire(import.meta.url);\nhiddenDataExportRequire("${moduleSpecifier}");\nexport default workerEntrypoint;`, ["shell_module_access_invalid"]),
    fixture("imported_binding_write", "worker", input.workerSource, "export default workerEntrypoint;", "dataExportCreateInputFromRequest = async () => ({ format: \"json\", scope: \"tenant\" });\nexport default workerEntrypoint;", ["binding_write_invalid"]),
    fixture("write_model_import_removed", "writeModel", input.writeModelSource, 'import type {\n  DataExportFormat,\n  DataExportScope,\n  WorkerDataExportCreateInput\n} from "./dataExportCreatePrimitives";\n', "", ["write_model_module_access_invalid", "write_model_type_bridge_invalid"]),
    fixture("write_model_export_removed", "writeModel", input.writeModelSource, 'export type {\n  DataExportFormat,\n  DataExportScope,\n  WorkerDataExportCreateInput\n} from "./dataExportCreatePrimitives";\n', "", ["write_model_module_access_invalid", "write_model_type_bridge_invalid"]),
    fixture("write_model_local_type_duplicate", "writeModel", input.writeModelSource, "export type DataExportStatus", 'export type DataExportScope = "tenant" | "resources" | "students" | "audit";\nexport type DataExportStatus', ["duplicate_write_model_type_owner"])
  ];
  const fixtureFailures = fixtures.flatMap((item) => {
    if (!item.changed) return [`${item.label}:not_changed`];
    const evidence = safeSourceEvidence({
      ...input,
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
  const invalidComment = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace('describe("dataExportCreatePrimitives"', 'describe("comment-only data export evidence"'), sourcePath: testFilePath, suiteTitle: "dataExportCreatePrimitives" });
  const invalidVitest = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace('import { describe, expect, it, vi } from "vitest";', 'import { describe, expect, it as realIt, vi } from "vitest";\nconst it = (...args) => realIt(...args);'), sourcePath: testFilePath, suiteTitle: "dataExportCreatePrimitives" });
  const invalidReplacement = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: `${input.testSource}\nvi["mock"]("./dataExportCreatePrimitives", () => ({}));\n`, sourcePath: testFilePath, suiteTitle: "dataExportCreatePrimitives" });
  const firstTitle = "accepts every scope and format with exact optional semantics";
  const invalidSkipped = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace(`it("${firstTitle}"`, `it.skip("${firstTitle}"`), sourcePath: testFilePath, suiteTitle: "dataExportCreatePrimitives" });
  const invalidConditionalSuite = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace('describe("dataExportCreatePrimitives", () => {', 'if (false) {\ndescribe("dataExportCreatePrimitives", () => {').replace(/\n\}\);\s*$/, "\n});\n}"), sourcePath: testFilePath, suiteTitle: "dataExportCreatePrimitives" });
  const assertion = 'expect(text).toHaveBeenCalledOnce();';
  const invalidConditionalAssertion = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace(assertion, `if (false) { ${assertion} }`), sourcePath: testFilePath, suiteTitle: "dataExportCreatePrimitives" });
  const invalidLoopAssertion = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace(assertion, `for (; false;) { ${assertion} }`), sourcePath: testFilePath, suiteTitle: "dataExportCreatePrimitives" });
  const invalidSpreadLoopAssertion = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace(assertion, `for (const _ of [...[]]) { ${assertion} }`), sourcePath: testFilePath, suiteTitle: "dataExportCreatePrimitives" });
  const invalidUnreachableAssertion = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace(assertion, `return;\n    ${assertion}`), sourcePath: testFilePath, suiteTitle: "dataExportCreatePrimitives" });
  function recalibratedTestEvidence(source) {
    const probe = testDigestEvidence({
      expectedDigests: expectedDirectTestDigests,
      rootDir: input.rootDir,
      source,
      sourcePath: testFilePath,
      suiteTitle: "dataExportCreatePrimitives"
    });
    return testDigestEvidence({
      expectedDigests: probe.actualDigests,
      expectedExpectCounts: probe.expectCounts,
      rootDir: input.rootDir,
      source,
      sourcePath: testFilePath,
      suiteTitle: "dataExportCreatePrimitives"
    });
  }
  const invalidNestedCallableAssertion = recalibratedTestEvidence(input.testSource.replace(
    assertion,
    `function neverCalled() { ${assertion} }\n    void neverCalled;`
  ));
  const invalidEmptyCallbackAssertion = recalibratedTestEvidence(input.testSource.replace(
    assertion,
    `([] as unknown[]).forEach(() => { ${assertion} });`
  ));
  const invalidEarlyExitAssertion = recalibratedTestEvidence(input.testSource.replace(
    assertion,
    `if (true) return;\n    ${assertion}`
  ));
  const invalidIntegration = testDigestEvidence({ expectedDigests: expectedIntegrationTestDigests, rootDir: input.rootDir, source: mutateTest(input.integrationTestSource, input.rootDir, integrationTestFilePath, "rejects invalid Worker data export creation bodies before opening PostgreSQL", "expect(createPostgresClient).not.toHaveBeenCalled();", "expect(createPostgresClient).toHaveBeenCalled();"), sourcePath: integrationTestFilePath, suiteTitle: "Cloudflare API Worker" });
  const staleReportFreshness = reportFreshnessEvidence(input.rootDir, { ...input.behaviorReport, generatedAt: "1970-01-01T00:00:00.000Z" });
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
  if (invalidComment.valid) failures.push("comment_only_fixture_accepted");
  if (invalidVitest.valid || invalidVitest.mismatches.length === 0) failures.push("fake_vitest_fixture_accepted");
  if (invalidReplacement.valid || !invalidReplacement.replacements.includes("mock")) failures.push("module_replacement_fixture_accepted");
  if (invalidSkipped.valid) failures.push("skipped_test_fixture_accepted");
  if (invalidConditionalSuite.valid || !invalidConditionalSuite.placementFailures.some((failure) => failure.startsWith("suite_not_top_level:"))) failures.push("conditional_suite_fixture_accepted");
  if (invalidConditionalAssertion.valid || !invalidConditionalAssertion.placementFailures.some((failure) => failure.startsWith("conditional_expect:"))) failures.push("conditional_assertion_fixture_accepted");
  if (invalidLoopAssertion.valid || !invalidLoopAssertion.placementFailures.some((failure) => failure.startsWith("conditional_expect:"))) failures.push("conditional_loop_assertion_fixture_accepted");
  if (invalidSpreadLoopAssertion.valid || !invalidSpreadLoopAssertion.placementFailures.some((failure) => failure.startsWith("conditional_expect:"))) failures.push("empty_spread_loop_assertion_fixture_accepted");
  if (invalidUnreachableAssertion.valid || !invalidUnreachableAssertion.placementFailures.some((failure) => failure.startsWith("unreachable_expect:"))) failures.push("unreachable_assertion_fixture_accepted");
  if (invalidNestedCallableAssertion.valid || !invalidNestedCallableAssertion.placementFailures.some((failure) => failure.startsWith("nested_callable_expect:"))) failures.push("nested_callable_assertion_fixture_accepted");
  if (invalidEmptyCallbackAssertion.valid || !invalidEmptyCallbackAssertion.placementFailures.some((failure) => failure.startsWith("empty_callback_expect:"))) failures.push("empty_callback_assertion_fixture_accepted");
  if (invalidEarlyExitAssertion.valid || !invalidEarlyExitAssertion.placementFailures.some((failure) => failure.startsWith("unreachable_expect:"))) failures.push("early_exit_assertion_fixture_accepted");
  if (invalidIntegration.valid) failures.push("integration_fixture_accepted");
  if (staleReportFreshness.valid) failures.push("stale_execution_report_fixture_accepted");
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
      analysisStabilityFixturesValidated: 2,
      directTestsValidated: directExecution.executedTestCount,
      integrationTestsValidated: integrationExecution.executedTestCount,
      module: moduleFilePath,
      moduleSemanticDigest: canonical.moduleSemanticDigest,
      negativeFixtureLabels: [
        ...fixtures.map((item) => item.label).sort(),
        "comment_only",
        "conditional_assertion",
        "conditional_loop_assertion",
        "conditional_suite",
        "early_exit_assertion_with_recalibrated_digest",
        "empty_callback_assertion_with_recalibrated_digest",
        "empty_spread_loop_assertion",
        "fake_vitest",
        "integration_pre_db_drift",
        "module_replacement",
        "nested_callable_assertion_with_recalibrated_digest",
        "skipped_test",
        "stale_execution_report",
        "unreachable_assertion",
        "whole_program_loader_type_format_parser_and_stability"
      ],
      negativeFixturesValidated: fixtures.length + 15,
      reachabilityNegativeFixturesValidated: 3,
      sourceNegativeFixturesValidated: fixtures.length,
      testSemanticDigest: directTests.fileSemanticDigest,
      tests: testFilePath,
      wholeProgramReferenceCounts: ownership.counts
    },
    name: gateName,
    required: true,
    status: "passed"
  };
}
