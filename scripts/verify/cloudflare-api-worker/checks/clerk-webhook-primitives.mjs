import { createHash } from "node:crypto";
import path from "node:path";
import ts from "typescript";

const gateName = "cloudflare-api-worker-clerk-webhook-primitives-boundary";
const moduleFilePath = "cloudflare/api-worker/clerkWebhookPrimitives.ts";
const testFilePath = "cloudflare/api-worker/clerkWebhookPrimitives.test.ts";
const workerFilePath = "cloudflare/api-worker.ts";
const writeModelFilePath = "cloudflare/api-worker/clerkWebhookWriteModel.ts";
const workerModuleSpecifier = "./api-worker/clerkWebhookPrimitives";
const localModuleSpecifier = "./clerkWebhookPrimitives";

const expectedModuleSourceDigest =
  "6973b64f1bdef0e0949b3ab940dcd05568287bec3361bc39d096d974c124e48b";
const expectedWorkerRouteCallDigest =
  "18bb0c262be42f63bbad18acc708ce6afed99b7352286440d4c065dcf608e50a";

const expectedTypeExports = [
  "WorkerClerkWebhookEvent",
  "WorkerClerkWebhookPayload"
].sort();
const expectedValueExports = [
  "clerkWebhookDataId",
  "clerkWebhookEventFromRawBody",
  "clerkWebhookOutboxPayload",
  "clerkWebhookPayloadFromRequest",
  "clerkWebhookRawBodyFromRequest",
  "clerkWebhookTenantExternalKey",
  "sanitizeClerkWebhookHeadersForPersistence",
  "sanitizeClerkWebhookPayloadForPersistence",
  "verifyWorkerClerkWebhookSignature",
  "workerClerkWebhookMaxDepth",
  "workerClerkWebhookMaxEntries",
  "workerClerkWebhookPayloadMaxBytes",
  "workerClerkWebhookSvixIdPattern",
  "workerClerkWebhookSvixSignaturePattern",
  "workerClerkWebhookSvixTimestampPattern"
].sort();
const ownedNames = [...expectedTypeExports, ...expectedValueExports].sort();
const ownedNameSet = new Set(ownedNames);

const expectedDeclarations = [
  "FunctionDeclaration:assertWorkerClerkWebhookValue",
  "FunctionDeclaration:base64Bytes",
  "FunctionDeclaration:bytesToBase64",
  "FunctionDeclaration:clerkWebhookDataId",
  "FunctionDeclaration:clerkWebhookEventFromRawBody",
  "FunctionDeclaration:clerkWebhookOutboxPayload",
  "FunctionDeclaration:clerkWebhookPayloadFromRequest",
  "FunctionDeclaration:clerkWebhookRawBodyFromRequest",
  "FunctionDeclaration:clerkWebhookSecretBytes",
  "FunctionDeclaration:clerkWebhookTenantExternalKey",
  "FunctionDeclaration:clerkWebhookValueError",
  "FunctionDeclaration:defaultClerkWebhookError",
  "FunctionDeclaration:metadataTenantId",
  "FunctionDeclaration:sanitizeClerkWebhookHeadersForPersistence",
  "FunctionDeclaration:sanitizeClerkWebhookPayloadForPersistence",
  "FunctionDeclaration:svixSignatures",
  "FunctionDeclaration:verifyWorkerClerkWebhookSignature",
  "TypeAliasDeclaration:ClerkWebhookErrorFactory",
  "TypeAliasDeclaration:WorkerClerkWebhookEvent",
  "TypeAliasDeclaration:WorkerClerkWebhookPayload",
  "VariableDeclaration:workerClerkWebhookMaxDepth",
  "VariableDeclaration:workerClerkWebhookMaxEntries",
  "VariableDeclaration:workerClerkWebhookPayloadMaxBytes",
  "VariableDeclaration:workerClerkWebhookSvixIdPattern",
  "VariableDeclaration:workerClerkWebhookSvixSignaturePattern",
  "VariableDeclaration:workerClerkWebhookSvixTimestampPattern"
].sort();

