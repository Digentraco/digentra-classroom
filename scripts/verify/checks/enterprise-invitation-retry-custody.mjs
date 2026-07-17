import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

export const enterpriseInvitationRetryCustodyFiles = Object.freeze({
  accept: "src/features/enterprise/enterpriseInvitationAcceptRetryCustody.ts",
  api: "src/features/enterprise/enterpriseApiAuth.ts",
  create: "src/features/enterprise/enterpriseInvitationCreateRetryCustody.ts",
  storage: "src/features/enterprise/enterpriseInvitationRetryLeaseStorage.ts"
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

function propertyName(node) {
  return node?.name &&
    (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name))
    ? node.name.text
    : undefined;
}

function objectProperty(object, name) {
  return object?.properties.find((property) =>
    (ts.isPropertyAssignment(property) || ts.isShorthandPropertyAssignment(property)) &&
    propertyName(property) === name
  );
}

function propertyInitializer(property) {
  if (ts.isPropertyAssignment(property)) return property.initializer;
  if (ts.isShorthandPropertyAssignment(property)) return property.name;
  return undefined;
}

function findFunction(root, name) {
  let found;
  function visit(node) {
    if (
      !found &&
      ts.isFunctionDeclaration(node) &&
      node.name?.text === name
    ) {
      found = node;
    }
    if (!found) ts.forEachChild(node, visit);
  }
  visit(root);
  return found;
}

function findMethod(root, name) {
  let found;
  function visit(node) {
    if (!found && ts.isMethodDeclaration(node) && propertyName(node) === name) {
      found = node;
    }
    if (!found) ts.forEachChild(node, visit);
  }
  if (root) visit(root);
  return found;
}

function findVariable(root, name) {
  let found;
  function visit(node) {
    if (
      !found &&
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === name
    ) {
      found = node;
    }
    if (!found) ts.forEachChild(node, visit);
  }
  visit(root);
  return found;
}

function propertyCall(root, expressionText, method) {
  return callsNamed(root, method).find((call) =>
    ts.isPropertyAccessExpression(call.expression) &&
    call.expression.expression.getText() === expressionText
  );
}

function literalArgument(call, position, expected) {
  const argument = call?.arguments[position];
  return Boolean(ts.isStringLiteral(argument) && argument.text === expected);
}

function evaluateNumber(expression) {
  if (ts.isNumericLiteral(expression)) return Number(expression.text);
  if (!ts.isBinaryExpression(expression)) return undefined;
  const left = evaluateNumber(expression.left);
  const right = evaluateNumber(expression.right);
  if (left === undefined || right === undefined) return undefined;
  if (expression.operatorToken.kind === ts.SyntaxKind.AsteriskToken) return left * right;
  if (expression.operatorToken.kind === ts.SyntaxKind.PlusToken) return left + right;
  return undefined;
}

function analyzeStorage(ast, violations) {
  const ttl = findVariable(ast, "ENTERPRISE_INVITATION_RETRY_LEASE_TTL_MS");
  if (!ttl?.initializer || evaluateNumber(ttl.initializer) !== 300_000) {
    violations.push("retry_custody_ttl_not_five_minutes");
  }

  const sessionStorageAccess = (() => {
    let found = false;
    function visit(node) {
      if (
        ts.isPropertyAccessExpression(node) &&
        node.expression.getText() === "window" &&
        node.name.text === "sessionStorage"
      ) found = true;
      if (!found) ts.forEachChild(node, visit);
    }
    visit(ast);
    return found;
  })();
  if (!sessionStorageAccess) {
    violations.push("retry_custody_browser_session_storage_missing");
  }

  const secureStoreImport = (() => {
    let found = false;
    function visit(node) {
      if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        ts.isStringLiteral(node.arguments[0]) &&
        node.arguments[0].text === "expo-secure-store"
      ) found = true;
      if (!found) ts.forEachChild(node, visit);
    }
    visit(ast);
    return found;
  })();
  if (!secureStoreImport) {
    violations.push("retry_custody_native_secure_storage_missing");
  }

  const persistedKeysInitializer = findVariable(ast, "persistedRecordKeys")?.initializer;
  const persistedKeys = ts.isAsExpression(persistedKeysInitializer)
    ? persistedKeysInitializer.expression
    : persistedKeysInitializer;
  const actualKeys = ts.isArrayLiteralExpression(persistedKeys)
    ? persistedKeys.elements
      .filter(ts.isStringLiteral)
      .map((element) => element.text)
      .sort()
    : [];
  const expectedKeys = [
    "expiresAt",
    "fingerprint",
    "idempotencyKey",
    "operation",
    "schemaVersion"
  ];
  const parseRecord = findFunction(ast, "parseRecord");
  const strictKeyCheck = Boolean(
    parseRecord &&
    callsNamed(parseRecord, "keys").some((call) =>
      ts.isPropertyAccessExpression(call.expression) &&
      call.expression.expression.getText() === "Object"
    )
  );
  if (
    JSON.stringify(actualKeys) !== JSON.stringify(expectedKeys) ||
    !strictKeyCheck
  ) {
    violations.push("retry_custody_secret_free_schema_missing");
  }

  const factory = findFunction(ast, "createEnterpriseInvitationRetryLeaseStorage");
  const read = findMethod(factory, "read");
  const write = findMethod(factory, "write");
  const remove = findMethod(factory, "remove");
  const readParses = callsNamed(read, "parseRecord").length === 1;
  const readDeletesMalformed = Boolean(propertyCall(read, "storage", "remove"));
  const writeValidates = callsNamed(write, "parseRecord").length === 1;
  const writePersists = Boolean(propertyCall(write, "storage", "write"));

  if (!read || !write || !remove || !readParses || !writeValidates || !writePersists) {
    violations.push("retry_custody_storage_lifecycle_missing");
  }
  if (!readDeletesMalformed) {
    violations.push("retry_custody_malformed_cleanup_missing");
  }
}

