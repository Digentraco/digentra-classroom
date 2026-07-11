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

const gateName = "cloudflare-api-worker-template-publish-primitives-boundary";
const moduleFilePath = "cloudflare/api-worker/templatePublishPrimitives.ts";
const testFilePath = "cloudflare/api-worker/templatePublishPrimitives.test.ts";
const workerFilePath = "cloudflare/api-worker.ts";
const writeModelFilePath = "cloudflare/api-worker/templateWriteModel.ts";
const integrationTestFilePath = "cloudflare/api-worker.test.ts";
const governanceModuleFilePath = "cloudflare/api-worker/templateGovernancePrimitives.ts";
const moduleSpecifier = "./api-worker/templatePublishPrimitives";
const writeModelModuleSpecifier = "./templatePublishPrimitives";
const valueExports = ["templatePublishInputFromRequest", "templateVisibilities"].sort();
const typeExports = ["TemplateVisibility", "WorkerTemplatePublishInput"].sort();
const expectedOwnedDeclarationManifest = {
  TemplateVisibility: [
    "cloudflare/api-worker/assignmentWriteModel.ts:TypeAliasDeclaration",
    "cloudflare/api-worker/idpDirectoryWriteModel.ts:TypeAliasDeclaration",
    "cloudflare/api-worker/templatePublishPrimitives.ts:TypeAliasDeclaration",
    "cloudflare/api-worker/tenantSettingsWriteModel.ts:TypeAliasDeclaration"
  ].sort(),
  WorkerTemplatePublishInput: [
    "cloudflare/api-worker/templatePublishPrimitives.ts:TypeAliasDeclaration"
  ],
  templatePublishBodyKeys: [
    "cloudflare/api-worker/templatePublishPrimitives.ts:VariableDeclaration"
  ],
  templatePublishInputFromRequest: [
    "cloudflare/api-worker/templatePublishPrimitives.ts:FunctionDeclaration"
  ],
  templatePublishInvalidRequest: [
    "cloudflare/api-worker/templatePublishPrimitives.ts:FunctionDeclaration"
  ],
  templateVisibilities: [
    "cloudflare/api-worker/snapshotReadModel.ts:VariableDeclaration",
    "cloudflare/api-worker/templatePublishPrimitives.ts:VariableDeclaration"
  ].sort()
};
const expectedImports = [
  ["./approvalSubmissionPrimitives", "approvalSubmissionId", false],
  ["./approvalSubmissionPrimitives", "approvalSubmissionOptionalId", false],
  ["./approvalSubmissionPrimitives", "approvalSubmissionText", false],
  ["./approvalSubmissionPrimitives", "assertApprovalSubmissionKeys", false],
  ["./requestPrimitives", "isRecord", false],
  ["./requestPrimitives", "nonEmptyString", false],
  ["./workerErrors", "WorkerAuthorizationError", false]
].sort(compareJson);
const expectedDeclarationDigests = {
  TemplateVisibility: "f46b67a955316a74e634d1c857908eff497aea169516bedd226c8598b9a1c78c",
  WorkerTemplatePublishInput: "7f3271ed8cee0babdc61d6ca83651139f307f03a464091fb434ae8c9befaaa82",
  templatePublishBodyKeys:
    "85d3f6e142c8e58f232c6ace21fdb30c72974ccb50c43b049076fcd1057d2254",
  templatePublishInputFromRequest: "be2f2350bd38e1f364cac00fc0f683873413188c49b514dfd291cbb9b0f65747",
  templatePublishInvalidRequest: "31442d7b84bbda6ccb1167928e5cedb5fe55d56ca860afed4e5ea90900bcdb29",
  templateVisibilities: "162ff4703085f77f576e24669e260630ff6c03e7b3dd3cd8597d5f3bff976337"
};
const expectedModuleSemanticDigest = "7fae6adfb64696ba1773ae11ce304ea43f826cfca9373ce03ce9a0ce38a0a140";
const expectedConsumerDigests = {
  templateLineageTemplateFromRow: "8919d95159fda497a305f54c3c84d5666ce5753163036ef96d03e32901d68321",
  templateVersionSnapshotFromRecord: "8127cae662d5462caece6118c0d9d2f7b3eb9941cde3719abb42283a100a0d60",
  tenantSecurityPolicyFromRow: "77fff24f2d049f66a2540a902de04239d39081c96a34a1af1a7fd34783c59eb2",
  tenantSecurityPolicyInputFromRequest: "7607a7177b392a5a655e6a4f3fda320899da0dc08a83adee7e2d428044a29b6d"
};
const expectedRouteCallDigest = "217afdfe43b22e51846c1b3bf2cbc94f79e0af9e11feee48fc15f9f27b243051";
const expectedWriteModelBridgeDigests = {
  export: "a9cc73851670ecd332e693d9bdeaff4bb21317aaf9b1c4fa5ec44251d45d9d1b",
  import: "d2c4047f8bb4673f29299cfc04d62b99aedd084442d41d89b00fc0cc0c6d40c5"
};
const expectedResolvedCounts = {
  TemplateVisibility: 23,
  WorkerTemplatePublishInput: 9,
  templatePublishInputFromRequest: 3,
  templateVisibilities: 9
};
const expectedDirectTestDigests = {
  "accepts every visibility and omits absent or blank optional organization units": "9a73d4a41bcf02d0c2d1c5c5d8ebad341142f395e0aef6509426cb0c8497fb86",
  "enforces exact text and id safety boundaries": "4b8e13d99062010af61c9faadabe78a83834701b119a6cb664fc15f15dc1e363",
  "exposes the exact template visibility vocabulary": "9f035289c539f366942bbede882969878c45da20d1b0fde0ea51cb3ca0ae0785",
  "parses the full publish input with trimmed fields and no source mutation": "13f6ab4abbfe556cbfc4d143253e39cf4c012146e35d425e7f51f97eff8fc124",
  "rejects declared and actual bodies over 4096 bytes with the Worker error identity": "42902ba05d17da9631714a8de19104d728dbbb44cad72a9a4abde4ce02b0539b",
  "rejects invalid content types, malformed JSON, and non-object roots": "5c91139912b52e948efad214841cbb6d9789644babe57d1405c2d4c30df2fc1a",
  "rejects missing required fields, invalid ids, and unknown visibility": "eb632e9a659550d4c66d121ebeb347bf5fa68b2a917d926c03deb4bcabe4055f",
  "rejects unknown, secret-shaped, and identity-shaped fields":
    "139e508fcf328da7bfc226f72ec4e8e3713c4c8a11320577435475911d016a53"
};
const expectedDirectExpectCounts = {
  "accepts every visibility and omits absent or blank optional organization units": 3,
  "enforces exact text and id safety boundaries": 3,
  "exposes the exact template visibility vocabulary": 1,
  "parses the full publish input with trimmed fields and no source mutation": 3,
  "rejects declared and actual bodies over 4096 bytes with the Worker error identity": 4,
  "rejects invalid content types, malformed JSON, and non-object roots": 1,
  "rejects missing required fields, invalid ids, and unknown visibility": 1,
  "rejects unknown, secret-shaped, and identity-shaped fields": 1
};
const expectedTestSemanticDigest =
  "d3ab9d7732d0c78b9f384f29f9b41a12151aee34869a458251d9cc50b4c65c76";
const expectedIntegrationTestDigests = {
  "blocks Worker template publish when an open policy violation covers the approval": "a728aa8f2fc5a0332cbb01da49f8780d773d9d0ee9a0b0b064364d019a4f6328",
  "keeps Worker template publish writes disabled by default": "8541127cbf44c1669ac4ef1b8ee2f9c6e83e1b7a8b4b2186dc27e24c7cb4d695",
  "publishes Worker templates through Hyperdrive with approval, policy, template, and sealed audit": "4873f1bd31aa66677de4450e647278eb2303dbb50241dabd0f1563ce68ce582f",
  "rate-limits Worker template publish before policy, template, or audit writes": "95421a1a7d337499a3a36cfe6663b8547a0eaa14c06d9019ae384db82a0224ef",
  "rejects district-wide Worker template publish for non tenant-wide actors": "c813d3fd649c7cdb7f38910d986c9b1bf23508e1db043ee6ed50163931a93965",
  "rejects secret-shaped Worker template publish bodies before PostgreSQL":
    "921c6769a1b07bb62283527d3bd8bfccd29170f5017b30bf253608895e9077b8",
  "rejects Worker template publish when the approved approval was already used": "75a8be8ec47f5f51b61bcd8410b7e0e7f57560912a40302b3cec13449c43b4c0",
  "requires DB-backed session authority before Worker template publish writes persist":
    "41aebfe235a26209ab927c631e5c7dc719d27527f950e9fc1def61fb21a31559",
  "requires template.publish before Worker template publish writes persist": "7129c688b8023cf2c195ff500cac7d9953f5eca5d03a103ee580dc4da8a95db9",
  "rolls back Worker template publish when template persistence fails": "7f266f1327b4787fa7d15b93b6471ee751f32d81ca5bd77151b36b07d97de1f8"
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
  if (ts.isIdentifier(name)) {
    result.push(name);
    return result;
  }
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
    if (ts.isFunctionDeclaration(statement) && statement.name) result.set(statement.name.text, statement);
    if (ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement) ||
        ts.isClassDeclaration(statement) || ts.isEnumDeclaration(statement) ||
        ts.isModuleDeclaration(statement)) {
      if (statement.name && ts.isIdentifier(statement.name)) result.set(statement.name.text, statement);
    }
    if (ts.isVariableStatement(statement)) for (const declaration of statement.declarationList.declarations) {
      for (const name of bindingIdentifiers(declaration.name)) result.set(name.text, declaration);
    }
  }
  return result;
}

