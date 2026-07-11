import { createHash } from "node:crypto";
import path from "node:path";
import ts from "typescript";

const gateName = "cloudflare-api-worker-lms-sync-run-hydration-primitives-boundary";
const moduleFilePath = "cloudflare/api-worker/lmsSyncRunHydrationPrimitives.ts";
const testFilePath = "cloudflare/api-worker/lmsSyncRunHydrationPrimitives.test.ts";
const workerFilePath = "cloudflare/api-worker.ts";
const integrationTestFilePath = "cloudflare/api-worker.test.ts";
const moduleSpecifier = "./api-worker/lmsSyncRunHydrationPrimitives";
const exportedNames = [
  "buildLmsSyncQueueSummary",
  "lmsSyncRunFromRow",
  "lmsSyncRunOperationalRowFromQueryRow",
  "lmsSyncRunRowFromQueryRow",
  "lmsSyncRunStatuses"
].sort();
const privateNames = ["lmsSyncRunStatus", "positiveInteger"].sort();
const expectedModuleImports = [
  ["pg", "QueryResultRow", true],
  ["./lmsSyncWriteModel", "LmsSyncRun", true],
  ["./lmsSyncWriteModel", "LmsSyncRunRow", true],
  ["./lmsSyncWriteModel", "LmsSyncRunStatus", true],
  ["./lmsSyncWriteModel", "OperationalRecordDigestRow", true],
  ["./requestPrimitives", "isRecord", false],
  ["./requestPrimitives", "isoTimestamp", false],
  ["./requestPrimitives", "nonEmptyString", false],
  ["./requestPrimitives", "nonNegativeInteger", false],
  ["./requestPrimitives", "timestampMs", false]
].sort(compareJson);
const expectedFunctionDigests = {
  buildLmsSyncQueueSummary: "4753026a7a39136967137684b0a567c42bd7d9d5e4d6f61a04f10a331df3c1f8",
  lmsSyncRunFromRow: "de47ea9f400e90f3dea111e7a23954f257cc3e70371678cc3380f7139c99bdad",
  lmsSyncRunOperationalRowFromQueryRow: "7373fc2003af0210dc6cd981d29b91c6ee385ba009c8b3a678e99b533632a3b9",
  lmsSyncRunRowFromQueryRow: "439439de3eb6aba6bacc48f8a0e733544e10856a315190f4ee500ea9ba08e79f",
  lmsSyncRunStatus: "d5cbe67e4da41e79c2814e0cd96b71fe54f1dab8108d9a581185fbea8b364411",
  positiveInteger: "a1743a07d9bc419f30e4f3dba2fc3f19bb2770b60dac662508c6ccdc670065b9"
};
const expectedStatusDigest = "0afc13446d0a4c626791982463c818121916c97b6789e362e2c7c25969a1b13e";
const expectedModuleSemanticDigest = "89f2b75646d52a2876670dadb4798b19541da17b0be1a31d5f6f38ef9d777ef6";
const expectedConsumerDigests = {
  readWorkerLmsSyncQueueInTransaction: "18a5afb55ff70002f45266501ef1727194e5f004d3c269d3db1b3504958a1837",
  retryableWorkerLmsSyncRunFromOperationalRow: "3616c605d99206b0e03a2ccecb0b4508e78b0cb9baa9167f304291eb085bbe9b"
};
const expectedFactoryDigests = {
  createLmsSyncWriteModel: "782607edb8b1826fb664309f7b9bad452f5b2d141f463922c99d9dd30d02dd35",
  createQueueReadModel: "90917bc35fb7b436c6efa1a0339cfa0e951129c8c4b64b7ac50693a0dacd3bd0"
};
const expectedResolvedCounts = {
  buildLmsSyncQueueSummary: 5,
  lmsSyncRunFromRow: 4,
  lmsSyncRunOperationalRowFromQueryRow: 3,
  lmsSyncRunRowFromQueryRow: 4,
  lmsSyncRunStatuses: 4
};
const expectedDirectTestDigests = {
  "adds normalized digest metadata to the canonical query-row projection": "0872ea23f44198ccd9ac2288231978461781fa866b5c012eebe575822e3a79e5",
  "exposes the exact status vocabulary": "eca935ce504761a15aecef1c483a864d18b132f80bc728da325b81f2115ab4f8",
  "hydrates every supported LMS sync-run field while keeping tenant authority external": "b398f7228ecf2e9bd47b3cf04ba1d9a936d4fce1820eaedba1b32da92be163d7",
  "normalizes query rows without mutating the source": "b8a35a4cae7d5f45fa81efdab5c3546e1a252d49ae778f5e1aba831fef2af1d4",
  "preserves exact fallback and positive-integer behavior": "2776a5194026c409028588846bed9e26625ec985ab46ab4374d53ff6dc0e0ecf",
  "returns an authoritative empty queue summary": "1b31f73d672373c215f05135157588ed6ee360b607f0016496e1d21ae60b72a7",
  "sorts queue runs deterministically and calculates every status count without mutation": "1bb09330405499ccc45e582f3fefbf306cd53a424d998717fb4758a24727e6e8"
};
const expectedTestSemanticDigest = "0b5a065d8853e20ec4a677acf228dc2a6d4e3e44137e31b85d89bd7990ab1bcf";
const expectedDirectExpectCounts = {
  "adds normalized digest metadata to the canonical query-row projection": 2,
  "exposes the exact status vocabulary": 1,
  "hydrates every supported LMS sync-run field while keeping tenant authority external": 1,
  "normalizes query rows without mutating the source": 3,
  "preserves exact fallback and positive-integer behavior": 3,
  "returns an authoritative empty queue summary": 1,
  "sorts queue runs deterministically and calculates every status count without mutation": 2
};
const expectedIntegrationTestDigests = {
  "keeps the LMS sync queue read model disabled in production by default": "f0809ed268dc49ef553d2009cbd250cb9c4a8ca34a26a89e6d539e9701c17f0d",
  "reads LMS sync queue through Hyperdrive with tenant RLS context and PostgreSQL session authority": "30facc5fd26586e445888d503f730f2853aa9ec220ab13d5a38091fc371d326b",
  "rejects Worker LMS sync retries when the operational payload digest is not authoritative": "af67399261d53b7f1be0aeabe4a18d54a3abe9e31122f3943fc6ca98b8e8a365",
  "requires a session proof before LMS sync queue reads can hit PostgreSQL": "b274c6ed3a30993e9eba4426cdea26d38aafcb3ec0905ae303f8f3201edd6b09",
  "retries Worker LMS sync state through Hyperdrive with queue record and sealed audit": "e42ff7767544171de6ca25335025c72218dee0a7224bf7ad1ace5cf171bcfe4f",
  "rolls back LMS sync queue transactions without leaking the Hyperdrive connection string": "f4321eef75efd6a8d1dcb9a360d674dee6820264b41d9b9a6567db0085ec61e1",
  "rolls back Worker LMS sync retry writes when operational persistence fails": "3ac639a562424ce8e805ddb7b69c4bc7da1a381efc9cac2eb80e9d1688161aa5"
};
const printer = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed, removeComments: true });

export function compareJson(left, right) {
  return JSON.stringify(left).localeCompare(JSON.stringify(right));
}