const expectedModuleImports = [
  ["./aiOutboxEventPrimitives", "assertNoOutboxSecretFields", false],
  ["./cryptoPrimitives", "sha256Hex", false],
  ["./cryptoPrimitives", "timingSafeTokenMatch", false],
  ["./requestPrimitives", "isRecord", false],
  ["./requestPrimitives", "isValidTenantExternalKey", false],
  ["./requestPrimitives", "nonEmptyString", false],
  ["./webhookPrimitives", "hmacSha256", false]
].sort(compareRecords);
const expectedWorkerImports = [
  [workerModuleSpecifier, "clerkWebhookPayloadFromRequest", false],
  [workerModuleSpecifier, "clerkWebhookTenantExternalKey", false],
  [workerModuleSpecifier, "verifyWorkerClerkWebhookSignature", false],
  [workerModuleSpecifier, "workerClerkWebhookSvixIdPattern", false],
  [workerModuleSpecifier, "workerClerkWebhookSvixSignaturePattern", false],
  [workerModuleSpecifier, "workerClerkWebhookSvixTimestampPattern", false]
].sort(compareRecords);
const expectedWriteModelImports = [
  [localModuleSpecifier, "WorkerClerkWebhookEvent", true],
  [localModuleSpecifier, "clerkWebhookDataId", false],
  [localModuleSpecifier, "clerkWebhookOutboxPayload", false],
  [localModuleSpecifier, "sanitizeClerkWebhookHeadersForPersistence", false],
  [localModuleSpecifier, "sanitizeClerkWebhookPayloadForPersistence", false]
].sort(compareRecords);

const expectedDirectTestTitles = [
  "accepts a bounded JSON body and preserves its exact signed bytes",
  "accepts a current Svix HMAC including a valid signature among rotations",
  "allowlists persisted headers and excludes signatures, authorization, and cookies",
  "builds a tenant-scoped outbox envelope without raw webhook material",
  "derives tenant authority only from recognized private metadata",
  "derives the stable Clerk object identifier without trusting unrelated fields",
  "fails closed when webhook structure exceeds depth, entry, or string limits",
  "parses only bounded Clerk event objects with a record data payload",
  "persists only a digest and bounded Clerk event metadata",
  "rejects absent or malformed signing secrets before accepting a signature",
  "rejects missing JSON content type, empty bodies, and declared oversized bodies",
  "rejects unsafe, stale, empty, and incorrect Svix signatures",
  "returns the parsed event together with the unchanged signature body"
].sort();

const requiredModuleSecurityFragments = [
  "workerClerkWebhookPayloadMaxBytes = 1_048_576",
  "workerClerkWebhookMaxDepth = 8",
  "workerClerkWebhookMaxEntries = 1_000",
  "contentType.includes(\"application/json\")",
  "request.text()",
  "Number.isFinite(value)",
  "state.seen.has(value)",
  "Math.abs(Date.now() - timestampSeconds * 1000) > 5 * 60 * 1000",
  "await timingSafeTokenMatch(signature, expectedSignature)",
  "metadataTenantId(data.private_metadata)",
  "metadataTenantId(organization?.private_metadata)",
  "rawBodySha256: await sha256Hex(input.rawBody)",
  "assertNoOutboxSecretFields(payload, defaultClerkWebhookError)",
  "assertNoOutboxSecretFields(output, defaultClerkWebhookError)"
];
const requiredTestEvidenceFragments = [
  "Worker Clerk webhook primitives",
  "clerk_webhook_timestamp_outside_replay_window",
  "clerk_webhook_secret_not_configured",
  "clerk_webhook_secret_invalid",
  "private@example.test",
  "svix-signature",
  "Bearer should-not-persist",
  "session=should-not-persist"
];

function compareRecords(left, right) {
  return JSON.stringify(left).localeCompare(JSON.stringify(right));
}

function recordsEqual(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function digest(value) {
  return createHash("sha256").update(value).digest("hex");
}

function sourceFile(fileName, source) {
  return ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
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

function declarationManifest(ast) {
  const declarations = [];

  for (const node of ast.statements) {
    if (
      (ts.isFunctionDeclaration(node) ||
        ts.isTypeAliasDeclaration(node) ||
        ts.isInterfaceDeclaration(node) ||
        ts.isClassDeclaration(node) ||
        ts.isEnumDeclaration(node)) &&
      node.name
    ) {
      declarations.push(`${ts.SyntaxKind[node.kind]}:${node.name.text}`);
    }
    if (ts.isVariableStatement(node)) {
      for (const declaration of node.declarationList.declarations) {
        for (const identifier of bindingIdentifiers(declaration.name)) {
          declarations.push(`VariableDeclaration:${identifier.text}`);
        }
      }
    }
  }
  return declarations.sort();
}

function exportManifest(ast) {
  const types = [];
  const values = [];

  for (const statement of ast.statements) {
    if (
      !statement.modifiers?.some(
        (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword
      )
    ) {
      continue;
    }
    if (ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement)) {
      types.push(statement.name.text);
    }
    if (ts.isFunctionDeclaration(statement) && statement.name) {
      values.push(statement.name.text);
    }
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        values.push(
          ...bindingIdentifiers(declaration.name).map((identifier) => identifier.text)
        );
      }
    }
  }

  return { types: types.sort(), values: values.sort() };
}

