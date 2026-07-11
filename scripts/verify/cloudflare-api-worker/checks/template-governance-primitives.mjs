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

const gateName = "cloudflare-api-worker-template-governance-primitives-boundary";
const moduleFilePath = "cloudflare/api-worker/templateGovernancePrimitives.ts";
const testFilePath = "cloudflare/api-worker/templateGovernancePrimitives.test.ts";
const workerFilePath = "cloudflare/api-worker.ts";
const writeModelFilePath = "cloudflare/api-worker/templateWriteModel.ts";
const integrationTestFilePath = "cloudflare/api-worker.test.ts";
const moduleSpecifier = "./api-worker/templateGovernancePrimitives";
const writeModelModuleSpecifier = "./templateGovernancePrimitives";
const assignmentModelFilePath = "cloudflare/api-worker/assignmentWriteModel.ts";
const assignmentModelModuleSpecifier = "./templateGovernancePrimitives";
const valueExports = [
  "templateGovernanceInputFromRequest",
  "templateGovernanceStatuses",
  "templateLifecycleStatuses"
].sort();
const typeExports = [
  "TemplateGovernanceStatus",
  "TemplateLifecycleStatus",
  "WorkerTemplateGovernanceInput"
].sort();
const expectedOwnedDeclarationManifest = {
  TemplateGovernanceStatus: [
    "cloudflare/api-worker/templateGovernancePrimitives.ts:TypeAliasDeclaration"
  ],
  TemplateLifecycleStatus: [
    "cloudflare/api-worker/templateGovernancePrimitives.ts:TypeAliasDeclaration"
  ],
  WorkerTemplateGovernanceInput: [
    "cloudflare/api-worker/templateGovernancePrimitives.ts:TypeAliasDeclaration"
  ],
  optionalTemplateGovernanceIdentifier: [
    "cloudflare/api-worker/templateGovernancePrimitives.ts:FunctionDeclaration"
  ],
  optionalTemplateGovernanceReviewDueAt: [
    "cloudflare/api-worker/templateGovernancePrimitives.ts:FunctionDeclaration"
  ],
  optionalTemplateGovernanceTags: [
    "cloudflare/api-worker/templateGovernancePrimitives.ts:FunctionDeclaration"
  ],
  optionalTemplateGovernanceText: [
    "cloudflare/api-worker/templateGovernancePrimitives.ts:FunctionDeclaration"
  ],
  templateGovernanceBodyKeys: [
    "cloudflare/api-worker/templateGovernancePrimitives.ts:VariableDeclaration"
  ],
  templateGovernanceInputFromRequest: [
    "cloudflare/api-worker/templateGovernancePrimitives.ts:FunctionDeclaration"
  ],
  templateGovernanceInvalidRequest: [
    "cloudflare/api-worker/templateGovernancePrimitives.ts:FunctionDeclaration"
  ],
  templateGovernanceStatuses: [
    "cloudflare/api-worker/snapshotReadModel.ts:VariableDeclaration",
    "cloudflare/api-worker/templateGovernancePrimitives.ts:VariableDeclaration"
  ].sort(),
  templateLifecycleStatuses: [
    "cloudflare/api-worker/snapshotReadModel.ts:VariableDeclaration",
    "cloudflare/api-worker/templateGovernancePrimitives.ts:VariableDeclaration"
  ].sort()
};
const expectedImports = [
  ["./approvalSubmissionPrimitives", "approvalSubmissionSafeTextPattern", false],
  ["./requestPrimitives", "isRecord", false],
  ["./requestPrimitives", "isoTimestamp", false],
  ["./requestPrimitives", "workerPathParamPattern", false],
  ["./templatePublishPrimitives", "TemplateVisibility", true],
  ["./templatePublishPrimitives", "templateVisibilities", false],
  ["./workerErrors", "WorkerAuthorizationError", false]
].sort(compareJson);
const expectedDeclarationDigests = {
  TemplateGovernanceStatus: "d9a7b2d5fb771ae2289bab79c0a0587e867704d7811453cad416f913c6ff8a42",
  TemplateLifecycleStatus: "163b4949f0453e97da6707da73483a3ef0d5fb8413a4689335ed61a000a17e20",
  WorkerTemplateGovernanceInput: "05fcfbb662e42fdd32e3bae8e372262595471636d9c7dd52975ba7d88deba3ea",
  optionalTemplateGovernanceIdentifier: "27ad0149c1c9a5f5b59ae36ed16c1af65ae45d1554d322ae026f9146ec043904",
  optionalTemplateGovernanceReviewDueAt: "c91c4737ccf1a6e37a3a216f7520b7c7068b6e984db014a372b0ddaca755d1be",
  optionalTemplateGovernanceTags: "159ee006d6a28aeb0c1a63d8594bf80e1acff7824a7e746be07c3e4eedd1daef",
  optionalTemplateGovernanceText: "255e242e0d4ba5c5b8abdd38091bae5c653534a647399ad2545081e599ebde03",
  templateGovernanceBodyKeys: "fd39529bd17ca98201a38692651ae383dab0f7dc85bd235c400ab08069073d75",
  templateGovernanceInputFromRequest: "5fb55491c3f96ccc22ff72fc2f1b7509ea8953c485ed9d4521ebbe78e402f689",
  templateGovernanceInvalidRequest: "ec27d152fddfaa6b2986b220b992ecbd4268f6aa098c671285b380b36b8ca67b",
  templateGovernanceStatuses: "42deaa58353a06006fe0e19ef03aeab2c1ad4a962b64310a257569d803577a5b",
  templateLifecycleStatuses: "146f80f38db9230a8b01e9c3c3f80a748be805fb4bf6047e6e583ef9b97fb47d"
};
const expectedModuleSemanticDigest = "80f5b76aa18c89ea2383aead48d3d008831447d3b5f6398b8e6274da74abaaec";
const expectedConsumerDigests = {
  templateApprovalStatusProjection: "7b1227466feaddaba91c76537f0c795efc41558a3fde92317902f289a5abb4ce",
  templateLineageTemplateFromRow: "8919d95159fda497a305f54c3c84d5666ce5753163036ef96d03e32901d68321",
  templateVersionSnapshotFromRecord: "8127cae662d5462caece6118c0d9d2f7b3eb9941cde3719abb42283a100a0d60"
};
const expectedRouteCallDigest = "b4b48cdfba9957fd40459f6ca32bca042fee079b0fa020041cfdf9373fd6e9ed";
const expectedWriteModelBridgeDigests = {
  export: "dac9889a01ed3cb5b2bdeb95fe6fcbe8714b3b8dd6d7d41f19be663666f26d22",
  import: "eda3fa9c4e4235efa5b4716dcb165df17993b4baab2a527dd5dd2632e9c5a6d9"
};
const expectedAssignmentModelBridgeDigests = {
  export: "2945c595327d1898984dbeafe27ec6dd4343e0e575f183e2772e14bd65b1a06e",
  import: "576da492c6f9ca2da841a7923edb3dc16eb394fc401c4605ff58d3ddd04c4b82"
};
const expectedResolvedCounts = {
  TemplateGovernanceStatus: 17,
  TemplateLifecycleStatus: 19,
  WorkerTemplateGovernanceInput: 9,
  templateGovernanceInputFromRequest: 3,
  templateGovernanceStatuses: 5,
  templateLifecycleStatuses: 5
};
const expectedDirectTestDigests = {
  "accepts every status and visibility while preserving optional semantics": "2f1c5ba2d839679e5fb61c016448d00960d5237e0e833054f91598b70aac111a",
  "enforces declared and actual 4096 byte ceilings with exact error identity": "455bbbbc80fbe3ff175b65f47d3ba424aba770fefd9665ee28b8093232e1fd48",
  "enforces exact governance note and identifier boundaries": "7fc8d0a90e4b647b3bec1d2cfa06ab1e2da7f758ff97499036c6f614d3c2d1bf",
  "exposes the exact template governance vocabularies": "6a477ce8f57034ce76e16b584f371c8da636f7043c0b45b1aa9825ed6f1bfd41",
  "parses the full trimmed governance input without mutation": "913ee3dd459be8396368b0a2d9c3925d373eb9df327cf93d73de3ee4b80a9753",
  "preserves tag order and duplicates while enforcing count and element boundaries": "5373789f70acf53f3bdb205566fa167f50ff7b528ec8d8b013335db1528bffa6",
  "rejects invalid content types, malformed JSON, and non-object or empty roots": "68c3dee35169474f4f639fd67740d208fd940a8e0e6fb0bafc26a6c5837bf36c",
  "rejects invalid status, visibility, identifier, and review date values": "3df0ae1828ec93d11019fc0110a612d12c454ccf03c5256124b9032d1cde6189",
  "rejects unknown, secret-shaped, and identity-shaped fields": "91bd944194424e2ce02d1b2ced4e864e7e8733864be7760b9ce4747684e749dc"
};
const expectedDirectExpectCounts = {
  "accepts every status and visibility while preserving optional semantics": 5,
  "enforces declared and actual 4096 byte ceilings with exact error identity": 4,
  "enforces exact governance note and identifier boundaries": 2,
  "exposes the exact template governance vocabularies": 2,
  "parses the full trimmed governance input without mutation": 3,
  "preserves tag order and duplicates while enforcing count and element boundaries": 3,
  "rejects invalid content types, malformed JSON, and non-object or empty roots": 1,
  "rejects invalid status, visibility, identifier, and review date values": 1,
  "rejects unknown, secret-shaped, and identity-shaped fields": 1
};
const expectedTestSemanticDigest = "829bd4c354bf296374126afe695c518daf9bb9db0530a599c1e34909c0bf8bd8";
const expectedIntegrationTestDigests = {
  "keeps Worker template governance updates disabled by default in production config": "e4ed4c480cfa3abd87832fd71413595c29701db81acc0c6ef867441d30a1ed73",
  "rejects district-wide Worker template governance promotion for non tenant-wide actors": "e28d2e385833070b749774a04d82b29e22614cb9461f894b38ee2b8ce99cd515",
  "rejects invalid Worker template governance bodies before opening PostgreSQL": "3c8874c24e56e3edb75a23dfb0291f5ac66b5fed005fb4c4f360b31c5f50ace8",
  "requires DB-backed session authority before Worker template governance updates persist": "47d07f4a2e11f9f15bcf7dae2975f60b9aef3324f0dba2841978e1f73f2ffd01",
  "requires template.publish before Worker template governance updates persist": "63dbeb3d038f734c22738e4e37d4160adc6a4006df7776b9f118ce915eaf9052",
  "rolls back Worker template governance updates when template persistence fails": "21b2eab297fbf967ba3110fa30d80fd45546454f99308d35a5ef53866454ae20",
  "updates Worker template governance through Hyperdrive with sealed audit": "07d8c8793c41d503c46d54d099b06c7d05a008bbcddf15a60d688890bd8fa91a"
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
  const bindingOrigins = new Map();
  const functions = new Map();
  const memberFunctions = new Map();
  const createRequireAliases = new Set();
  const nodeModuleObjectAliases = new Set();
  function unwrap(node) {
    while (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) ||
      ts.isTypeAssertionExpression(node) || ts.isSatisfiesExpression(node) ||
      ts.isNonNullExpression(node)) node = node.expression;
    return node;
  }
  function staticPropertyName(name) {
    if (ts.isIdentifier(name) || ts.isStringLiteral(name) ||
        ts.isNoSubstitutionTemplateLiteral(name) || ts.isNumericLiteral(name)) return name.text;
    if (ts.isComputedPropertyName(name)) {
      const expression = unwrap(name.expression);
      if (ts.isStringLiteral(expression) || ts.isNoSubstitutionTemplateLiteral(expression) ||
          ts.isNumericLiteral(expression)) return expression.text;
      const values = staticStrings(expression);
      if (values.length === 1) return values[0];
    }
    return undefined;
  }
  function addInitializer(name, initializer) {
    const values = initializers.get(name) ?? [];
    values.push(initializer);
    initializers.set(name, values);
  }
  function addBindingOrigin(name, origin) {
    const values = bindingOrigins.get(name) ?? [];
    if (!values.some((value) => value.source === origin.source &&
        value.key === origin.key && value.index === origin.index)) {
      values.push(origin);
    }
    bindingOrigins.set(name, values);
  }
  function collectBindingOrigins(name, source) {
    if (ts.isIdentifier(name)) {
      addBindingOrigin(
        name.text,
        typeof source === "object" && source !== null && !Object.hasOwn(source, "kind")
          ? source
          : { source }
      );
      return;
    }
    if (ts.isArrayBindingPattern(name)) {
      name.elements.forEach((element, index) => {
        if (!ts.isBindingElement(element)) return;
        collectBindingOrigins(element.name, { index, source });
        if (element.initializer && ts.isIdentifier(element.name)) {
          addBindingOrigin(element.name.text, { source: element.initializer });
        }
      });
      return;
    }
    if (ts.isObjectBindingPattern(name)) {
      for (const element of name.elements) {
        const key = staticPropertyName(element.propertyName ?? element.name);
        if (key !== undefined) collectBindingOrigins(element.name, { key, source });
        if (element.initializer && ts.isIdentifier(element.name)) {
          addBindingOrigin(element.name.text, { source: element.initializer });
        }
      }
    }
  }
  for (const statement of sourceFile.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier) &&
        ["module", "node:module"].includes(statement.moduleSpecifier.text) && statement.importClause) {
      if (statement.importClause.name) nodeModuleObjectAliases.add(statement.importClause.name.text);
      if (statement.importClause.namedBindings && ts.isNamespaceImport(statement.importClause.namedBindings)) {
        nodeModuleObjectAliases.add(statement.importClause.namedBindings.name.text);
      }
      if (statement.importClause.namedBindings && ts.isNamedImports(statement.importClause.namedBindings)) {
        for (const element of statement.importClause.namedBindings.elements) {
          if ((element.propertyName?.text ?? element.name.text) === "createRequire") {
            createRequireAliases.add(element.name.text);
          }
        }
      }
    }
    if (isNodeModuleImportEquals(statement)) nodeModuleObjectAliases.add(statement.name.text);
  }
  function collect(node) {
    if (ts.isVariableDeclaration(node) && node.initializer) {
      if (ts.isIdentifier(node.name)) addInitializer(node.name.text, node.initializer);
      else collectBindingOrigins(node.name, node.initializer);
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        ts.isIdentifier(node.left)) {
      addInitializer(node.left.text, node.right);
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
  function promiseResolutionSources(input, seen = new Set()) {
    const node = unwrap(input);
    if (!node || seen.has(node)) return [];
    const next = new Set([...seen, node]);
    if (ts.isCallExpression(node) &&
        (ts.isPropertyAccessExpression(node.expression) ||
          ts.isElementAccessExpression(node.expression)) &&
        propertyName(node.expression) === "resolve" &&
        ts.isIdentifier(unwrap(node.expression.expression)) &&
        unwrap(node.expression.expression).text === "Promise") {
      return node.arguments[0] ? [node.arguments[0]] : [];
    }
    if (ts.isIdentifier(node)) {
      return (initializers.get(node.text) ?? []).flatMap((initializer) =>
        promiseResolutionSources(initializer, next));
    }
    if (ts.isConditionalExpression(node)) {
      return [
        ...promiseResolutionSources(node.whenTrue, next),
        ...promiseResolutionSources(node.whenFalse, next)
      ];
    }
    return [];
  }
  function collectionValueSources(input, seen = new Set()) {
    const node = unwrap(input);
    if (!node || seen.has(node)) return [];
    const next = new Set([...seen, node]);
    if (ts.isArrayLiteralExpression(node)) {
      return node.elements.flatMap((element) =>
        ts.isSpreadElement(element)
          ? collectionValueSources(element.expression, next)
          : ts.isOmittedExpression(element)
            ? []
            : [element]);
    }
    if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) &&
        ["Array", "Set"].includes(node.expression.text)) {
      return node.arguments?.flatMap((argument) => collectionValueSources(argument, next)) ?? [];
    }
    if (ts.isCallExpression(node) &&
        (ts.isPropertyAccessExpression(node.expression) ||
          ts.isElementAccessExpression(node.expression)) &&
        ["from", "of"].includes(propertyName(node.expression) ?? "") &&
        ts.isIdentifier(unwrap(node.expression.expression)) &&
        unwrap(node.expression.expression).text === "Array") {
      return node.arguments.flatMap((argument) => collectionValueSources(argument, next));
    }
    if (ts.isIdentifier(node)) {
      return (initializers.get(node.text) ?? []).flatMap((initializer) =>
        collectionValueSources(initializer, next));
    }
    if (ts.isConditionalExpression(node)) {
      return [
        ...collectionValueSources(node.whenTrue, next),
        ...collectionValueSources(node.whenFalse, next)
      ];
    }
    return [];
  }
  function callbackFunction(input) {
    const node = unwrap(input);
    return ts.isFunctionExpression(node) || ts.isArrowFunction(node) ? node : undefined;
  }
  function collectCallbackOrigins(node) {
    if (ts.isCallExpression(node) &&
        (ts.isPropertyAccessExpression(node.expression) ||
          ts.isElementAccessExpression(node.expression)) &&
        node.arguments[0]) {
      const method = propertyName(node.expression);
      const callback = callbackFunction(node.arguments[0]);
      if (method === "then") {
        const parameter = callback?.parameters[0];
        if (parameter) {
          for (const source of promiseResolutionSources(node.expression.expression)) {
            collectBindingOrigins(parameter.name, source);
          }
        }
      }
      const collectionCallbackMethods = new Set([
        "every", "filter", "find", "findIndex", "flatMap", "forEach", "map", "some"
      ]);
      if (collectionCallbackMethods.has(method)) {
        const parameter = callback?.parameters[0];
        if (parameter) {
          for (const source of collectionValueSources(node.expression.expression)) {
            collectBindingOrigins(parameter.name, source);
          }
        }
      }
    }
    if (ts.isCallExpression(node)) {
      const target = callbackFunction(node.expression);
      target?.parameters.forEach((parameter, index) => {
        if (node.arguments[index]) collectBindingOrigins(parameter.name, node.arguments[index]);
      });
    }
    ts.forEachChild(node, collectCallbackOrigins);
  }
  collectCallbackOrigins(sourceFile);
  function staticStrings(input, seen = new Set()) {
    const node = unwrap(input);
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ||
        ts.isNumericLiteral(node)) return [node.text];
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
  function originSources(origin, seen = new Set()) {
    if (!origin || seen.has(origin)) return [];
    const next = new Set([...seen, origin]);
    const sources = typeof origin.source === "object" && origin.source !== null &&
        !Object.hasOwn(origin.source, "kind")
      ? originSources(origin.source, next)
      : [origin.source];
    if (Object.hasOwn(origin, "key")) {
      return sources.flatMap((source) => selectedExpressions(source, origin.key, next));
    }
    if (Object.hasOwn(origin, "index")) {
      return sources.flatMap((source) => selectedExpressions(source, String(origin.index), next));
    }
    return sources;
  }
  function selectedExpressions(input, key, seen = new Set()) {
    if (!input || seen.has(input)) return [];
    const node = unwrap(input);
    const next = new Set([...seen, input, node]);
    if (ts.isArrayLiteralExpression(node) && /^\d+$/u.test(key)) {
      const element = node.elements[Number(key)];
      if (!element || ts.isOmittedExpression(element)) return [];
      return [ts.isSpreadElement(element) ? element.expression : element];
    }
    if (ts.isObjectLiteralExpression(node)) {
      return node.properties.flatMap((property) => {
        if (ts.isSpreadAssignment(property)) return selectedExpressions(property.expression, key, next);
        if (staticPropertyName(property.name) !== key) return [];
        if (ts.isPropertyAssignment(property)) return [property.initializer];
        if (ts.isShorthandPropertyAssignment(property)) return [property.name];
        if (ts.isMethodDeclaration(property) || ts.isGetAccessorDeclaration(property) ||
            ts.isSetAccessorDeclaration(property)) return [property];
        return [];
      });
    }
    if (ts.isIdentifier(node)) {
      return [
        ...(initializers.get(node.text) ?? []).flatMap((initializer) =>
          selectedExpressions(initializer, key, next)),
        ...(bindingOrigins.get(node.text) ?? []).flatMap((origin) =>
          originSources(origin, next).flatMap((source) => selectedExpressions(source, key, next)))
      ];
    }
    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      const selectedKey = propertyName(node);
      return selectedKey === undefined ? [] : selectedExpressions(node.expression, selectedKey, next)
        .flatMap((selected) => selectedExpressions(selected, key, next));
    }
    if (ts.isCallExpression(node) &&
        (ts.isPropertyAccessExpression(node.expression) ||
          ts.isElementAccessExpression(node.expression))) {
      const method = propertyName(node.expression);
      if (method === "assign" && ts.isIdentifier(unwrap(node.expression.expression)) &&
          unwrap(node.expression.expression).text === "Object") {
        return node.arguments.flatMap((argument) => selectedExpressions(argument, key, next));
      }
    }
    if (ts.isConditionalExpression(node)) {
      return [
        ...selectedExpressions(node.whenTrue, key, next),
        ...selectedExpressions(node.whenFalse, key, next)
      ];
    }
    return [];
  }
  function isCommonJsModuleObject(input, seen = new Set()) {
    const node = unwrap(input);
    if (!ts.isIdentifier(node) || seen.has(node.text)) return false;
    if (node.text === "module") return true;
    const next = new Set([...seen, node.text]);
    return (initializers.get(node.text) ?? []).some((initializer) =>
      isCommonJsModuleObject(initializer, next));
  }
  function isModuleRequire(node) {
    return (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) &&
      propertyName(node) === "require" && isCommonJsModuleObject(node.expression);
  }
  function isGlobalRequire(node) {
    return (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) &&
      propertyName(node) === "require" && isGlobalObject(node.expression);
  }
  function isGlobalObject(input, seen = new Set()) {
    const node = unwrap(input);
    if (!ts.isIdentifier(node) || seen.has(node.text)) return false;
    if (node.text === "globalThis") return true;
    const next = new Set([...seen, node.text]);
    return (initializers.get(node.text) ?? []).some((initializer) =>
      isGlobalObject(initializer, next));
  }
  function isNodeModuleObject(input, seen = new Set()) {
    const node = unwrap(input);
    if (!ts.isIdentifier(node) || seen.has(node.text)) return false;
    if (nodeModuleObjectAliases.has(node.text)) return true;
    const next = new Set([...seen, node.text]);
    return (initializers.get(node.text) ?? []).some((initializer) =>
      isNodeModuleObject(initializer, next));
  }
  function isCreateRequireFactory(input) {
    const node = unwrap(input);
    if (ts.isIdentifier(node)) {
      if (createRequireAliases.has(node.text)) return true;
      return (bindingOrigins.get(node.text) ?? []).some((origin) =>
        origin.key === "createRequire" && isNodeModuleObject(origin.source));
    }
    return (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) &&
      propertyName(node) === "createRequire" && isNodeModuleObject(node.expression);
  }
  function isReflectObject(input, seen = new Set()) {
    const node = unwrap(input);
    if (!ts.isIdentifier(node) || seen.has(node.text)) return false;
    if (node.text === "Reflect") return true;
    const next = new Set([...seen, node.text]);
    return (initializers.get(node.text) ?? []).some((initializer) =>
      isReflectObject(initializer, next));
  }
  function reflectApplyTarget(node) {
    if (!ts.isCallExpression(node) ||
        !(ts.isPropertyAccessExpression(node.expression) ||
          ts.isElementAccessExpression(node.expression)) ||
        propertyName(node.expression) !== "apply" ||
        !isReflectObject(node.expression.expression)) return undefined;
    return node.arguments[0];
  }
  function reflectGetTargets(node) {
    if (!ts.isCallExpression(node) ||
        !(ts.isPropertyAccessExpression(node.expression) ||
          ts.isElementAccessExpression(node.expression)) ||
        propertyName(node.expression) !== "get" ||
        !isReflectObject(node.expression.expression) || node.arguments.length < 2) return [];
    const keys = staticStrings(node.arguments[1]);
    return keys.length === 1 ? selectedExpressions(node.arguments[0], keys[0]) : [];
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
    if (isCreateRequireFactory(node) || isModuleRequire(node) || isGlobalRequire(node)) return true;
    if (ts.isFunctionExpression(node) || ts.isArrowFunction(node) ||
        ts.isMethodDeclaration(node) || ts.isGetAccessorDeclaration(node) ||
        ts.isSetAccessorDeclaration(node)) {
      return returnedExpressions(node).some((expression) => loader(expression, next));
    }
    if (ts.isIdentifier(node)) {
      return (initializers.get(node.text) ?? []).some((initializer) =>
        loader(initializer, next) ||
        returnedExpressions(initializer).some((expression) => loader(expression, next))) ||
        (bindingOrigins.get(node.text) ?? []).some((origin) => {
          if (origin.key === "require" &&
              (isCommonJsModuleObject(origin.source) || isGlobalObject(origin.source))) return true;
          return originSources(origin, next).some((source) => loader(source, next));
        }) ||
        returnedExpressions(functions.get(node.text)).some((expression) => loader(expression, next));
    }
    if ((ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) &&
        ["apply", "bind", "call"].includes(propertyName(node) ?? "")) return loader(node.expression, next);
    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      const key = propertyName(node) ?? "";
      if (key === "require" &&
          (isCommonJsModuleObject(node.expression) || isGlobalObject(node.expression))) return true;
      return selectedExpressions(node.expression, key).some((value) => loader(value, next)) ||
        (memberFunctions.get(key) ?? []).some((member) => loader(member, next));
    }
    if (ts.isCallExpression(node) &&
        (loader(node.expression, next) ||
          reflectGetTargets(node).some((target) => loader(target, next)))) return true;
    if (ts.isConditionalExpression(node)) return loader(node.whenTrue, next) || loader(node.whenFalse, next);
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.CommaToken) {
      return loader(node.right, next);
    }
    return false;
  }
  function loaderArguments(node) {
    if (node.expression.kind === ts.SyntaxKind.ImportKeyword) return node.arguments[0] ? [node.arguments[0]] : [];
    const reflectTarget = reflectApplyTarget(node);
    if (reflectTarget && loader(reflectTarget)) {
      const argumentArray = node.arguments[2];
      if (!argumentArray) return [];
      const value = unwrap(argumentArray);
      return ts.isArrayLiteralExpression(value)
        ? [...value.elements].map((element) => ts.isSpreadElement(element) ? element.expression : element)
        : [argumentArray];
    }
    if (!loader(node.expression)) return [];
    return [...node.arguments].flatMap((argument) =>
      ts.isArrayLiteralExpression(unwrap(argument))
        ? [...unwrap(argument).elements].map((element) => ts.isSpreadElement(element) ? element.expression : element)
        : [argument]);
  }
  function isLoaderInvocation(node) {
    return node.expression.kind === ts.SyntaxKind.ImportKeyword || loader(node.expression) ||
      Boolean(reflectApplyTarget(node) && loader(reflectApplyTarget(node)));
  }
  function visit(node) {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier) && node.moduleSpecifier.text.includes(fragment)) {
      accesses.push({ kind: ts.isImportDeclaration(node) ? "static_import" : "export", value: node.moduleSpecifier.text });
    }
    if (isNodeModuleLoaderFactoryImport(node)) {
      accesses.push({ kind: "loader_factory", value: node.moduleSpecifier.text });
    }
    if (ts.isCallExpression(node) && isCreateRequireFactory(node.expression)) {
      accesses.push({ kind: "loader_factory", value: "node:module" });
    }
    if (ts.isCallExpression(node) && isLoaderInvocation(node)) {
      const values = loaderArguments(node).flatMap((argument) => staticStrings(argument));
      accesses.push({ kind: "loader", value: values[0] });
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return accesses;
}