function analyzeOperation(ast, operation, violations) {
  const suffix = operation === "invitation-create" ? "create" : "accept";
  const acquireLease = findFunction(ast, "acquireLease");
  const releaseIfCurrent = findFunction(ast, "releaseIfCurrent");
  const run = findMethod(ast, "run");
  const durableRead = propertyCall(acquireLease, "options.storage", "read");
  const durableWrite = propertyCall(acquireLease, "options.storage", "write");
  const durableRemove = propertyCall(releaseIfCurrent, "options.storage", "remove");
  const keyCreation = callsNamed(acquireLease, "createKey")[0];
  const expiresAt = (() => {
    let initializer;
    function visit(node) {
      if (ts.isPropertyAssignment(node) && propertyName(node) === "expiresAt") {
        initializer = node.initializer;
      }
      if (!initializer) ts.forEachChild(node, visit);
    }
    if (acquireLease) visit(acquireLease);
    return initializer;
  })();
  const ttlBound = Boolean(
    expiresAt &&
    ts.isBinaryExpression(expiresAt) &&
    expiresAt.operatorToken.kind === ts.SyntaxKind.PlusToken &&
    expiresAt.right.getText() === "ENTERPRISE_INVITATION_RETRY_LEASE_TTL_MS"
  );
  const acquireCall = callsNamed(run, "acquireLease")[0];
  const operationCall = callsNamed(run, "operation")[0];
  const acquireAwaited = Boolean(acquireCall && ts.isAwaitExpression(acquireCall.parent));
  const writeBeforeMutation = Boolean(
    acquireCall &&
    operationCall &&
    acquireAwaited &&
    acquireCall.pos < operationCall.pos
  );

  if (!durableRead || !literalArgument(durableRead, 0, operation)) {
    violations.push(`invitation_${suffix}_durable_restore_missing`);
  }
  if (
    !durableWrite ||
    !keyCreation ||
    !durableRead ||
    durableRead.pos >= keyCreation.pos ||
    !ttlBound ||
    !writeBeforeMutation
  ) {
    violations.push(`invitation_${suffix}_durable_write_missing`);
  }
  if (!durableRemove || !literalArgument(durableRemove, 0, operation)) {
    violations.push(`invitation_${suffix}_durable_cleanup_missing`);
  }
}