function importRecords(ast, moduleSpecifier) {
  return ast.statements
    .filter(ts.isImportDeclaration)
    .filter(
      (statement) =>
        ts.isStringLiteral(statement.moduleSpecifier) &&
        (moduleSpecifier === undefined || statement.moduleSpecifier.text === moduleSpecifier)
    )
    .flatMap((statement) => {
      if (
        !ts.isStringLiteral(statement.moduleSpecifier) ||
        !statement.importClause?.namedBindings ||
        !ts.isNamedImports(statement.importClause.namedBindings)
      ) {
        return [];
      }

      return statement.importClause.namedBindings.elements.map((element) => [
        statement.moduleSpecifier.text,
        element.propertyName?.text ?? element.name.text,
        Boolean(statement.importClause?.isTypeOnly || element.isTypeOnly)
      ]);
    })
    .sort(compareRecords);
}

function namedCalls(ast, name) {
  const result = [];

  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === name
    ) {
      result.push(node);
    }
    ts.forEachChild(node, visit);
  }

  visit(ast);
  return result;
}

function callByPropertyName(ast, name) {
  const result = [];

  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === name
    ) {
      result.push(node);
    }
    ts.forEachChild(node, visit);
  }

  visit(ast);
  return result;
}

function directTestTitles(ast) {
  const titles = [];

  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      ["it", "test"].includes(node.expression.text) &&
      (ts.isStringLiteral(node.arguments[0]) ||
        ts.isNoSubstitutionTemplateLiteral(node.arguments[0]))
    ) {
      titles.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  }

  visit(ast);
  return titles.sort();
}

function runtimeLoaderViolations(ast) {
  const violations = [];

  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ((ts.isIdentifier(node.expression) &&
        ["require", "createRequire"].includes(node.expression.text)) ||
        node.expression.kind === ts.SyntaxKind.ImportKeyword)
    ) {
      violations.push(ts.SyntaxKind[node.expression.kind]);
    }
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      ["module", "node:module"].includes(node.moduleSpecifier.text)
    ) {
      violations.push(node.moduleSpecifier.text);
    }
    ts.forEachChild(node, visit);
  }

  visit(ast);
  return violations;
}