function exportManifest(sourceFile) {
  const values = [];
  const types = [];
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
    if (statement.modifiers.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword)) {
      values.push("default");
    }
    if (ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement)) types.push(statement.name.text);
    if (ts.isClassDeclaration(statement) || ts.isEnumDeclaration(statement)) {
      if (statement.name) {
        types.push(statement.name.text);
        values.push(statement.name.text);
      }
    }
    if (ts.isModuleDeclaration(statement) && ts.isIdentifier(statement.name)) {
      types.push(statement.name.text);
      values.push(statement.name.text);
    }
    if (ts.isFunctionDeclaration(statement) && statement.name) values.push(statement.name.text);
    if (ts.isVariableStatement(statement)) for (const declaration of statement.declarationList.declarations) {
      values.push(...bindingIdentifiers(declaration.name).map((name) => name.text));
    }
  }
  return { types: types.sort(), values: values.sort() };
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

function namedFunctionDigests(sourceFile, names) {
  const expected = new Set(names);
  const matches = Object.fromEntries(names.map((name) => [name, []]));
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name && expected.has(node.name.text)) {
      matches[node.name.text].push(node);
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return Object.fromEntries(Object.entries(matches).map(([name, nodes]) => [
    name,
    nodes.length === 1 ? nodeDigest(nodes[0], sourceFile) : undefined
  ]));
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

function isNodeModuleLoaderFactoryImport(node) {
  if (!ts.isImportDeclaration(node) || !ts.isStringLiteral(node.moduleSpecifier) ||
      !["module", "node:module"].includes(node.moduleSpecifier.text) ||
      !node.importClause) return false;
  if (node.importClause.name) return true;
  if (node.importClause.namedBindings && ts.isNamespaceImport(node.importClause.namedBindings)) {
    return true;
  }
  return Boolean(node.importClause.namedBindings &&
    ts.isNamedImports(node.importClause.namedBindings) &&
    node.importClause.namedBindings.elements.some((element) =>
      (element.propertyName?.text ?? element.name.text) === "createRequire"));
}

function isNodeModuleImportEquals(node) {
  return ts.isImportEqualsDeclaration(node) &&
    ts.isExternalModuleReference(node.moduleReference) &&
    node.moduleReference.expression &&
    ts.isStringLiteral(node.moduleReference.expression) &&
    ["module", "node:module"].includes(node.moduleReference.expression.text);
}

function moduleAccesses(sourceFile, fragment) {
  const accesses = [];
  const initializers = new Map();
  const functions = new Map();
  const memberFunctions = new Map();
  const createRequireAliases = new Set();
  function unwrap(node) {
    while (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) ||
      ts.isTypeAssertionExpression(node) || ts.isSatisfiesExpression(node) ||
      ts.isNonNullExpression(node)) node = node.expression;
    return node;
  }
  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier) ||
        !["module", "node:module"].includes(statement.moduleSpecifier.text) ||
        !statement.importClause?.namedBindings ||
        !ts.isNamedImports(statement.importClause.namedBindings)) continue;
    for (const element of statement.importClause.namedBindings.elements) {
      if ((element.propertyName?.text ?? element.name.text) === "createRequire") {
        createRequireAliases.add(element.name.text);
      }
    }
  }
  function collect(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const values = initializers.get(node.name.text) ?? [];
      values.push(node.initializer);
      initializers.set(node.name.text, values);
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        ts.isIdentifier(node.left)) {
      const values = initializers.get(node.left.text) ?? [];
      values.push(node.right);
      initializers.set(node.left.text, values);
    }
    if (ts.isFunctionDeclaration(node) && node.name) functions.set(node.name.text, node);
    if (ts.isMethodDeclaration(node) || ts.isGetAccessorDeclaration(node) ||
        ts.isSetAccessorDeclaration(node) || ts.isPropertyAssignment(node)) {
      const name = ts.isIdentifier(node.name) || ts.isStringLiteral(node.name) ||
        ts.isNoSubstitutionTemplateLiteral(node.name) ? node.name.text : undefined;
      const candidate = ts.isPropertyAssignment(node) ? node.initializer : node;
      if (name && (ts.isFunctionExpression(candidate) || ts.isArrowFunction(candidate) ||
          ts.isMethodDeclaration(candidate) || ts.isGetAccessorDeclaration(candidate) ||
          ts.isSetAccessorDeclaration(candidate))) {
        const values = memberFunctions.get(name) ?? [];
        values.push(candidate);
        memberFunctions.set(name, values);
      }
    }
    ts.forEachChild(node, collect);
  }
  collect(sourceFile);
  function staticStrings(input, seen = new Set()) {
    const node = unwrap(input);
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      return staticStrings(node.left, seen).flatMap((left) =>
        staticStrings(node.right, seen).map((right) => left + right));
    }
    if (ts.isConditionalExpression(node)) {
      return [...staticStrings(node.whenTrue, seen), ...staticStrings(node.whenFalse, seen)];
    }
    if (!ts.isIdentifier(node) || seen.has(node.text)) return [];
    const next = new Set([...seen, node.text]);
    return (initializers.get(node.text) ?? []).flatMap((initializer) => staticStrings(initializer, next));
  }
  function propertyName(node) {
    if (ts.isPropertyAccessExpression(node)) return node.name.text;
    if (ts.isElementAccessExpression(node) && node.argumentExpression) {
      const values = staticStrings(node.argumentExpression);
      return values.length === 1 ? values[0] : undefined;
    }
    return undefined;
  }
  function isModuleRequire(node) {
    return (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) &&
      propertyName(node) === "require" && ts.isIdentifier(unwrap(node.expression)) &&
      unwrap(node.expression).text === "module";
  }
  function returnedExpressions(node) {
    if (!node) return [];
    if (ts.isArrowFunction(node) && !ts.isBlock(node.body)) return [node.body];
    const result = [];
    const body = ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) ||
      ts.isArrowFunction(node) || ts.isMethodDeclaration(node) ||
      ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node)
      ? node.body : undefined;
    if (!body) return result;
    function visit(current) {
      if (current !== body && (ts.isFunctionDeclaration(current) || ts.isFunctionExpression(current) ||
        ts.isArrowFunction(current))) return;
      if (ts.isReturnStatement(current) && current.expression) result.push(current.expression);
      ts.forEachChild(current, visit);
    }
    visit(body);
    return result;
  }
  function loader(input, seen = new Set()) {
    const node = unwrap(input);
    if (seen.has(node)) return false;
    const next = new Set([...seen, node]);
    if (ts.isIdentifier(node) && node.text === "require") return true;
    if (ts.isIdentifier(node) && createRequireAliases.has(node.text)) return true;
    if (isModuleRequire(node)) return true;
    if (ts.isFunctionExpression(node) || ts.isArrowFunction(node) ||
        ts.isMethodDeclaration(node) || ts.isGetAccessorDeclaration(node) ||
        ts.isSetAccessorDeclaration(node)) {
      return returnedExpressions(node).some((expression) => loader(expression, next));
    }
    if (ts.isIdentifier(node)) {
      return (initializers.get(node.text) ?? []).some((initializer) =>
        loader(initializer, next) ||
        returnedExpressions(initializer).some((expression) => loader(expression, next))) ||
        returnedExpressions(functions.get(node.text)).some((expression) => loader(expression, next));
    }
    if ((ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) &&
        ["apply", "bind", "call"].includes(propertyName(node) ?? "")) return loader(node.expression, next);
    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      return (memberFunctions.get(propertyName(node) ?? "") ?? []).some((member) =>
        loader(member, next));
    }
    if (ts.isCallExpression(node) && loader(node.expression, next)) return true;
    if (ts.isConditionalExpression(node)) return loader(node.whenTrue, next) || loader(node.whenFalse, next);
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.CommaToken) {
      return loader(node.right, next);
    }
    return false;
  }
  function loaderArguments(node) {
    if (node.expression.kind === ts.SyntaxKind.ImportKeyword) return node.arguments[0] ? [node.arguments[0]] : [];
    if (!loader(node.expression)) return [];
    return [...node.arguments].flatMap((argument) =>
      ts.isArrayLiteralExpression(unwrap(argument))
        ? [...unwrap(argument).elements].map((element) => ts.isSpreadElement(element) ? element.expression : element)
        : [argument]);
  }
  function visit(node) {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier) && node.moduleSpecifier.text.includes(fragment)) {
      accesses.push({ kind: ts.isImportDeclaration(node) ? "static_import" : "export", value: node.moduleSpecifier.text });
    }
    if (isNodeModuleLoaderFactoryImport(node) || isNodeModuleImportEquals(node)) {
      const value = ts.isImportDeclaration(node)
        ? node.moduleSpecifier.text
        : node.moduleReference.expression.text;
      accesses.push({ kind: "loader_factory", value });
    }
    if (ts.isCallExpression(node) &&
        (node.expression.kind === ts.SyntaxKind.ImportKeyword || loader(node.expression))) {
      const values = loaderArguments(node).flatMap((argument) => staticStrings(argument));
      accesses.push({ kind: "loader", value: values[0] });
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return accesses;
}