export function recordsEqual(left, right) {
  return JSON.stringify(Object.entries(left).sort(compareJson)) ===
    JSON.stringify(Object.entries(right).sort(compareJson));
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

export function ast(source, filePath, rootDir) {
  return ts.createSourceFile(path.resolve(rootDir, filePath), source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

export function nodeDigest(node, sourceFile) {
  return node ? sha256(printer.printNode(ts.EmitHint.Unspecified, node, sourceFile)) : undefined;
}

export function fileDigest(sourceFile) {
  return sha256(printer.printFile(sourceFile));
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

function exportedManifest(sourceFile) {
  return sourceFile.statements.flatMap((statement) => {
    const exported = statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword);
    if (!exported) return [];
    if (ts.isFunctionDeclaration(statement) && statement.name) return [statement.name.text];
    if (ts.isVariableStatement(statement)) return statement.declarationList.declarations.flatMap((declaration) =>
      ts.isIdentifier(declaration.name) ? [declaration.name.text] : []);
    return [];
  }).sort();
}

function declarations(sourceFile, names) {
  return Object.fromEntries(names.map((name) => {
    const matches = [];
    for (const statement of sourceFile.statements) {
      if (ts.isFunctionDeclaration(statement) && statement.name?.text === name) matches.push(statement);
      if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          if (ts.isIdentifier(declaration.name) && declaration.name.text === name) matches.push(declaration);
        }
      }
    }
    return [name, matches];
  }));
}

function functionDigests(sourceFile, names) {
  const items = declarations(sourceFile, names);
  return Object.fromEntries(Object.entries(items).map(([name, matches]) => [
    name,
    matches.length === 1 && ts.isFunctionDeclaration(matches[0]) ? nodeDigest(matches[0], sourceFile) : undefined
  ]));
}

function bindingWrites(sourceFile, names) {
  const target = new Set(names);
  const failures = [];
  function visit(node) {
    if (ts.isBinaryExpression(node) && ts.isIdentifier(node.left) && target.has(node.left.text) &&
        ts.isAssignmentOperator(node.operatorToken.kind)) failures.push(node.left.text);
    if ((ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
        ts.isIdentifier(node.operand) && target.has(node.operand.text)) failures.push(node.operand.text);
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return failures;
}

function callDigest(sourceFile, calleeName) {
  const matches = [];
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === calleeName) matches.push(node);
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return matches.length === 1 ? nodeDigest(matches[0], sourceFile) : undefined;
}

function moduleAccesses(sourceFile) {
  const accesses = [];
  function staticString(node, values = new Map()) {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const left = staticString(node.left, values);
      const right = staticString(node.right, values);
      return left !== undefined && right !== undefined ? left + right : undefined;
    }
    if (ts.isIdentifier(node)) return values.get(node.text);
  }
  const values = new Map();
  for (const statement of sourceFile.statements) {
    if (ts.isVariableStatement(statement)) for (const declaration of statement.declarationList.declarations) {
      if (ts.isIdentifier(declaration.name) && declaration.initializer) {
        const value = staticString(declaration.initializer, values);
        if (value !== undefined) values.set(declaration.name.text, value);
      }
    }
  }
  function loaderName(node) {
    if (ts.isIdentifier(node) && node.text === "require") return "require";
    if (ts.isIdentifier(node)) {
      const declaration = sourceFile.statements.filter(ts.isVariableStatement)
        .flatMap((statement) => [...statement.declarationList.declarations])
        .find((item) => ts.isIdentifier(item.name) && item.name.text === node.text);
      return declaration?.initializer && ts.isIdentifier(declaration.initializer) && declaration.initializer.text === "require"
        ? "require_alias" : undefined;
    }
  }
  function visit(node) {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier) && node.moduleSpecifier.text.includes("lmsSyncRunHydrationPrimitives")) {
      accesses.push({ kind: ts.isImportDeclaration(node) ? "static_import" : "export", value: node.moduleSpecifier.text });
    }
    if (ts.isCallExpression(node) && node.arguments[0]) {
      const loader = node.expression.kind === ts.SyntaxKind.ImportKeyword ? "dynamic_import" : loaderName(node.expression);
      const value = staticString(node.arguments[0], values);
      if (loader && ((value?.includes("lmsSyncRunHydrationPrimitives")) ||
          (!value && node.arguments[0].getText(sourceFile).includes("lmsSyncRunHydration")))) {
        accesses.push({ kind: loader, value });
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return accesses;
}

function sourceEvidence({ moduleSource, rootDir, workerSource }) {
  const moduleAst = ast(moduleSource, moduleFilePath, rootDir);
  const workerAst = ast(workerSource, workerFilePath, rootDir);
  const failures = [];
  const moduleDeclarations = declarations(moduleAst, [...exportedNames, ...privateNames]);
  const workerDeclarations = declarations(workerAst, [...exportedNames, ...privateNames]);
  const functionDigestEvidence = functionDigests(moduleAst, [...exportedNames.filter((name) => name !== "lmsSyncRunStatuses"), ...privateNames]);
  const statusDeclaration = moduleDeclarations.lmsSyncRunStatuses;
  const statusDigest = statusDeclaration.length === 1 ? nodeDigest(statusDeclaration[0], moduleAst) : undefined;
  const consumerDigests = functionDigests(workerAst, Object.keys(expectedConsumerDigests));
  const factoryDigests = Object.fromEntries(Object.keys(expectedFactoryDigests).map((name) => [name, callDigest(workerAst, name)]));
  const accesses = moduleAccesses(workerAst);
  const workerTypeAliases = workerAst.statements.filter(ts.isTypeAliasDeclaration)
    .map((statement) => statement.name.text)
    .filter((name) => ["LmsSyncRun", "LmsSyncRunRow", "LmsSyncRunStatus"].includes(name));
  const shellImport = workerAst.statements.filter(ts.isImportDeclaration).filter((statement) =>
    ts.isStringLiteral(statement.moduleSpecifier) && statement.moduleSpecifier.text === moduleSpecifier);
  const shellImportedNames = shellImport.flatMap((statement) =>
    statement.importClause?.namedBindings && ts.isNamedImports(statement.importClause.namedBindings)
      ? statement.importClause.namedBindings.elements.map((element) => ({
          imported: element.propertyName?.text ?? element.name.text,
          local: element.name.text,
          typeOnly: Boolean(statement.importClause.isTypeOnly || element.isTypeOnly)
        })) : []);
  if (moduleAst.parseDiagnostics.length || workerAst.parseDiagnostics.length) failures.push("source_syntax_invalid");
  if (JSON.stringify(exportedManifest(moduleAst)) !== JSON.stringify(exportedNames)) failures.push("export_manifest_invalid");
  if (JSON.stringify(importRecords(moduleAst)) !== JSON.stringify(expectedModuleImports)) failures.push("module_import_manifest_invalid");
  if (shellImport.length !== 1 || JSON.stringify(shellImportedNames) !== JSON.stringify(exportedNames.map((name) => ({ imported: name, local: name, typeOnly: false })))) {
    failures.push("shell_import_manifest_invalid");
  }
  if (accesses.length !== 1 || accesses[0].kind !== "static_import" || accesses[0].value !== moduleSpecifier) failures.push("module_access_invalid");
  if (Object.values(workerDeclarations).some((matches) => matches.length)) failures.push("duplicate_shell_declaration");
  if (workerTypeAliases.length) failures.push("duplicate_lms_type_declaration");
  if (bindingWrites(moduleAst, [...exportedNames, ...privateNames]).length || bindingWrites(workerAst, exportedNames).length) failures.push("binding_write_invalid");
  for (const [name, digest] of Object.entries(expectedFunctionDigests)) {
    if (functionDigestEvidence[name] !== digest) failures.push(`module_declaration_invalid:${name}`);
  }
  if (statusDigest !== expectedStatusDigest) failures.push("module_declaration_invalid:lmsSyncRunStatuses");
  for (const [name, digest] of Object.entries(expectedConsumerDigests)) {
    if (consumerDigests[name] !== digest) failures.push(`consumer_declaration_invalid:${name}`);
  }
  for (const [name, digest] of Object.entries(expectedFactoryDigests)) {
    if (factoryDigests[name] !== digest) failures.push(`factory_injection_invalid:${name}`);
  }
  return {
    accesses,
    consumerDigests,
    factoryDigests,
    failureCodes: [...new Set(failures)].sort(),
    functionDigests: functionDigestEvidence,
    moduleSemanticDigest: fileDigest(moduleAst),
    statusDigest,
    valid: failures.length === 0
  };
}

export function testDigestEvidence({
  enforceUnconditionalAssertions = true,
  expectedDigests,
  expectedExpectCounts,
  rootDir,
  source,
  sourcePath,
  suiteTitle
}) {
  const fileName = path.resolve(rootDir, sourcePath);
  const compilerOptions = { module: ts.ModuleKind.ESNext, noLib: true, noResolve: true, target: ts.ScriptTarget.Latest };
  const host = ts.createCompilerHost(compilerOptions, true);
  host.fileExists = (candidate) => path.resolve(candidate) === fileName;
  host.readFile = (candidate) => path.resolve(candidate) === fileName ? source : undefined;
  host.getSourceFile = (candidate, languageVersion) => path.resolve(candidate) === fileName
    ? ts.createSourceFile(candidate, source, languageVersion, true, ts.ScriptKind.TS) : undefined;
  host.writeFile = () => {};
  const program = ts.createProgram([fileName], compilerOptions, host);
  const sourceFile = program.getSourceFile(fileName);
  if (!sourceFile) return { valid: false };
  const checker = program.getTypeChecker();
  const calls = new Map(Object.keys(expectedDigests).map((title) => [title, []]));
  const expectCounts = Object.fromEntries(Object.keys(expectedDigests).map((title) => [title, 0]));
  const vitestNodes = new Map(["describe", "expect", "it", "vi"].map((name) => [name, []]));
  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier) ||
        statement.moduleSpecifier.text !== "vitest" || !statement.importClause?.namedBindings ||
        !ts.isNamedImports(statement.importClause.namedBindings)) continue;
    for (const element of statement.importClause.namedBindings.elements) {
      if (!element.isTypeOnly && !element.propertyName && vitestNodes.has(element.name.text)) vitestNodes.get(element.name.text).push(element.name);
    }
  }
  const symbols = new Map([...vitestNodes].map(([name, nodes]) => [name, nodes.length === 1 ? checker.getSymbolAtLocation(nodes[0]) : undefined]));
  const mismatches = [];
  const placementFailures = [];
  const replacements = [];
  const replacementNames = new Set(["mock", "doMock", "unmock", "doUnmock"]);
  function same(identifier) { return checker.getSymbolAtLocation(identifier) === symbols.get(identifier.text); }
  function unwrapExpression(node) {
    while (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) ||
      ts.isTypeAssertionExpression(node) || ts.isSatisfiesExpression(node) ||
      ts.isNonNullExpression(node)) node = node.expression;
    return node;
  }
  function derivesFromVi(input, seen = new Set()) {
    const node = unwrapExpression(input);
    if (ts.isObjectLiteralExpression(node)) {
      return node.properties.some((property) =>
        ts.isSpreadAssignment(property) && derivesFromVi(property.expression, seen));
    }
    if (ts.isConditionalExpression(node)) {
      return derivesFromVi(node.whenTrue, seen) || derivesFromVi(node.whenFalse, seen);
    }
    if (!ts.isIdentifier(node)) return false;
    const symbol = checker.getSymbolAtLocation(node);
    if (symbol === symbols.get("vi")) return true;
    if (!symbol || seen.has(symbol)) return false;
    const next = new Set([...seen, symbol]);
    return (symbol.declarations ?? []).some((declaration) => ts.isVariableDeclaration(declaration) && declaration.initializer && derivesFromVi(declaration.initializer, next));
  }
  function derivesFromReflect(input, seen = new Set()) {
    const node = unwrapExpression(input);
    if (!ts.isIdentifier(node)) return false;
    if (node.text === "Reflect") return true;
    const symbol = checker.getSymbolAtLocation(node);
    if (!symbol || seen.has(symbol)) return false;
    const next = new Set([...seen, symbol]);
    return (symbol.declarations ?? []).some((declaration) =>
      ts.isVariableDeclaration(declaration) && declaration.initializer &&
      derivesFromReflect(declaration.initializer, next));
  }
  function staticPropertyKey(input, seen = new Set()) {
    const node = unwrapExpression(input);
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ||
        ts.isNumericLiteral(node)) return node.text;
    if (!ts.isIdentifier(node)) return undefined;
    const symbol = checker.getSymbolAtLocation(node);
    if (!symbol || seen.has(symbol)) return undefined;
    const next = new Set([...seen, symbol]);
    for (const declaration of symbol.declarations ?? []) {
      if (ts.isVariableDeclaration(declaration) && declaration.initializer) {
        const key = staticPropertyKey(declaration.initializer, next);
        if (key !== undefined) return key;
      }
    }
    return undefined;
  }
  function selectedReplacementValues(input, key, seen = new Set()) {
    const node = unwrapExpression(input);
    if (seen.has(node)) return [];
    const next = new Set([...seen, node]);
    if (ts.isArrayLiteralExpression(node) && /^\d+$/u.test(key)) {
      const element = node.elements[Number(key)];
      if (!element || ts.isOmittedExpression(element)) return [];
      return [ts.isSpreadElement(element) ? element.expression : element];
    }
    if (ts.isObjectLiteralExpression(node)) {
      return node.properties.flatMap((property) => {
        if (ts.isSpreadAssignment(property)) {
          return selectedReplacementValues(property.expression, key, next);
        }
        const name = ts.isComputedPropertyName(property.name)
          ? staticPropertyKey(property.name.expression)
          : ts.isIdentifier(property.name) || ts.isStringLiteral(property.name) ||
              ts.isNoSubstitutionTemplateLiteral(property.name) || ts.isNumericLiteral(property.name)
            ? property.name.text
            : undefined;
        if (name !== key) return [];
        if (ts.isPropertyAssignment(property)) return [property.initializer];
        if (ts.isShorthandPropertyAssignment(property)) return [property.name];
        return [];
      });
    }
    if (ts.isIdentifier(node)) {
      const symbol = checker.getSymbolAtLocation(node);
      if (!symbol || seen.has(symbol)) return [];
      const symbolSeen = new Set([...next, symbol]);
      return (symbol.declarations ?? []).flatMap((declaration) =>
        ts.isVariableDeclaration(declaration) && declaration.initializer
          ? selectedReplacementValues(declaration.initializer, key, symbolSeen)
          : []);
    }
    if (ts.isCallExpression(node) &&
        (ts.isPropertyAccessExpression(node.expression) ||
          ts.isElementAccessExpression(node.expression))) {
      const method = ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text
        : node.expression.argumentExpression ? staticPropertyKey(node.expression.argumentExpression) : undefined;
      if (method === "assign" && ts.isIdentifier(unwrapExpression(node.expression.expression)) &&
          unwrapExpression(node.expression.expression).text === "Object") {
        return node.arguments.flatMap((argument) =>
          selectedReplacementValues(argument, key, next));
      }
    }
    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      const nestedKey = ts.isPropertyAccessExpression(node) ? node.name.text
        : node.argumentExpression ? staticPropertyKey(node.argumentExpression) : undefined;
      return nestedKey === undefined ? []
        : selectedReplacementValues(node.expression, nestedKey, next)
          .flatMap((selected) => selectedReplacementValues(selected, key, next));
    }
    return [];
  }
  function returnedReplacementExpressions(node) {
    if (ts.isArrowFunction(node) && !ts.isBlock(node.body)) return [node.body];
    const body = ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) ||
      ts.isArrowFunction(node) || ts.isMethodDeclaration(node) ||
      ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node)
      ? node.body : undefined;
    if (!body) return [];
    const result = [];
    function visit(current) {
      if (current !== body && (ts.isFunctionDeclaration(current) ||
          ts.isFunctionExpression(current) || ts.isArrowFunction(current) ||
          ts.isMethodDeclaration(current) || ts.isGetAccessorDeclaration(current) ||
          ts.isSetAccessorDeclaration(current))) return;
      if (ts.isReturnStatement(current) && current.expression) result.push(current.expression);
      ts.forEachChild(current, visit);
    }
    visit(body);
    return result;
  }
  function replacement(input, seen = new Set()) {
    const node = unwrapExpression(input);
    if (ts.isCallExpression(node)) {
      if ((ts.isPropertyAccessExpression(node.expression) ||
          ts.isElementAccessExpression(node.expression)) &&
          derivesFromReflect(node.expression.expression) &&
          (ts.isPropertyAccessExpression(node.expression)
            ? node.expression.name.text === "apply"
            : (ts.isStringLiteral(node.expression.argumentExpression) ||
              ts.isNoSubstitutionTemplateLiteral(node.expression.argumentExpression)) &&
              node.expression.argumentExpression.text === "apply")) {
        return node.arguments[0] ? replacement(node.arguments[0], seen) : undefined;
      }
      if ((ts.isPropertyAccessExpression(node.expression) ||
          ts.isElementAccessExpression(node.expression)) &&
          derivesFromReflect(node.expression.expression) &&
          (ts.isPropertyAccessExpression(node.expression)
            ? node.expression.name.text === "get"
            : node.expression.argumentExpression &&
              staticPropertyKey(node.expression.argumentExpression) === "get")) {
        const key = node.arguments[1] ? staticPropertyKey(node.arguments[1]) : undefined;
        if (node.arguments[0] && key !== undefined) {
          for (const value of selectedReplacementValues(node.arguments[0], key, seen)) {
            const found = replacement(value, seen);
            if (found) return found;
          }
        }
      }
      return replacement(node.expression, seen);
    }
    if (ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) ||
        ts.isArrowFunction(node) || ts.isMethodDeclaration(node) ||
        ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node)) {
      for (const expression of returnedReplacementExpressions(node)) {
        const found = replacement(expression, seen);
        if (found) return found;
      }
    }
    if (ts.isPropertyAccessExpression(node) && derivesFromVi(node.expression) && replacementNames.has(node.name.text)) return node.name.text;
    if (ts.isElementAccessExpression(node) && derivesFromVi(node.expression) && node.argumentExpression) {
      const name = staticPropertyKey(node.argumentExpression);
      if (name && replacementNames.has(name)) return name;
    }
    if ((ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node))) {
      const name = ts.isPropertyAccessExpression(node) ? node.name.text
        : node.argumentExpression ? staticPropertyKey(node.argumentExpression) : undefined;
      if (name && ["apply", "bind", "call"].includes(name)) {
        return replacement(node.expression, seen);
      }
      if (name) {
        for (const value of selectedReplacementValues(node.expression, name, seen)) {
          const found = replacement(value, seen);
          if (found) return found;
        }
      }
    }
    if (ts.isIdentifier(node)) {
      const symbol = checker.getSymbolAtLocation(node);
      if (!symbol || seen.has(symbol)) return undefined;
      const next = new Set([...seen, symbol]);
      for (const declaration of symbol.declarations ?? []) {
        if (ts.isFunctionDeclaration(declaration) || ts.isMethodDeclaration(declaration) ||
            ts.isGetAccessorDeclaration(declaration) || ts.isSetAccessorDeclaration(declaration)) {
          const found = replacement(declaration, next);
          if (found) return found;
        }
        if (ts.isVariableDeclaration(declaration) && declaration.initializer) {
          const found = replacement(declaration.initializer, next);
          if (found) return found;
        }
        if (ts.isBindingElement(declaration) && ts.isArrayBindingPattern(declaration.parent) &&
            ts.isVariableDeclaration(declaration.parent.parent) &&
            declaration.parent.parent.initializer) {
          const index = declaration.parent.elements.indexOf(declaration);
          for (const value of selectedReplacementValues(
            declaration.parent.parent.initializer,
            String(index),
            next
          )) {
            const found = replacement(value, next);
            if (found) return found;
          }
        }
        if (ts.isBindingElement(declaration) && ts.isObjectBindingPattern(declaration.parent) &&
            ts.isVariableDeclaration(declaration.parent.parent) && declaration.parent.parent.initializer &&
            derivesFromVi(declaration.parent.parent.initializer)) {
          const name = ts.isIdentifier(declaration.propertyName) ? declaration.propertyName.text :
            ts.isIdentifier(declaration.name) ? declaration.name.text : undefined;
          if (name && replacementNames.has(name)) return name;
        }
      }
    }
  }
  function isControlFlow(node) {
    return ts.isIfStatement(node) || ts.isSwitchStatement(node) ||
      ts.isTryStatement(node) || ts.isConditionalExpression(node) ||
      ts.isForStatement(node) || ts.isForInStatement(node) ||
      ts.isWhileStatement(node) || ts.isDoStatement(node) ||
      (ts.isBinaryExpression(node) && [
        ts.SyntaxKind.AmpersandAmpersandToken,
        ts.SyntaxKind.BarBarToken,
        ts.SyntaxKind.QuestionQuestionToken
      ].includes(node.operatorToken.kind)) ||
      (ts.isForOfStatement(node) && !provablyNonEmptyForOf(node));
  }
  function staticallyNonEmpty(node, seen = new Set()) {
    if (ts.isArrayLiteralExpression(node)) {
      return node.elements.some((element) =>
        !ts.isSpreadElement(element) || staticallyNonEmpty(element.expression, seen));
    }
    if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) ||
        ts.isTypeAssertionExpression(node) || ts.isSatisfiesExpression(node) ||
        ts.isNonNullExpression(node)) return staticallyNonEmpty(node.expression, seen);
    if (!ts.isIdentifier(node)) return false;
    const symbol = checker.getSymbolAtLocation(node);
    if (!symbol || seen.has(symbol)) return false;
    const next = new Set([...seen, symbol]);
    return (symbol.declarations ?? []).some((declaration) =>
      ts.isVariableDeclaration(declaration) && declaration.initializer &&
      staticallyNonEmpty(declaration.initializer, next));
  }
  function hasPositiveLengthAssertionBefore(node, expression) {
    let statement = node;
    while (statement.parent && !ts.isBlock(statement.parent) && !ts.isSourceFile(statement.parent)) {
      statement = statement.parent;
    }
    if (!statement.parent || !ts.isBlock(statement.parent)) return false;
    const statementIndex = statement.parent.statements.indexOf(statement);
    if (statementIndex < 0) return false;
    const iterableText = expression.getText(sourceFile);
    return statement.parent.statements.slice(0, statementIndex).some((candidate) => {
      let proven = false;
      function inspect(current) {
        if (ts.isCallExpression(current) && ts.isPropertyAccessExpression(current.expression) &&
            current.expression.name.text === "toHaveLength" && current.arguments.length === 1 &&
            ts.isNumericLiteral(current.arguments[0]) && Number(current.arguments[0].text) > 0 &&
            ts.isCallExpression(current.expression.expression) &&
            ts.isIdentifier(current.expression.expression.expression) &&
            current.expression.expression.expression.text === "expect" &&
            same(current.expression.expression.expression) &&
            current.expression.expression.arguments[0]?.getText(sourceFile) === iterableText) {
          proven = true;
        }
        ts.forEachChild(current, inspect);
      }
      inspect(candidate);
      return proven;
    });
  }
  function hasPositiveLengthAssertion(loop) {
    return hasPositiveLengthAssertionBefore(loop, loop.expression);
  }
  function provablyNonEmptyForOf(node) {
    return staticallyNonEmpty(node.expression) || hasPositiveLengthAssertion(node);
  }
  function containsBoundExpect(node) {
    let found = false;
    function inspect(current) {
      if (ts.isCallExpression(current) && ts.isIdentifier(current.expression) &&
          current.expression.text === "expect" && same(current.expression)) found = true;
      ts.forEachChild(current, inspect);
    }
    inspect(node);
    return found;
  }
  function staticBoolean(node, seen = new Set()) {
    node = unwrapExpression(node);
    if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
    if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
    if (node.kind === ts.SyntaxKind.NullKeyword) return false;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text.length > 0;
    if (ts.isNumericLiteral(node)) return Number(node.text) !== 0;
    if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken) {
      const value = staticBoolean(node.operand, seen);
      return value === undefined ? undefined : !value;
    }
    if (ts.isVoidExpression(node)) return false;
    if (ts.isIdentifier(node)) {
      if (node.text === "undefined" || node.text === "NaN") return false;
      const symbol = checker.getSymbolAtLocation(node);
      if (!symbol || seen.has(symbol)) return undefined;
      const next = new Set([...seen, symbol]);
      for (const declaration of symbol.declarations ?? []) {
        if (ts.isVariableDeclaration(declaration) && declaration.initializer) {
          const value = staticBoolean(declaration.initializer, next);
          if (value !== undefined) return value;
        }
      }
    }
    return undefined;
  }
  function statementMayReturn(statement) {
    if (ts.isReturnStatement(statement)) return true;
    if (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) return false;
    if (ts.isBlock(statement)) return statement.statements.some(statementMayReturn);
    if (ts.isIfStatement(statement)) {
      const condition = staticBoolean(statement.expression);
      if (condition === true) return statementMayReturn(statement.thenStatement);
      if (condition === false) {
        return Boolean(statement.elseStatement && statementMayReturn(statement.elseStatement));
      }
      return statementMayReturn(statement.thenStatement) ||
        Boolean(statement.elseStatement && statementMayReturn(statement.elseStatement));
    }
    if (ts.isSwitchStatement(statement)) {
      return statement.caseBlock.clauses.some((clause) => clause.statements.some(statementMayReturn));
    }
    if (ts.isTryStatement(statement)) {
      return statementMayReturn(statement.tryBlock) ||
        Boolean(statement.catchClause && statementMayReturn(statement.catchClause.block)) ||
        Boolean(statement.finallyBlock && statementMayReturn(statement.finallyBlock));
    }
    if (ts.isDoStatement(statement) || ts.isWhileStatement(statement) ||
        ts.isForStatement(statement) || ts.isForInStatement(statement) ||
        ts.isForOfStatement(statement) || ts.isLabeledStatement(statement) ||
        ts.isWithStatement(statement)) return statementMayReturn(statement.statement);
    return false;
  }
  function statementMayBypassFollowing(statement) {
    if (ts.isReturnStatement(statement) || ts.isThrowStatement(statement) ||
        ts.isBreakStatement(statement) || ts.isContinueStatement(statement)) return true;
    if (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) return false;
    if (ts.isBlock(statement)) return statement.statements.some(statementMayBypassFollowing);
    if (ts.isIfStatement(statement)) {
      const condition = staticBoolean(statement.expression);
      if (condition === true) return statementMayBypassFollowing(statement.thenStatement);
      if (condition === false) {
        return Boolean(statement.elseStatement &&
          statementMayBypassFollowing(statement.elseStatement));
      }
      return statementMayBypassFollowing(statement.thenStatement) ||
        Boolean(statement.elseStatement && statementMayBypassFollowing(statement.elseStatement));
    }
    if (ts.isTryStatement(statement)) {
      return statementMayBypassFollowing(statement.tryBlock) ||
        Boolean(statement.catchClause && statementMayBypassFollowing(statement.catchClause.block)) ||
        Boolean(statement.finallyBlock && statementMayBypassFollowing(statement.finallyBlock));
    }
    if (ts.isWithStatement(statement)) return statementMayBypassFollowing(statement.statement);
    return statementMayReturn(statement);
  }
  function iterationCallbackReachable(node) {
    const call = node.parent;
    if (!ts.isCallExpression(call) || !call.arguments.includes(node) ||
        !ts.isPropertyAccessExpression(call.expression) ||
        !["every", "filter", "find", "findIndex", "flatMap", "forEach", "map", "some"]
          .includes(call.expression.name.text)) return undefined;
    return staticallyNonEmpty(call.expression.expression) ||
      hasPositiveLengthAssertionBefore(call, call.expression.expression);
  }
  function recordUnreachableAssertions(statements, title) {
    let unreachable = false;
    for (const statement of statements) {
      if (unreachable && containsBoundExpect(statement)) {
        placementFailures.push(`unreachable_expect:${title}`);
      }
      if (statementMayBypassFollowing(statement)) unreachable = true;
    }
  }
  function visit(node, suites = [], activeTitle, controlDepth = 0) {
    if (activeTitle && enforceUnconditionalAssertions && ts.isBlock(node)) {
      recordUnreachableAssertions(node.statements, activeTitle);
    }
    if (activeTitle && enforceUnconditionalAssertions &&
        (ts.isCaseClause(node) || ts.isDefaultClause(node))) {
      recordUnreachableAssertions(node.statements, activeTitle);
    }
    if (ts.isCallExpression(node)) {
      const method = replacement(node) ?? replacement(node.expression);
      if (method) replacements.push(method);
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "describe" &&
        ts.isStringLiteral(node.arguments[0])) {
      const callback = node.arguments[1];
      if (node.arguments[0].text === suiteTitle && !same(node.expression)) mismatches.push("describe");
      if (node.arguments[0].text === suiteTitle &&
          (!ts.isExpressionStatement(node.parent) || !ts.isSourceFile(node.parent.parent))) {
        placementFailures.push(`suite_not_top_level:${suiteTitle}`);
      }
      if (callback && (ts.isArrowFunction(callback) || ts.isFunctionExpression(callback)) && ts.isBlock(callback.body)) {
        visit(callback.body, [...suites, node.arguments[0].text], activeTitle, 0);
        return;
      }
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "it" &&
        suites.includes(suiteTitle) && ts.isStringLiteral(node.arguments[0]) && calls.has(node.arguments[0].text)) {
      if (!same(node.expression)) mismatches.push(`it:${node.arguments[0].text}`);
      calls.get(node.arguments[0].text).push(node);
      const callback = node.arguments[1];
      if (callback && (ts.isArrowFunction(callback) || ts.isFunctionExpression(callback)) && ts.isBlock(callback.body)) {
        visit(callback.body, suites, node.arguments[0].text, 0);
        return;
      }
    }
    if (activeTitle && ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "expect") {
      expectCounts[activeTitle] += 1;
      if (!same(node.expression)) mismatches.push(`expect:${activeTitle}`);
      if (enforceUnconditionalAssertions && controlDepth > 0) {
        placementFailures.push(`conditional_expect:${activeTitle}`);
      }
    }
    if (activeTitle && (ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) ||
        ts.isArrowFunction(node) || ts.isMethodDeclaration(node) ||
        ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node)) &&
        containsBoundExpect(node)) {
      const callbackReachable = iterationCallbackReachable(node);
      if (callbackReachable === false) {
        placementFailures.push(`empty_callback_expect:${activeTitle}`);
      } else if (callbackReachable === undefined) {
        placementFailures.push(`nested_callable_expect:${activeTitle}`);
      }
    }
    const nextControlDepth = controlDepth + (isControlFlow(node) ? 1 : 0);
    ts.forEachChild(node, (child) => visit(child, suites, activeTitle, nextControlDepth));
  }
  visit(sourceFile);
  const actualDigests = Object.fromEntries([...calls].map(([title, matches]) => [title, matches.length === 1 ? nodeDigest(matches[0], sourceFile) : undefined]));
  return {
    actualDigests,
    fileSemanticDigest: fileDigest(sourceFile),
    mismatches,
    replacements,
    placementFailures,
    expectCounts,
    valid: [...calls.values()].every((matches) => matches.length === 1) && [...symbols.values()].every(Boolean) &&
      mismatches.length === 0 && placementFailures.length === 0 && replacements.length === 0 &&
      Object.values(expectCounts).every((count) => count > 0) &&
      (!expectedExpectCounts || recordsEqual(expectCounts, expectedExpectCounts)) &&
      JSON.stringify(actualDigests) === JSON.stringify(expectedDigests)
  };
}