function workerOwnedRedeclarations(ast) {
  const names = [];

  function visit(node) {
    if (ts.isImportDeclaration(node) || ts.isImportSpecifier(node)) return;
    if (
      (ts.isFunctionDeclaration(node) ||
        ts.isTypeAliasDeclaration(node) ||
        ts.isInterfaceDeclaration(node) ||
        ts.isClassDeclaration(node) ||
        ts.isEnumDeclaration(node)) &&
      node.name &&
      ownedNameSet.has(node.name.text)
    ) {
      names.push(node.name.text);
    }
    if (ts.isVariableDeclaration(node)) {
      for (const identifier of bindingIdentifiers(node.name)) {
        if (ownedNameSet.has(identifier.text)) names.push(identifier.text);
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(ast);
  return [...new Set(names)].sort();
}

function typeCheckerOwnership(input) {
  const virtualSources = new Map([
    ["/cloudflare/api-worker.ts", input.workerSource],
    ["/cloudflare/api-worker/clerkWebhookPrimitives.ts", input.moduleSource],
    ["/cloudflare/api-worker/clerkWebhookPrimitives.test.ts", input.testSource],
    ["/cloudflare/api-worker/clerkWebhookWriteModel.ts", input.writeModelSource]
  ]);
  const options = {
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Node10,
    noLib: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ES2022
  };
  const normalize = (fileName) => path.posix.normalize(fileName.replaceAll("\\", "/"));
  const host = {
    fileExists(fileName) {
      return virtualSources.has(normalize(fileName));
    },
    getCanonicalFileName(fileName) {
      return normalize(fileName);
    },
    getCurrentDirectory() {
      return "/";
    },
    getDefaultLibFileName() {
      return "/lib.d.ts";
    },
    getNewLine() {
      return "\n";
    },
    getSourceFile(fileName, languageVersion) {
      const normalized = normalize(fileName);
      const source = virtualSources.get(normalized);

      return source === undefined
        ? undefined
        : ts.createSourceFile(normalized, source, languageVersion, true, ts.ScriptKind.TS);
    },
    readFile(fileName) {
      return virtualSources.get(normalize(fileName));
    },
    useCaseSensitiveFileNames() {
      return true;
    },
    writeFile() {}
  };
  const rootNames = [...virtualSources.keys()];
  const program = ts.createProgram(rootNames, options, host);
  const checker = program.getTypeChecker();
  const modulePath = "/cloudflare/api-worker/clerkWebhookPrimitives.ts";
  const mismatches = [];
  let resolvedReferences = 0;

  for (const rootName of rootNames.filter((name) => name !== modulePath)) {
    const ast = program.getSourceFile(rootName);

    if (!ast) {
      mismatches.push(`${rootName}:missing_source`);
      continue;
    }

    function visit(node) {
      if (ts.isIdentifier(node) && ownedNameSet.has(node.text)) {
        let symbol = checker.getSymbolAtLocation(node);

        if (symbol?.flags & ts.SymbolFlags.Alias) {
          try {
            symbol = checker.getAliasedSymbol(symbol);
          } catch {
            symbol = undefined;
          }
        }

        const declarationPaths = [
          ...new Set(
            (symbol?.declarations ?? []).map((declaration) =>
              normalize(declaration.getSourceFile().fileName)
            )
          )
        ];

        if (declarationPaths.length !== 1 || declarationPaths[0] !== modulePath) {
          mismatches.push(`${rootName}:${node.text}`);
        } else {
          resolvedReferences += 1;
        }
      }
      ts.forEachChild(node, visit);
    }

    visit(ast);
  }

  return {
    mismatches: [...new Set(mismatches)].sort(),
    resolvedReferences
  };
}

function replayGuardEvidence(writeModelAst) {
  const enqueueCalls = callByPropertyName(writeModelAst, "enqueueOutboxEvent");
  const guards = [];

  function visit(node) {
    if (
      ts.isIfStatement(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === "webhookRegistration" &&
      node.expression.name.text === "replayed"
    ) {
      guards.push(node);
    }
    ts.forEachChild(node, visit);
  }

  visit(writeModelAst);
  return {
    enqueueCount: enqueueCalls.length,
    guardCount: guards.length,
    valid:
      guards.length === 1 &&
      enqueueCalls.length === 1 &&
      guards[0].getStart(writeModelAst) < enqueueCalls[0].getStart(writeModelAst) &&
      guards[0].thenStatement.getText(writeModelAst).includes("return {")
  };
}

function writeModelFlowEvidence(writeModelAst, writeModelSource) {
  const sanitizerHeaders = namedCalls(
    writeModelAst,
    "sanitizeClerkWebhookHeadersForPersistence"
  );
  const sanitizerPayload = namedCalls(
    writeModelAst,
    "sanitizeClerkWebhookPayloadForPersistence"
  );
  const inserts = namedCalls(writeModelAst, "insertClerkWebhookEvent");
  const replay = replayGuardEvidence(writeModelAst);
  const setConfigIndex = writeModelSource.indexOf(
    'client.query("SELECT set_config(\'app.tenant_id\', $1, true)"'
  );
  const headersIndex = writeModelSource.indexOf(
    "sanitizeClerkWebhookHeadersForPersistence(input.headers)"
  );
  const payloadIndex = writeModelSource.indexOf(
    "sanitizeClerkWebhookPayloadForPersistence({"
  );
  const insertIndex = writeModelSource.indexOf("insertClerkWebhookEvent({");

  return {
    rawPayloadPersistence:
      writeModelSource.includes("payload: input.event") ||
      !writeModelSource.includes("payload: safeWebhookPayload"),
    replay,
    sanitizersDominateInsert:
      sanitizerHeaders.length === 1 &&
      sanitizerPayload.length === 1 &&
      inserts.length === 1 &&
      setConfigIndex >= 0 &&
      setConfigIndex < headersIndex &&
      headersIndex < payloadIndex &&
      payloadIndex < insertIndex,
    tenantContextBeforePersistence: setConfigIndex >= 0 && setConfigIndex < insertIndex
  };
}

export function analyzeClerkWebhookPrimitivesOwnership(input) {
  const moduleAst = sourceFile(moduleFilePath, input.moduleSource);
  const testAst = sourceFile(testFilePath, input.testSource);
  const workerAst = sourceFile(workerFilePath, input.workerSource);
  const writeModelAst = sourceFile(writeModelFilePath, input.writeModelSource);
  const violations = [];
  const moduleDeclarations = declarationManifest(moduleAst);
  const moduleExports = exportManifest(moduleAst);
  const moduleImports = importRecords(moduleAst);
  const workerImports = importRecords(workerAst, workerModuleSpecifier);
  const writeModelImports = importRecords(writeModelAst, localModuleSpecifier);
  const workerRouteCalls = namedCalls(workerAst, "registerWorkerClerkWebhookWriteRoutes");
  const workerRedeclarations = workerOwnedRedeclarations(workerAst);
  const testTitles = directTestTitles(testAst);
  const typeChecker = typeCheckerOwnership(input);
  const writeModelFlow = writeModelFlowEvidence(writeModelAst, input.writeModelSource);

  if (digest(input.moduleSource) !== expectedModuleSourceDigest) {
    violations.push("module_source_digest_mismatch");
  }
  if (
    !recordsEqual(moduleExports.types, expectedTypeExports) ||
    !recordsEqual(moduleExports.values, expectedValueExports)
  ) {
    violations.push("module_export_manifest_mismatch");
  }
  if (!recordsEqual(moduleDeclarations, expectedDeclarations)) {
    violations.push("module_declaration_manifest_mismatch");
  }
  if (!recordsEqual(moduleImports, expectedModuleImports)) {
    violations.push("module_import_manifest_mismatch");
  }
  if (
    requiredModuleSecurityFragments.some(
      (fragment) => !input.moduleSource.includes(fragment)
    )
  ) {
    violations.push("module_signature_verification_mismatch");
  }
  if (runtimeLoaderViolations(moduleAst).length > 0) {
    violations.push("module_runtime_loader_forbidden");
  }
  if (!recordsEqual(workerImports, expectedWorkerImports)) {
    violations.push("worker_import_manifest_mismatch");
  }
  if (workerRedeclarations.length > 0) {
    violations.push("worker_owned_name_redeclaration");
  }
  if (
    workerRouteCalls.length !== 1 ||
    digest(workerRouteCalls[0]?.getText(workerAst) ?? "") !==
      expectedWorkerRouteCallDigest
  ) {
    violations.push("worker_route_wiring_mismatch");
  }
  if (!recordsEqual(writeModelImports, expectedWriteModelImports)) {
    violations.push("write_model_import_manifest_mismatch");
  }
  if (writeModelFlow.rawPayloadPersistence) {
    violations.push("write_model_raw_payload_persistence");
  }
  if (!writeModelFlow.replay.valid) {
    violations.push("write_model_replay_guard_mismatch");
  }
  if (
    !writeModelFlow.sanitizersDominateInsert ||
    !writeModelFlow.tenantContextBeforePersistence
  ) {
    violations.push("write_model_control_flow_mismatch");
  }
  if (
    !recordsEqual(testTitles, expectedDirectTestTitles) ||
    requiredTestEvidenceFragments.some(
      (fragment) => !input.testSource.includes(fragment)
    )
  ) {
    violations.push("test_evidence_manifest_mismatch");
  }
  if (
    moduleAst.parseDiagnostics.length > 0 ||
    testAst.parseDiagnostics.length > 0 ||
    workerAst.parseDiagnostics.length > 0 ||
    writeModelAst.parseDiagnostics.length > 0
  ) {
    violations.push("source_parse_diagnostics_present");
  }
  if (typeChecker.mismatches.length > 0) {
    violations.push("typechecker_owner_mismatch");
  }

  return {
    evidence: {
      directTestCases: testTitles.length,
      moduleSourceDigest: digest(input.moduleSource),
      ownedDeclarations: moduleDeclarations.length,
      resolvedOwnerReferences: typeChecker.resolvedReferences,
      typeCheckerMismatches: typeChecker.mismatches,
      workerRuntimeImports: workerImports.filter((record) => !record[2]).length,
      workerRouteCalls: workerRouteCalls.length,
      writeModelFlow,
      writeModelRuntimeImports: writeModelImports.filter((record) => !record[2]).length
    },
    valid: violations.length === 0,
    violations: [...new Set(violations)].sort()
  };
}

function replaceFixture(source, target, replacement) {
  const index = source.indexOf(target);

  if (index < 0) return { changed: false, source };

  return {
    changed: true,
    source: source.slice(0, index) + replacement + source.slice(index + target.length)
  };
}

export function checkApiWorkerClerkWebhookPrimitivesBoundary(input) {
  const canonical = analyzeClerkWebhookPrimitivesOwnership(input);
  const fixtureDefinitions = [
    {
      code: "worker_import_manifest_mismatch",
      field: "workerSource",
      label: "alternate_worker_owner",
      replacement: 'from "./api-worker/clerkWebhookPrimitivesShadow";',
      target: 'from "./api-worker/clerkWebhookPrimitives";'
    },
    {
      code: "worker_owned_name_redeclaration",
      field: "workerSource",
      label: "duplicate_worker_owner",
      replacement:
        "function clerkWebhookTenantExternalKey(): undefined { return undefined; }\nexport default workerEntrypoint;",
      target: "export default workerEntrypoint;"
    },
    {
      code: "worker_route_wiring_mismatch",
      field: "workerSource",
      label: "wrapped_route_owner",
      replacement:
        "tenantExternalKeyFromEvent: (event) => clerkWebhookTenantExternalKey(event),",
      target: "tenantExternalKeyFromEvent: clerkWebhookTenantExternalKey,"
    },
    {
      code: "write_model_raw_payload_persistence",
      field: "writeModelSource",
      label: "raw_payload_persistence",
      replacement: "payload: input.event,",
      target: "payload: safeWebhookPayload,"
    },
    {
      code: "write_model_replay_guard_mismatch",
      field: "writeModelSource",
      label: "replay_short_circuit_bypass",
      replacement: "if (false && webhookRegistration.replayed) {",
      target: "if (webhookRegistration.replayed) {"
    },
    {
      code: "module_signature_verification_mismatch",
      field: "moduleSource",
      label: "timing_unsafe_signature_compare",
      replacement: "signature === expectedSignature",
      target: "await timingSafeTokenMatch(signature, expectedSignature)"
    },
    {
      code: "module_runtime_loader_forbidden",
      field: "moduleSource",
      label: "commonjs_owner_escape",
      replacement:
        'const hiddenClerkOwner = require("./clerkWebhookShadow");\nvoid hiddenClerkOwner;\n',
      target: ""
    },
    {
      code: "test_evidence_manifest_mismatch",
      field: "testSource",
      label: "privacy_evidence_removed",
      replacement: 'it("covers persisted headers"',
      target:
        'it("allowlists persisted headers and excludes signatures, authorization, and cookies"'
    }
  ];
  const fixtureFailures = [];

  for (const fixture of fixtureDefinitions) {
    let mutated;

    if (fixture.target === "") {
      mutated = {
        changed: true,
        source: `${input[fixture.field]}\n${fixture.replacement}`
      };
    } else {
      mutated = replaceFixture(
        input[fixture.field],
        fixture.target,
        fixture.replacement
      );
    }

    if (!mutated.changed) {
      fixtureFailures.push(`${fixture.label}:not_changed`);
      continue;
    }

    const result = analyzeClerkWebhookPrimitivesOwnership({
      ...input,
      [fixture.field]: mutated.source
    });

    if (!result.violations.includes(fixture.code)) {
      fixtureFailures.push(
        `${fixture.label}:${result.violations.join(",") || "no_failure"}`
      );
    }
  }

  if (!canonical.valid || fixtureFailures.length > 0) {
    return {
      details: {
        evidence: canonical.evidence,
        fixtureFailures,
        violations: canonical.violations
      },
      name: gateName,
      required: true,
      status: "failed"
    };
  }

  return {
    details: {
      ...canonical.evidence,
      module: moduleFilePath,
      negativeFixturesValidated: fixtureDefinitions.length,
      tests: testFilePath,
      typeCheckerValidated: true,
      worker: workerFilePath,
      writeModel: writeModelFilePath
    },
    name: gateName,
    required: true,
    status: "passed"
  };
}