function writeModelBridgeEvidence(sourceFile) {
  const imports = sourceFile.statements.filter(ts.isImportDeclaration).filter((statement) =>
    ts.isStringLiteral(statement.moduleSpecifier) && statement.moduleSpecifier.text === writeModelModuleSpecifier);
  const exports = sourceFile.statements.filter(ts.isExportDeclaration).filter((statement) =>
    statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier) &&
    statement.moduleSpecifier.text === writeModelModuleSpecifier);
  const names = (statement) => statement.exportClause && ts.isNamedExports(statement.exportClause)
    ? statement.exportClause.elements.map((element) => element.propertyName?.text ?? element.name.text).sort()
    : statement.importClause?.namedBindings && ts.isNamedImports(statement.importClause.namedBindings)
      ? statement.importClause.namedBindings.elements.map((element) => element.propertyName?.text ?? element.name.text).sort()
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

function sourceEvidence({ moduleSource, rootDir, workerSource, writeModelSource }) {
  const moduleAst = ast(moduleSource, moduleFilePath, rootDir);
  const workerAst = ast(workerSource, workerFilePath, rootDir);
  const writeModelAst = ast(writeModelSource, writeModelFilePath, rootDir);
  const moduleDeclarations = declarations(moduleAst);
  const workerDeclarations = declarations(workerAst);
  const writeModelDeclarations = declarations(writeModelAst);
  const failures = [];
  const actualDigests = Object.fromEntries(Object.keys(expectedDeclarationDigests).map((name) => [
    name,
    nodeDigest(moduleDeclarations.get(name), moduleAst)
  ]));
  const consumerDigests = namedFunctionDigests(workerAst, Object.keys(expectedConsumerDigests));
  const routeCallDigest = namedCallDigest(workerAst, "registerWorkerTemplatePublishWriteRoutes");
  const bridge = writeModelBridgeEvidence(writeModelAst);
  const shellImports = workerAst.statements.filter(ts.isImportDeclaration).filter((statement) =>
    ts.isStringLiteral(statement.moduleSpecifier) && statement.moduleSpecifier.text === moduleSpecifier);
  const shellNames = shellImports.flatMap((statement) => statement.importClause?.namedBindings &&
    ts.isNamedImports(statement.importClause.namedBindings)
    ? statement.importClause.namedBindings.elements.map((element) => ({
        imported: element.propertyName?.text ?? element.name.text,
        local: element.name.text,
        typeOnly: Boolean(statement.importClause.isTypeOnly || element.isTypeOnly)
      })).sort(compareJson) : []);
  const expectedShellNames = [
    { imported: "TemplateVisibility", local: "TemplateVisibility", typeOnly: true },
    { imported: "templatePublishInputFromRequest", local: "templatePublishInputFromRequest", typeOnly: false },
    { imported: "templateVisibilities", local: "templateVisibilities", typeOnly: false }
  ].sort(compareJson);
  const forbiddenShellDeclarations = [
    "TemplateVisibility",
    "WorkerTemplatePublishInput",
    "approvalSubmissionId",
    "approvalSubmissionOptionalId",
    "approvalSubmissionText",
    "assertApprovalSubmissionKeys",
    "templatePublishBodyKeys",
    "templatePublishInputFromRequest",
    "templateVisibilities"
  ];
  const approvalImportForbiddenNames = new Set([
    "approvalSubmissionId",
    "approvalSubmissionOptionalId",
    "approvalSubmissionText",
    "assertApprovalSubmissionKeys"
  ]);
  const staleApprovalImports = workerAst.statements.filter(ts.isImportDeclaration).flatMap((statement) =>
    statement.importClause?.namedBindings && ts.isNamedImports(statement.importClause.namedBindings)
      ? statement.importClause.namedBindings.elements.filter((element) =>
          approvalImportForbiddenNames.has(element.propertyName?.text ?? element.name.text)) : []);
  const workerAccesses = moduleAccesses(workerAst, "templatePublishPrimitives");
  const writeModelAccesses = moduleAccesses(writeModelAst, "templatePublishPrimitives");
  if (moduleAst.parseDiagnostics.length || workerAst.parseDiagnostics.length || writeModelAst.parseDiagnostics.length) failures.push("source_syntax_invalid");
  if (JSON.stringify(exportManifest(moduleAst)) !== JSON.stringify({ types: typeExports, values: valueExports })) failures.push("export_manifest_invalid");
  if (JSON.stringify(importRecords(moduleAst)) !== JSON.stringify(expectedImports)) failures.push("module_import_manifest_invalid");
  if (shellImports.length !== 1 || JSON.stringify(shellNames) !== JSON.stringify(expectedShellNames)) failures.push("shell_import_manifest_invalid");
  if (workerAccesses.length !== 1 || workerAccesses[0].kind !== "static_import" || workerAccesses[0].value !== moduleSpecifier) failures.push("shell_module_access_invalid");
  if (writeModelAccesses.length !== 2 || !writeModelAccesses.some((item) => item.kind === "static_import") ||
      !writeModelAccesses.some((item) => item.kind === "export")) failures.push("write_model_module_access_invalid");
  if (forbiddenShellDeclarations.some((name) => workerDeclarations.has(name)) || staleApprovalImports.length) failures.push("duplicate_shell_owner");
  if (writeModelDeclarations.has("TemplateVisibility") || writeModelDeclarations.has("WorkerTemplatePublishInput")) failures.push("duplicate_write_model_type_owner");
  if (bindingWrites(moduleAst, valueExports).length || bindingWrites(workerAst, valueExports).length) failures.push("binding_write_invalid");
  for (const [name, digest] of Object.entries(expectedDeclarationDigests)) {
    if (actualDigests[name] !== digest) failures.push(`module_declaration_invalid:${name}`);
  }
  if (!recordsEqual(consumerDigests, expectedConsumerDigests)) failures.push("consumer_declaration_manifest_invalid");
  if (routeCallDigest !== expectedRouteCallDigest) failures.push("route_call_manifest_invalid");
  if (bridge.importDigest !== expectedWriteModelBridgeDigests.import ||
      bridge.exportDigest !== expectedWriteModelBridgeDigests.export ||
      !bridge.importTypeOnly || !bridge.exportTypeOnly ||
      JSON.stringify(bridge.importNames) !== JSON.stringify(typeExports) ||
      JSON.stringify(bridge.exportNames) !== JSON.stringify(typeExports)) failures.push("write_model_type_bridge_invalid");
  return {
    actualDigests,
    bridge,
    consumerDigests,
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
    const counts = Object.fromEntries([...valueExports, ...typeExports].map((name) => [name, 0]));
    const locations = Object.fromEntries([...valueExports, ...typeExports].map((name) => [name, []]));
    const references = [];
    const dynamicAccesses = [];
    const semanticCloneFailures = [];
    const ownedDeclarations = Object.fromEntries(
      Object.keys(expectedOwnedDeclarationManifest).map((name) => [name, []])
    );
    const allowedOwnerSymbols = Object.fromEntries(
      Object.keys(expectedOwnedDeclarationManifest).map((name) => [name, new Set()])
    );
    const alternateExportFailures = [];
    const importOwnerFailures = [];
    const options = program.getCompilerOptions();
    const unalias = (symbol) => symbol && (symbol.flags & ts.SymbolFlags.Alias) ? checker.getAliasedSymbol(symbol) : symbol;
    const assignedExpressions = new Map();
    for (const sourceFile of program.getSourceFiles()) {
      const relative = path.relative(rootDir, sourceFile.fileName);
      if (!relative.startsWith(`cloudflare${path.sep}`) || relative.endsWith(".test.ts") ||
          relative.endsWith(".d.ts")) continue;
      function collectAssignments(node) {
        if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
            ts.isIdentifier(node.left)) {
          const symbol = checker.getSymbolAtLocation(node.left);
          if (symbol) {
            const values = assignedExpressions.get(symbol) ?? [];
            values.push(node.right);
            assignedExpressions.set(symbol, values);
          }
        }
        ts.forEachChild(node, collectAssignments);
      }
      collectAssignments(sourceFile);
    }
    function resolves(specifier, containingFile) {
      const resolved = ts.resolveModuleName(specifier, containingFile, options, ts.sys).resolvedModule?.resolvedFileName;
      return Boolean(resolved && path.resolve(resolved).replace(/\.d\.ts$/, ".ts") === canonicalPath);
    }
    function unwrap(node) {
      while (node && (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) ||
        ts.isTypeAssertionExpression(node) || ts.isSatisfiesExpression(node) ||
        ts.isNonNullExpression(node))) node = node.expression;
      return node;
    }
    function staticStrings(input, seen = new Set()) {
      const node = unwrap(input);
      if (!node) return [];
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
        return staticStrings(node.left, seen).flatMap((left) =>
          staticStrings(node.right, seen).map((right) => left + right));
      }
      if (ts.isConditionalExpression(node)) {
        return [...staticStrings(node.whenTrue, seen), ...staticStrings(node.whenFalse, seen)];
      }
      if (!ts.isIdentifier(node)) return [];
      const symbol = checker.getSymbolAtLocation(node);
      if (!symbol || seen.has(symbol)) return [];
      const next = new Set([...seen, symbol]);
      return (symbol.declarations ?? []).flatMap((declaration) =>
        ts.isVariableDeclaration(declaration) && declaration.initializer
          ? staticStrings(declaration.initializer, next) : []);
    }
    function propertyName(node) {
      if (ts.isPropertyAccessExpression(node)) return node.name.text;
      if (ts.isElementAccessExpression(node) && node.argumentExpression) {
        const values = staticStrings(node.argumentExpression);
        return values.length === 1 ? values[0] : undefined;
      }
      return undefined;
    }
    function isModuleRequire(node) {
      const expression = (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node))
        ? unwrap(node.expression) : undefined;
      return Boolean(expression && propertyName(node) === "require" &&
        ts.isIdentifier(expression) && expression.text === "module");
    }
    function isCreateRequireAlias(node) {
      if (!ts.isIdentifier(node)) return false;
      const symbol = checker.getSymbolAtLocation(node);
      return Boolean(symbol?.declarations?.some((declaration) => {
        if (!ts.isImportSpecifier(declaration) ||
            (declaration.propertyName?.text ?? declaration.name.text) !== "createRequire") return false;
        let parent = declaration.parent;
        while (parent && !ts.isImportDeclaration(parent)) parent = parent.parent;
        return Boolean(parent && ts.isStringLiteral(parent.moduleSpecifier) &&
          ["module", "node:module"].includes(parent.moduleSpecifier.text));
      }));
    }
    function returnedExpressions(declaration) {
      if (!declaration) return [];
      if (ts.isPropertyAssignment(declaration)) return returnedExpressions(declaration.initializer);
      if ((ts.isArrowFunction(declaration) || ts.isFunctionExpression(declaration)) &&
          !ts.isBlock(declaration.body)) return [declaration.body];
      const body = ts.isFunctionDeclaration(declaration) || ts.isFunctionExpression(declaration) ||
        ts.isArrowFunction(declaration) || ts.isMethodDeclaration(declaration) ||
        ts.isGetAccessorDeclaration(declaration) || ts.isSetAccessorDeclaration(declaration)
        ? declaration.body : undefined;
      if (!body) return [];
      const result = [];
      function visit(node) {
        if (node !== body && (ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) ||
          ts.isArrowFunction(node))) return;
        if (ts.isReturnStatement(node) && node.expression) result.push(node.expression);
        ts.forEachChild(node, visit);
      }
      visit(body);
      return result;
    }
    function requireDerived(input, seen = new Set()) {
      const node = unwrap(input);
      if (!node) return false;
      if (seen.has(node)) return false;
      const nextSeen = new Set([...seen, node]);
      if (ts.isIdentifier(node) && node.text === "require") return true;
      if (isCreateRequireAlias(node)) return true;
      if (isModuleRequire(node)) return true;
      if (ts.isFunctionExpression(node) || ts.isArrowFunction(node) ||
          ts.isMethodDeclaration(node) || ts.isGetAccessorDeclaration(node) ||
          ts.isSetAccessorDeclaration(node)) {
        return returnedExpressions(node).some((expression) => requireDerived(expression, nextSeen));
      }
      if ((ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) &&
          ["apply", "bind", "call"].includes(propertyName(node) ?? "")) {
        return requireDerived(node.expression, nextSeen);
      }
      if (ts.isCallExpression(node) && requireDerived(node.expression, nextSeen)) return true;
      if (ts.isConditionalExpression(node)) {
        return requireDerived(node.whenTrue, nextSeen) || requireDerived(node.whenFalse, nextSeen);
      }
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.CommaToken) {
        return requireDerived(node.right, nextSeen);
      }
      const symbol = checker.getSymbolAtLocation(node);
      if (!symbol || nextSeen.has(symbol)) return false;
      const next = new Set([...nextSeen, symbol]);
      return (assignedExpressions.get(symbol) ?? []).some((expression) =>
        requireDerived(expression, next)) || (symbol.declarations ?? []).some((declaration) =>
        (ts.isVariableDeclaration(declaration) && declaration.initializer &&
          requireDerived(declaration.initializer, next)) ||
        returnedExpressions(declaration).some((expression) => requireDerived(expression, next)));
    }
    function contractOwnerIdentifiers(node) {
      if (ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node) ||
          ts.isClassDeclaration(node) || ts.isFunctionDeclaration(node) ||
          ts.isEnumDeclaration(node) || ts.isModuleDeclaration(node)) {
        return node.name && ts.isIdentifier(node.name) ? [node.name] : [];
      }
      if (ts.isVariableDeclaration(node)) return bindingIdentifiers(node.name);
      return [];
    }
    const publishFields = [
      "approvalId",
      "gradeBand",
      "organizationUnitId",
      "title",
      "visibility"
    ];
    const visibilityVocabulary = ["district", "private", "school"];
    const allowedVisibilityTypeOwners = new Set([
      "cloudflare/api-worker/assignmentWriteModel.ts:TemplateVisibility",
      "cloudflare/api-worker/idpDirectoryWriteModel.ts:TemplateVisibility",
      "cloudflare/api-worker/templatePublishPrimitives.ts:TemplateVisibility",
      "cloudflare/api-worker/tenantSettingsWriteModel.ts:TemplateVisibility"
    ]);
    function collectionStringValues(input, seen = new Set()) {
      const candidate = unwrap(input);
      if (!candidate) return [];
      if (ts.isStringLiteral(candidate) || ts.isNoSubstitutionTemplateLiteral(candidate)) {
        return [candidate.text];
      }
      if (ts.isArrayLiteralExpression(candidate)) {
        return [...new Set(candidate.elements.flatMap((element) =>
          ts.isSpreadElement(element)
            ? collectionStringValues(element.expression, seen)
            : collectionStringValues(element, seen)))].sort();
      }
      if (ts.isNewExpression(candidate) && ts.isIdentifier(candidate.expression) &&
          candidate.expression.text === "Set" && candidate.arguments?.length === 1) {
        return collectionStringValues(candidate.arguments[0], seen);
      }
      if (!ts.isIdentifier(candidate)) return [];
      const observed = checker.getSymbolAtLocation(candidate);
      const symbol = unalias(observed);
      if (!symbol || seen.has(symbol)) return [];
      const next = new Set([...seen, symbol]);
      return [...new Set([
        ...(assignedExpressions.get(observed) ?? []).flatMap((expression) =>
          collectionStringValues(expression, next)),
        ...(assignedExpressions.get(symbol) ?? []).flatMap((expression) =>
          collectionStringValues(expression, next)),
        ...(symbol.declarations ?? []).flatMap((declaration) =>
          ts.isVariableDeclaration(declaration) && declaration.initializer
            ? collectionStringValues(declaration.initializer, next)
            : [])
      ])].sort();
    }
    function syntaxPropertyNames(node) {
      const names = [];
      function visit(current) {
        if (current !== node && (ts.isFunctionDeclaration(current) ||
            ts.isFunctionExpression(current) || ts.isArrowFunction(current) ||
            ts.isMethodDeclaration(current))) return;
        if (ts.isPropertyAccessExpression(current)) names.push(current.name.text);
        if (ts.isElementAccessExpression(current) && current.argumentExpression &&
            (ts.isStringLiteral(current.argumentExpression) ||
              ts.isNoSubstitutionTemplateLiteral(current.argumentExpression))) {
          names.push(current.argumentExpression.text);
        }
        ts.forEachChild(current, visit);
      }
      visit(node);
      return new Set(names);
    }
    function declaredProperties(node) {
      const members = ts.isInterfaceDeclaration(node)
        ? node.members
        : ts.isTypeAliasDeclaration(node) && ts.isTypeLiteralNode(node.type)
          ? node.type.members
          : [];
      return members.flatMap((member) => {
        const name = member.name;
        return name && (ts.isIdentifier(name) || ts.isStringLiteral(name) ||
          ts.isNoSubstitutionTemplateLiteral(name)) ? [name.text] : [];
      }).sort();
    }
    function unionVocabulary(node) {
      if (!ts.isTypeAliasDeclaration(node) || !ts.isUnionTypeNode(node.type)) return [];
      return node.type.types.flatMap((type) =>
        ts.isLiteralTypeNode(type) && ts.isStringLiteral(type.literal)
          ? [type.literal.text] : []).sort();
    }
    function sameStrings(left, right) {
      return JSON.stringify(left) === JSON.stringify([...right].sort());
    }
    function declarationOwner(relative, node) {
      const names = contractOwnerIdentifiers(node);
      return names.length === 1 ? `${relative}:${names[0].text}` : undefined;
    }
    function inspectSemanticClone(relative, node) {
      if (ts.isVariableDeclaration(node) && node.initializer) {
        const values = collectionStringValues(node.initializer);
        const identifier = ts.isIdentifier(node.name) ? node.name.text : undefined;
        if (sameStrings(values, publishFields) &&
            !(relative === moduleFilePath && identifier === "templatePublishBodyKeys")) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:publish_body_keys`);
        }
        if (values.length === 3 && values.includes("private") && values.includes("school") &&
            !(relative === moduleFilePath && identifier === "templateVisibilities") &&
            !(relative === "cloudflare/api-worker/snapshotReadModel.ts" &&
              identifier === "templateVisibilities")) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:visibility_vocabulary`);
        }
      }
      if (ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node)) {
        const properties = declaredProperties(node);
        if (sameStrings(properties, publishFields) &&
            declarationOwner(relative, node) !==
              `${moduleFilePath}:WorkerTemplatePublishInput`) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:publish_input_contract`);
        }
        const vocabulary = unionVocabulary(node);
        if (sameStrings(vocabulary, visibilityVocabulary) &&
            !allowedVisibilityTypeOwners.has(declarationOwner(relative, node))) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:visibility_type`);
        }
      }
      if (ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) ||
          ts.isArrowFunction(node) || ts.isMethodDeclaration(node)) {
        const names = syntaxPropertyNames(node);
        const publishFieldCount = publishFields.filter((name) => names.has(name)).length;
        const hasRequestParameter = node.parameters.some((parameter) =>
          parameter.type?.getText(parameter.getSourceFile()) === "Request" ||
          checker.typeToString(checker.getTypeAtLocation(parameter)) === "Request");
        const hasRequestBodySink = ["arrayBuffer", "blob", "formData", "json", "text"]
          .some((name) => names.has(name));
        if (publishFieldCount >= 4 && (hasRequestParameter || hasRequestBodySink) &&
            declarationOwner(relative, node) !==
              `${moduleFilePath}:templatePublishInputFromRequest`) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:publish_request_parser`);
        }
      }
    }
    for (const sourceFile of program.getSourceFiles()) {
      const relative = path.relative(rootDir, sourceFile.fileName);
      if (!relative.startsWith(`cloudflare${path.sep}`) || relative.endsWith(".test.ts") || relative.endsWith(".d.ts")) continue;
      function visit(node) {
        inspectSemanticClone(relative, node);
        for (const owner of contractOwnerIdentifiers(node)) {
          if (!Object.hasOwn(ownedDeclarations, owner.text)) continue;
          const ownerKey = `${relative}:${ts.SyntaxKind[node.kind]}`;
          ownedDeclarations[owner.text].push(ownerKey);
          if (expectedOwnedDeclarationManifest[owner.text].includes(ownerKey)) {
            const symbol = unalias(checker.getSymbolAtLocation(owner));
            if (symbol) allowedOwnerSymbols[owner.text].add(symbol);
          }
        }
        if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier &&
            ts.isStringLiteral(node.moduleSpecifier) && resolves(node.moduleSpecifier.text, sourceFile.fileName)) {
          references.push(`${relative}:${ts.SyntaxKind[node.kind]}:${node.moduleSpecifier.text}`);
        }
        if (isNodeModuleLoaderFactoryImport(node) || isNodeModuleImportEquals(node)) {
          dynamicAccesses.push(`${relative}:${node.getStart(sourceFile)}:createRequire`);
        }
        if (ts.isCallExpression(node) &&
            (node.expression.kind === ts.SyntaxKind.ImportKeyword || requireDerived(node.expression))) {
          dynamicAccesses.push(`${relative}:${node.getStart(sourceFile)}`);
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
        ts.forEachChild(node, visit);
      }
      visit(sourceFile);
    }
    for (const sourceFile of program.getSourceFiles()) {
      const relative = path.relative(rootDir, sourceFile.fileName);
      if (!relative.startsWith(`cloudflare${path.sep}`) || relative.endsWith(".test.ts") ||
          relative.endsWith(".d.ts")) continue;
      const sourceModule = checker.getSymbolAtLocation(sourceFile);
      if (!sourceModule) continue;
      for (const exported of checker.getExportsOfModule(sourceModule)) {
        if (!Object.hasOwn(allowedOwnerSymbols, exported.name)) continue;
        const target = unalias(exported);
        if (!allowedOwnerSymbols[exported.name].has(target)) {
          alternateExportFailures.push(`${relative}:${exported.name}`);
        }
      }
    }
    const expectedOwners = {
      WorkerAuthorizationError: "cloudflare/api-worker/workerErrors.ts",
      approvalSubmissionId: "cloudflare/api-worker/approvalSubmissionPrimitives.ts",
      approvalSubmissionOptionalId: "cloudflare/api-worker/approvalSubmissionPrimitives.ts",
      approvalSubmissionText: "cloudflare/api-worker/approvalSubmissionPrimitives.ts",
      assertApprovalSubmissionKeys: "cloudflare/api-worker/approvalSubmissionPrimitives.ts",
      isRecord: "cloudflare/api-worker/requestPrimitives.ts",
      nonEmptyString: "cloudflare/api-worker/requestPrimitives.ts"
    };
    for (const statement of canonicalSource.statements) {
      if (!ts.isImportDeclaration(statement) || !statement.importClause?.namedBindings ||
          !ts.isNamedImports(statement.importClause.namedBindings)) continue;
      for (const element of statement.importClause.namedBindings.elements) {
        if (!Object.hasOwn(expectedOwners, element.name.text)) continue;
        const symbol = unalias(checker.getSymbolAtLocation(element.name));
        const owners = [...new Set((symbol?.declarations ?? []).map((declaration) =>
          path.relative(rootDir, declaration.getSourceFile().fileName)))];
        if (owners.length !== 1 || owners[0] !== expectedOwners[element.name.text] ||
            statement.importClause.isTypeOnly || element.isTypeOnly) importOwnerFailures.push(element.name.text);
      }
    }
    references.sort();
    dynamicAccesses.sort();
    semanticCloneFailures.sort();
    for (const owners of Object.values(ownedDeclarations)) owners.sort();
    const expectedReferences = [
      `${governanceModuleFilePath}:ImportDeclaration:./templatePublishPrimitives`,
      `${workerFilePath}:ImportDeclaration:${moduleSpecifier}`,
      `${writeModelFilePath}:ExportDeclaration:${writeModelModuleSpecifier}`,
      `${writeModelFilePath}:ImportDeclaration:${writeModelModuleSpecifier}`
    ].sort();
    return {
      counts,
      alternateExportFailures: alternateExportFailures.sort(),
      dynamicAccesses,
      importOwnerFailures,
      locations,
      ownedDeclarations,
      references,
      semanticCloneFailures,
      valid: recordsEqual(counts, expectedResolvedCounts) && dynamicAccesses.length === 0 &&
        semanticCloneFailures.length === 0 && alternateExportFailures.length === 0 &&
        importOwnerFailures.length === 0 &&
        recordsEqual(ownedDeclarations, expectedOwnedDeclarationManifest) &&
        JSON.stringify(references) === JSON.stringify(expectedReferences)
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
    const loaderPath = path.resolve(rootDir, "cloudflare/api-worker/template-publish-loader-negative-fixture.ts");
    const interfacePath = path.resolve(rootDir, "cloudflare/api-worker/template-publish-interface-negative-fixture.ts");
    const functionPath = path.resolve(rootDir, "cloudflare/api-worker/template-publish-function-negative-fixture.ts");
    const alternatePath = path.resolve(rootDir, "cloudflare/api-worker/template-publish-alternate-owner-negative-fixture.ts");
    const destructuredPath = path.resolve(rootDir, "cloudflare/api-worker/template-publish-destructured-owner-negative-fixture.ts");
    const aliasedExportPath = path.resolve(rootDir, "cloudflare/api-worker/template-publish-aliased-export-negative-fixture.ts");
    const renamedClonePath = path.resolve(rootDir, "cloudflare/api-worker/template-publish-renamed-clone-negative-fixture.ts");
    const composedClonePath = path.resolve(rootDir, "cloudflare/api-worker/template-publish-composed-clone-negative-fixture.ts");
    const unrelatedFormatterPath = path.resolve(rootDir, "cloudflare/api-worker/template-publish-unrelated-formatter-stability-fixture.ts");
    const virtualSources = new Map([
      [loaderPath, `
import { createRequire as createHiddenTemplateRequire } from "node:module";
import * as hiddenNodeModule from "node:module";
export {};
const loadPublish = require;
const publishPrefix = "./templatePublish";
const publishPath = publishPrefix + "Primitives";
loadPublish(publishPath);
void import(publishPath);
const boundPublish = require.bind(null);
boundPublish(publishPath);
require.call(null, publishPath);
function hiddenTemplatePublishLoader(value: string) { return require(value); }
function dormantTemplatePublishLoad() { return hiddenTemplatePublishLoader(publishPath); }
function dormantModuleTemplateLoad() { return module.require(publishPath); }
const hiddenArrowTemplateLoad = (value: string) => require(value);
const hiddenExpressionTemplateLoad = function (value: string) { return require(value); };
const hiddenMethodTemplateLoad = { load(value: string) { return require(value); } };
const hiddenPropertyTemplateLoad = { load: (value: string) => require(value) };
let hiddenAssignedTemplateLoad: (value: string) => unknown;
hiddenAssignedTemplateLoad = (value: string) => require(value);
const hiddenCreatedTemplateRequire = createHiddenTemplateRequire(import.meta.url);
const hiddenNamespaceTemplateRequire = hiddenNodeModule.createRequire(import.meta.url);
hiddenArrowTemplateLoad(publishPath);
hiddenExpressionTemplateLoad(publishPath);
hiddenMethodTemplateLoad.load(publishPath);
hiddenPropertyTemplateLoad.load(publishPath);
hiddenAssignedTemplateLoad(publishPath);
hiddenCreatedTemplateRequire(publishPath);
hiddenNamespaceTemplateRequire(publishPath);
const recursiveTemplateLoader: { load(value: string): unknown } = {
  load(value: string): unknown { return recursiveTemplateLoader.load(value); }
};
recursiveTemplateLoader.load(publishPath);
dormantTemplatePublishLoad;
dormantModuleTemplateLoad;
`],
      [interfacePath, "export interface WorkerTemplatePublishInput { drift: true }\n"],
      [functionPath, "export function WorkerTemplatePublishInput() { return { drift: true }; }\n"],
      [alternatePath, `
export type TemplateVisibility = "public";
export const templateVisibilities = new Set<TemplateVisibility>(["public"]);
export const templatePublishBodyKeys = new Set(["drift"]);
export function templatePublishInvalidRequest() { return new Error("drift"); }
export async function templatePublishInputFromRequest(_request: Request) { return { drift: true }; }
`],
      [destructuredPath, `
const alternateOwners = {
  templatePublishInputFromRequest: async (_request: Request) => ({ drift: true }),
  templateVisibilities: new Set(["public"])
};
export const { templatePublishInputFromRequest, templateVisibilities } = alternateOwners;
`],
      [aliasedExportPath, `
const alternateParser = async (_request: Request) => ({ drift: true });
const alternateVisibilities = new Set(["public"]);
export {
  alternateParser as templatePublishInputFromRequest,
  alternateVisibilities as templateVisibilities
};
`],
      [renamedClonePath, `
const renamedPublishBodyKeys = new Set([
  "approvalId",
  "gradeBand",
  "organizationUnitId",
  "title",
  "visibility"
]);
const renamedVisibilities = new Set(["private", "school", "public"]);
async function parseRenamedPublishRequest(request: Request) {
  const body = await request.json() as Record<string, unknown>;
  void renamedPublishBodyKeys;
  void renamedVisibilities;
  return {
    approvalId: body.approvalId,
    gradeBand: body.gradeBand,
    organizationUnitId: body.organizationUnitId,
    title: body.title,
    visibility: body.visibility
  };
}
void parseRenamedPublishRequest;
`],
      [composedClonePath, `
const publishBodyKeysA = ["approvalId", "gradeBand"] as const;
const publishBodyKeysB = ["organizationUnitId", "title", "visibility"] as const;
const composedPublishBodyKeys = new Set([...publishBodyKeysA, ...publishBodyKeysB]);
const visibilityA = ["private"] as const;
const composedVisibilities = new Set([...visibilityA, "school", "public"]);
void composedPublishBodyKeys;
void composedVisibilities;
`],
      [unrelatedFormatterPath, `
function unrelatedPublishFormatter(request: string) {
  function format(body: Record<string, unknown>) {
    return {
      approvalId: body.approvalId,
      gradeBand: body.gradeBand,
      organizationUnitId: body.organizationUnitId,
      title: body.title,
      visibility: body.visibility
    };
  }
  return request + String(format({}));
}
void unrelatedPublishFormatter;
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
    const loaderRelative = path.relative(rootDir, loaderPath);
    const interfaceOwner = `${path.relative(rootDir, interfacePath)}:InterfaceDeclaration`;
    const functionOwner = `${path.relative(rootDir, functionPath)}:FunctionDeclaration`;
    const alternateRelative = path.relative(rootDir, alternatePath);
    const destructuredRelative = path.relative(rootDir, destructuredPath);
    const aliasedExportRelative = path.relative(rootDir, aliasedExportPath);
    const renamedCloneRelative = path.relative(rootDir, renamedClonePath);
    const composedCloneRelative = path.relative(rootDir, composedClonePath);
    const unrelatedFormatterRelative = path.relative(rootDir, unrelatedFormatterPath);
    const alternateOwners = {
      TemplateVisibility: `${alternateRelative}:TypeAliasDeclaration`,
      templatePublishBodyKeys: `${alternateRelative}:VariableDeclaration`,
      templatePublishInputFromRequest: `${alternateRelative}:FunctionDeclaration`,
      templatePublishInvalidRequest: `${alternateRelative}:FunctionDeclaration`,
      templateVisibilities: `${alternateRelative}:VariableDeclaration`
    };
    const diagnosticCount = ts.getPreEmitDiagnostics(fixtureProgram).length;
    return {
      diagnosticCount,
      dynamicAccesses: evidence.dynamicAccesses,
      alternateExportFailures: evidence.alternateExportFailures,
      ownedDeclarations: evidence.ownedDeclarations,
      semanticCloneFailures: evidence.semanticCloneFailures,
      valid: evidence.valid === false && diagnosticCount === 0 &&
        evidence.dynamicAccesses?.length >= 12 &&
        evidence.dynamicAccesses.every((entry) => entry.startsWith(`${loaderRelative}:`)) &&
        evidence.semanticCloneFailures?.filter((entry) =>
          entry.startsWith(`${renamedCloneRelative}:`)).length >= 3 &&
        evidence.semanticCloneFailures?.filter((entry) =>
          entry.startsWith(`${composedCloneRelative}:`)).length >= 2 &&
        !evidence.semanticCloneFailures?.some((entry) =>
          entry.startsWith(`${unrelatedFormatterRelative}:`)) &&
        evidence.ownedDeclarations?.WorkerTemplatePublishInput?.includes(interfaceOwner) &&
        evidence.ownedDeclarations?.WorkerTemplatePublishInput?.includes(functionOwner) &&
        evidence.ownedDeclarations?.templatePublishInputFromRequest?.includes(
          `${destructuredRelative}:VariableDeclaration`
        ) &&
        evidence.ownedDeclarations?.templateVisibilities?.includes(
          `${destructuredRelative}:VariableDeclaration`
        ) &&
        evidence.alternateExportFailures?.includes(
          `${aliasedExportRelative}:templatePublishInputFromRequest`
        ) &&
        evidence.alternateExportFailures?.includes(
          `${aliasedExportRelative}:templateVisibilities`
        ) &&
        Object.entries(alternateOwners).every(([name, owner]) =>
          evidence.ownedDeclarations?.[name]?.includes(owner))
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error), valid: false };
  }
}