export { moduleAccesses as hardenedModuleAccesses };

function typeBridgeEvidence(sourceFile, moduleName) {
  const imports = sourceFile.statements.filter(ts.isImportDeclaration).filter((statement) =>
    ts.isStringLiteral(statement.moduleSpecifier) && statement.moduleSpecifier.text === moduleName);
  const exports = sourceFile.statements.filter(ts.isExportDeclaration).filter((statement) =>
    statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier) &&
    statement.moduleSpecifier.text === moduleName);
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

function sourceEvidence({
  assignmentModelSource,
  moduleSource,
  rootDir,
  workerSource,
  writeModelSource
}) {
  const moduleAst = ast(moduleSource, moduleFilePath, rootDir);
  const workerAst = ast(workerSource, workerFilePath, rootDir);
  const writeModelAst = ast(writeModelSource, writeModelFilePath, rootDir);
  const assignmentModelAst = ast(assignmentModelSource, assignmentModelFilePath, rootDir);
  const moduleDeclarations = declarations(moduleAst);
  const workerDeclarations = declarations(workerAst);
  const writeModelDeclarations = declarations(writeModelAst);
  const assignmentModelDeclarations = declarations(assignmentModelAst);
  const failures = [];
  const actualDigests = Object.fromEntries(Object.keys(expectedDeclarationDigests).map((name) => [
    name,
    nodeDigest(moduleDeclarations.get(name), moduleAst)
  ]));
  const consumerDigests = namedFunctionDigests(workerAst, Object.keys(expectedConsumerDigests));
  const routeCallDigest = namedCallDigest(workerAst, "registerWorkerTemplateGovernanceWriteRoutes");
  const writeModelBridge = typeBridgeEvidence(writeModelAst, writeModelModuleSpecifier);
  const assignmentModelBridge = typeBridgeEvidence(
    assignmentModelAst,
    assignmentModelModuleSpecifier
  );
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
    { imported: "TemplateGovernanceStatus", local: "TemplateGovernanceStatus", typeOnly: true },
    { imported: "TemplateLifecycleStatus", local: "TemplateLifecycleStatus", typeOnly: true },
    { imported: "templateGovernanceInputFromRequest", local: "templateGovernanceInputFromRequest", typeOnly: false },
    { imported: "templateGovernanceStatuses", local: "templateGovernanceStatuses", typeOnly: false },
    { imported: "templateLifecycleStatuses", local: "templateLifecycleStatuses", typeOnly: false }
  ].sort(compareJson);
  const forbiddenShellDeclarations = [
    ...typeExports,
    ...valueExports,
    "optionalTemplateGovernanceIdentifier",
    "optionalTemplateGovernanceReviewDueAt",
    "optionalTemplateGovernanceTags",
    "optionalTemplateGovernanceText",
    "templateGovernanceBodyKeys",
    "templateGovernanceInvalidRequest"
  ];
  const staleApprovalImports = workerAst.statements.filter(ts.isImportDeclaration).flatMap((statement) =>
    statement.importClause?.namedBindings && ts.isNamedImports(statement.importClause.namedBindings)
      ? statement.importClause.namedBindings.elements.filter((element) =>
          (element.propertyName?.text ?? element.name.text) === "approvalSubmissionSafeTextPattern") : []);
  const workerAccesses = moduleAccesses(workerAst, "templateGovernancePrimitives");
  const writeModelAccesses = moduleAccesses(writeModelAst, "templateGovernancePrimitives");
  const assignmentModelAccesses = moduleAccesses(
    assignmentModelAst,
    "templateGovernancePrimitives"
  );
  if (moduleAst.parseDiagnostics.length || workerAst.parseDiagnostics.length ||
      writeModelAst.parseDiagnostics.length || assignmentModelAst.parseDiagnostics.length) {
    failures.push("source_syntax_invalid");
  }
  if (JSON.stringify(exportManifest(moduleAst)) !==
      JSON.stringify({ types: typeExports, values: valueExports })) {
    failures.push("export_manifest_invalid");
  }
  if (JSON.stringify(importRecords(moduleAst)) !== JSON.stringify(expectedImports)) {
    failures.push("module_import_manifest_invalid");
  }
  if (shellImports.length !== 1 ||
      JSON.stringify(shellNames) !== JSON.stringify(expectedShellNames)) {
    failures.push("shell_import_manifest_invalid");
  }
  if (workerAccesses.length !== 1 || workerAccesses[0].kind !== "static_import" ||
      workerAccesses[0].value !== moduleSpecifier) {
    failures.push("shell_module_access_invalid");
  }
  if (writeModelAccesses.length !== 2 ||
      !writeModelAccesses.some((item) => item.kind === "static_import") ||
      !writeModelAccesses.some((item) => item.kind === "export")) {
    failures.push("write_model_module_access_invalid");
  }
  if (assignmentModelAccesses.length !== 2 ||
      !assignmentModelAccesses.some((item) => item.kind === "static_import") ||
      !assignmentModelAccesses.some((item) => item.kind === "export")) {
    failures.push("assignment_model_module_access_invalid");
  }
  if (forbiddenShellDeclarations.some((name) => workerDeclarations.has(name)) ||
      staleApprovalImports.length) {
    failures.push("duplicate_shell_owner");
  }
  if (typeExports.some((name) => writeModelDeclarations.has(name))) {
    failures.push("duplicate_write_model_type_owner");
  }
  if (["TemplateGovernanceStatus", "TemplateLifecycleStatus"].some((name) =>
    assignmentModelDeclarations.has(name))) {
    failures.push("duplicate_assignment_model_type_owner");
  }
  if (bindingWrites(moduleAst, valueExports).length ||
      bindingWrites(workerAst, valueExports).length) {
    failures.push("binding_write_invalid");
  }
  for (const [name, digest] of Object.entries(expectedDeclarationDigests)) {
    if (actualDigests[name] !== digest) failures.push(`module_declaration_invalid:${name}`);
  }
  if (!recordsEqual(consumerDigests, expectedConsumerDigests)) {
    failures.push("consumer_declaration_manifest_invalid");
  }
  if (routeCallDigest !== expectedRouteCallDigest) failures.push("route_call_manifest_invalid");
  if (writeModelBridge.importDigest !== expectedWriteModelBridgeDigests.import ||
      writeModelBridge.exportDigest !== expectedWriteModelBridgeDigests.export ||
      !writeModelBridge.importTypeOnly || !writeModelBridge.exportTypeOnly ||
      JSON.stringify(writeModelBridge.importNames) !== JSON.stringify(typeExports) ||
      JSON.stringify(writeModelBridge.exportNames) !== JSON.stringify(typeExports)) {
    failures.push("write_model_type_bridge_invalid");
  }
  const assignmentTypeExports = [
    "TemplateGovernanceStatus",
    "TemplateLifecycleStatus"
  ].sort();
  if (assignmentModelBridge.importDigest !== expectedAssignmentModelBridgeDigests.import ||
      assignmentModelBridge.exportDigest !== expectedAssignmentModelBridgeDigests.export ||
      !assignmentModelBridge.importTypeOnly || !assignmentModelBridge.exportTypeOnly ||
      JSON.stringify(assignmentModelBridge.importNames) !== JSON.stringify(assignmentTypeExports) ||
      JSON.stringify(assignmentModelBridge.exportNames) !== JSON.stringify(assignmentTypeExports)) {
    failures.push("assignment_model_type_bridge_invalid");
  }
  return {
    actualDigests,
    assignmentModelAccesses,
    assignmentModelBridge,
    consumerDigests,
    failureCodes: [...new Set(failures)].sort(),
    moduleSemanticDigest: fileDigest(moduleAst),
    routeCallDigest,
    valid: failures.length === 0,
    workerAccesses,
    writeModelAccesses,
    writeModelBridge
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
    const bindingMutations = [];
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
    function resolvesToCanonicalExport(input, exportName, seen = new Set()) {
      const node = unwrap(input);
      if (!node) return false;
      if (ts.isConditionalExpression(node)) {
        return resolvesToCanonicalExport(node.whenTrue, exportName, seen) ||
          resolvesToCanonicalExport(node.whenFalse, exportName, seen);
      }
      if (!ts.isIdentifier(node)) return false;
      const observed = checker.getSymbolAtLocation(node);
      if (unalias(observed) === exports.get(exportName)) return true;
      if (!observed || seen.has(observed)) return false;
      const next = new Set([...seen, observed]);
      return (assignedExpressions.get(observed) ?? []).some((expression) =>
        resolvesToCanonicalExport(expression, exportName, next)) ||
        (observed.declarations ?? []).some((declaration) =>
          ts.isVariableDeclaration(declaration) && declaration.initializer &&
          resolvesToCanonicalExport(declaration.initializer, exportName, next));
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
    const governanceFields = [
      "governanceNote",
      "governanceStatus",
      "lifecycleStatus",
      "organizationUnitId",
      "reviewDueAt",
      "tags",
      "visibility"
    ];
    const governanceStatusVocabulary = ["blocked", "needs_review", "school_safe"];
    const lifecycleStatusVocabulary = ["archived", "needs_review", "published"];
    function collectionStringValues(node, seen = new Set()) {
      const candidate = unwrap(node);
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
    function propertyNames(node) {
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
    function allowedSemanticOwner(relative, node, canonicalName) {
      const identifiers = contractOwnerIdentifiers(node);
      return relative === moduleFilePath && identifiers.length === 1 &&
        identifiers[0].text === canonicalName;
    }
    function inspectSemanticClone(relative, node) {
      if (ts.isVariableDeclaration(node) && node.initializer) {
        const values = collectionStringValues(node.initializer);
        const identifier = ts.isIdentifier(node.name) ? node.name.text : undefined;
        if (sameStrings(values, governanceFields) &&
            !(relative === moduleFilePath && identifier === "templateGovernanceBodyKeys")) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:governance_body_keys`);
        }
        if (values.length === 3 && values.includes("school_safe") &&
            values.includes("needs_review") &&
            !(relative === moduleFilePath && identifier === "templateGovernanceStatuses") &&
            !(relative === "cloudflare/api-worker/snapshotReadModel.ts" &&
              identifier === "templateGovernanceStatuses")) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:governance_status_vocabulary`);
        }
        if (values.length === 3 && values.includes("published") &&
            values.includes("needs_review") &&
            !(relative === moduleFilePath && identifier === "templateLifecycleStatuses") &&
            !(relative === "cloudflare/api-worker/snapshotReadModel.ts" &&
              identifier === "templateLifecycleStatuses")) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:lifecycle_status_vocabulary`);
        }
      }
      if (ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node)) {
        const properties = declaredProperties(node);
        if (sameStrings(properties, governanceFields) &&
            !allowedSemanticOwner(relative, node, "WorkerTemplateGovernanceInput")) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:governance_input_contract`);
        }
        const vocabulary = unionVocabulary(node);
        if (sameStrings(vocabulary, governanceStatusVocabulary) &&
            !allowedSemanticOwner(relative, node, "TemplateGovernanceStatus")) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:governance_status_type`);
        }
        if (sameStrings(vocabulary, lifecycleStatusVocabulary) &&
            !allowedSemanticOwner(relative, node, "TemplateLifecycleStatus")) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:lifecycle_status_type`);
        }
      }
      if (ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) ||
          ts.isArrowFunction(node) || ts.isMethodDeclaration(node)) {
        const names = propertyNames(node);
        const governanceFieldCount = governanceFields.filter((name) => names.has(name)).length;
        const hasRequestParameter = node.parameters.some((parameter) =>
          parameter.type?.getText(parameter.getSourceFile()) === "Request" ||
          checker.typeToString(checker.getTypeAtLocation(parameter)) === "Request");
        const hasRequestBodySink = ["arrayBuffer", "blob", "formData", "json", "text"]
          .some((name) => names.has(name));
        if (governanceFieldCount >= 6 && (hasRequestParameter || hasRequestBodySink) &&
            !allowedSemanticOwner(relative, node, "templateGovernanceInputFromRequest")) {
          semanticCloneFailures.push(`${relative}:${node.getStart()}:governance_request_parser`);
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
        if (ts.isCallExpression(node) &&
            (ts.isPropertyAccessExpression(node.expression) ||
              ts.isElementAccessExpression(node.expression)) &&
            ["add", "clear", "delete"].includes(propertyName(node.expression) ?? "")) {
          const receiver = node.expression.expression;
          for (const exportName of ["templateGovernanceStatuses", "templateLifecycleStatuses"]) {
            if (resolvesToCanonicalExport(receiver, exportName)) {
              bindingMutations.push(`${relative}:${node.getStart(sourceFile)}:${exportName}`);
            }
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
      TemplateVisibility: {
        path: "cloudflare/api-worker/templatePublishPrimitives.ts",
        typeOnly: true
      },
      WorkerAuthorizationError: {
        path: "cloudflare/api-worker/workerErrors.ts",
        typeOnly: false
      },
      approvalSubmissionSafeTextPattern: {
        path: "cloudflare/api-worker/approvalSubmissionPrimitives.ts",
        typeOnly: false
      },
      isRecord: {
        path: "cloudflare/api-worker/requestPrimitives.ts",
        typeOnly: false
      },
      isoTimestamp: {
        path: "cloudflare/api-worker/requestPrimitives.ts",
        typeOnly: false
      },
      templateVisibilities: {
        path: "cloudflare/api-worker/templatePublishPrimitives.ts",
        typeOnly: false
      },
      workerPathParamPattern: {
        path: "cloudflare/api-worker/requestPrimitives.ts",
        typeOnly: false
      }
    };
    for (const statement of canonicalSource.statements) {
      if (!ts.isImportDeclaration(statement) || !statement.importClause?.namedBindings ||
          !ts.isNamedImports(statement.importClause.namedBindings)) continue;
      for (const element of statement.importClause.namedBindings.elements) {
        if (!Object.hasOwn(expectedOwners, element.name.text)) continue;
        const symbol = unalias(checker.getSymbolAtLocation(element.name));
        const owners = [...new Set((symbol?.declarations ?? []).map((declaration) =>
          path.relative(rootDir, declaration.getSourceFile().fileName)))];
        const expected = expectedOwners[element.name.text];
        const typeOnly = Boolean(statement.importClause.isTypeOnly || element.isTypeOnly);
        if (owners.length !== 1 || owners[0] !== expected.path ||
            typeOnly !== expected.typeOnly) importOwnerFailures.push(element.name.text);
      }
    }
    references.sort();
    dynamicAccesses.sort();
    bindingMutations.sort();
    semanticCloneFailures.sort();
    for (const owners of Object.values(ownedDeclarations)) owners.sort();
    const expectedReferences = [
      `${assignmentModelFilePath}:ExportDeclaration:${assignmentModelModuleSpecifier}`,
      `${assignmentModelFilePath}:ImportDeclaration:${assignmentModelModuleSpecifier}`,
      `${workerFilePath}:ImportDeclaration:${moduleSpecifier}`,
      `${writeModelFilePath}:ExportDeclaration:${writeModelModuleSpecifier}`,
      `${writeModelFilePath}:ImportDeclaration:${writeModelModuleSpecifier}`
    ].sort();
    return {
      counts,
      alternateExportFailures: alternateExportFailures.sort(),
      bindingMutations,
      dynamicAccesses,
      importOwnerFailures,
      locations,
      ownedDeclarations,
      references,
      semanticCloneFailures,
      valid: recordsEqual(counts, expectedResolvedCounts) && dynamicAccesses.length === 0 &&
        bindingMutations.length === 0 && semanticCloneFailures.length === 0 &&
        alternateExportFailures.length === 0 && importOwnerFailures.length === 0 &&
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
    const fixtureBase = path.resolve(rootDir, "cloudflare/api-worker");
    const loaderPath = path.join(fixtureBase, "template-governance-loader-negative-fixture.ts");
    const interfacePath = path.join(fixtureBase, "template-governance-interface-negative-fixture.ts");
    const functionPath = path.join(fixtureBase, "template-governance-function-negative-fixture.ts");
    const alternatePath = path.join(fixtureBase, "template-governance-alternate-owner-negative-fixture.ts");
    const destructuredPath = path.join(fixtureBase, "template-governance-destructured-owner-negative-fixture.ts");
    const aliasedExportPath = path.join(fixtureBase, "template-governance-aliased-export-negative-fixture.ts");
    const setMutationPath = path.join(fixtureBase, "template-governance-set-mutation-negative-fixture.ts");
    const renamedClonePath = path.join(fixtureBase, "template-governance-renamed-clone-negative-fixture.ts");
    const permissiveParserPath = path.join(fixtureBase, "template-governance-permissive-parser-negative-fixture.ts");
    const composedClonePath = path.join(fixtureBase, "template-governance-composed-clone-negative-fixture.ts");
    const unrelatedFormatterPath = path.join(fixtureBase, "template-governance-unrelated-formatter-stability-fixture.ts");
    const scalarProjectionPath = path.join(fixtureBase, "template-governance-scalar-projection-stability-fixture.ts");
    const virtualSources = new Map([
      [loaderPath, `
import { createRequire as createHiddenTemplateRequire } from "node:module";
import * as hiddenNodeModule from "node:module";
export {};
const loadGovernance = require;
const governancePrefix = "./templateGovernance";
const governancePath = governancePrefix + "Primitives";
loadGovernance(governancePath);
void import(governancePath);
const boundGovernance = require.bind(null);
boundGovernance(governancePath);
require.call(null, governancePath);
function hiddenTemplateGovernanceLoader(value: string) { return require(value); }
function dormantTemplateGovernanceLoad() { return hiddenTemplateGovernanceLoader(governancePath); }
function dormantModuleTemplateLoad() { return module.require(governancePath); }
const hiddenArrowTemplateLoad = (value: string) => require(value);
const hiddenExpressionTemplateLoad = function (value: string) { return require(value); };
const hiddenMethodTemplateLoad = { load(value: string) { return require(value); } };
const hiddenPropertyTemplateLoad = { load: (value: string) => require(value) };
let hiddenAssignedTemplateLoad: (value: string) => unknown;
hiddenAssignedTemplateLoad = (value: string) => require(value);
const hiddenCreatedTemplateRequire = createHiddenTemplateRequire(import.meta.url);
const hiddenNamespaceTemplateRequire = hiddenNodeModule.createRequire(import.meta.url);
hiddenArrowTemplateLoad(governancePath);
hiddenExpressionTemplateLoad(governancePath);
hiddenMethodTemplateLoad.load(governancePath);
hiddenPropertyTemplateLoad.load(governancePath);
hiddenAssignedTemplateLoad(governancePath);
hiddenCreatedTemplateRequire(governancePath);
hiddenNamespaceTemplateRequire(governancePath);
const recursiveTemplateLoader: { load(value: string): unknown } = {
  load(value: string): unknown { return recursiveTemplateLoader.load(value); }
};
recursiveTemplateLoader.load(governancePath);
dormantTemplateGovernanceLoad;
dormantModuleTemplateLoad;
`],
      [interfacePath, "export interface WorkerTemplateGovernanceInput { drift: true }\n"],
      [functionPath, "export function WorkerTemplateGovernanceInput() { return { drift: true }; }\n"],
      [alternatePath, `
export type TemplateGovernanceStatus = "drift";
export type TemplateLifecycleStatus = "drift";
export type WorkerTemplateGovernanceInput = { drift: true };
export const templateGovernanceStatuses = new Set(["drift"]);
export const templateLifecycleStatuses = new Set(["drift"]);
export const templateGovernanceBodyKeys = new Set(["drift"]);
export function templateGovernanceInvalidRequest() { return new Error("drift"); }
export function optionalTemplateGovernanceIdentifier() { return "drift"; }
export function optionalTemplateGovernanceReviewDueAt() { return "drift"; }
export function optionalTemplateGovernanceTags() { return ["drift"]; }
export function optionalTemplateGovernanceText() { return "drift"; }
export async function templateGovernanceInputFromRequest(_request: Request) { return { drift: true }; }
`],
      [destructuredPath, `
const alternateOwners = {
  templateGovernanceInputFromRequest: async (_request: Request) => ({ drift: true }),
  templateGovernanceStatuses: new Set(["drift"]),
  templateLifecycleStatuses: new Set(["drift"])
};
export const {
  templateGovernanceInputFromRequest,
  templateGovernanceStatuses,
  templateLifecycleStatuses
} = alternateOwners;
`],
      [aliasedExportPath, `
const alternateParser = async (_request: Request) => ({ drift: true });
const alternateGovernanceStatuses = new Set(["drift"]);
const alternateLifecycleStatuses = new Set(["drift"]);
export {
  alternateParser as templateGovernanceInputFromRequest,
  alternateGovernanceStatuses as templateGovernanceStatuses,
  alternateLifecycleStatuses as templateLifecycleStatuses
};
`],
      [setMutationPath, `
import {
  templateGovernanceStatuses,
  templateLifecycleStatuses
} from "./templateGovernancePrimitives";
const governanceAlias = templateGovernanceStatuses;
const lifecycleAlias = templateLifecycleStatuses;
governanceAlias.add("drift" as never);
lifecycleAlias.clear();
`],
      [renamedClonePath, `
const renamedGovernanceBodyKeys = new Set([
  "governanceNote",
  "governanceStatus",
  "lifecycleStatus",
  "organizationUnitId",
  "reviewDueAt",
  "tags",
  "visibility"
]);
const renamedGovernanceStatuses = new Set([
  "school_safe",
  "needs_review",
  "approved"
]);
async function parseRenamedGovernanceRequest(request: Request) {
  const contentLength = request.headers.get("Content-Length");
  const contentType = request.headers.get("Content-Type") ?? "";
  if (contentLength && Number(contentLength) > 4096) throw new Error("invalid_request_body");
  if (contentType && !contentType.includes("application/json")) throw new Error("invalid_request_body");
  const parsed = JSON.parse(await request.text()) as Record<string, unknown>;
  void renamedGovernanceBodyKeys;
  void renamedGovernanceStatuses;
  return {
    governanceNote: parsed.governanceNote,
    governanceStatus: parsed.governanceStatus,
    lifecycleStatus: parsed.lifecycleStatus,
    organizationUnitId: parsed.organizationUnitId,
    reviewDueAt: parsed.reviewDueAt,
    tags: parsed.tags,
    visibility: parsed.visibility
  };
}
void parseRenamedGovernanceRequest;
`],
      [permissiveParserPath, `
async function parsePermissiveGovernanceRequest(request: Request) {
  const body = await request.json() as Record<string, unknown>;
  return {
    governanceNote: body["governanceNote"],
    governanceStatus: body["governanceStatus"],
    lifecycleStatus: body["lifecycleStatus"],
    organizationUnitId: body["organizationUnitId"],
    reviewDueAt: body["reviewDueAt"],
    tags: body["tags"],
    visibility: body["visibility"]
  };
}
void parsePermissiveGovernanceRequest;
`],
      [composedClonePath, `
const governanceBodyKeysA = [
  "governanceNote",
  "governanceStatus",
  "lifecycleStatus"
] as const;
const governanceBodyKeysB = [
  "organizationUnitId",
  "reviewDueAt",
  "tags",
  "visibility"
] as const;
const composedGovernanceBodyKeys = new Set([
  ...governanceBodyKeysA,
  ...governanceBodyKeysB
]);
const governanceStatusesA = ["school_safe"] as const;
const composedGovernanceStatuses = new Set([
  ...governanceStatusesA,
  "needs_review",
  "approved"
]);
void composedGovernanceBodyKeys;
void composedGovernanceStatuses;
`],
      [unrelatedFormatterPath, `
function unrelatedFormatterOwner(request: string) {
  function format(body: Record<string, unknown>) {
    return {
      governanceNote: body.governanceNote,
      governanceStatus: body.governanceStatus,
      lifecycleStatus: body.lifecycleStatus,
      organizationUnitId: body.organizationUnitId,
      reviewDueAt: body.reviewDueAt,
      tags: body.tags,
      visibility: body.visibility
    };
  }
  return request + String(format({}));
}
void unrelatedFormatterOwner;
`],
      [scalarProjectionPath, `
const approved = true;
const lifecycleProjection = approved ? "published" : "needs_review";
const governanceProjection = approved
  ? "school_safe"
  : false
    ? "blocked"
    : "needs_review";
void lifecycleProjection;
void governanceProjection;
`]
    ]);
    const host = ts.createCompilerHost(options, true);
    const originalFileExists = host.fileExists.bind(host);
    const originalReadFile = host.readFile.bind(host);
    const originalGetSourceFile = host.getSourceFile.bind(host);
    host.fileExists = (fileName) =>
      virtualSources.has(path.resolve(fileName)) || originalFileExists(fileName);
    host.readFile = (fileName) =>
      virtualSources.get(path.resolve(fileName)) ?? originalReadFile(fileName);
    host.getSourceFile = (fileName, languageVersion, onError, shouldCreateNewSourceFile) =>
      virtualSources.has(path.resolve(fileName))
        ? ts.createSourceFile(
            fileName,
            virtualSources.get(path.resolve(fileName)),
            languageVersion,
            true,
            ts.ScriptKind.TS
          )
        : originalGetSourceFile(
            fileName,
            languageVersion,
            onError,
            shouldCreateNewSourceFile
          );
    const fixtureProgram = ts.createProgram(
      [...program.getRootFileNames(), ...virtualSources.keys()],
      options,
      host
    );
    const evidence = ownershipEvidence({
      rootDir,
      typeOwnershipContext: {
        checker: fixtureProgram.getTypeChecker(),
        program: fixtureProgram
      }
    });
    const loaderRelative = path.relative(rootDir, loaderPath);
    const interfaceOwner = `${path.relative(rootDir, interfacePath)}:InterfaceDeclaration`;
    const functionOwner = `${path.relative(rootDir, functionPath)}:FunctionDeclaration`;
    const alternateRelative = path.relative(rootDir, alternatePath);
    const destructuredRelative = path.relative(rootDir, destructuredPath);
    const aliasedExportRelative = path.relative(rootDir, aliasedExportPath);
    const renamedCloneRelative = path.relative(rootDir, renamedClonePath);
    const permissiveParserRelative = path.relative(rootDir, permissiveParserPath);
    const composedCloneRelative = path.relative(rootDir, composedClonePath);
    const unrelatedFormatterRelative = path.relative(rootDir, unrelatedFormatterPath);
    const scalarProjectionRelative = path.relative(rootDir, scalarProjectionPath);
    const alternateOwners = {
      TemplateGovernanceStatus: `${alternateRelative}:TypeAliasDeclaration`,
      TemplateLifecycleStatus: `${alternateRelative}:TypeAliasDeclaration`,
      WorkerTemplateGovernanceInput: `${alternateRelative}:TypeAliasDeclaration`,
      optionalTemplateGovernanceIdentifier: `${alternateRelative}:FunctionDeclaration`,
      optionalTemplateGovernanceReviewDueAt: `${alternateRelative}:FunctionDeclaration`,
      optionalTemplateGovernanceTags: `${alternateRelative}:FunctionDeclaration`,
      optionalTemplateGovernanceText: `${alternateRelative}:FunctionDeclaration`,
      templateGovernanceBodyKeys: `${alternateRelative}:VariableDeclaration`,
      templateGovernanceInputFromRequest: `${alternateRelative}:FunctionDeclaration`,
      templateGovernanceInvalidRequest: `${alternateRelative}:FunctionDeclaration`,
      templateGovernanceStatuses: `${alternateRelative}:VariableDeclaration`,
      templateLifecycleStatuses: `${alternateRelative}:VariableDeclaration`
    };
    const diagnosticCount = ts.getPreEmitDiagnostics(fixtureProgram).length;
    const aliasedNames = [
      "templateGovernanceInputFromRequest",
      "templateGovernanceStatuses",
      "templateLifecycleStatuses"
    ];
    return {
      alternateExportFailures: evidence.alternateExportFailures,
      bindingMutations: evidence.bindingMutations,
      diagnosticCount,
      dynamicAccesses: evidence.dynamicAccesses,
      ownedDeclarations: evidence.ownedDeclarations,
      semanticCloneFailures: evidence.semanticCloneFailures,
      valid: evidence.valid === false && diagnosticCount === 0 &&
        evidence.dynamicAccesses?.length >= 12 &&
        evidence.dynamicAccesses.every((entry) => entry.startsWith(`${loaderRelative}:`)) &&
        evidence.bindingMutations?.length === 2 &&
        evidence.semanticCloneFailures?.filter((entry) =>
          entry.startsWith(`${renamedCloneRelative}:`)).length >= 3 &&
        evidence.semanticCloneFailures?.some((entry) =>
          entry.startsWith(`${permissiveParserRelative}:`) &&
          entry.endsWith(":governance_request_parser")) &&
        evidence.semanticCloneFailures?.filter((entry) =>
          entry.startsWith(`${composedCloneRelative}:`)).length >= 2 &&
        !evidence.semanticCloneFailures?.some((entry) =>
          entry.startsWith(`${unrelatedFormatterRelative}:`) ||
          entry.startsWith(`${scalarProjectionRelative}:`)) &&
        evidence.ownedDeclarations?.WorkerTemplateGovernanceInput?.includes(interfaceOwner) &&
        evidence.ownedDeclarations?.WorkerTemplateGovernanceInput?.includes(functionOwner) &&
        ["templateGovernanceInputFromRequest", "templateGovernanceStatuses",
          "templateLifecycleStatuses"].every((name) =>
          evidence.ownedDeclarations?.[name]?.includes(
            `${destructuredRelative}:VariableDeclaration`
          )) &&
        aliasedNames.every((name) =>
          evidence.alternateExportFailures?.includes(`${aliasedExportRelative}:${name}`)) &&
        Object.entries(alternateOwners).every(([name, owner]) =>
          evidence.ownedDeclarations?.[name]?.includes(owner))
    };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : String(error),
      valid: false
    };
  }
}

function reportFreshnessEvidence(rootDir, report) {
  const generatedAtMs = Date.parse(report?.generatedAt ?? "");
  const sourcePaths = [
    assignmentModelFilePath,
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

export function checkApiWorkerTemplateGovernancePrimitivesBoundary(input) {
  const canonical = safeSourceEvidence(input);
  const ownership = ownershipEvidence(input);
  const wholeProgramNegativeFixture = wholeProgramNegativeFixtureEvidence(input);
  const directTests = testDigestEvidence({
    expectedDigests: expectedDirectTestDigests,
    expectedExpectCounts: expectedDirectExpectCounts,
    rootDir: input.rootDir,
    source: input.testSource,
    sourcePath: testFilePath,
    suiteTitle: "templateGovernancePrimitives"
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
  const appendFixture = (label, target, sourceText, appended, expectedFailureCodes) => ({
    changed: true,
    expectedFailureCodes,
    label,
    mutated: sourceText + "\n" + appended + "\n",
    target
  });
  const fixtures = [
    fixture("missing_export", "module", input.moduleSource,
      "export async function templateGovernanceInputFromRequest",
      "async function templateGovernanceInputFromRequest", ["export_manifest_invalid"]),
    appendFixture("extra_export", "module", input.moduleSource,
      "export const alternateTemplateGovernance = true;", ["export_manifest_invalid"]),
    appendFixture("aliased_extra_export", "module", input.moduleSource,
      "const hiddenGovernanceExport = true; export { hiddenGovernanceExport as alternateTemplateGovernance };",
      ["export_manifest_invalid"]),
    fixture("export_private_body_keys", "module", input.moduleSource,
      "const templateGovernanceBodyKeys", "export const templateGovernanceBodyKeys",
      ["export_manifest_invalid"]),
    fixture("governance_status_type_drift", "module", input.moduleSource,
      '"school_safe" | "needs_review" | "blocked"',
      '"school_safe" | "needs_review" | "approved"',
      ["module_declaration_invalid:TemplateGovernanceStatus"]),
    fixture("lifecycle_status_type_drift", "module", input.moduleSource,
      '"published" | "needs_review" | "archived"',
      '"published" | "needs_review" | "draft"',
      ["module_declaration_invalid:TemplateLifecycleStatus"]),
    fixture("governance_input_type_drift", "module", input.moduleSource,
      "  governanceNote?: string;", "  governanceNote: string;",
      ["module_declaration_invalid:WorkerTemplateGovernanceInput"]),
    fixture("governance_vocabulary_drift", "module", input.moduleSource,
      '  "blocked"\n]);', '  "approved"\n]);',
      ["module_declaration_invalid:templateGovernanceStatuses"]),
    fixture("lifecycle_vocabulary_drift", "module", input.moduleSource,
      '  "archived"\n]);', '  "draft"\n]);',
      ["module_declaration_invalid:templateLifecycleStatuses"]),
    fixture("body_key_removed", "module", input.moduleSource,
      '  "organizationUnitId",\n', "",
      ["module_declaration_invalid:templateGovernanceBodyKeys"]),
    fixture("body_key_added", "module", input.moduleSource,
      '  "visibility"\n]);', '  "visibility",\n  "tenantId"\n]);',
      ["module_declaration_invalid:templateGovernanceBodyKeys"]),
    fixture("error_status_drift", "module", input.moduleSource,
      'new WorkerAuthorizationError(400, "invalid_request_body")',
      'new WorkerAuthorizationError(403, "invalid_request_body")',
      ["module_declaration_invalid:templateGovernanceInvalidRequest"]),
    fixture("error_code_drift", "module", input.moduleSource,
      'new WorkerAuthorizationError(400, "invalid_request_body")',
      'new WorkerAuthorizationError(400, "invalid_template_governance")',
      ["module_declaration_invalid:templateGovernanceInvalidRequest"]),
    fixture("optional_text_safety_removed", "module", input.moduleSource,
      "!approvalSubmissionSafeTextPattern.test(value)", "false",
      ["module_declaration_invalid:optionalTemplateGovernanceText"]),
    fixture("optional_identifier_validation_removed", "module", input.moduleSource,
      "!workerPathParamPattern.test(value.trim())", "false",
      ["module_declaration_invalid:optionalTemplateGovernanceIdentifier"]),
    fixture("tag_count_drift", "module", input.moduleSource,
      "value.length > 12", "value.length > 13",
      ["module_declaration_invalid:optionalTemplateGovernanceTags"]),
    fixture("tag_length_drift", "module", input.moduleSource,
      "tag.trim().length > 40", "tag.trim().length > 41",
      ["module_declaration_invalid:optionalTemplateGovernanceTags"]),
    fixture("tag_safety_removed", "module", input.moduleSource,
      "!approvalSubmissionSafeTextPattern.test(tag)", "false",
      ["module_declaration_invalid:optionalTemplateGovernanceTags"]),
    fixture("review_date_validation_removed", "module", input.moduleSource,
      "const parsed = isoTimestamp(value.trim());", "const parsed = value.trim();",
      ["module_declaration_invalid:optionalTemplateGovernanceReviewDueAt"]),
    fixture("declared_limit_drift", "module", input.moduleSource,
      "Number(contentLength) > 4096", "Number(contentLength) > 8192",
      ["module_declaration_invalid:templateGovernanceInputFromRequest"]),
    fixture("actual_limit_drift", "module", input.moduleSource,
      "rawBody.length > 4096", "rawBody.length > 8192",
      ["module_declaration_invalid:templateGovernanceInputFromRequest"]),
    fixture("content_type_drift", "module", input.moduleSource,
      '!contentType.includes("application/json")',
      'contentType.includes("application/json")',
      ["module_declaration_invalid:templateGovernanceInputFromRequest"]),
    fixture("empty_body_fallback_drift", "module", input.moduleSource,
      "rawBody.trim() ? JSON.parse(rawBody) as unknown : {}",
      "rawBody.trim() ? JSON.parse(rawBody) as unknown : parsed",
      ["module_declaration_invalid:templateGovernanceInputFromRequest"]),
    fixture("root_validation_removed", "module", input.moduleSource,
      "  if (!isRecord(parsed)) {", "  if (false) {",
      ["module_declaration_invalid:templateGovernanceInputFromRequest"]),
    fixture("key_validation_removed", "module", input.moduleSource,
      "keys.some((key) => !templateGovernanceBodyKeys.has(key))", "false",
      ["module_declaration_invalid:templateGovernanceInputFromRequest"]),
    fixture("governance_status_validation_removed", "module", input.moduleSource,
      "templateGovernanceStatuses.has(parsed.governanceStatus as TemplateGovernanceStatus)",
      "true",
      ["module_declaration_invalid:templateGovernanceInputFromRequest"]),
    fixture("lifecycle_status_validation_removed", "module", input.moduleSource,
      "templateLifecycleStatuses.has(parsed.lifecycleStatus as TemplateLifecycleStatus)",
      "true",
      ["module_declaration_invalid:templateGovernanceInputFromRequest"]),
    fixture("visibility_validation_removed", "module", input.moduleSource,
      "templateVisibilities.has(parsed.visibility as TemplateVisibility)", "true",
      ["module_declaration_invalid:templateGovernanceInputFromRequest"]),
    fixture("organization_identifier_bypass", "module", input.moduleSource,
      "optionalTemplateGovernanceIdentifier(parsed.organizationUnitId)",
      "String(parsed.organizationUnitId)",
      ["module_declaration_invalid:templateGovernanceInputFromRequest"]),
    fixture("governance_note_limit_drift", "module", input.moduleSource,
      "optionalTemplateGovernanceText(parsed.governanceNote, 500)",
      "optionalTemplateGovernanceText(parsed.governanceNote, 501)",
      ["module_declaration_invalid:templateGovernanceInputFromRequest"]),
    fixture("review_date_bypass", "module", input.moduleSource,
      "optionalTemplateGovernanceReviewDueAt(parsed.reviewDueAt)",
      "String(parsed.reviewDueAt)",
      ["module_declaration_invalid:templateGovernanceInputFromRequest"]),
    fixture("tags_bypass", "module", input.moduleSource,
      "optionalTemplateGovernanceTags(parsed.tags)", "parsed.tags as string[]",
      ["module_declaration_invalid:templateGovernanceInputFromRequest"]),
    fixture("invalid_enum_guard_removed", "module", input.moduleSource,
      "  if (\n    (parsed.governanceStatus !== undefined && !input.governanceStatus)",
      "  if (\n    false && (parsed.governanceStatus !== undefined && !input.governanceStatus)",
      ["module_declaration_invalid:templateGovernanceInputFromRequest"]),
    fixture("effective_change_guard_removed", "module", input.moduleSource,
      "  if (!hasGovernanceChange) {", "  if (false) {",
      ["module_declaration_invalid:templateGovernanceInputFromRequest"]),
    fixture("module_import_owner_drift", "module", input.moduleSource,
      'from "./workerErrors";', 'from "./requestPrimitives";',
      ["module_import_manifest_invalid"]),
    appendFixture("duplicate_shell_parser", "worker", input.workerSource,
      "async function templateGovernanceInputFromRequest() { return {}; }",
      ["duplicate_shell_owner"]),
    appendFixture("duplicate_shell_type", "worker", input.workerSource,
      "type WorkerTemplateGovernanceInput = { drift: true };",
      ["duplicate_shell_owner"]),
    appendFixture("duplicate_shell_interface", "worker", input.workerSource,
      "interface WorkerTemplateGovernanceInput { drift: true }",
      ["duplicate_shell_owner"]),
    appendFixture("duplicate_shell_function", "worker", input.workerSource,
      "function WorkerTemplateGovernanceInput() { return { drift: true }; }",
      ["duplicate_shell_owner"]),
    appendFixture("destructured_shell_owner", "worker", input.workerSource,
      "const alternateGovernanceOwners = { templateGovernanceInputFromRequest: async () => ({}), templateGovernanceStatuses: new Set(), templateLifecycleStatuses: new Set() }; const { templateGovernanceInputFromRequest, templateGovernanceStatuses, templateLifecycleStatuses } = alternateGovernanceOwners;",
      ["duplicate_shell_owner"]),
    appendFixture("stale_shell_helper", "worker", input.workerSource,
      "function optionalTemplateGovernanceText() { return undefined; }",
      ["duplicate_shell_owner"]),
    fixture("aliased_shell_import", "worker", input.workerSource,
      "  templateGovernanceInputFromRequest,",
      "  templateGovernanceInputFromRequest as parseTemplateGovernance,",
      ["shell_import_manifest_invalid"]),
    appendFixture("dynamic_import", "worker", input.workerSource,
      'void import("' + moduleSpecifier + '");', ["shell_module_access_invalid"]),
    appendFixture("split_require_alias", "worker", input.workerSource,
      'const loadGovernance = require; const governancePath = "./api-worker/templateGovernance" + "Primitives"; loadGovernance(governancePath);',
      ["shell_module_access_invalid"]),
    appendFixture("function_scoped_require_bind", "worker", input.workerSource,
      'function hiddenGovernanceLoader() { const loadGovernance = require.bind(null); return loadGovernance("' + moduleSpecifier + '"); }',
      ["shell_module_access_invalid"]),
    appendFixture("wrapper_return_require", "worker", input.workerSource,
      'function hiddenGovernanceLoader(path: string) { return require(path); } function dormantGovernanceLoad() { return hiddenGovernanceLoader("' + moduleSpecifier + '"); }',
      ["shell_module_access_invalid"]),
    appendFixture("module_require_wrapper", "worker", input.workerSource,
      'function dormantModuleGovernanceLoad() { return module.require("' + moduleSpecifier + '"); }',
      ["shell_module_access_invalid"]),
    appendFixture("arrow_require_wrapper", "worker", input.workerSource,
      'const hiddenArrowGovernanceLoad = (path: string) => require(path); hiddenArrowGovernanceLoad("' + moduleSpecifier + '");',
      ["shell_module_access_invalid"]),
    appendFixture("function_expression_require_wrapper", "worker", input.workerSource,
      'const hiddenExpressionGovernanceLoad = function (path: string) { return require(path); }; hiddenExpressionGovernanceLoad("' + moduleSpecifier + '");',
      ["shell_module_access_invalid"]),
    appendFixture("object_method_require_wrapper", "worker", input.workerSource,
      'const hiddenMethodGovernanceLoad = { load(path: string) { return require(path); } }; hiddenMethodGovernanceLoad.load("' + moduleSpecifier + '");',
      ["shell_module_access_invalid"]),
    appendFixture("object_property_require_wrapper", "worker", input.workerSource,
      'const hiddenPropertyGovernanceLoad = { load: (path: string) => require(path) }; hiddenPropertyGovernanceLoad.load("' + moduleSpecifier + '");',
      ["shell_module_access_invalid"]),
    appendFixture("assigned_require_wrapper", "worker", input.workerSource,
      'let hiddenAssignedGovernanceLoad: (path: string) => unknown; hiddenAssignedGovernanceLoad = (path: string) => require(path); hiddenAssignedGovernanceLoad("' + moduleSpecifier + '");',
      ["shell_module_access_invalid"]),
    appendFixture("node_create_require_loader", "worker", input.workerSource,
      'import { createRequire as createHiddenGovernanceRequire } from "node:module"; const hiddenGovernanceRequire = createHiddenGovernanceRequire(import.meta.url); hiddenGovernanceRequire("' + moduleSpecifier + '");',
      ["shell_module_access_invalid"]),
    appendFixture("namespace_create_require_loader", "worker", input.workerSource,
      'import * as hiddenNodeModule from "node:module"; const hiddenGovernanceRequire = hiddenNodeModule.createRequire(import.meta.url); hiddenGovernanceRequire("' + moduleSpecifier + '");',
      ["shell_module_access_invalid"]),
    appendFixture("default_create_require_loader", "worker", input.workerSource,
      'import hiddenNodeModule from "node:module"; const hiddenGovernanceRequire = hiddenNodeModule.createRequire(import.meta.url); hiddenGovernanceRequire("' + moduleSpecifier + '");',
      ["shell_module_access_invalid"]),
    appendFixture("import_equals_module_loader", "worker", input.workerSource,
      'import hiddenNodeModule = require("node:module"); const hiddenGovernanceRequire = hiddenNodeModule.createRequire(import.meta.url); hiddenGovernanceRequire("' + moduleSpecifier + '");',
      ["shell_module_access_invalid"]),
    appendFixture("require_call_loader", "worker", input.workerSource,
      'require.call(null, "' + moduleSpecifier + '");',
      ["shell_module_access_invalid"]),
    appendFixture("computed_require_bind", "worker", input.workerSource,
      'require["bind"](null)("' + moduleSpecifier + '");',
      ["shell_module_access_invalid"]),
    appendFixture("imported_binding_write", "worker", input.workerSource,
      "templateGovernanceStatuses = new Set();", ["binding_write_invalid"]),
    appendFixture("imported_binding_increment", "worker", input.workerSource,
      "templateGovernanceInputFromRequest++;", ["binding_write_invalid"]),
    fixture("version_consumer_drift", "worker", input.workerSource,
      '      value.lifecycleStatus,\n      templateLifecycleStatuses,\n      "invalid_template_version_lifecycle_status"',
      '      value.lifecycleStatus,\n      new Set(),\n      "invalid_template_version_lifecycle_status"',
      ["consumer_declaration_manifest_invalid"]),
    fixture("lineage_consumer_drift", "worker", input.workerSource,
      '    governance.governanceStatus ?? storedTemplate.governanceStatus,\n    templateGovernanceStatuses,\n    "invalid_template_lineage_governance_status"',
      '    governance.governanceStatus ?? storedTemplate.governanceStatus,\n    new Set(),\n    "invalid_template_lineage_governance_status"',
      ["consumer_declaration_manifest_invalid"]),
    fixture("approval_projection_drift", "worker", input.workerSource,
      'input.status === "approved" ? "published" : "needs_review"',
      'input.status === "approved" ? "archived" : "needs_review"',
      ["consumer_declaration_manifest_invalid"]),
    fixture("route_wiring_drift", "worker", input.workerSource,
      "  inputFromRequest: templateGovernanceInputFromRequest,",
      '  inputFromRequest: async () => { throw new Error("drift"); },',
      ["route_call_manifest_invalid"]),
    fixture("write_model_import_removed", "writeModel", input.writeModelSource,
      'import type {\n  TemplateGovernanceStatus,\n  TemplateLifecycleStatus,\n  WorkerTemplateGovernanceInput\n} from "./templateGovernancePrimitives";\n',
      "", ["write_model_module_access_invalid", "write_model_type_bridge_invalid"]),
    fixture("write_model_export_removed", "writeModel", input.writeModelSource,
      'export type {\n  TemplateGovernanceStatus,\n  TemplateLifecycleStatus,\n  WorkerTemplateGovernanceInput\n} from "./templateGovernancePrimitives";\n',
      "", ["write_model_module_access_invalid", "write_model_type_bridge_invalid"]),
    appendFixture("write_model_local_type_duplicate", "writeModel", input.writeModelSource,
      'type WorkerTemplateGovernanceInput = { drift: true };',
      ["duplicate_write_model_type_owner"]),
    fixture("assignment_model_import_removed", "assignmentModel", input.assignmentModelSource,
      'import type {\n  TemplateGovernanceStatus,\n  TemplateLifecycleStatus\n} from "./templateGovernancePrimitives";\n',
      "", ["assignment_model_module_access_invalid", "assignment_model_type_bridge_invalid"]),
    fixture("assignment_model_export_removed", "assignmentModel", input.assignmentModelSource,
      'export type {\n  TemplateGovernanceStatus,\n  TemplateLifecycleStatus\n} from "./templateGovernancePrimitives";\n',
      "", ["assignment_model_module_access_invalid", "assignment_model_type_bridge_invalid"]),
    appendFixture("assignment_model_local_type_duplicate", "assignmentModel",
      input.assignmentModelSource, 'type TemplateGovernanceStatus = "drift";',
      ["duplicate_assignment_model_type_owner"])
  ];
  const fixtureFailures = fixtures.flatMap((item) => {
    if (!item.changed) return [`${item.label}:not_changed`];
    const evidence = safeSourceEvidence({
      ...input,
      assignmentModelSource: item.target === "assignmentModel"
        ? item.mutated
        : input.assignmentModelSource,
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
  const invalidComment = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace('describe("templateGovernancePrimitives"', 'describe("comment-only template governance evidence"'), sourcePath: testFilePath, suiteTitle: "templateGovernancePrimitives" });
  const invalidVitest = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace('import { describe, expect, it, vi } from "vitest";', 'import { describe, expect, it as realIt, vi } from "vitest";\nconst it = (...args) => realIt(...args);'), sourcePath: testFilePath, suiteTitle: "templateGovernancePrimitives" });
  const invalidReplacement = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: `${input.testSource}\nvi["mock"]("./templateGovernancePrimitives", () => ({}));\n`, sourcePath: testFilePath, suiteTitle: "templateGovernancePrimitives" });
  const invalidSkipped = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace('it("exposes the exact template governance vocabularies"', 'it.skip("exposes the exact template governance vocabularies"'), sourcePath: testFilePath, suiteTitle: "templateGovernancePrimitives" });
  const invalidConditionalSuite = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace('describe("templateGovernancePrimitives", () => {', 'if (false) {\ndescribe("templateGovernancePrimitives", () => {').replace(/\n\}\);\s*$/, '\n});\n}'), sourcePath: testFilePath, suiteTitle: "templateGovernancePrimitives" });
  const assertion = 'expect([...templateLifecycleStatuses]).toEqual(["published", "needs_review", "archived"]);';
  const invalidConditionalAssertion = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace(assertion, `if (false) { ${assertion} }`), sourcePath: testFilePath, suiteTitle: "templateGovernancePrimitives" });
  const invalidLoopAssertion = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace(assertion, `for (; false;) { ${assertion} }`), sourcePath: testFilePath, suiteTitle: "templateGovernancePrimitives" });
  const invalidSpreadLoopAssertion = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace(assertion, `for (const _ of [...[]]) { ${assertion} }`), sourcePath: testFilePath, suiteTitle: "templateGovernancePrimitives" });
  const invalidUnreachableAssertion = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace(assertion, `return;\n    ${assertion}`), sourcePath: testFilePath, suiteTitle: "templateGovernancePrimitives" });
  const invalidIntegration = testDigestEvidence({ expectedDigests: expectedIntegrationTestDigests, rootDir: input.rootDir, source: mutateTest(input.integrationTestSource, input.rootDir, integrationTestFilePath, "rejects invalid Worker template governance bodies before opening PostgreSQL", "expect(createPostgresClient).not.toHaveBeenCalled();", "expect(createPostgresClient).toHaveBeenCalled();"), sourcePath: integrationTestFilePath, suiteTitle: "Cloudflare API Worker" });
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