export function executionEvidence(report, filePath, titles) {
  const files = report?.testFileResults?.filter((file) => file.path === filePath) ?? [];
  const assertions = files.length === 1 ? files[0].assertions : [];
  const matches = titles.map((title) => assertions.filter((assertion) => assertion.title === title));
  return {
    executedTestCount: matches.filter((items) => items.length === 1).length,
    valid: report?.valid === true && files.length === 1 && matches.every((items) => items.length === 1 && items[0].status === "passed")
  };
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
    const counts = Object.fromEntries(exportedNames.map((name) => [name, 0]));
    const locations = Object.fromEntries(exportedNames.map((name) => [name, []]));
    const moduleReferences = [];
    const dynamicAccesses = [];
    const typeOwnerFailures = [];
    const options = program.getCompilerOptions();
    const unalias = (symbol) => symbol && (symbol.flags & ts.SymbolFlags.Alias) ? checker.getAliasedSymbol(symbol) : symbol;
    function resolves(specifier, containingFile) {
      const resolved = ts.resolveModuleName(specifier, containingFile, options, ts.sys).resolvedModule?.resolvedFileName;
      return Boolean(resolved && path.resolve(resolved).replace(/\.d\.ts$/, ".ts") === canonicalPath);
    }
    function staticStrings(node, seen = new Set()) {
      if (!node) return [];
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
        return staticStrings(node.left, seen).flatMap((left) => staticStrings(node.right, seen).map((right) => left + right));
      }
      if (ts.isIdentifier(node)) {
        const symbol = checker.getSymbolAtLocation(node);
        if (!symbol || seen.has(symbol)) return [];
        const next = new Set([...seen, symbol]);
        return (symbol.declarations ?? []).flatMap((declaration) => ts.isVariableDeclaration(declaration) && declaration.initializer
          ? staticStrings(declaration.initializer, next) : []);
      }
      return [];
    }
    function requireDerived(node, seen = new Set()) {
      if (ts.isIdentifier(node) && node.text === "require") return true;
      const symbol = checker.getSymbolAtLocation(node);
      if (!symbol || seen.has(symbol)) return false;
      const next = new Set([...seen, symbol]);
      return (symbol.declarations ?? []).some((declaration) => ts.isVariableDeclaration(declaration) && declaration.initializer && requireDerived(declaration.initializer, next));
    }
    for (const sourceFile of program.getSourceFiles()) {
      const relative = path.relative(rootDir, sourceFile.fileName);
      if (!relative.startsWith(`cloudflare${path.sep}`) || relative.endsWith(".test.ts") || relative.endsWith(".d.ts")) continue;
      function visit(node) {
        if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier &&
            ts.isStringLiteral(node.moduleSpecifier) && resolves(node.moduleSpecifier.text, sourceFile.fileName)) {
          moduleReferences.push(`${relative}:${ts.SyntaxKind[node.kind]}:${node.moduleSpecifier.text}`);
        }
        if (ts.isCallExpression(node) && node.arguments[0] &&
            (node.expression.kind === ts.SyntaxKind.ImportKeyword || requireDerived(node.expression))) {
          const values = staticStrings(node.arguments[0]);
          if (values.some((value) => resolves(value, sourceFile.fileName)) ||
              (!values.length && node.arguments[0].getText(sourceFile).includes("lmsSyncRunHydration"))) {
            dynamicAccesses.push(`${relative}:${node.getStart(sourceFile)}`);
          }
        }
        if (ts.isIdentifier(node) && Object.hasOwn(counts, node.text) && unalias(checker.getSymbolAtLocation(node)) === exports.get(node.text)) {
          counts[node.text] += 1;
          locations[node.text].push(`${relative}:${ts.SyntaxKind[node.parent.kind]}`);
        }
        ts.forEachChild(node, visit);
      }
      visit(sourceFile);
    }
    const expectedOwners = {
      LmsSyncRun: "cloudflare/api-worker/lmsSyncWriteModel.ts",
      LmsSyncRunRow: "cloudflare/api-worker/lmsSyncWriteModel.ts",
      LmsSyncRunStatus: "cloudflare/api-worker/lmsSyncWriteModel.ts",
      OperationalRecordDigestRow: "cloudflare/api-worker/lmsSyncWriteModel.ts",
      QueryResultRow: "node_modules/@types/pg/index.d.ts"
    };
    for (const statement of canonicalSource.statements) {
      if (!ts.isImportDeclaration(statement) || !statement.importClause?.namedBindings ||
          !ts.isNamedImports(statement.importClause.namedBindings)) continue;
      for (const element of statement.importClause.namedBindings.elements) {
        if (!Object.hasOwn(expectedOwners, element.name.text)) continue;
        const symbol = unalias(checker.getSymbolAtLocation(element.name));
        const owners = [...new Set((symbol?.declarations ?? []).map((declaration) => path.relative(rootDir, declaration.getSourceFile().fileName)))];
        if (owners.length !== 1 || owners[0] !== expectedOwners[element.name.text] ||
            !(statement.importClause.isTypeOnly || element.isTypeOnly)) typeOwnerFailures.push(element.name.text);
      }
    }
    moduleReferences.sort();
    dynamicAccesses.sort();
    return {
      counts,
      dynamicAccesses,
      locations,
      moduleReferences,
      typeOwnerFailures,
      valid: recordsEqual(counts, expectedResolvedCounts) && dynamicAccesses.length === 0 && typeOwnerFailures.length === 0 &&
        JSON.stringify(moduleReferences) === JSON.stringify([`${workerFilePath}:ImportDeclaration:${moduleSpecifier}`])
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error), valid: false };
  }
}