function analyzeApi(ast, violations) {
  const storageOwner = findVariable(ast, "enterpriseInvitationRetryLeaseStorage");
  const storageFactory = storageOwner?.initializer;
  const ownerValid = Boolean(
    storageFactory &&
    ts.isCallExpression(storageFactory) &&
    calleeName(storageFactory) === "createEnterpriseInvitationRetryLeaseStorage"
  );
  const factoryCalls = [
    callsNamed(ast, "createEnterpriseInvitationCreateRetryCustody")[0],
    callsNamed(ast, "createEnterpriseInvitationAcceptRetryCustody")[0]
  ];
  const bindingsValid = factoryCalls.every((call) => {
    const object = call?.arguments.find(ts.isObjectLiteralExpression);
    const storage = propertyInitializer(objectProperty(object, "storage"));
    return Boolean(
      storage &&
      ts.isIdentifier(storage) &&
      storage.text === "enterpriseInvitationRetryLeaseStorage"
    );
  });

  if (!ownerValid || !bindingsValid) {
    violations.push("retry_custody_runtime_binding_missing");
  }
}

export function analyzeEnterpriseInvitationRetryCustodySources(sources) {
  const missingFiles = Object.values(enterpriseInvitationRetryCustodyFiles).filter(
    (file) => typeof sources[file] !== "string"
  );
  if (missingFiles.length) {
    return {
      missingFiles,
      valid: false,
      violations: ["invitation_retry_custody_source_missing"]
    };
  }

  const ast = Object.fromEntries(
    Object.values(enterpriseInvitationRetryCustodyFiles).map((file) => [
      file,
      sourceFile(file, sources[file])
    ])
  );
  const violations = [];
  analyzeStorage(ast[enterpriseInvitationRetryCustodyFiles.storage], violations);
  analyzeOperation(
    ast[enterpriseInvitationRetryCustodyFiles.create],
    "invitation-create",
    violations
  );
  analyzeOperation(
    ast[enterpriseInvitationRetryCustodyFiles.accept],
    "invitation-accept",
    violations
  );
  analyzeApi(ast[enterpriseInvitationRetryCustodyFiles.api], violations);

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

function ownershipCheck(program, checker, rootDir, consumer, identifierName, owner, callOnly) {
  const source = program.getSourceFile(path.join(rootDir, consumer));
  let identifier;
  function visit(node) {
    if (!identifier && ts.isIdentifier(node) && node.text === identifierName) {
      if (!callOnly || (ts.isCallExpression(node.parent) && node.parent.expression === node)) {
        identifier = node;
      }
    }
    if (!identifier) ts.forEachChild(node, visit);
  }
  if (source) visit(source);
  const resolved = identifier && resolvedSymbolFile(checker, identifier);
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

export function analyzeEnterpriseInvitationRetryCustodyTypeOwnership(rootDir) {
  const configPath = ts.findConfigFile(rootDir, ts.sys.fileExists, "tsconfig.json");
  if (!configPath) return { checks: [], diagnostics: ["tsconfig_missing"], valid: false };
  const config = ts.readConfigFile(configPath, ts.sys.readFile);
  if (config.error) return { checks: [], diagnostics: ["tsconfig_read_failed"], valid: false };
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, rootDir);
  const program = ts.createProgram({ options: parsed.options, rootNames: parsed.fileNames });
  const checker = program.getTypeChecker();
  const files = enterpriseInvitationRetryCustodyFiles;
  const checks = [
    ownershipCheck(
      program,
      checker,
      rootDir,
      files.api,
      "createEnterpriseInvitationRetryLeaseStorage",
      files.storage,
      true
    ),
    ownershipCheck(
      program,
      checker,
      rootDir,
      files.api,
      "createEnterpriseInvitationCreateRetryCustody",
      files.create,
      true
    ),
    ownershipCheck(
      program,
      checker,
      rootDir,
      files.api,
      "createEnterpriseInvitationAcceptRetryCustody",
      files.accept,
      true
    ),
    ownershipCheck(
      program,
      checker,
      rootDir,
      files.create,
      "ENTERPRISE_INVITATION_RETRY_LEASE_TTL_MS",
      files.storage,
      false
    ),
    ownershipCheck(
      program,
      checker,
      rootDir,
      files.accept,
      "ENTERPRISE_INVITATION_RETRY_LEASE_TTL_MS",
      files.storage,
      false
    )
  ];

  return { checks, diagnostics: [], valid: checks.every((check) => check.valid) };
}

export function readEnterpriseInvitationRetryCustodySources(rootDir) {
  return Object.fromEntries(
    Object.values(enterpriseInvitationRetryCustodyFiles).map((file) => [
      file,
      fs.readFileSync(path.join(rootDir, file), "utf8")
    ])
  );
}