function reportFreshnessEvidence(rootDir, report) {
  const generatedAtMs = Date.parse(report?.generatedAt ?? "");
  const sourcePaths = [
    governanceModuleFilePath,
    integrationTestFilePath,
    moduleFilePath,
    testFilePath,
    workerFilePath,
    writeModelFilePath
  ];
  try {
    const newestSourceMtimeMs = Math.max(...sourcePaths.map((filePath) =>
      fs.statSync(path.resolve(rootDir, filePath)).mtimeMs));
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

export function checkApiWorkerTemplatePublishPrimitivesBoundary(input) {
  const canonical = safeSourceEvidence(input);
  const ownership = ownershipEvidence(input);
  const wholeProgramNegativeFixture = wholeProgramNegativeFixtureEvidence(input);
  const directTests = testDigestEvidence({
    expectedDigests: expectedDirectTestDigests,
    expectedExpectCounts: expectedDirectExpectCounts,
    rootDir: input.rootDir,
    source: input.testSource,
    sourcePath: testFilePath,
    suiteTitle: "templatePublishPrimitives"
  });
  const integrationTests = testDigestEvidence({
    expectedDigests: expectedIntegrationTestDigests,
    rootDir: input.rootDir,
    source: input.integrationTestSource,
    sourcePath: integrationTestFilePath,
    suiteTitle: "Cloudflare API Worker"
  });
  const directExecution = executionEvidence(input.behaviorReport, testFilePath, Object.keys(expectedDirectTestDigests));
  const integrationExecution = executionEvidence(input.behaviorReport, integrationTestFilePath, Object.keys(expectedIntegrationTestDigests));
  const reportFreshness = reportFreshnessEvidence(input.rootDir, input.behaviorReport);
  const fixtures = [
    fixture("missing_export", "module", input.moduleSource, "export async function templatePublishInputFromRequest", "async function templatePublishInputFromRequest", ["export_manifest_invalid"]),
    { changed: true, expectedFailureCodes: ["export_manifest_invalid"], label: "extra_export", mutated: `${input.moduleSource}\nexport const alternateTemplatePublish = true;\n`, target: "module" },
    { changed: true, expectedFailureCodes: ["export_manifest_invalid"], label: "aliased_extra_export", mutated: `${input.moduleSource}\nconst hiddenTemplatePublishExport = true;\nexport { hiddenTemplatePublishExport as alternateTemplatePublish };\n`, target: "module" },
    fixture("export_private_body_keys", "module", input.moduleSource, "const templatePublishBodyKeys", "export const templatePublishBodyKeys", ["export_manifest_invalid"]),
    fixture("visibility_type_drift", "module", input.moduleSource, '"private" | "school" | "district"', '"private" | "school" | "public"', ["module_declaration_invalid:TemplateVisibility"]),
    fixture("publish_input_type_drift", "module", input.moduleSource, "  approvalId: string;", "  approvalId?: string;", ["module_declaration_invalid:WorkerTemplatePublishInput"]),
    fixture("visibility_vocabulary_drift", "module", input.moduleSource, '  "district"\n]);', '  "public"\n]);', ["module_declaration_invalid:templateVisibilities"]),
    fixture("body_key_removed", "module", input.moduleSource, '  "organizationUnitId",\n', "", ["module_declaration_invalid:templatePublishBodyKeys"]),
    fixture("body_key_added", "module", input.moduleSource, '  "visibility"\n]);', '  "visibility",\n  "tenantId"\n]);', ["module_declaration_invalid:templatePublishBodyKeys"]),
    fixture("error_status_drift", "module", input.moduleSource, 'new WorkerAuthorizationError(400, "invalid_request_body")', 'new WorkerAuthorizationError(403, "invalid_request_body")', ["module_declaration_invalid:templatePublishInvalidRequest"]),
    fixture("error_code_drift", "module", input.moduleSource, 'new WorkerAuthorizationError(400, "invalid_request_body")', 'new WorkerAuthorizationError(400, "invalid_template_publish")', ["module_declaration_invalid:templatePublishInvalidRequest"]),
    fixture("declared_limit_drift", "module", input.moduleSource, "Number(contentLength) > 4096", "Number(contentLength) > 8192", ["module_declaration_invalid:templatePublishInputFromRequest"]),
    fixture("actual_limit_drift", "module", input.moduleSource, "rawBody.length > 4096", "rawBody.length > 8192", ["module_declaration_invalid:templatePublishInputFromRequest"]),
    fixture("content_type_drift", "module", input.moduleSource, '!contentType.includes("application/json")', 'contentType.includes("application/json")', ["module_declaration_invalid:templatePublishInputFromRequest"]),
    fixture("empty_body_fallback_drift", "module", input.moduleSource, "rawBody.trim() ? JSON.parse(rawBody) as unknown : {}", "rawBody.trim() ? JSON.parse(rawBody) as unknown : parsed", ["module_declaration_invalid:templatePublishInputFromRequest"]),
    fixture("root_validation_removed", "module", input.moduleSource, "  if (!isRecord(parsed)) {", "  if (false) {", ["module_declaration_invalid:templatePublishInputFromRequest"]),
    fixture("key_validation_removed", "module", input.moduleSource, "  assertApprovalSubmissionKeys(parsed, templatePublishBodyKeys, templatePublishInvalidRequest);", "  void templatePublishBodyKeys;", ["module_declaration_invalid:templatePublishInputFromRequest"]),
    fixture("visibility_validation_drift", "module", input.moduleSource, "!templateVisibilities.has(visibility as TemplateVisibility)", "false", ["module_declaration_invalid:templatePublishInputFromRequest"]),
    fixture("approval_id_validation_removed", "module", input.moduleSource, "approvalSubmissionId(parsed.approvalId, templatePublishInvalidRequest)", "String(parsed.approvalId)", ["module_declaration_invalid:templatePublishInputFromRequest"]),
    fixture("grade_limit_drift", "module", input.moduleSource, "      maxLength: 120,", "      maxLength: 121,", ["module_declaration_invalid:templatePublishInputFromRequest"]),
    fixture("optional_id_validation_removed", "module", input.moduleSource, "approvalSubmissionOptionalId(parsed.organizationUnitId, templatePublishInvalidRequest)", "nonEmptyString(parsed.organizationUnitId)", ["module_declaration_invalid:templatePublishInputFromRequest"]),
    fixture("title_limit_drift", "module", input.moduleSource, "      maxLength: 180,", "      maxLength: 181,", ["module_declaration_invalid:templatePublishInputFromRequest"]),
    fixture("module_import_owner_drift", "module", input.moduleSource, 'from "./workerErrors";', 'from "./requestPrimitives";', ["module_import_manifest_invalid"]),
    { changed: true, expectedFailureCodes: ["duplicate_shell_owner"], label: "duplicate_shell_parser", mutated: `${input.workerSource}\nasync function templatePublishInputFromRequest() { return {}; }\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["duplicate_shell_owner"], label: "duplicate_shell_type", mutated: `${input.workerSource}\ntype WorkerTemplatePublishInput = { drift: true };\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["duplicate_shell_owner"], label: "duplicate_shell_interface", mutated: `${input.workerSource}\ninterface WorkerTemplatePublishInput { drift: true }\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["duplicate_shell_owner"], label: "duplicate_shell_function", mutated: `${input.workerSource}\nfunction WorkerTemplatePublishInput() { return { drift: true }; }\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["duplicate_shell_owner"], label: "destructured_shell_owner", mutated: `${input.workerSource}\nconst alternateTemplatePublishOwners = { templatePublishInputFromRequest: async () => ({}), templateVisibilities: new Set() };\nconst { templatePublishInputFromRequest, templateVisibilities } = alternateTemplatePublishOwners;\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["duplicate_shell_owner"], label: "stale_shell_wrapper", mutated: `${input.workerSource}\nfunction approvalSubmissionId(value: unknown) { return value; }\n`, target: "worker" },
    fixture("aliased_shell_import", "worker", input.workerSource, "templatePublishInputFromRequest, templateVisibilities,", "templatePublishInputFromRequest as parseTemplatePublish, templateVisibilities,", ["shell_import_manifest_invalid"]),
    { changed: true, expectedFailureCodes: ["shell_module_access_invalid"], label: "dynamic_import", mutated: `${input.workerSource}\nvoid import("${moduleSpecifier}");\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["shell_module_access_invalid"], label: "split_require_alias", mutated: `${input.workerSource}\nconst loadPublish = require;\nconst publishPath = "./api-worker/templatePublish" + "Primitives";\nloadPublish(publishPath);\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["shell_module_access_invalid"], label: "function_scoped_require_bind", mutated: `${input.workerSource}\nfunction hiddenTemplatePublishLoader() {\n  const loadPublish = require.bind(null);\n  return loadPublish("${moduleSpecifier}");\n}\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["shell_module_access_invalid"], label: "wrapper_return_require", mutated: `${input.workerSource}\nfunction hiddenTemplatePublishLoader(path: string) { return require(path); }\nfunction dormantTemplatePublishLoad() { return hiddenTemplatePublishLoader("${moduleSpecifier}"); }\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["shell_module_access_invalid"], label: "module_require_wrapper", mutated: `${input.workerSource}\nfunction dormantModuleTemplateLoad() { return module.require("${moduleSpecifier}"); }\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["shell_module_access_invalid"], label: "arrow_require_wrapper", mutated: `${input.workerSource}\nconst hiddenArrowTemplateLoad = (path: string) => require(path);\nfunction dormantArrowTemplateLoad() { return hiddenArrowTemplateLoad("${moduleSpecifier}"); }\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["shell_module_access_invalid"], label: "function_expression_require_wrapper", mutated: `${input.workerSource}\nconst hiddenExpressionTemplateLoad = function (path: string) { return require(path); };\nfunction dormantExpressionTemplateLoad() { return hiddenExpressionTemplateLoad("${moduleSpecifier}"); }\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["shell_module_access_invalid"], label: "object_method_require_wrapper", mutated: `${input.workerSource}\nconst hiddenMethodTemplateLoad = { load(path: string) { return require(path); } };\nhiddenMethodTemplateLoad.load("${moduleSpecifier}");\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["shell_module_access_invalid"], label: "object_property_require_wrapper", mutated: `${input.workerSource}\nconst hiddenPropertyTemplateLoad = { load: (path: string) => require(path) };\nhiddenPropertyTemplateLoad.load("${moduleSpecifier}");\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["shell_module_access_invalid"], label: "assigned_require_wrapper", mutated: `${input.workerSource}\nlet hiddenAssignedTemplateLoad: (path: string) => unknown;\nhiddenAssignedTemplateLoad = (path: string) => require(path);\nhiddenAssignedTemplateLoad("${moduleSpecifier}");\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["shell_module_access_invalid"], label: "node_create_require_loader", mutated: `${input.workerSource}\nimport { createRequire as createHiddenTemplateRequire } from "node:module";\nconst hiddenCreatedTemplateRequire = createHiddenTemplateRequire(import.meta.url);\nhiddenCreatedTemplateRequire("${moduleSpecifier}");\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["shell_module_access_invalid"], label: "namespace_create_require_loader", mutated: `${input.workerSource}\nimport * as hiddenNodeModule from "node:module";\nconst hiddenCreatedTemplateRequire = hiddenNodeModule.createRequire(import.meta.url);\nhiddenCreatedTemplateRequire("${moduleSpecifier}");\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["shell_module_access_invalid"], label: "default_create_require_loader", mutated: `${input.workerSource}\nimport hiddenNodeModule from "node:module";\nconst hiddenCreatedTemplateRequire = hiddenNodeModule.createRequire(import.meta.url);\nhiddenCreatedTemplateRequire("${moduleSpecifier}");\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["shell_module_access_invalid"], label: "import_equals_module_loader", mutated: `${input.workerSource}\nimport hiddenNodeModule = require("node:module");\nconst hiddenCreatedTemplateRequire = hiddenNodeModule.createRequire(import.meta.url);\nhiddenCreatedTemplateRequire("${moduleSpecifier}");\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["shell_module_access_invalid"], label: "require_call_loader", mutated: `${input.workerSource}\nrequire.call(null, "${moduleSpecifier}");\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["shell_module_access_invalid"], label: "computed_require_bind", mutated: `${input.workerSource}\nrequire["bind"](null)("${moduleSpecifier}");\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["binding_write_invalid"], label: "imported_binding_write", mutated: `${input.workerSource}\ntemplateVisibilities = new Set();\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["binding_write_invalid"], label: "imported_binding_increment", mutated: `${input.workerSource}\ntemplatePublishInputFromRequest++;\n`, target: "worker" },
    fixture("route_wiring_drift", "worker", input.workerSource, "  inputFromRequest: templatePublishInputFromRequest,", "  inputFromRequest: async () => { throw new Error(\"drift\"); },", ["route_call_manifest_invalid"]),
    fixture("write_model_import_removed", "writeModel", input.writeModelSource, 'import type {\n  TemplateVisibility,\n  WorkerTemplatePublishInput\n} from "./templatePublishPrimitives";\n', "", ["write_model_module_access_invalid", "write_model_type_bridge_invalid"]),
    fixture("write_model_export_removed", "writeModel", input.writeModelSource, 'export type {\n  TemplateVisibility,\n  WorkerTemplatePublishInput\n} from "./templatePublishPrimitives";\n', "", ["write_model_module_access_invalid", "write_model_type_bridge_invalid"]),
    fixture("write_model_local_type_duplicate", "writeModel", input.writeModelSource, "export type WorkerTemplateVersionSnapshot", 'type WorkerTemplatePublishInput = { drift: true };\n\nexport type WorkerTemplateVersionSnapshot', ["duplicate_write_model_type_owner"])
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
  const recursiveLoaderStability = safeSourceEvidence({
    ...input,
    workerSource: `${input.workerSource}\nconst recursiveTemplateLoader: { load(path: string): unknown } = {\n  load(path: string): unknown { return recursiveTemplateLoader.load(path); }\n};\nrecursiveTemplateLoader.load("${moduleSpecifier}");\n`
  });
  const invalidComment = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace('describe("templatePublishPrimitives"', 'describe("comment-only template publish evidence"'), sourcePath: testFilePath, suiteTitle: "templatePublishPrimitives" });
  const invalidVitest = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace('import { describe, expect, it, vi } from "vitest";', 'import { describe, expect, it as realIt, vi } from "vitest";\nconst it = (...args) => realIt(...args);'), sourcePath: testFilePath, suiteTitle: "templatePublishPrimitives" });
  const invalidReplacement = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: `${input.testSource}\nvi["mock"]("./templatePublishPrimitives", () => ({}));\n`, sourcePath: testFilePath, suiteTitle: "templatePublishPrimitives" });
  const invalidSkipped = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace('it("exposes the exact template visibility vocabulary"', 'it.skip("exposes the exact template visibility vocabulary"'), sourcePath: testFilePath, suiteTitle: "templatePublishPrimitives" });
  const invalidConditionalSuite = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace('describe("templatePublishPrimitives", () => {', 'if (false) {\ndescribe("templatePublishPrimitives", () => {').replace(/\n\}\);\s*$/, '\n});\n}'), sourcePath: testFilePath, suiteTitle: "templatePublishPrimitives" });
  const assertion = 'expect([...templateVisibilities]).toEqual(["private", "school", "district"]);';
  const invalidConditionalAssertion = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace(assertion, `if (false) { ${assertion} }`), sourcePath: testFilePath, suiteTitle: "templatePublishPrimitives" });
  const invalidLoopAssertion = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace(assertion, `for (; false;) { ${assertion} }`), sourcePath: testFilePath, suiteTitle: "templatePublishPrimitives" });
  const invalidSpreadLoopAssertion = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace(assertion, `for (const _ of [...[]]) { ${assertion} }`), sourcePath: testFilePath, suiteTitle: "templatePublishPrimitives" });
  const invalidUnreachableAssertion = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace(assertion, `return;\n    ${assertion}`), sourcePath: testFilePath, suiteTitle: "templatePublishPrimitives" });
  const invalidIntegration = testDigestEvidence({ expectedDigests: expectedIntegrationTestDigests, rootDir: input.rootDir, source: mutateTest(input.integrationTestSource, input.rootDir, integrationTestFilePath, "rejects secret-shaped Worker template publish bodies before PostgreSQL", "expect(createPostgresClient).not.toHaveBeenCalled();", "expect(createPostgresClient).toHaveBeenCalled();"), sourcePath: integrationTestFilePath, suiteTitle: "Cloudflare API Worker" });
  const staleReportFreshness = reportFreshnessEvidence(input.rootDir, { ...input.behaviorReport, generatedAt: "1970-01-01T00:00:00.000Z" });
  const failures = [];
  if (!canonical.valid) failures.push("canonical_source_invalid");
  if (canonical.moduleSemanticDigest !== expectedModuleSemanticDigest) failures.push("module_semantic_digest_mismatch");
  if (!ownership.valid) failures.push("resolved_symbol_ownership_invalid");
  if (!wholeProgramNegativeFixture.valid) failures.push("whole_program_negative_fixture_invalid");
  if (!directTests.valid || directTests.fileSemanticDigest !== expectedTestSemanticDigest) failures.push("direct_test_evidence_invalid");
  if (!integrationTests.valid) failures.push("integration_test_evidence_invalid");
  if (!directExecution.valid) failures.push("direct_test_execution_invalid");
  if (!integrationExecution.valid) failures.push("integration_test_execution_invalid");
  if (!reportFreshness.valid) failures.push("test_execution_report_stale");
  if (fixtureFailures.length) failures.push("negative_fixture_invalid");
  if (!recursiveLoaderStability.valid) failures.push("recursive_loader_analysis_stability_invalid");
  if (invalidComment.valid) failures.push("comment_only_fixture_accepted");
  if (invalidVitest.valid || invalidVitest.mismatches.length === 0) failures.push("fake_vitest_fixture_accepted");
  if (invalidReplacement.valid || !invalidReplacement.replacements.includes("mock")) failures.push("module_replacement_fixture_accepted");
  if (invalidSkipped.valid) failures.push("skipped_test_fixture_accepted");
  if (invalidConditionalSuite.valid || !invalidConditionalSuite.placementFailures.some((failure) => failure.startsWith("suite_not_top_level:"))) failures.push("conditional_suite_fixture_accepted");
  if (invalidConditionalAssertion.valid || !invalidConditionalAssertion.placementFailures.some((failure) => failure.startsWith("conditional_expect:"))) failures.push("conditional_assertion_fixture_accepted");
  if (invalidLoopAssertion.valid || !invalidLoopAssertion.placementFailures.some((failure) => failure.startsWith("conditional_expect:"))) failures.push("conditional_loop_assertion_fixture_accepted");
  if (invalidSpreadLoopAssertion.valid || !invalidSpreadLoopAssertion.placementFailures.some((failure) => failure.startsWith("conditional_expect:"))) failures.push("empty_spread_loop_assertion_fixture_accepted");
  if (invalidUnreachableAssertion.valid || !invalidUnreachableAssertion.placementFailures.some((failure) => failure.startsWith("unreachable_expect:"))) failures.push("unreachable_assertion_fixture_accepted");
  if (invalidIntegration.valid) failures.push("integration_fixture_accepted");
  if (staleReportFreshness.valid) failures.push("stale_execution_report_fixture_accepted");
  if (failures.length) return {
    details: { canonical, directExecution, directTests, failures, fixtureFailures, integrationExecution, integrationTests, ownership, recursiveLoaderStability, reportFreshness, staleReportFreshness, wholeProgramNegativeFixture },
    name: gateName,
    required: true,
    status: "failed"
  };
  return {
    details: {
      directTestsValidated: directExecution.executedTestCount,
      integrationTestsValidated: integrationExecution.executedTestCount,
      analysisStabilityFixturesValidated: 1,
      module: moduleFilePath,
      moduleSemanticDigest: canonical.moduleSemanticDigest,
      negativeFixtureLabels: [...fixtures.map((item) => item.label).sort(), "comment_only", "conditional_assertion", "conditional_loop_assertion", "conditional_suite", "empty_spread_loop_assertion", "fake_vitest", "integration_pre_db_drift", "module_replacement", "skipped_test", "stale_execution_report", "unreachable_assertion", "whole_program_loader_and_type_owner"],
      negativeFixturesValidated: fixtures.length + 12,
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