export function fixture(label, target, source, from, to, expectedFailureCodes) {
  const mutated = source.replace(from, to);
  return { changed: mutated !== source, expectedFailureCodes, label, mutated, target };
}

export function mutateTest(source, rootDir, sourcePath, title, from, to) {
  const sourceFile = ast(source, sourcePath, rootDir);
  let target;
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "it" &&
        ts.isStringLiteral(node.arguments[0]) && node.arguments[0].text === title) target = node;
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  if (!target) return source;
  const original = source.slice(target.getStart(sourceFile), target.end);
  const changed = original.replace(from, to);
  return changed === original ? source : source.slice(0, target.getStart(sourceFile)) + changed + source.slice(target.end);
}

export function checkApiWorkerLmsSyncRunHydrationPrimitivesBoundary(input) {
  const canonical = sourceEvidence(input);
  const ownership = ownershipEvidence(input);
  const directTests = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, expectedExpectCounts: expectedDirectExpectCounts, rootDir: input.rootDir, source: input.testSource, sourcePath: testFilePath, suiteTitle: "lmsSyncRunHydrationPrimitives" });
  const integrationTests = testDigestEvidence({ expectedDigests: expectedIntegrationTestDigests, rootDir: input.rootDir, source: input.integrationTestSource, sourcePath: integrationTestFilePath, suiteTitle: "Cloudflare API Worker" });
  const directExecution = executionEvidence(input.behaviorReport, testFilePath, Object.keys(expectedDirectTestDigests));
  const integrationExecution = executionEvidence(input.behaviorReport, integrationTestFilePath, Object.keys(expectedIntegrationTestDigests));
  const fixtures = [
    fixture("missing_export", "module", input.moduleSource, "export function lmsSyncRunFromRow", "function lmsSyncRunFromRow", ["export_manifest_invalid"]),
    { changed: true, expectedFailureCodes: ["export_manifest_invalid"], label: "extra_export", mutated: `${input.moduleSource}\nexport function unexpectedLmsHydration() { return true; }\n`, target: "module" },
    fixture("export_private_helper", "module", input.moduleSource, "function positiveInteger", "export function positiveInteger", ["export_manifest_invalid"]),
    { changed: true, expectedFailureCodes: ["duplicate_shell_declaration"], label: "duplicate_shell_declaration", mutated: `${input.workerSource}\nfunction lmsSyncRunFromRow() { return {}; }\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["duplicate_lms_type_declaration"], label: "duplicate_shell_type", mutated: `${input.workerSource}\ntype LmsSyncRun = { id: string };\n`, target: "worker" },
    fixture("aliased_shell_import", "worker", input.workerSource, "buildLmsSyncQueueSummary,", "buildLmsSyncQueueSummary as summarizeLmsQueue,", ["shell_import_manifest_invalid"]),
    { changed: true, expectedFailureCodes: ["module_access_invalid"], label: "namespace_import", mutated: `${input.workerSource}\nimport * as hydration from "${moduleSpecifier}";\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["module_access_invalid"], label: "dynamic_import", mutated: `${input.workerSource}\nvoid import("${moduleSpecifier}");\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["module_access_invalid"], label: "split_dynamic_import", mutated: `${input.workerSource}\nconst hydrationPath = "./api-worker/lmsSyncRunHydration" + "Primitives";\nvoid import(hydrationPath);\n`, target: "worker" },
    { changed: true, expectedFailureCodes: ["module_access_invalid"], label: "require_alias", mutated: `${input.workerSource}\nconst loadHydration = require;\nconst hydrationPath = "./api-worker/lmsSyncRunHydration" + "Primitives";\nloadHydration(hydrationPath);\n`, target: "worker" },
    fixture("alternate_static_path", "worker", input.workerSource, moduleSpecifier, "./api-worker/../api-worker/lmsSyncRunHydrationPrimitives", ["shell_import_manifest_invalid"]),
    fixture("canonical_type_owner_drift", "module", input.moduleSource, 'from "./lmsSyncWriteModel";', 'from "./queueReadModel";', ["module_import_manifest_invalid"]),
    { changed: true, expectedFailureCodes: ["binding_write_invalid"], label: "imported_binding_write", mutated: `${input.workerSource}\nlmsSyncRunStatuses = new Set();\n`, target: "worker" },
    fixture("status_vocabulary_drift", "module", input.moduleSource, '  "retrying"\n]);', '  "cancelled"\n]);', ["module_declaration_invalid:lmsSyncRunStatuses"]),
    fixture("status_fallback_drift", "module", input.moduleSource, ': "queued";', ': "failed";', ["module_declaration_invalid:lmsSyncRunStatus"]),
    fixture("positive_integer_drift", "module", input.moduleSource, "Math.max(1, nonNegativeInteger(value, fallback))", "Math.max(0, nonNegativeInteger(value, fallback))", ["module_declaration_invalid:positiveInteger"]),
    fixture("row_external_key_drift", "module", input.moduleSource, '?? "unknown_lms_sync_run"', '?? "unknown"', ["module_declaration_invalid:lmsSyncRunRowFromQueryRow"]),
    fixture("digest_row_drift", "module", input.moduleSource, "payload_sha256: nonEmptyString(row.payload_sha256) ?? null", "payload_sha256: null", ["module_declaration_invalid:lmsSyncRunOperationalRowFromQueryRow"]),
    fixture("tenant_authority_drift", "module", input.moduleSource, "tenantId: tenantExternalKey", "tenantId: nonEmptyString(payload.tenantId) ?? tenantExternalKey", ["module_declaration_invalid:lmsSyncRunFromRow"]),
    fixture("queued_at_fallback_drift", "module", input.moduleSource, "isoTimestamp(row.updated_at) ??", "undefined ??", ["module_declaration_invalid:lmsSyncRunFromRow"]),
    fixture("sort_direction_drift", "module", input.moduleSource, "return secondTime - firstTime", "return firstTime - secondTime", ["module_declaration_invalid:buildLmsSyncQueueSummary"]),
    fixture("retryable_count_drift", "module", input.moduleSource, 'run.status === "failed" && run.attempt < run.maxAttempts', 'run.status === "failed"', ["module_declaration_invalid:buildLmsSyncQueueSummary"]),
    fixture("source_array_mutation", "module", input.moduleSource, "const sortedRuns = [...runs].sort", "const sortedRuns = runs.sort", ["module_declaration_invalid:buildLmsSyncQueueSummary"]),
    fixture("adapter_call_drift", "module", input.moduleSource, "...lmsSyncRunRowFromQueryRow(row)", "...row", ["module_declaration_invalid:lmsSyncRunOperationalRowFromQueryRow"]),
    fixture("retry_consumer_drift", "worker", input.workerSource, "!lmsSyncRunStatuses.has(payloadStatus as LmsSyncRunStatus)", "payloadStatus === \"queued\"", ["consumer_declaration_invalid:retryableWorkerLmsSyncRunFromOperationalRow"]),
    fixture("queue_consumer_drift", "worker", input.workerSource, "result.rows.map((row) =>", "result.rows.slice(0, 1).map((row) =>", ["consumer_declaration_invalid:readWorkerLmsSyncQueueInTransaction"]),
    fixture("lms_factory_injection_drift", "worker", input.workerSource, "  lmsSyncRunOperationalRowFromQueryRow,\n  requiredSessionProof", "  lmsSyncRunOperationalRowFromQueryRow: () => { throw new Error(\"drift\"); },\n  requiredSessionProof", ["factory_injection_invalid:createLmsSyncWriteModel"]),
    fixture("queue_factory_injection_drift", "worker", input.workerSource, "  lmsSyncRunFromRow,\n  lmsSyncRunRowFromQueryRow,", "  lmsSyncRunFromRow: () => { throw new Error(\"drift\"); },\n  lmsSyncRunRowFromQueryRow,", ["factory_injection_invalid:createQueueReadModel"])
  ];
  const fixtureFailures = fixtures.flatMap((item) => {
    if (!item.changed) return [`${item.label}:not_changed`];
    const evidence = sourceEvidence({ ...input, moduleSource: item.target === "module" ? item.mutated : input.moduleSource, workerSource: item.target === "worker" ? item.mutated : input.workerSource });
    return [
      ...(evidence.failureCodes.includes("source_syntax_invalid") ? [`${item.label}:syntax_invalid`] : []),
      ...item.expectedFailureCodes.filter((code) => !evidence.failureCodes.includes(code)).map((code) => `${item.label}:missing:${code}`)
    ];
  });
  const invalidCommentEvidence = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace('describe("lmsSyncRunHydrationPrimitives"', 'describe("comment-only hydration evidence"'), sourcePath: testFilePath, suiteTitle: "lmsSyncRunHydrationPrimitives" });
  const invalidVitestEvidence = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace('import { afterEach, describe, expect, it, vi } from "vitest";', 'import { afterEach, describe, expect, it as realIt, vi } from "vitest";\nconst it = (...args) => realIt(...args);'), sourcePath: testFilePath, suiteTitle: "lmsSyncRunHydrationPrimitives" });
  const invalidReplacementEvidence = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: `${input.testSource}\nconst replaceHydration = vi.mock;\nreplaceHydration("./lmsSyncRunHydrationPrimitives", () => ({}));\n`, sourcePath: testFilePath, suiteTitle: "lmsSyncRunHydrationPrimitives" });
  const invalidElementReplacementEvidence = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: `${input.testSource}\nvi["mock"]("./lmsSyncRunHydrationPrimitives", () => ({}));\n`, sourcePath: testFilePath, suiteTitle: "lmsSyncRunHydrationPrimitives" });
  const invalidSkippedEvidence = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace('it("returns an authoritative empty queue summary"', 'it.skip("returns an authoritative empty queue summary"'), sourcePath: testFilePath, suiteTitle: "lmsSyncRunHydrationPrimitives" });
  const invalidConditionalSuiteEvidence = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace('describe("lmsSyncRunHydrationPrimitives", () => {', 'if (false) {\ndescribe("lmsSyncRunHydrationPrimitives", () => {').replace(/\n\}\);\s*$/, '\n});\n}'), sourcePath: testFilePath, suiteTitle: "lmsSyncRunHydrationPrimitives" });
  const invalidConditionalAssertionEvidence = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace('expect([...lmsSyncRunStatuses]).toEqual(["queued", "synced", "failed", "retrying"]);', 'if (false) { expect([...lmsSyncRunStatuses]).toEqual(["queued", "synced", "failed", "retrying"]); }'), sourcePath: testFilePath, suiteTitle: "lmsSyncRunHydrationPrimitives" });
  const invalidUnreachableAssertionEvidence = testDigestEvidence({ expectedDigests: expectedDirectTestDigests, rootDir: input.rootDir, source: input.testSource.replace('expect([...lmsSyncRunStatuses]).toEqual(["queued", "synced", "failed", "retrying"]);', 'return;\n    expect([...lmsSyncRunStatuses]).toEqual(["queued", "synced", "failed", "retrying"]);'), sourcePath: testFilePath, suiteTitle: "lmsSyncRunHydrationPrimitives" });
  const invalidIntegrationEvidence = testDigestEvidence({ expectedDigests: expectedIntegrationTestDigests, rootDir: input.rootDir, source: mutateTest(input.integrationTestSource, input.rootDir, integrationTestFilePath, "rejects Worker LMS sync retries when the operational payload digest is not authoritative", 'error: "lms_sync_retry_unavailable"', 'error: "drifted_integrity_code"'), sourcePath: integrationTestFilePath, suiteTitle: "Cloudflare API Worker" });
  const failures = [];
  if (!canonical.valid) failures.push("canonical_source_invalid");
  if (canonical.moduleSemanticDigest !== expectedModuleSemanticDigest) failures.push("module_semantic_digest_mismatch");
  if (!ownership.valid) failures.push("resolved_symbol_ownership_invalid");
  if (!directTests.valid || directTests.fileSemanticDigest !== expectedTestSemanticDigest) failures.push("direct_test_evidence_invalid");
  if (!integrationTests.valid) failures.push("integration_test_evidence_invalid");
  if (!directExecution.valid) failures.push("direct_test_execution_invalid");
  if (!integrationExecution.valid) failures.push("integration_test_execution_invalid");
  if (fixtureFailures.length) failures.push("negative_fixture_invalid");
  if (invalidCommentEvidence.valid) failures.push("comment_only_fixture_accepted");
  if (invalidVitestEvidence.valid || invalidVitestEvidence.mismatches.length === 0) failures.push("fake_vitest_binding_fixture_accepted");
  if (invalidReplacementEvidence.valid || !invalidReplacementEvidence.replacements.includes("mock")) failures.push("module_replacement_fixture_accepted");
  if (invalidElementReplacementEvidence.valid || !invalidElementReplacementEvidence.replacements.includes("mock")) failures.push("element_module_replacement_fixture_accepted");
  if (invalidSkippedEvidence.valid || invalidSkippedEvidence.actualDigests["returns an authoritative empty queue summary"] !== undefined) failures.push("skipped_test_fixture_accepted");
  if (invalidConditionalSuiteEvidence.valid || !invalidConditionalSuiteEvidence.placementFailures.some((failure) => failure.startsWith("suite_not_top_level:"))) failures.push("conditional_suite_fixture_accepted");
  if (invalidConditionalAssertionEvidence.valid || !invalidConditionalAssertionEvidence.placementFailures.some((failure) => failure.startsWith("conditional_expect:"))) failures.push("conditional_assertion_fixture_accepted");
  if (invalidUnreachableAssertionEvidence.valid || !invalidUnreachableAssertionEvidence.placementFailures.some((failure) => failure.startsWith("unreachable_expect:"))) failures.push("unreachable_assertion_fixture_accepted");
  if (invalidIntegrationEvidence.valid) failures.push("integration_fixture_accepted");
  if (failures.length) return { details: { canonical, directExecution, directTests, failures, fixtureFailures, integrationExecution, integrationTests, ownership }, name: gateName, required: true, status: "failed" };
  return {
    details: {
      canonicalFactoryValidated: true,
      canonicalTypeOwnershipValidated: true,
      directTestsValidated: directExecution.executedTestCount,
      integrationTestsValidated: integrationExecution.executedTestCount,
      module: moduleFilePath,
      moduleSemanticDigest: canonical.moduleSemanticDigest,
      negativeFixtureLabels: [...fixtures.map((item) => item.label).sort(), "comment_only_direct_test_evidence", "conditional_assertion_evidence", "conditional_suite_evidence", "element_module_replacement_evidence", "fake_vitest_binding_evidence", "module_replacement_alias_evidence", "skipped_test_evidence", "unreachable_assertion_evidence", "integration_integrity_assertion_drift"],
      negativeFixturesValidated: fixtures.length + 9,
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
