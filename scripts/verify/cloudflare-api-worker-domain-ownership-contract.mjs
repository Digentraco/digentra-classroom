import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { parse as parseYaml } from "yaml";

const workerPath = "cloudflare/api-worker.ts";
const manifestPath = "docs/enterprise-worker-domain-ownership-map.json";
const reportPath = "work/cloudflare-api-worker-domain-ownership-report.json";
const workerTestPath = "cloudflare/api-worker.test.ts";
const workerVerifierReportPath = "work/cloudflare-api-worker-contract-report.json";
const openApiPath = "docs/openapi/enterprise-api.openapi.json";
const sideEffectPolicyPath = "server/api/enterprise-route-side-effect-policy.json";
const requestExecutionContractPath =
  "docs/enterprise-worker-request-execution-contract.json";
const requestTraceTestSetupPath =
  "scripts/verify/cloudflare-api-worker/request-trace-test-setup.ts";
const requestTraceContractPath =
  "scripts/verify/cloudflare-api-worker/request-trace-contract.mjs";
const requestTraceGlobalSetupPath =
  "scripts/verify/cloudflare-api-worker/request-trace-global-setup.mjs";
const vitestConfigPath = "vitest.config.ts";
const runtimeExtensions = [".ts", ".tsx", ".mts", ".cts"];
const directTestSuffixes = runtimeExtensions.map(
  (extension) => `.test${extension}`
);
const runtimeEdgeEvidenceCache = new Map();
const testCaseCache = new Map();
const approvedClosedSliceOwners = ["P06-shared-contracts"];
const approvedTargetDependencyDigest =
  "9a04933dd2ddcb09af738d4421aa4c55e654d37f3fc24d6866c3787c3ae71127";
const approvedDomainPolicyDigest =
  "3aca2d902f177a0c1e3e5707a3136ff833d52fb61eb03a61c31658fbde688b07";
const approvedCompositionControlFlowDigest =
  "9270c46b1812fbfe761a9f04812fe2767248185428538af6bc43295c4261d097";
const approvedForwardPortPlanDigest =
  "0d434e2ab6309bea44c02f6720d7c236943d63d96b5b9b06cb9649296dd4c7fa";
const approvedCrossRuntimeBehaviorTestOwnershipDigest =
  "8f0da3a25f311a6cc59541e97c36c56daff121f340975c5373d07ae0aa55cc00";
const approvedWorkerControlProofDigests = {
  aiGovernance: "28d4cb69b5d963cf037c913d8443a843f321ab1aba8df3ec91c355273c4b014f",
  auth: "d3061fffb22737e6477b9f97db41ae5af9d0f2f540f3aa619258d2b784f0a86d",
  failClosed: "acf1564006093a55c71dc3ab206da39aceeb3c73b9588fd304048163a23b2fde",
  idempotency: "009d7771c2e4f2595e18adc829e440b3c487b33fda080186423a24a4447a0c9b",
  objectAuthorization: "89b0b70e9e95627f25ede5de6aa4ec9be944ad77a93dd13d7465d6fcdd3f4abe",
  observability: "45d9c162227009581e6e6c640c417f54355f0ede948f03c65601b6cfc8d4d861",
  privacy: "5043c0cbd6293660c0110e491a04cb7e92ab76a700a6a86c29b0c7f764646bb1",
  rateLimit: "aa06bcea3b48c0d73eb46e5f78cfbf25497490b5c80ba06daf3052914c11867d",
  replayDefense: "fad1fa975bc6f1ab3c9b0e661d5133078a8c8c9347c2b3b8f0ca3dd6d444dd28",
  sealedEvidence: "e011f0873058944394f1519f939a2b99ab39ee295e5195b9a714da7f2d823a67",
  tenantRls: "0b9c8a5efff3f51a42cae82f5f3d567125720975eb14fdaa0deb21154d841cab"
};
const approvedProductionReadinessRunnerDigests = {
  runCheck: "579f14cf5320c2e6cb7cd7e76dbd7bb241201b7ee586e3f533d7e2f21cc8b8de",
  runCheckWithProgress:
    "3910d02c5e63aa97d6db2f3dcb4fc3c2a4b707c3c00ffcad949275b31969a507"
};
const approvedRequestExecutionPolicy = {
  contractPath: requestTraceContractPath,
  contractSha256:
    "e85c814d419c2aef0749e68fc380b39ce211466df8f15c71ba9e14c677b82bed",
  denialTestCount: 11,
  denialTestDigest:
    "d8d7b13239c464cbd360c35642f0184169741fc81f8471aef0fd4ba336d09fa2",
  executionMode: "vitest-setup-runtime",
  harnessPath: requestTraceTestSetupPath,
  harnessSha256:
    "900014692f423ac4a32bbdfa6e6d4d71825e1d2530a4c331f54989a6f14fc5fa",
  globalSetupPath: requestTraceGlobalSetupPath,
  globalSetupSha256:
    "1f2325c79ade86eca65b6f050db1762e88a9816a487fe64b225bf4b5f5ff95b6",
  rawCallCount: 1005,
  routeCoverageCount: 148,
  routeCoverageDigest:
    "522dbb205c8b80d2a5966357d3ceff1911ce78b924129c14fb66cb40a376e4bb",
  sourceSha256:
    "fabfe4eebbfb4e6be30d9dba8eb0c83969e3b3ff1c504625d9b7a07596e1c8f3",
  targetCount: 992,
  targetDigest:
    "4bdd238ad6a267477a56b2c959c9c08edc910f55e8e044565d86df9b1ce7de13",
  traceChannel: "hmac-sha256-v1",
  vitestConfigPath,
  vitestConfigSha256:
    "a280718c26bbb348d69a6375d0cdeadf363702448df330077f4579727068a855"
};
const currentDependencyDebtMaxEdges = 21;
const currentDependencyDebtMaxImports = 51;
const forwardDependencyMaxImports = 2;
const forwardDependencyMaxPortEdges = 8;
const approvedOwnershipPackageScript =
  "npm run verify:cloudflare-api-worker && npm run verify:cloudflare-api-worker-domain-ownership:analyze";
const approvedOwnershipAnalyzePackageScript =
  "vitest run server/enterprise/cloudflareApiWorkerDomainOwnershipContract.test.ts server/enterprise/cloudflareApiWorkerRuntimeResponseBoundariesContract.test.ts server/enterprise/cloudflareApiWorkerInvitationCredentialCustodyContract.test.ts server/enterprise/enterpriseApiSessionCustodyContract.test.ts server/enterprise/cloudflareApiWorkerRequestTraceContract.test.ts server/enterprise/cloudflareApiWorkerRequestTraceGlobalSetup.test.ts server/enterprise/cloudflareApiWorkerRequestTraceSetup.test.ts && node scripts/verify/cloudflare-api-worker-domain-ownership-contract.mjs";
const approvedWorkflowOwnershipJobs = [
  "cloudflare-protected-deployment",
  "readiness",
  "signed-artifacts"
];
const approvedWorkflowJobPolicies = {
  "cloudflare-protected-deployment": {
    condition:
      "github.event_name == 'workflow_dispatch' && inputs.confirm_cloudflare_production == 'true'",
    needs: [
      "database-credential-isolation-live-evidence",
      "production-database-release-evidence",
      "session-authority-live-evidence",
      "signed-artifacts"
    ]
  },
  readiness: { condition: undefined, needs: [] },
  "signed-artifacts": { condition: undefined, needs: [] }
};
const requiredDomainControls = [
  "auth",
  "failClosed",
  "objectAuthorization",
  "observability",
  "privacy",
  "rateLimit",
  "tenantRls"
];
const requiredControlGateNames = [
  "aiGovernance",
  "auth",
  "failClosed",
  "idempotency",
  "objectAuthorization",
  "observability",
  "privacy",
  "rateLimit",
  "replayDefense",
  "sealedEvidence",
  "tenantRls"
];

function normalizedPath(value) {
  return String(value).replaceAll("\\", "/").replace(/^\.\//u, "");
}

function canonicalCrossRuntimeBehaviorTestPath(value) {
  if (
    typeof value !== "string" ||
    value !== value.trim() ||
    value.includes("\\") ||
    path.posix.isAbsolute(value)
  ) {
    return undefined;
  }
  const normalized = path.posix.normalize(value);
  return normalized === value &&
    !normalized.startsWith("../") &&
    !normalized.startsWith("cloudflare/api-worker/") &&
    (normalized.startsWith("server/") || normalized.startsWith("src/")) &&
    directTestSuffixes.some((suffix) => normalized.endsWith(suffix))
    ? normalized
    : undefined;
}

function canonicalDomainTargetRoot(domain) {
  if (
    !domain ||
    typeof domain.targetRoot !== "string" ||
    domain.targetRoot !== domain.targetRoot.trim() ||
    domain.targetRoot.includes("\\") ||
    path.posix.isAbsolute(domain.targetRoot)
  ) {
    return undefined;
  }
  const expectedPrefix =
    domain.kind === "platform"
      ? "cloudflare/api-worker/platform/"
      : domain.kind === "domain"
        ? "cloudflare/api-worker/domains/"
        : undefined;
  const normalized = path.posix.normalize(domain.targetRoot);
  const leaf = expectedPrefix && normalized.startsWith(expectedPrefix)
    ? normalized.slice(expectedPrefix.length)
    : undefined;
  return (
    expectedPrefix &&
    normalized === domain.targetRoot &&
    leaf &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(leaf)
  )
    ? normalized
    : undefined;
}

function directTestPathForRuntime(sourcePath) {
  const extension = path.posix.extname(sourcePath);
  return runtimeExtensions.includes(extension)
    ? `${sourcePath.slice(0, -extension.length)}.test${extension}`
    : undefined;
}

function runtimePathForDirectTest(testPath) {
  const suffix = directTestSuffixes.find((candidate) =>
    testPath.endsWith(candidate)
  );
  return suffix
    ? `${testPath.slice(0, -suffix.length)}${suffix.slice(".test".length)}`
    : undefined;
}

function typescriptExtension(sourcePath) {
  if (sourcePath.endsWith(".tsx")) return ts.Extension.Tsx;
  if (sourcePath.endsWith(".mts")) return ts.Extension.Mts;
  if (sourcePath.endsWith(".cts")) return ts.Extension.Cts;
  return ts.Extension.Ts;
}

function digest(records) {
  return createHash("sha256")
    .update(JSON.stringify([...records].sort()))
    .digest("hex");
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function executedAssertionEvidence(input) {
  const evidence = input.executedAssertionEvidence;
  const files = Array.isArray(evidence?.files) ? evidence.files : [];
  const filePaths = files.map((file) => normalizedPath(file?.path));
  const records = [];
  const countsByFile = new Map();
  let valid = Boolean(
    evidence?.schema === "digentra-cloudflare-api-worker-passed-assertions-v1" &&
      files.length > 0 &&
      new Set(filePaths).size === filePaths.length
  );
  for (const [index, file] of files.entries()) {
    const titleDigests = Array.isArray(file?.titleSha256)
      ? file.titleSha256
      : [];
    const sourcePath = filePaths[index];
    if (
      typeof file?.path !== "string" ||
      file.path !== sourcePath ||
      !sourcePath ||
      sourcePath === ".." ||
      sourcePath.startsWith("../") ||
      titleDigests.length === 0 ||
      titleDigests.some((titleDigest) => !/^[a-f0-9]{64}$/u.test(titleDigest)) ||
      JSON.stringify(titleDigests) !== JSON.stringify([...titleDigests].sort())
    ) {
      valid = false;
    }
    const counts = new Map();
    for (const titleDigest of titleDigests) {
      counts.set(titleDigest, (counts.get(titleDigest) ?? 0) + 1);
      records.push(`${sourcePath}|${titleDigest}`);
    }
    countsByFile.set(sourcePath, counts);
  }
  const sortedRecords = [...records].sort();
  valid &&= Boolean(
    evidence?.total === sortedRecords.length &&
      evidence?.digest === sha256(JSON.stringify(sortedRecords))
  );
  return {
    countsByFile,
    digest: evidence?.digest,
    filePaths: [...filePaths].sort(),
    records: sortedRecords,
    valid
  };
}

export function workerRequestTraceCountMatches(contract, trace) {
  return Boolean(
    Number.isInteger(contract?.rawCallCount) &&
      Number.isInteger(trace?.rawCalls) &&
      trace.rawCalls === contract.rawCallCount
  );
}

function addViolation(violations, code) {
  if (!violations.includes(code)) violations.push(code);
}

function objectProperties(object, name) {
  return object.properties.filter(
    (property) =>
      ts.isPropertyAssignment(property) &&
      ((ts.isIdentifier(property.name) && property.name.text === name) ||
        (ts.isStringLiteralLike(property.name) && property.name.text === name))
  );
}

function objectProperty(object, name) {
  const matches = objectProperties(object, name);
  return matches.length === 1 ? matches[0] : undefined;
}

function stringArrayValue(node) {
  if (!node || !ts.isArrayLiteralExpression(node)) return undefined;
  const values = [];
  for (const element of node.elements) {
    if (!ts.isStringLiteralLike(element)) return undefined;
    values.push(element.text);
  }
  return values;
}

function directVariableDeclarations(statements, name) {
  return statements
    .filter(ts.isVariableStatement)
    .flatMap((statement) =>
      statement.declarationList.declarations.map((declaration) => ({
        declaration,
        statement
      }))
    )
    .filter(
      ({ declaration }) =>
        ts.isIdentifier(declaration.name) && declaration.name.text === name
    );
}

function productionReadinessExecutionValid(sourceFile, baseChecksDeclaration) {
  const buildFunctions = sourceFile.statements.filter(
    (statement) =>
      ts.isFunctionDeclaration(statement) &&
      statement.name?.text === "buildProductionReadinessChecks" &&
      statement.body
  );
  const mainFunctions = sourceFile.statements.filter(
    (statement) =>
      ts.isFunctionDeclaration(statement) &&
      statement.name?.text === "main" &&
      statement.body
  );
  if (buildFunctions.length !== 1 || mainFunctions.length !== 1) return false;

  const buildFunction = buildFunctions[0];
  const buildStatements = [...buildFunction.body.statements];
  const readinessDeclarationStatement = buildStatements[0];
  const readinessDeclaration =
    readinessDeclarationStatement && ts.isVariableStatement(readinessDeclarationStatement)
      ? readinessDeclarationStatement.declarationList.declarations[0]
      : undefined;
  const buildReturn = buildFunction.body.statements.at(-1);
  const baseChecksSpread =
    buildReturn &&
    ts.isReturnStatement(buildReturn) &&
    buildReturn.expression &&
    ts.isArrayLiteralExpression(buildReturn.expression)
      ? buildReturn.expression.elements[0]
      : undefined;
  if (
    !buildFunction.modifiers?.some(
      (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword
    ) ||
    buildFunction.asteriskToken ||
    buildStatements.length !== 2 ||
    !readinessDeclarationStatement ||
    !ts.isVariableStatement(readinessDeclarationStatement) ||
    (readinessDeclarationStatement.declarationList.flags & ts.NodeFlags.Const) === 0 ||
    readinessDeclarationStatement.declarationList.declarations.length !== 1 ||
    !readinessDeclaration ||
    !ts.isIdentifier(readinessDeclaration.name) ||
    readinessDeclaration.name.text !== "readinessEnv" ||
    !readinessDeclaration.initializer ||
    readinessDeclaration.initializer
      .getText(sourceFile)
      .replaceAll(/\s+/gu, "") !==
      "options.protectedRelease===true?{...env,...protectedReleaseProductionEnv}:env" ||
    !baseChecksSpread ||
    !ts.isSpreadElement(baseChecksSpread) ||
    !ts.isIdentifier(baseChecksSpread.expression) ||
    baseChecksSpread.expression.text !== "baseChecks" ||
    !ts.isIdentifier(baseChecksDeclaration.name) ||
    baseChecksSpread.expression.text !== baseChecksDeclaration.name.text
  ) {
    return false;
  }

  const baseChecksIdentifiers = [];
  const inspectBaseChecks = (node) => {
    if (ts.isIdentifier(node) && node.text === "baseChecks") {
      baseChecksIdentifiers.push(node);
    }
    ts.forEachChild(node, inspectBaseChecks);
  };
  inspectBaseChecks(sourceFile);
  if (
    baseChecksIdentifiers.length !== 2 ||
    !baseChecksIdentifiers.includes(baseChecksDeclaration.name) ||
    !baseChecksIdentifiers.includes(baseChecksSpread.expression)
  ) {
    return false;
  }

  const mainFunction = mainFunctions[0];
  if (
    !mainFunction.modifiers?.some(
      (modifier) => modifier.kind === ts.SyntaxKind.AsyncKeyword
    ) ||
    mainFunction.asteriskToken ||
    mainFunction.parameters.length !== 0
  ) {
    return false;
  }
  const mainStatements = [...mainFunction.body.statements];
  const checksDeclarations = directVariableDeclarations(mainStatements, "checks");
  const resultsDeclarations = directVariableDeclarations(mainStatements, "results");
  const shouldRunDeclarations = directVariableDeclarations(
    mainStatements,
    "shouldRunChecks"
  );
  if (
    checksDeclarations.length !== 1 ||
    resultsDeclarations.length !== 1 ||
    shouldRunDeclarations.length !== 1
  ) {
    return false;
  }
  const checksDeclaration = checksDeclarations[0];
  const resultsDeclaration = resultsDeclarations[0];
  const shouldRunDeclaration = shouldRunDeclarations[0];
  if (
    (checksDeclaration.statement.declarationList.flags & ts.NodeFlags.Const) === 0 ||
    !checksDeclaration.declaration.initializer ||
    !ts.isCallExpression(checksDeclaration.declaration.initializer) ||
    !ts.isIdentifier(checksDeclaration.declaration.initializer.expression) ||
    checksDeclaration.declaration.initializer.expression.text !==
      "buildProductionReadinessChecks" ||
    (resultsDeclaration.statement.declarationList.flags & ts.NodeFlags.Const) === 0 ||
    !resultsDeclaration.declaration.initializer ||
    !ts.isArrayLiteralExpression(resultsDeclaration.declaration.initializer) ||
    resultsDeclaration.declaration.initializer.elements.length !== 0 ||
    (shouldRunDeclaration.statement.declarationList.flags & ts.NodeFlags.Let) === 0 ||
    shouldRunDeclaration.declaration.initializer?.kind !==
      ts.SyntaxKind.TrueKeyword
  ) {
    return false;
  }

  const shouldRunAssignments = [];
  const inspectAssignments = (node) => {
    if (node !== mainFunction && ts.isFunctionLike(node)) return;
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isIdentifier(node.left) &&
      node.left.text === "shouldRunChecks"
    ) {
      shouldRunAssignments.push(node);
    }
    ts.forEachChild(node, inspectAssignments);
  };
  inspectAssignments(mainFunction.body);
  if (
    shouldRunAssignments.length !== 1 ||
    shouldRunAssignments[0].right.kind !== ts.SyntaxKind.FalseKeyword
  ) {
    return false;
  }
  let assignmentAncestor = shouldRunAssignments[0].parent;
  let assignmentFailureBranchValid = false;
  while (assignmentAncestor && assignmentAncestor !== mainFunction.body) {
    if (
      ts.isIfStatement(assignmentAncestor) &&
      assignmentAncestor.elseStatement &&
      assignmentAncestor.elseStatement.pos <= shouldRunAssignments[0].pos &&
      assignmentAncestor.elseStatement.end >= shouldRunAssignments[0].end &&
      assignmentAncestor.expression
        .getText(sourceFile)
        .replaceAll(/\s+/gu, "") === 'envResult.status==="passed"'
    ) {
      assignmentFailureBranchValid = true;
      break;
    }
    assignmentAncestor = assignmentAncestor.parent;
  }
  if (!assignmentFailureBranchValid) return false;

  const executionIfs = mainStatements.filter(
    (statement) =>
      ts.isIfStatement(statement) &&
      ts.isIdentifier(statement.expression) &&
      statement.expression.text === "shouldRunChecks"
  );
  if (executionIfs.length !== 1 || !ts.isBlock(executionIfs[0].thenStatement)) {
    return false;
  }
  const executionStatements = executionIfs[0].thenStatement.statements;
  if (executionStatements.length !== 1 || !ts.isForOfStatement(executionStatements[0])) {
    return false;
  }
  const executionLoop = executionStatements[0];
  if (
    executionLoop.awaitModifier ||
    !ts.isVariableDeclarationList(executionLoop.initializer) ||
    (executionLoop.initializer.flags & ts.NodeFlags.Const) === 0 ||
    executionLoop.initializer.declarations.length !== 1 ||
    !ts.isIdentifier(executionLoop.initializer.declarations[0].name) ||
    executionLoop.initializer.declarations[0].name.text !== "check" ||
    !ts.isIdentifier(executionLoop.expression) ||
    executionLoop.expression.text !== "checks" ||
    !ts.isBlock(executionLoop.statement) ||
    executionLoop.statement.statements.length !== 1
  ) {
    return false;
  }
  const executionStatement = executionLoop.statement.statements[0];
  if (
    !ts.isExpressionStatement(executionStatement) ||
    !ts.isCallExpression(executionStatement.expression) ||
    !ts.isPropertyAccessExpression(executionStatement.expression.expression) ||
    !ts.isIdentifier(executionStatement.expression.expression.expression) ||
    executionStatement.expression.expression.expression.text !== "results" ||
    executionStatement.expression.expression.name.text !== "push" ||
    executionStatement.expression.arguments.length !== 1 ||
    !ts.isAwaitExpression(executionStatement.expression.arguments[0]) ||
    !ts.isCallExpression(executionStatement.expression.arguments[0].expression) ||
    !ts.isIdentifier(
      executionStatement.expression.arguments[0].expression.expression
    ) ||
    executionStatement.expression.arguments[0].expression.expression.text !==
      "runCheckWithProgress" ||
    executionStatement.expression.arguments[0].expression.arguments.length !== 1 ||
    !ts.isIdentifier(
      executionStatement.expression.arguments[0].expression.arguments[0]
    ) ||
    executionStatement.expression.arguments[0].expression.arguments[0].text !==
      "check"
  ) {
    return false;
  }

  const invocation = sourceFile.statements.at(-1);
  if (
    !invocation ||
    !ts.isIfStatement(invocation) ||
    invocation.expression.getText(sourceFile).replaceAll(/\s+/gu, "") !==
      'import.meta.url===pathToFileURL(process.argv[1]??"").href' ||
    !ts.isBlock(invocation.thenStatement) ||
    invocation.thenStatement.statements.length !== 1
  ) {
    return false;
  }
  const invocationStatement = invocation.thenStatement.statements[0];
  return Boolean(
    ts.isExpressionStatement(invocationStatement) &&
    ts.isCallExpression(invocationStatement.expression) &&
    ts.isPropertyAccessExpression(invocationStatement.expression.expression) &&
    invocationStatement.expression.expression.name.text === "catch" &&
    ts.isCallExpression(invocationStatement.expression.expression.expression) &&
    ts.isIdentifier(
      invocationStatement.expression.expression.expression.expression
    ) &&
    invocationStatement.expression.expression.expression.expression.text === "main" &&
    invocationStatement.expression.expression.expression.arguments.length === 0
  );
}

function productionReadinessGateEvidence(source, scriptName) {
  const sourceFile = ts.createSourceFile(
    "scripts/verify/enterprise-production-readiness.mjs",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS
  );
  const baseChecksDeclaration = sourceFile.statements
    .filter(ts.isVariableStatement)
    .flatMap((statement) => statement.declarationList.declarations)
    .find(
      (declaration) =>
        ts.isIdentifier(declaration.name) && declaration.name.text === "baseChecks"
    );
  const runnerDigestsValid = Object.entries(
    approvedProductionReadinessRunnerDigests
  ).every(([name, expectedDigest]) => {
    const declaration = sourceFile.statements.find(
      (statement) =>
        ts.isFunctionDeclaration(statement) && statement.name?.text === name
    );
    return Boolean(
      declaration && sha256(declaration.getText(sourceFile)) === expectedDigest
    );
  });
  if (
    !baseChecksDeclaration?.initializer ||
    !ts.isArrayLiteralExpression(baseChecksDeclaration.initializer)
  ) {
    return { records: [], valid: false };
  }
  const checks = [];
  let structureValid = true;
  for (const [index, element] of baseChecksDeclaration.initializer.elements.entries()) {
    if (!ts.isObjectLiteralExpression(element)) {
      structureValid = false;
      continue;
    }
    const commandProperties = objectProperties(element, "command");
    const nameProperties = objectProperties(element, "name");
    const requiredProperties = objectProperties(element, "required");
    const checkStructureValid =
      element.properties.every(
        (property) =>
          !ts.isSpreadAssignment(property) &&
          !("name" in property && property.name && ts.isComputedPropertyName(property.name))
      ) &&
      commandProperties.length === 1 &&
      nameProperties.length === 1 &&
      requiredProperties.length === 1;
    structureValid &&= checkStructureValid;
    const commandProperty = objectProperty(element, "command");
    const nameProperty = objectProperty(element, "name");
    const requiredProperty = objectProperty(element, "required");
    const command = commandProperty
      ? stringArrayValue(commandProperty.initializer)
      : undefined;
    const name =
      nameProperty && ts.isStringLiteralLike(nameProperty.initializer)
        ? nameProperty.initializer.text
        : undefined;
    const required =
      requiredProperty?.initializer.kind === ts.SyntaxKind.TrueKeyword;
    checks.push({ command, index, name, required, structureValid: checkStructureValid });
  }
  const workerIndex = checks.findIndex(
    (check) =>
      check.structureValid &&
      JSON.stringify(check.command) ===
      JSON.stringify(["run", "verify:cloudflare-api-worker"])
  );
  const matches = checks.filter(
    (check) =>
      check.structureValid &&
      JSON.stringify(check.command) === JSON.stringify(["run", scriptName]) &&
      check.name === "cloudflare-api-worker-domain-ownership" &&
      check.required
  );
  return {
    records: matches.map(
      (check) => `${check.index}|${check.name}|${check.required}|${check.command.join(" ")}`
    ),
    scripts: checks
      .filter(
        (check) =>
          check.structureValid &&
          check.required &&
          check.command?.[0] === "run" &&
          typeof check.command?.[1] === "string"
      )
      .map((check) => check.command[1]),
    valid:
      sourceFile.parseDiagnostics.length === 0 &&
      structureValid &&
      runnerDigestsValid &&
      productionReadinessExecutionValid(sourceFile, baseChecksDeclaration) &&
      workerIndex >= 0 &&
      matches.length === 1 &&
      matches[0].index === workerIndex + 1
  };
}

function workerVerifierStabilityGuardValid(source) {
  const sourceFile = ts.createSourceFile(
    "scripts/verify/cloudflare-api-worker-contract.mjs",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS
  );
  const mainFunction = sourceFile.statements.find(
    (statement) =>
      ts.isFunctionDeclaration(statement) && statement.name?.text === "main"
  );
  if (!mainFunction?.body || sourceFile.parseDiagnostics.length > 0) return false;
  const declarations = mainFunction.body.statements
    .filter(ts.isVariableStatement)
    .flatMap((statement) => statement.declarationList.declarations);
  const declaration = (name) =>
    declarations.find(
      (candidate) =>
        ts.isIdentifier(candidate.name) && candidate.name.text === name
    );
  const compactInitializer = (name) =>
    declaration(name)?.initializer?.getText(sourceFile).replaceAll(/\s+/gu, "");
  const beforeRecords = declaration("ownershipPrerequisiteRecordsBefore");
  const beforeDigest = declaration("ownershipPrerequisiteDigestBefore");
  const checks = declaration("checks");
  const afterRecords = declaration("ownershipPrerequisiteRecordsAfter");
  const afterDigest = declaration("ownershipPrerequisiteDigestAfter");
  const stable = declaration("ownershipInputsStable");
  if (
    !beforeRecords ||
    !beforeDigest ||
    !checks ||
    !afterRecords ||
    !afterDigest ||
    !stable ||
    !(
      beforeRecords.pos < beforeDigest.pos &&
      beforeDigest.pos < checks.pos &&
      checks.pos < afterRecords.pos &&
      afterRecords.pos < afterDigest.pos &&
      afterDigest.pos < stable.pos
    ) ||
    compactInitializer("ownershipPrerequisiteRecordsBefore") !==
      "awaitcloudflareApiWorkerOwnershipPrerequisiteRecords(rootDir)" ||
    compactInitializer("ownershipPrerequisiteDigestBefore") !==
      "ownershipPrerequisiteDigest(ownershipPrerequisiteRecordsBefore)" ||
    compactInitializer("ownershipPrerequisiteRecordsAfter") !==
      "awaitcloudflareApiWorkerOwnershipPrerequisiteRecords(rootDir)" ||
    compactInitializer("ownershipPrerequisiteDigestAfter") !==
      "ownershipPrerequisiteDigest(ownershipPrerequisiteRecordsAfter)" ||
    compactInitializer("ownershipInputsStable") !==
      "JSON.stringify(ownershipPrerequisiteRecordsBefore)===JSON.stringify(ownershipPrerequisiteRecordsAfter)&&ownershipPrerequisiteDigestBefore===ownershipPrerequisiteDigestAfter"
  ) {
    return false;
  }
  const bodyText = mainFunction.body.getText(sourceFile).replaceAll(/\s+/gu, "");
  return [
    "behaviorReport.valid=behaviorReport.valid&&ownershipInputsStable;",
    "persistedBehaviorReport.valid=persistedBehaviorReport.valid&&ownershipInputsStable;",
    "ownershipInputsStable,",
    "ownershipPrerequisiteDigest:ownershipPrerequisiteDigestBefore,",
    "ownershipPrerequisiteDigestAfter,",
    "ownershipPrerequisiteDigestBefore,"
  ].every((fragment) => bodyText.includes(fragment));
}

function workerRequestTracePolicyValid(
  workerVerifierSource,
  requestTraceSetupSource,
  requestTraceGlobalSetupSource,
  vitestConfigSource
) {
  const verifierFile = ts.createSourceFile(
    "scripts/verify/cloudflare-api-worker-contract.mjs",
    workerVerifierSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS
  );
  const setupFile = ts.createSourceFile(
    requestTraceTestSetupPath,
    requestTraceSetupSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  if (
    verifierFile.parseDiagnostics.length > 0 ||
    setupFile.parseDiagnostics.length > 0
  ) {
    return false;
  }
  const verifierFunction = (name) =>
    verifierFile.statements.find(
      (statement) =>
        ts.isFunctionDeclaration(statement) &&
        statement.name?.text === name &&
        statement.body
    );
  const normalizeFunction = verifierFunction("normalizeWorkerRequestTrace");
  const pathNormalizeFunction = verifierFunction("normalizeBehaviorTestPath");
  const authorizationParserFunction = verifierFunction(
    "parseWorkerRequestTraceAuthorizationFromStdout"
  );
  const behaviorFunction = verifierFunction("runCloudflareApiWorkerBehaviorTests");
  const collectorFunction = verifierFunction("workerRequestTraceReportFromStdout");
  const behaviorCheckFunction = verifierFunction("checkApiWorkerBehaviorTests");
  const assertionEvidenceFunction = verifierFunction(
    "passedVitestAssertionEvidence"
  );
  if (
    !normalizeFunction?.body ||
    !pathNormalizeFunction?.body ||
    !authorizationParserFunction?.body ||
    !behaviorFunction?.body ||
    !collectorFunction?.body ||
    !behaviorCheckFunction?.body ||
    !assertionEvidenceFunction?.body
  ) {
    return false;
  }

  let orderedSequenceGuard = false;
  const inspectSequenceGuard = (node) => {
    if (
      ts.isIfStatement(node) &&
      node.expression
        .getText(verifierFile)
        .replaceAll(/\s+/gu, "") ===
        "!workerRequestTraceSequencesValid(records)" &&
      node.thenStatement
        .getText(verifierFile)
        .replaceAll(/\s+/gu, "")
        .includes('invalidRecords.push("sequence-drift")')
    ) {
      orderedSequenceGuard = true;
    }
    ts.forEachChild(node, inspectSequenceGuard);
  };
  inspectSequenceGuard(normalizeFunction.body);

  const verificationDeclarations = [];
  const verifiedRecordPushes = [];
  const verificationIdentifiers = [];
  const inspectCollector = (node) => {
    if (ts.isIdentifier(node) && node.text === "verification") {
      verificationIdentifiers.push(node);
    }
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === "verification"
    ) {
      verificationDeclarations.push(node);
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === "records" &&
      node.expression.name.text === "push"
    ) {
      verifiedRecordPushes.push(node);
    }
    ts.forEachChild(node, inspectCollector);
  };
  inspectCollector(collectorFunction.body);
  const verificationDeclaration = verificationDeclarations[0];
  const verificationCallText = verificationDeclaration?.initializer
    ?.getText(verifierFile)
    .replaceAll(/\s+/gu, "");
  const verifiedRecordPush = verifiedRecordPushes[0];
  let pushGuard;
  for (
    let ancestor = verifiedRecordPush?.parent;
    ancestor && ancestor !== collectorFunction.body;
    ancestor = ancestor.parent
  ) {
    if (ts.isIfStatement(ancestor)) {
      pushGuard = ancestor;
      break;
    }
  }
  const collectorVerificationValid = Boolean(
    verificationDeclarations.length === 1 &&
      verificationCallText ===
        "verifyWorkerRequestTraceEnvelope(envelope,traceAuthorization)" &&
      verifiedRecordPushes.length === 1 &&
      verifiedRecordPush?.arguments.length === 1 &&
      verifiedRecordPush.arguments[0]
        .getText(verifierFile)
        .replaceAll(/\s+/gu, "") === "verification.payload" &&
      pushGuard?.expression
        .getText(verifierFile)
        .replaceAll(/\s+/gu, "") === "verification.valid" &&
      pushGuard.thenStatement === verifiedRecordPush.parent &&
      verificationIdentifiers.length === 3
  );

  const behaviorReportDeclarations = [];
  const collectBehaviorReport = (node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === "behaviorReport" &&
      node.initializer &&
      ts.isObjectLiteralExpression(node.initializer)
    ) {
      behaviorReportDeclarations.push(node);
    }
    ts.forEachChild(node, collectBehaviorReport);
  };
  collectBehaviorReport(behaviorFunction.body);
  const behaviorReport = behaviorReportDeclarations[0]?.initializer;
  const assertionEvidenceProperty =
    behaviorReport && objectProperty(behaviorReport, "assertionEvidence");
  const diagnosticsProperty =
    behaviorReport && objectProperty(behaviorReport, "diagnostics");
  const diagnosticCalls = new Set();
  if (
    diagnosticsProperty &&
    ts.isObjectLiteralExpression(diagnosticsProperty.initializer)
  ) {
    const inspectDiagnostics = (node) => {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "summarizeWorkerTestDiagnostics" &&
        node.arguments.length === 1
      ) {
        diagnosticCalls.add(
          node.arguments[0].getText(verifierFile).replaceAll(/\s+/gu, "")
        );
      }
      ts.forEachChild(node, inspectDiagnostics);
    };
    inspectDiagnostics(diagnosticsProperty.initializer);
  }
  const requiredDiagnosticCalls = [
    "childResult.error",
    "childResult.stderr",
    "childResult.stdout",
    "traceChildResult.error",
    "traceChildResult.stderr",
    "traceChildResult.stdout"
  ];
  let rawBehaviorReportDiagnostics = false;
  const inspectRawBehaviorDiagnostics = (node) => {
    if (
      ts.isPropertyAccessExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "behaviorReport" &&
      ["stderr", "stdout", "traceStderr", "traceStdout"].includes(node.name.text)
    ) {
      rawBehaviorReportDiagnostics = true;
    }
    ts.forEachChild(node, inspectRawBehaviorDiagnostics);
  };
  inspectRawBehaviorDiagnostics(behaviorCheckFunction.body);
  const assertionEvidenceText = assertionEvidenceFunction.body
    .getText(verifierFile)
    .replaceAll(/\s+/gu, "");
  const pathNormalizeFunctionText = pathNormalizeFunction.body
    .getText(verifierFile)
    .replaceAll(/\s+/gu, "");
  const authorizationParserText = authorizationParserFunction.body
    .getText(verifierFile)
    .replaceAll(/\s+/gu, "");
  const behaviorFunctionText = behaviorFunction.body
    .getText(verifierFile)
    .replaceAll(/\s+/gu, "");
  const behaviorCheckText = behaviorCheckFunction.body
    .getText(verifierFile)
    .replaceAll(/\s+/gu, "");

  const setupExports = exportedNamesFromSource(
    requestTraceTestSetupPath,
    requestTraceSetupSource
  );
  const setupText = requestTraceSetupSource.replaceAll(/\s+/gu, "");
  const verifiedAuthorizationDeclarations = directVariableDeclarations(
    setupFile.statements,
    "verifiedTraceAuthorization"
  );
  const defaultRuntimeDeclarations = directVariableDeclarations(
    setupFile.statements,
    "defaultTraceRuntime"
  );
  const authorizationDeclaration = verifiedAuthorizationDeclarations[0]?.declaration;
  const defaultRuntimeText =
    defaultRuntimeDeclarations[0]?.declaration.initializer?.getText(setupFile) ?? "";
  const doMockPosition = requestTraceSetupSource.indexOf("vi.doMock(");
  const authorizationPosition = authorizationDeclaration?.getStart(setupFile) ?? -1;
  const credentialCaptureValid = Boolean(
    setupExports.syntaxValid &&
      !setupExports.names.has("signWorkerRequestTraceRecord") &&
      !setupExports.names.has("signWorkerRequestTraceEnvelope") &&
      !setupExports.names.has("consumeVerifiedTraceAuthorization") &&
      !setupExports.names.has("traceVerifiedWorkerFetch") &&
      verifiedAuthorizationDeclarations.length === 1 &&
      defaultRuntimeDeclarations.length === 1 &&
      authorizationPosition >= 0 &&
      doMockPosition > authorizationPosition &&
      setupText.includes(
        "deleteprocess.env.DIGENTRA_WORKER_REQUEST_TRACE_RUN_ID;"
      ) &&
      setupText.includes(
        "deleteprocess.env.DIGENTRA_WORKER_REQUEST_TRACE_AUTH_DIR;"
      ) &&
      !defaultRuntimeText.includes("DIGENTRA_WORKER_REQUEST_TRACE_RUN_ID") &&
      !defaultRuntimeText.includes("DIGENTRA_WORKER_REQUEST_TRACE_AUTH_DIR") &&
      setupText.includes(
        'thrownewError("Workerrequesttraceexplicittraceruntimeisrequired")'
      ) &&
      setupText.includes(
        "functiontraceVerifiedWorkerFetch<WorkerextendsWorkerWithFetch>"
      ) &&
      !requestTraceSetupSource.includes("DIGENTRA_WORKER_REQUEST_TRACE_SECRET")
  );

  const configurationAuthorityValid = Boolean(
    sha256(requestTraceGlobalSetupSource) ===
      approvedRequestExecutionPolicy.globalSetupSha256 &&
      sha256(vitestConfigSource) ===
        approvedRequestExecutionPolicy.vitestConfigSha256 &&
      vitestConfigSource.includes(
        '"./scripts/verify/cloudflare-api-worker/request-trace-global-setup.mjs"'
      ) &&
      vitestConfigSource.includes(
        '"./scripts/verify/cloudflare-api-worker/request-trace-test-setup.ts"'
      ) &&
      !vitestConfigSource.includes("process.env") &&
      !vitestConfigSource.includes("DIGENTRA_WORKER_REQUEST_TRACE_SECRET")
  );

  return Boolean(
    orderedSequenceGuard &&
      pathNormalizeFunctionText.includes(
        'constnormalized=relative.replaceAll("\\\\","/");'
      ) &&
      pathNormalizeFunctionText.includes(
        'returnpathApi.sep==="\\\\"?normalized.toLowerCase():normalized;'
      ) &&
      authorizationParserText.includes("authorizationLines.length!==1") &&
      authorizationParserText.includes(
        'JSON.stringify(Object.keys(authorization).sort())!==JSON.stringify(["runId","secretHex"])'
      ) &&
      authorizationParserText.includes("authorization.runId!==expectedRunId") &&
      authorizationParserText.includes(
        "workerRequestTraceVerifierAuthorizationPrefix.length"
      ) &&
      behaviorFunctionText.includes(
        "parseWorkerRequestTraceAuthorizationFromStdout(traceChildResult.stdout,traceAuthorization.runId)"
      ) &&
      behaviorFunctionText.includes(
        ".map((relativePath)=>normalizeBehaviorTestPath(relativePath))"
      ) &&
      behaviorFunctionText.includes(
        "expectedTestPaths.size===apiWorkerBehaviorTestCommandPaths.length"
      ) &&
      !behaviorFunctionText.includes("workerRequestTraceVerifierSecretFile") &&
      !requestTraceGlobalSetupSource.includes("verifier-secret") &&
      requestTraceGlobalSetupSource.includes(
        "writeSync(process.stdout.fd, message)"
      ) &&
      collectorVerificationValid &&
      behaviorReportDeclarations.length === 1 &&
      assertionEvidenceProperty &&
      ts.isPropertyAssignment(assertionEvidenceProperty) &&
      ts.isIdentifier(assertionEvidenceProperty.initializer) &&
      assertionEvidenceProperty.initializer.text === "assertionEvidence" &&
      assertionEvidenceText.includes(
        'schema:"digentra-cloudflare-api-worker-passed-assertions-v1"'
      ) &&
      assertionEvidenceText.includes('assertion.status==="passed"') &&
      assertionEvidenceText.includes(
        'createHash("sha256").update(assertion.title).digest("hex")'
      ) &&
      assertionEvidenceText.includes(
        'createHash("sha256").update(JSON.stringify(records)).digest("hex")'
      ) &&
      behaviorCheckText.includes(
        "assertionEvidence:behaviorReport.assertionEvidence"
      ) &&
      diagnosticsProperty &&
      requiredDiagnosticCalls.every((call) => diagnosticCalls.has(call)) &&
      diagnosticCalls.size === requiredDiagnosticCalls.length &&
      !rawBehaviorReportDiagnostics &&
      credentialCaptureValid &&
      configurationAuthorityValid
  );
}

function mandatoryPackageScriptClosure(rootScripts, packageScripts) {
  const reached = new Set();
  const records = [];
  const queue = [...rootScripts];
  while (queue.length > 0) {
    const script = queue.shift();
    if (reached.has(script)) continue;
    reached.add(script);
    const source = packageScripts[script];
    if (typeof source !== "string") continue;
    const segments = source.split(/\s*&&\s*/u);
    const dependencies = segments.map((segment) =>
      segment.trim().match(/^npm run ([A-Za-z0-9:_-]+)$/u)?.[1]
    );
    if (dependencies.some((dependency) => !dependency)) continue;
    for (const dependency of dependencies) {
      records.push(`${script}|${dependency}`);
      if (!reached.has(dependency)) queue.push(dependency);
    }
  }
  return { reached, records: records.sort() };
}

function workflowGateEvidence(source, scriptName, requiredJobs) {
  let workflow;
  try {
    workflow = parseYaml(source);
  } catch {
    return { records: [], valid: false };
  }
  const matches = [];
  const workflowDefaultsValid = workflow?.defaults === undefined;
  for (const [jobName, job] of Object.entries(workflow?.jobs ?? {})) {
    const approvedPolicy = approvedWorkflowJobPolicies[jobName];
    const jobNeeds = Array.isArray(job?.needs)
      ? [...job.needs].sort()
      : typeof job?.needs === "string"
        ? [job.needs]
        : [];
    const jobPolicyValid =
      job?.defaults === undefined &&
      (!approvedPolicy ||
      (job?.if === approvedPolicy.condition &&
        job?.["continue-on-error"] === undefined &&
        job?.["<<"] === undefined &&
        JSON.stringify(jobNeeds) === JSON.stringify(approvedPolicy.needs)));
    const steps = Array.isArray(job?.steps) ? job.steps : [];
    const workerIndex = steps.findIndex(
      (step) =>
        step?.run === "npm run verify:cloudflare-api-worker" &&
        step.if === undefined &&
        step["continue-on-error"] === undefined &&
        step.shell === undefined &&
        step["<<"] === undefined
    );
    const ownershipIndexes = steps
      .map((step, index) => ({ index, step }))
      .filter(
        ({ step }) =>
          step?.run === `npm run ${scriptName}` &&
          step.if === undefined &&
          step["continue-on-error"] === undefined &&
          step.shell === undefined &&
          step["<<"] === undefined &&
          typeof step.name === "string"
      );
    for (const match of ownershipIndexes) {
      matches.push({
        index: match.index,
        jobPolicyValid,
        jobName,
        name: match.step.name,
        workerIndex
      });
    }
  }
  const expectedJobs = [...requiredJobs].sort();
  const matchedJobs = matches.map((match) => match.jobName).sort();
  return {
    records: matches
      .map(
        (match) =>
          `${match.jobName}|${match.workerIndex}|${match.index}|${match.name}|${match.jobPolicyValid}`
      )
      .sort(),
    valid:
      workflowDefaultsValid &&
      JSON.stringify(matchedJobs) === JSON.stringify(expectedJobs) &&
      matches.every(
        (match) =>
          match.index === match.workerIndex + 1 && match.jobPolicyValid
      )
  };
}

function lineNumber(sourceFile, position) {
  return sourceFile.getLineAndCharacterOfPosition(position).line + 1;
}

function bindingNames(name, result = []) {
  if (ts.isIdentifier(name)) result.push(name.text);
  if (ts.isObjectBindingPattern(name) || ts.isArrayBindingPattern(name)) {
    for (const element of name.elements) {
      if (ts.isBindingElement(element)) bindingNames(element.name, result);
    }
  }
  return result;
}

function nestedStringValues(value, result = []) {
  if (typeof value === "string") result.push(value);
  if (Array.isArray(value)) {
    for (const entry of value) nestedStringValues(entry, result);
  } else if (value && typeof value === "object") {
    for (const entry of Object.values(value)) nestedStringValues(entry, result);
  }
  return result;
}

function statementKey(statement) {
  if (ts.isImportDeclaration(statement)) return undefined;
  if (ts.isFunctionDeclaration(statement) && statement.name) {
    return `function:${statement.name.text}`;
  }
  if (ts.isTypeAliasDeclaration(statement) && statement.name) {
    return `type:${statement.name.text}`;
  }
  if (ts.isInterfaceDeclaration(statement) && statement.name) {
    return `interface:${statement.name.text}`;
  }
  if (ts.isClassDeclaration(statement) && statement.name) {
    return `class:${statement.name.text}`;
  }
  if (ts.isEnumDeclaration(statement) && statement.name) {
    return `enum:${statement.name.text}`;
  }
  if (ts.isVariableStatement(statement)) {
    const names = statement.declarationList.declarations
      .flatMap((declaration) => bindingNames(declaration.name))
      .sort();
    return `const:${names.join(",")}`;
  }
  if (ts.isExportAssignment(statement)) return "export:default";
  if (ts.isExportDeclaration(statement)) {
    const source = statement.moduleSpecifier
      ? statement.moduleSpecifier.getText().replaceAll(/["']/gu, "")
      : statement.exportClause && ts.isNamedExports(statement.exportClause)
        ? statement.exportClause.elements
            .map((element) => element.name.text)
            .sort()
            .join(",")
        : "named";
    return `export:${source}`;
  }
  return `${ts.SyntaxKind[statement.kind]}:${statement.getText().replaceAll(/\s+/gu, " ").slice(0, 120)}`;
}

function exportedNamesFromSource(sourcePath, source) {
  const sourceFile = ts.createSourceFile(
    sourcePath,
    source,
    ts.ScriptTarget.Latest,
    true,
    sourcePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );
  const names = new Set();
  for (const statement of sourceFile.statements) {
    const exported = statement.modifiers?.some(
      (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword
    );
    if (
      exported &&
      (ts.isFunctionDeclaration(statement) ||
        ts.isClassDeclaration(statement) ||
        ts.isInterfaceDeclaration(statement) ||
        ts.isTypeAliasDeclaration(statement) ||
        ts.isEnumDeclaration(statement)) &&
      statement.name
    ) {
      names.add(statement.name.text);
    } else if (exported && ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        for (const name of bindingNames(declaration.name)) names.add(name);
      }
    } else if (
      ts.isExportDeclaration(statement) &&
      statement.exportClause &&
      ts.isNamedExports(statement.exportClause)
    ) {
      for (const element of statement.exportClause.elements) names.add(element.name.text);
    }
  }
  return { names, syntaxValid: sourceFile.parseDiagnostics.length === 0 };
}

function moduleBasePath(containingPath, specifier) {
  if (specifier.startsWith("./") || specifier.startsWith("../")) {
    return path.posix.normalize(
      path.posix.join(path.posix.dirname(containingPath), specifier)
    );
  }
  if (specifier.startsWith("@/")) {
    return path.posix.join("src", specifier.slice(2));
  }
  return undefined;
}

function moduleCandidates(containingPath, specifier) {
  const base = moduleBasePath(containingPath, specifier);
  if (!base || base === ".." || base.startsWith("../")) return [];
  const extension = path.posix.extname(base);
  if (runtimeExtensions.includes(extension)) return [base];
  if ([".js", ".jsx", ".mjs", ".cjs"].includes(extension)) {
    const stem = base.slice(0, -extension.length);
    return runtimeExtensions.flatMap((candidateExtension) => [
      `${stem}${candidateExtension}`,
      `${stem}/index${candidateExtension}`
    ]);
  }
  if (extension) return [base];
  return [
    base,
    ...runtimeExtensions.map((candidateExtension) => `${base}${candidateExtension}`),
    ...runtimeExtensions.map(
      (candidateExtension) => `${base}/index${candidateExtension}`
    )
  ];
}

function staticStringValue(node, immutableInitializers, resolving = new Set()) {
  if (!node) return undefined;
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isTypeAssertionExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isNonNullExpression(node)
  ) {
    return staticStringValue(node.expression, immutableInitializers, resolving);
  }
  if (ts.isStringLiteralLike(node)) return node.text;
  if (
    ts.isIdentifier(node) &&
    immutableInitializers?.has(node.text) &&
    !resolving.has(node.text)
  ) {
    return staticStringValue(
      immutableInitializers.get(node.text),
      immutableInitializers,
      new Set([...resolving, node.text])
    );
  }
  if (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.PlusToken
  ) {
    const left = staticStringValue(node.left, immutableInitializers, resolving);
    const right = staticStringValue(node.right, immutableInitializers, resolving);
    return left === undefined || right === undefined ? undefined : left + right;
  }
  return undefined;
}

function identifierIsPropertyName(node) {
  const parent = node.parent;
  return (
    (ts.isPropertyAccessExpression(parent) && parent.name === node) ||
    ((ts.isPropertyAssignment(parent) ||
      ts.isShorthandPropertyAssignment(parent) ||
      ts.isMethodDeclaration(parent) ||
      ts.isPropertyDeclaration(parent) ||
      ts.isPropertySignature(parent) ||
      ts.isMethodSignature(parent) ||
      ts.isGetAccessorDeclaration(parent) ||
      ts.isSetAccessorDeclaration(parent)) &&
      parent.name === node)
  );
}

function runtimeEdgeEvidence(sourcePath, source) {
  const cacheKey = `${sourcePath}|${createHash("sha256").update(source).digest("hex")}`;
  const cached = runtimeEdgeEvidenceCache.get(cacheKey);
  if (cached) return cached;
  const cacheResult = (result) => {
    runtimeEdgeEvidenceCache.set(cacheKey, result);
    return result;
  };
  const sourceFile = ts.createSourceFile(
    sourcePath,
    source,
    ts.ScriptTarget.Latest,
    true,
    sourcePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );
  const immutableDeclarations = [];
  const immutableInitializers = new Map();
  const duplicateImmutableNames = new Set();
  const bindingsByScope = new Map();
  const nearestLexicalScope = (node) => {
    for (let current = node.parent; current; current = current.parent) {
      if (ts.isBlock(current) || ts.isSourceFile(current)) return current;
    }
    return undefined;
  };
  const addBinding = (scope, name, declaration) => {
    if (!scope || !name) return;
    let bindings = bindingsByScope.get(scope);
    if (!bindings) {
      bindings = new Map();
      bindingsByScope.set(scope, bindings);
    }
    const declarations = bindings.get(name) ?? [];
    declarations.push(declaration);
    bindings.set(name, declarations);
  };
  const collectImmutableDeclarations = (node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      addBinding(nearestLexicalScope(node), node.name.text, node);
      if (
        node.initializer &&
        ts.isVariableDeclarationList(node.parent) &&
        (node.parent.flags & ts.NodeFlags.Const) !== 0
      ) {
        immutableDeclarations.push(node);
        if (immutableInitializers.has(node.name.text)) {
          duplicateImmutableNames.add(node.name.text);
        } else {
          immutableInitializers.set(node.name.text, node.initializer);
        }
      }
    } else if (ts.isFunctionDeclaration(node) && node.name) {
      addBinding(nearestLexicalScope(node), node.name.text, node);
    } else if (ts.isParameter(node) && ts.isIdentifier(node.name)) {
      const functionBody = node.parent && ts.isFunctionLike(node.parent)
        ? node.parent.body
        : undefined;
      addBinding(
        functionBody && ts.isBlock(functionBody) ? functionBody : undefined,
        node.name.text,
        node
      );
    }
    ts.forEachChild(node, collectImmutableDeclarations);
  };
  collectImmutableDeclarations(sourceFile);
  for (const duplicateName of duplicateImmutableNames) {
    immutableInitializers.delete(duplicateName);
  }
  const visibleBinding = (identifier) => {
    for (
      let current = identifier.parent;
      current;
      current = current.parent
    ) {
      if (!ts.isBlock(current) && !ts.isSourceFile(current)) continue;
      const declarations = bindingsByScope.get(current)?.get(identifier.text);
      if (declarations?.length === 1) return declarations[0];
      if (declarations?.length > 1) return undefined;
    }
    return undefined;
  };
  const staticRuntimeStringValue = (node) =>
    staticStringValue(node, immutableInitializers);
  const expressionContains = (root, predicate) => {
    let matched = false;
    const visit = (node) => {
      if (matched) return;
      if (predicate(node)) {
        matched = true;
        return;
      }
      if (ts.isFunctionLike(node) || ts.isClassLike(node)) return;
      ts.forEachChild(node, visit);
    };
    visit(root);
    return matched;
  };
  const hasUnresolvedComputedAccess = (root) =>
    expressionContains(
      root,
      (node) =>
        ts.isElementAccessExpression(node) &&
        staticRuntimeStringValue(node.argumentExpression) === undefined
    );
  const unresolvedComputedCallableBindings = new Set();
  let taintChanged = true;
  while (taintChanged) {
    taintChanged = false;
    for (const declaration of immutableDeclarations) {
      if (
        unresolvedComputedCallableBindings.has(declaration) ||
        (!hasUnresolvedComputedAccess(declaration.initializer) &&
          !expressionContains(
            declaration.initializer,
            (node) =>
              ts.isIdentifier(node) &&
              unresolvedComputedCallableBindings.has(visibleBinding(node)) &&
              !identifierIsPropertyName(node)
          ))
      ) {
        continue;
      }
      unresolvedComputedCallableBindings.add(declaration);
      taintChanged = true;
    }
  }
  const unsafeCallableExpression = (node) => {
    while (
      ts.isParenthesizedExpression(node) ||
      ts.isAsExpression(node) ||
      ts.isTypeAssertionExpression(node) ||
      ts.isSatisfiesExpression(node) ||
      ts.isNonNullExpression(node)
    ) {
      node = node.expression;
    }
    if (
      ts.isIdentifier(node) &&
      unresolvedComputedCallableBindings.has(visibleBinding(node))
    ) {
      return true;
    }
    if (
      ts.isElementAccessExpression(node) &&
      staticRuntimeStringValue(node.argumentExpression) === undefined
    ) {
      return true;
    }
    return Boolean(
      ts.isPropertyAccessExpression(node) &&
        ["apply", "bind", "call"].includes(node.name.text) &&
        (hasUnresolvedComputedAccess(node.expression) ||
          expressionContains(
            node.expression,
            (child) =>
              ts.isIdentifier(child) &&
              unresolvedComputedCallableBindings.has(visibleBinding(child)) &&
              !identifierIsPropertyName(child)
          ))
    );
  };
  const unsupportedEdges = [];
  const dynamicCodeNames = new Set([
    "AsyncFunction",
    "Function",
    "GeneratorFunction",
    "constructor",
    "eval",
    "importScripts"
  ]);
  const reflectiveLoaderRoots = new Set(["Proxy", "Reflect", "globalThis"]);
  const reflectiveObjectMethods = new Set([
    "getOwnPropertyDescriptor",
    "getOwnPropertyDescriptors",
    "getPrototypeOf",
    "setPrototypeOf"
  ]);
  const inspect = (node) => {
    if (
      (ts.isCallExpression(node) || ts.isNewExpression(node)) &&
      unsafeCallableExpression(node.expression)
    ) {
      unsupportedEdges.push("unresolved_computed_callable");
    }
    const expressionName =
      (ts.isCallExpression(node) || ts.isNewExpression(node)) &&
      ts.isIdentifier(node.expression)
        ? node.expression.text
        : undefined;
    const propertyName =
      (ts.isCallExpression(node) || ts.isNewExpression(node)) &&
      ts.isPropertyAccessExpression(node.expression)
        ? node.expression.name.text
        : (ts.isCallExpression(node) || ts.isNewExpression(node)) &&
            ts.isElementAccessExpression(node.expression) &&
            node.expression.argumentExpression &&
            staticRuntimeStringValue(node.expression.argumentExpression) !==
              undefined
          ? staticRuntimeStringValue(node.expression.argumentExpression)
          : undefined;
    if (
      (expressionName && dynamicCodeNames.has(expressionName)) ||
      (propertyName && dynamicCodeNames.has(propertyName))
    ) {
      unsupportedEdges.push("dynamic_code_loader");
    }
    if (
      ts.isIdentifier(node) &&
      dynamicCodeNames.has(node.text) &&
      !ts.isPartOfTypeNode(node) &&
      !identifierIsPropertyName(node)
    ) {
      unsupportedEdges.push("dynamic_code_loader");
    }
    if (
      ts.isIdentifier(node) &&
      reflectiveLoaderRoots.has(node.text) &&
      !ts.isPartOfTypeNode(node) &&
      !identifierIsPropertyName(node)
    ) {
      unsupportedEdges.push("reflective_code_loader");
    }
    if (
      (ts.isPropertyAccessExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "Object" &&
        reflectiveObjectMethods.has(node.name.text)) ||
      (ts.isElementAccessExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "Object" &&
        reflectiveObjectMethods.has(
          staticRuntimeStringValue(node.argumentExpression)
        ))
    ) {
      unsupportedEdges.push("reflective_code_loader");
    }
    if (
      (ts.isPropertyAccessExpression(node) &&
        dynamicCodeNames.has(node.name.text)) ||
      (ts.isElementAccessExpression(node) &&
        dynamicCodeNames.has(staticRuntimeStringValue(node.argumentExpression)))
    ) {
      unsupportedEdges.push("dynamic_code_loader");
    }
    if (
      ts.isImportEqualsDeclaration(node) ||
      (ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "require") ||
      (ts.isIdentifier(node) &&
        ["createRequire", "require"].includes(node.text) &&
        !ts.isPartOfTypeNode(node))
    ) {
      unsupportedEdges.push("commonjs_loader");
    }
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteralLike(node.moduleSpecifier) &&
      ["module", "node:module"].includes(node.moduleSpecifier.text)
    ) {
      unsupportedEdges.push("commonjs_module_import");
    }
    if (
      (ts.isPropertyAccessExpression(node) &&
        ["createRequire", "require"].includes(node.name.text)) ||
      (ts.isElementAccessExpression(node) &&
        node.argumentExpression &&
        ["createRequire", "require"].includes(
          staticRuntimeStringValue(node.argumentExpression)
        ))
    ) {
      unsupportedEdges.push("computed_commonjs_loader");
    }
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      (node.arguments.length !== 1 || !ts.isStringLiteralLike(node.arguments[0]))
    ) {
      unsupportedEdges.push("non_literal_dynamic_import");
    }
    ts.forEachChild(node, inspect);
  };
  inspect(sourceFile);
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      jsx: ts.JsxEmit.Preserve,
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ESNext
    },
    fileName: sourcePath,
    reportDiagnostics: true
  });
  if (
    sourceFile.parseDiagnostics.length > 0 ||
    transpiled.diagnostics?.some(
      (diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error
    )
  ) {
    return cacheResult({
      specifiers: [],
      syntaxValid: false,
      unsupportedEdges: [...new Set(unsupportedEdges)].sort()
    });
  }
  const emitted = ts.createSourceFile(
    `${sourcePath}.js`,
    transpiled.outputText,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS
  );
  const specifiers = [];
  const visit = (node) => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteralLike(node.moduleSpecifier)
    ) {
      specifiers.push(node.moduleSpecifier.text);
    }
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length === 1 &&
      ts.isStringLiteralLike(node.arguments[0])
    ) {
      specifiers.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  };
  visit(emitted);
  return cacheResult({
    specifiers: [...new Set(specifiers)].sort(),
    syntaxValid: emitted.parseDiagnostics.length === 0,
    unsupportedEdges: [...new Set(unsupportedEdges)].sort()
  });
}

function runtimeSpecifiers(sourcePath, source) {
  const evidence = runtimeEdgeEvidence(sourcePath, source);
  if (!evidence.syntaxValid) {
    throw new Error(`Runtime source has invalid syntax: ${sourcePath}`);
  }
  if (evidence.unsupportedEdges.length > 0) {
    throw new Error(
      `Runtime source has unsupported edges: ${sourcePath} ${evidence.unsupportedEdges.join(",")}`
    );
  }
  return evidence.specifiers;
}

async function loadRuntimeSources(rootDir) {
  const sources = new Map();
  const queue = [workerPath];
  const readCandidate = async (candidatePath) => {
    try {
      return await fs.readFile(path.join(rootDir, candidatePath), "utf8");
    } catch (error) {
      if (error?.code === "ENOENT" || error?.code === "EISDIR") return undefined;
      throw error;
    }
  };
  while (queue.length > 0) {
    const currentPath = queue.shift();
    if (sources.has(currentPath)) continue;
    const source = await readCandidate(currentPath);
    if (source === undefined) {
      throw new Error(`Worker runtime source is missing: ${currentPath}`);
    }
    sources.set(currentPath, source);
    for (const specifier of runtimeSpecifiers(currentPath, source)) {
      if (!moduleBasePath(currentPath, specifier)) continue;
      let resolved;
      for (const candidate of moduleCandidates(currentPath, specifier)) {
        if (sources.has(candidate) || (await readCandidate(candidate)) !== undefined) {
          resolved = candidate;
          break;
        }
      }
      if (!resolved) {
        throw new Error(`Worker runtime import is unresolved: ${currentPath} -> ${specifier}`);
      }
      if (!sources.has(resolved)) queue.push(resolved);
    }
  }
  return [...sources.entries()]
    .map(([sourcePath, source]) => ({ path: sourcePath, source }))
    .sort((left, right) => left.path.localeCompare(right.path));
}

async function workerTestSources(rootDir, predicate) {
  const paths = [];
  const visit = async (relativeDirectory) => {
    const entries = await fs.readdir(path.join(rootDir, relativeDirectory), {
      withFileTypes: true
    });
    for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
      const sourcePath = path.posix.join(relativeDirectory, entry.name);
      if (entry.isDirectory()) {
        await visit(sourcePath);
      } else if (
        entry.isFile() &&
        directTestSuffixes.some((suffix) => entry.name.endsWith(suffix))
      ) {
        paths.push(sourcePath);
      }
    }
  };
  await visit("cloudflare/api-worker");
  return await Promise.all(
    paths.filter(predicate).sort().map(async (sourcePath) => ({
      path: sourcePath,
      source: await fs.readFile(path.join(rootDir, sourcePath), "utf8")
    }))
  );
}

async function runtimeTestSources(rootDir) {
  return workerTestSources(
    rootDir,
    (sourcePath) => !sourcePath.split("/").includes("tests")
  );
}

async function packageIntegrationTestSources(rootDir) {
  return workerTestSources(
    rootDir,
    (sourcePath) => sourcePath.split("/").includes("tests")
  );
}

async function recursiveRegularFilePaths(
  rootDir,
  relativeDirectory,
  excludedRoots = []
) {
  const paths = [];
  const rootPath = path.join(rootDir, relativeDirectory);
  const rootStats = await fs.lstat(rootPath);
  if (rootStats.isSymbolicLink()) {
    throw new Error(
      `Worker verifier prerequisite input cannot be a symlink: ${relativeDirectory}`
    );
  }
  const visit = async (directory) => {
    const entries = await fs.readdir(path.join(rootDir, directory), {
      withFileTypes: true
    });
    for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
      const sourcePath = path.posix.join(directory, entry.name);
      if (
        excludedRoots.some(
          (excludedRoot) =>
            sourcePath === excludedRoot || sourcePath.startsWith(`${excludedRoot}/`)
        )
      ) {
        continue;
      }
      if (entry.isSymbolicLink()) {
        throw new Error(
          `Worker verifier prerequisite input cannot be a symlink: ${sourcePath}`
        );
      } else if (entry.isDirectory()) {
        await visit(sourcePath);
      } else if (entry.isFile()) {
        paths.push(sourcePath);
      }
    }
  };
  await visit(relativeDirectory);
  return paths;
}

async function discoveredWorkerRuntimeSources(rootDir) {
  const records = [];
  const isRuntimePath = (candidate) => {
    const extension = path.posix.extname(candidate);
    return (
      runtimeExtensions.includes(extension) &&
      !candidate.split("/").includes("tests") &&
      !/\.test\.(?:ts|tsx|mts|cts)$/u.test(candidate) &&
      !/\.d\.(?:ts|mts|cts)$/u.test(candidate)
    );
  };
  const visit = async (directory) => {
    const entries = await fs.readdir(path.join(rootDir, directory), {
      withFileTypes: true
    });
    for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
      const sourcePath = path.posix.join(directory, entry.name);
      if (entry.isDirectory()) {
        await visit(sourcePath);
      } else if (entry.isSymbolicLink()) {
        records.push({
          kind: "symlink",
          path: sourcePath,
          realPath: normalizedPath(
            path.relative(rootDir, await fs.realpath(path.join(rootDir, sourcePath)))
          )
        });
      } else if (entry.isFile() && isRuntimePath(sourcePath)) {
        records.push({ kind: "file", path: sourcePath, realPath: sourcePath });
      }
    }
  };
  await visit("cloudflare/api-worker");
  return records.sort((left, right) => left.path.localeCompare(right.path));
}

const workerVerifierInputDirectories = [
  "cloudflare",
  "server",
  "src",
  "scripts",
  "docs/openapi"
];
const workerVerifierExcludedGeneratedRoots = ["server/data"];
const workerVerifierInputFiles = [
  ".github/workflows/enterprise-readiness.yml",
  "docs/enterprise-worker-domain-ownership-map.json",
  "docs/enterprise-worker-request-execution-contract.json",
  "eslint.config.js",
  "package-lock.json",
  "package.json",
  "tsconfig.json",
  "tsconfig.server.json",
  "vitest.config.ts",
  "wrangler.api.jsonc",
  "wrangler.jsonc"
];

export async function cloudflareApiWorkerOwnershipPrerequisiteRecords(rootDir) {
  const directoryFiles = (
    await Promise.all(
      workerVerifierInputDirectories.map((directory) =>
        recursiveRegularFilePaths(
          rootDir,
          directory,
          workerVerifierExcludedGeneratedRoots
        )
      )
    )
  ).flat();
  const sourcePaths = [...new Set([...directoryFiles, ...workerVerifierInputFiles])]
    .filter(
      (sourcePath) =>
        path.posix.basename(sourcePath) !== ".DS_Store" &&
        !sourcePath.split("/").some((segment) =>
          [".git", "node_modules", "work"].includes(segment)
        )
    )
    .sort();
  return await Promise.all(
    sourcePaths.map(async (sourcePath) => {
      const absolutePath = path.join(rootDir, sourcePath);
      const stats = await fs.lstat(absolutePath);
      if (stats.isSymbolicLink()) {
        throw new Error(
          `Worker verifier prerequisite input cannot be a symlink: ${sourcePath}`
        );
      }
      return {
        path: sourcePath,
        sha256: sha256(await fs.readFile(absolutePath))
      };
    })
  );
}

export async function cloudflareApiWorkerOwnershipPrerequisiteDigest(rootDir) {
  const records = await cloudflareApiWorkerOwnershipPrerequisiteRecords(rootDir);
  return digest(records.map((record) => `${record.path}|${record.sha256}`));
}

export function workerOwnershipInputSnapshotsMatch(before, after) {
  const validRecords = (records) =>
    Array.isArray(records) &&
    records.length > 0 &&
    new Set(records.map((record) => record?.path)).size === records.length &&
    records.every(
      (record) =>
        record &&
        typeof record.path === "string" &&
        record.path === normalizedPath(record.path) &&
        /^[a-f0-9]{64}$/u.test(record.sha256 ?? "")
    ) &&
    JSON.stringify(records.map((record) => record.path)) ===
      JSON.stringify(records.map((record) => record.path).sort());
  if (!validRecords(before) || !validRecords(after)) return false;
  const beforeDigest = digest(
    before.map((record) => `${record.path}|${record.sha256}`)
  );
  const afterDigest = digest(
    after.map((record) => `${record.path}|${record.sha256}`)
  );
  return Boolean(
    beforeDigest === afterDigest && JSON.stringify(before) === JSON.stringify(after)
  );
}

function runtimeGraphEvidence(runtimeSources, workerSource) {
  const sources = new Map();
  const violations = [];
  for (const runtimeSource of runtimeSources) {
    const sourcePath = normalizedPath(runtimeSource.path);
    if (sources.has(sourcePath)) violations.push("duplicate_source");
    sources.set(sourcePath, runtimeSource.source);
  }
  sources.set(workerPath, workerSource);
  const reachable = new Set();
  const queue = [workerPath];
  const edgeRecords = [];
  const localEdges = [];
  while (queue.length > 0) {
    const currentPath = queue.shift();
    if (reachable.has(currentPath)) continue;
    reachable.add(currentPath);
    const source = sources.get(currentPath);
    if (source === undefined) {
      violations.push("missing_source");
      continue;
    }
    const edges = runtimeEdgeEvidence(currentPath, source);
    if (!edges.syntaxValid) violations.push("syntax");
    if (edges.unsupportedEdges.length > 0) {
      violations.push("unsupported_edge");
    }
    for (const specifier of edges.specifiers) {
      const candidates = moduleCandidates(currentPath, specifier);
      if (candidates.length === 0) {
        edgeRecords.push(`${currentPath}|external:${specifier}`);
        continue;
      }
      const resolved = candidates.find((candidate) => sources.has(candidate));
      if (!resolved) {
        violations.push("missing_import");
        continue;
      }
      edgeRecords.push(`${currentPath}|${specifier}|${resolved}`);
      localEdges.push({ from: currentPath, specifier, to: resolved });
      if (!reachable.has(resolved)) queue.push(resolved);
    }
  }
  if ([...sources.keys()].some((sourcePath) => !reachable.has(sourcePath))) {
    violations.push("unreferenced_source");
  }
  return {
    edgeRecords: [...new Set(edgeRecords)].sort(),
    localEdges: [
      ...new Map(
        localEdges.map((edge) => [
          `${edge.from}\u0000${edge.specifier}\u0000${edge.to}`,
          edge
        ])
      ).values()
    ].sort((left, right) =>
      `${left.from}|${left.specifier}|${left.to}`.localeCompare(
        `${right.from}|${right.specifier}|${right.to}`
      )
    ),
    reachablePaths: [...reachable].sort(),
    violations: [...new Set(violations)].sort()
  };
}

function compilePatterns(rules, violations) {
  return rules.map((rule) => ({
    owner: rule.owner,
    patterns: rule.patterns.map((pattern) => {
      try {
        return new RegExp(pattern, "u");
      } catch {
        addViolation(violations, "manifest_invalid");
        return /$a/u;
      }
    })
  }));
}

function createOwnershipProgram(runtimeSources, workerSource, additionalSources = []) {
  const sources = new Map(
    [...runtimeSources, ...additionalSources].map((entry) => [
      normalizedPath(entry.path),
      entry.source
    ])
  );
  sources.set(workerPath, workerSource);
  const options = {
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    noLib: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ESNext
  };
  const defaultHost = ts.createCompilerHost(options, true);
  const resolveOne = (specifier, containingFile) => {
    const available = new Set(sources.keys());
    const resolved = moduleCandidates(normalizedPath(containingFile), specifier).find(
      (candidate) => available.has(candidate)
    );
    if (!resolved) return undefined;
    return {
      extension: typescriptExtension(resolved),
      isExternalLibraryImport: false,
      resolvedFileName: resolved
    };
  };
  const host = {
    ...defaultHost,
    fileExists: (fileName) => sources.has(normalizedPath(fileName)),
    getCurrentDirectory: () => "",
    getSourceFile: (fileName, languageVersion) => {
      const source = sources.get(normalizedPath(fileName));
      return source === undefined
        ? undefined
        : ts.createSourceFile(
            normalizedPath(fileName),
            source,
            languageVersion,
            true,
            fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
          );
    },
    readFile: (fileName) => sources.get(normalizedPath(fileName)),
    resolveModuleNames: (moduleNames, containingFile) =>
      moduleNames.map((specifier) => resolveOne(specifier, containingFile)),
    resolveModuleNameLiterals: (moduleLiterals, containingFile) =>
      moduleLiterals.map((literal) => ({
        resolvedModule: resolveOne(literal.text, containingFile)
      })),
    writeFile: () => undefined
  };
  const program = ts.createProgram({
    host,
    options,
    rootNames: [...sources.keys()]
  });
  return { checker: program.getTypeChecker(), program };
}

function directTestBindingExecutionValid(
  program,
  checker,
  testPath,
  runtimeSourcePath
) {
  const sourceFile = program.getSourceFile(testPath);
  if (!sourceFile) return false;
  const resolvedSymbol = (node) => {
    const symbol = checker.getSymbolAtLocation(node);
    return symbol && symbol.flags & ts.SymbolFlags.Alias
      ? checker.getAliasedSymbol(symbol)
      : symbol;
  };
  const ownedBindings = new Set();
  for (const statement of sourceFile.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      !moduleCandidates(testPath, statement.moduleSpecifier.text).includes(
        runtimeSourcePath
      ) ||
      statement.importClause?.isTypeOnly
    ) {
      continue;
    }
    const importClause = statement.importClause;
    if (importClause?.name) ownedBindings.add(importClause.name.text);
    const namedBindings = importClause?.namedBindings;
    if (namedBindings && ts.isNamespaceImport(namedBindings)) {
      ownedBindings.add(namedBindings.name.text);
    } else if (namedBindings && ts.isNamedImports(namedBindings)) {
      for (const element of namedBindings.elements) {
        if (!element.isTypeOnly) ownedBindings.add(element.name.text);
      }
    }
  }
  if (ownedBindings.size === 0) return false;

  let executedBinding = false;
  const inspectCallback = (callback) => {
    const pending = [callback];
    const visited = new Set();
    const visit = (node) => {
      if (executedBinding) return;
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression)
      ) {
        const localSymbol = resolvedSymbol(node.expression);
        for (const declaration of localSymbol?.declarations ?? []) {
          if (
            declaration.getSourceFile() === sourceFile &&
            !visited.has(declaration)
          ) {
            if (ts.isFunctionDeclaration(declaration) && declaration.body) {
              visited.add(declaration);
              pending.push(declaration.body);
            } else if (
              ts.isVariableDeclaration(declaration) &&
              declaration.initializer &&
              (ts.isArrowFunction(declaration.initializer) ||
                ts.isFunctionExpression(declaration.initializer))
            ) {
              visited.add(declaration);
              pending.push(declaration.initializer.body);
            }
          }
        }
      }
      if (ts.isIdentifier(node) && ownedBindings.has(node.text)) {
        const symbol = resolvedSymbol(node);
        const declarationFromOwnedModule = (symbol?.declarations ?? []).some(
          (declaration) =>
            normalizedPath(declaration.getSourceFile().fileName) ===
            runtimeSourcePath
        );
        if (!declarationFromOwnedModule) {
          ts.forEachChild(node, visit);
          return;
        }
        let ancestor = node.parent;
        while (ancestor && ancestor !== callback) {
          if (
            (ts.isCallExpression(ancestor) || ts.isNewExpression(ancestor)) &&
            ancestor.expression &&
            (ancestor.expression === node ||
              (ts.isPropertyAccessExpression(ancestor.expression) &&
                ancestor.expression.expression === node))
          ) {
            executedBinding = true;
            return;
          }
          if (
            ts.isCallExpression(ancestor) &&
            ts.isIdentifier(ancestor.expression) &&
            ancestor.expression.text === "expect" &&
            ancestor.arguments.some(
              (argument) =>
                argument === node ||
                (node.getStart(sourceFile) >= argument.getStart(sourceFile) &&
                  node.getEnd() <= argument.getEnd())
            )
          ) {
            executedBinding = true;
            return;
          }
          ancestor = ancestor.parent;
        }
      }
      ts.forEachChild(node, visit);
    };
    while (pending.length > 0 && !executedBinding) {
      const next = pending.shift();
      if (!next || visited.has(next)) continue;
      visited.add(next);
      visit(next);
    }
  };
  const visitTests = (node) => {
    const invocation = vitestTestInvocation(node);
    if (invocation && !invocation.unsupported && invocation.callback) {
      inspectCallback(invocation.callback);
    }
    ts.forEachChild(node, visitTests);
  };
  visitTests(sourceFile);
  return executedBinding;
}

function resolvedDeclarationClosure(startNodes, checker, program) {
  const pending = [...startNodes];
  const visitedNodes = new Set();
  const visitedSymbols = new Set();
  const records = new Set();
  const resolvedSymbol = (node) => {
    const symbol = checker.getSymbolAtLocation(node);
    return symbol && symbol.flags & ts.SymbolFlags.Alias
      ? checker.getAliasedSymbol(symbol)
      : symbol;
  };
  const enqueueDeclaration = (declaration) => {
    const sourcePath = normalizedPath(declaration.getSourceFile().fileName);
    if (!program.getSourceFile(sourcePath)) return;
    if (ts.isFunctionDeclaration(declaration) && declaration.body) {
      pending.push(declaration.body);
    } else if (ts.isVariableDeclaration(declaration) && declaration.initializer) {
      pending.push(declaration.initializer);
    } else if (ts.isBindingElement(declaration)) {
      let ancestor = declaration.parent;
      while (ancestor && !ts.isVariableDeclaration(ancestor)) {
        ancestor = ancestor.parent;
      }
      if (ancestor?.initializer) pending.push(ancestor.initializer);
    } else if (ts.isMethodDeclaration(declaration) && declaration.body) {
      pending.push(declaration.body);
    }
  };
  const visit = (node) => {
    if (ts.isIdentifier(node)) {
      const symbol = resolvedSymbol(node);
      if (symbol) {
        for (const declaration of symbol.declarations ?? []) {
          const sourcePath = normalizedPath(declaration.getSourceFile().fileName);
          if (program.getSourceFile(sourcePath)) {
            records.add(`${sourcePath}|${symbol.name}`);
          }
        }
        if (!visitedSymbols.has(symbol)) {
          visitedSymbols.add(symbol);
          for (const declaration of symbol.declarations ?? []) {
            enqueueDeclaration(declaration);
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  while (pending.length > 0) {
    const node = pending.shift();
    if (!node || visitedNodes.has(node)) continue;
    visitedNodes.add(node);
    visit(node);
  }
  return records;
}

function namedFunctionBody(sourceFile, functionName) {
  let body;
  const visit = (node) => {
    if (body) return;
    if (
      ts.isFunctionDeclaration(node) &&
      node.name?.text === functionName &&
      node.body
    ) {
      body = node.body;
      return;
    }
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === functionName &&
      node.initializer &&
      (ts.isArrowFunction(node.initializer) ||
        ts.isFunctionExpression(node.initializer))
    ) {
      body = node.initializer.body;
      return;
    }
    if (
      ts.isFunctionExpression(node) &&
      node.name?.text === functionName
    ) {
      body = node.body;
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return body;
}

function functionCallRecords(sourceFile, functionName) {
  if (!sourceFile) return [];
  const body = namedFunctionBody(sourceFile, functionName);
  if (!body) return [];
  const records = [];
  const visit = (node) => {
    if (ts.isCallExpression(node)) {
      records.push({
        awaited: ts.isAwaitExpression(node.parent),
        callee: node.expression.getText(sourceFile),
        position: node.getStart(sourceFile),
        text: node.getText(sourceFile)
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(body);
  return records.sort((left, right) => left.position - right.position);
}

function orderedCallRecordEvidence(records, matchers) {
  let previousPosition = -1;
  for (const matcher of matchers) {
    const record = records.find(
      (candidate) => candidate.position > previousPosition && matcher(candidate)
    );
    if (!record) return false;
    previousPosition = record.position;
  }
  return true;
}

function authorizationErrorThrowMatches(
  statement,
  expectedStatus,
  expectedCode
) {
  const statements = ts.isBlock(statement) ? [...statement.statements] : [statement];
  const thrown = statements[0];
  return Boolean(
    statements.length === 1 &&
      thrown &&
      ts.isThrowStatement(thrown) &&
      thrown.expression &&
      ts.isNewExpression(thrown.expression) &&
      ts.isIdentifier(thrown.expression.expression) &&
      thrown.expression.expression.text === "WorkerAuthorizationError" &&
      thrown.expression.arguments?.length === 2 &&
      ts.isNumericLiteral(thrown.expression.arguments[0]) &&
      Number(thrown.expression.arguments[0].text) === expectedStatus &&
      ts.isStringLiteral(thrown.expression.arguments[1]) &&
      thrown.expression.arguments[1].text === expectedCode
  );
}

function strictRateLimitCountAssertionValid(sourceFile, checker) {
  if (!sourceFile) return false;
  let declaration;
  const visit = (node) => {
    if (
      !declaration &&
      ts.isFunctionDeclaration(node) &&
      node.name?.text === "assertWorkerRateLimitCount"
    ) {
      declaration = node;
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  if (
    !declaration?.body ||
    declaration.parameters.length !== 2 ||
    !ts.isIdentifier(declaration.parameters[0].name) ||
    declaration.parameters[0].name.text !== "requestCountValue" ||
    !ts.isIdentifier(declaration.parameters[1].name) ||
    declaration.parameters[1].name.text !== "max" ||
    checker.typeToString(checker.getTypeAtLocation(declaration.parameters[0])) !==
      "unknown" ||
    checker.typeToString(checker.getTypeAtLocation(declaration.parameters[1])) !==
      "number" ||
    declaration.body.statements.length !== 2
  ) {
    return false;
  }
  const unavailableGuard = declaration.body.statements[0];
  const exceededGuard = declaration.body.statements[1];
  if (!ts.isIfStatement(unavailableGuard) || !ts.isIfStatement(exceededGuard)) {
    return false;
  }
  const unavailableTerms = [];
  const collectOrTerms = (expression) => {
    if (
      ts.isBinaryExpression(expression) &&
      expression.operatorToken.kind === ts.SyntaxKind.BarBarToken
    ) {
      collectOrTerms(expression.left);
      collectOrTerms(expression.right);
      return;
    }
    unavailableTerms.push(expression);
  };
  collectOrTerms(unavailableGuard.expression);
  const typeGuard = unavailableTerms[0];
  const integerGuard = unavailableTerms[1];
  const positiveGuard = unavailableTerms[2];
  const typeGuardValid = Boolean(
    typeGuard &&
      ts.isBinaryExpression(typeGuard) &&
      typeGuard.operatorToken.kind ===
        ts.SyntaxKind.ExclamationEqualsEqualsToken &&
      ts.isTypeOfExpression(typeGuard.left) &&
      ts.isIdentifier(typeGuard.left.expression) &&
      typeGuard.left.expression.text === "requestCountValue" &&
      ts.isStringLiteral(typeGuard.right) &&
      typeGuard.right.text === "number"
  );
  const integerGuardValid = Boolean(
    integerGuard &&
      ts.isPrefixUnaryExpression(integerGuard) &&
      integerGuard.operator === ts.SyntaxKind.ExclamationToken &&
      ts.isCallExpression(integerGuard.operand) &&
      integerGuard.operand.expression.getText(sourceFile) ===
        "Number.isSafeInteger" &&
      integerGuard.operand.arguments.length === 1 &&
      ts.isIdentifier(integerGuard.operand.arguments[0]) &&
      integerGuard.operand.arguments[0].text === "requestCountValue"
  );
  const positiveGuardValid = Boolean(
    positiveGuard &&
      ts.isBinaryExpression(positiveGuard) &&
      positiveGuard.operatorToken.kind === ts.SyntaxKind.LessThanToken &&
      ts.isIdentifier(positiveGuard.left) &&
      positiveGuard.left.text === "requestCountValue" &&
      ts.isNumericLiteral(positiveGuard.right) &&
      positiveGuard.right.text === "1"
  );
  const exceededGuardValid = Boolean(
    ts.isBinaryExpression(exceededGuard.expression) &&
      exceededGuard.expression.operatorToken.kind ===
        ts.SyntaxKind.GreaterThanToken &&
      ts.isIdentifier(exceededGuard.expression.left) &&
      exceededGuard.expression.left.text === "requestCountValue" &&
      ts.isIdentifier(exceededGuard.expression.right) &&
      exceededGuard.expression.right.text === "max"
  );
  return Boolean(
    unavailableTerms.length === 3 &&
      typeGuardValid &&
      integerGuardValid &&
      positiveGuardValid &&
      authorizationErrorThrowMatches(
        unavailableGuard.thenStatement,
        503,
        "worker_rate_limit_unavailable"
      ) &&
      exceededGuardValid &&
      authorizationErrorThrowMatches(
        exceededGuard.thenStatement,
        429,
        "worker_rate_limit_exceeded"
      )
  );
}

function importedPathForStatement(statement, availablePaths) {
  if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) {
    return undefined;
  }
  return moduleCandidates(workerPath, statement.moduleSpecifier.text).find((candidate) =>
    availablePaths.has(candidate)
  );
}

function hasRuntimeBindingImport(sourcePath, source, targetPath) {
  const sourceFile = ts.createSourceFile(
    sourcePath,
    source,
    ts.ScriptTarget.Latest,
    true,
    sourcePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );
  return sourceFile.statements.some((statement) => {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteralLike(statement.moduleSpecifier) ||
      !moduleCandidates(sourcePath, statement.moduleSpecifier.text).includes(targetPath)
    ) {
      return false;
    }
    const importClause = statement.importClause;
    if (!importClause || importClause.isTypeOnly) return false;
    if (importClause.name) return true;
    if (
      importClause.namedBindings &&
      ts.isNamespaceImport(importClause.namedBindings)
    ) {
      return true;
    }
    return Boolean(
      importClause.namedBindings &&
      ts.isNamedImports(importClause.namedBindings) &&
      importClause.namedBindings.elements.some((element) => !element.isTypeOnly)
    );
  });
}

const unresolvedEachValue = Symbol("unresolved-each-value");

function staticEachValue(node) {
  while (
    node &&
    (ts.isParenthesizedExpression(node) ||
      ts.isAsExpression(node) ||
      ts.isTypeAssertionExpression(node) ||
      ts.isSatisfiesExpression(node) ||
      ts.isNonNullExpression(node))
  ) {
    node = node.expression;
  }
  if (!node) return unresolvedEachValue;
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  if (
    ts.isPrefixUnaryExpression(node) &&
    node.operator === ts.SyntaxKind.MinusToken &&
    ts.isNumericLiteral(node.operand)
  ) {
    return -Number(node.operand.text);
  }
  if (ts.isArrayLiteralExpression(node) && !node.elements.some(ts.isSpreadElement)) {
    const values = node.elements.map(staticEachValue);
    return values.includes(unresolvedEachValue) ? unresolvedEachValue : values;
  }
  if (
    ts.isObjectLiteralExpression(node) &&
    !node.properties.some(
      (property) =>
        !ts.isPropertyAssignment(property) ||
        property.name === undefined ||
        ts.isComputedPropertyName(property.name)
    )
  ) {
    const record = {};
    for (const property of node.properties) {
      const name = ts.isIdentifier(property.name) || ts.isStringLiteralLike(property.name)
        ? property.name.text
        : undefined;
      const value = staticEachValue(property.initializer);
      if (!name || value === unresolvedEachValue) return unresolvedEachValue;
      record[name] = value;
    }
    return record;
  }
  return unresolvedEachValue;
}

function formatStaticEachTitle(template, row, rowIndex) {
  if (/\$[A-Za-z_]/u.test(template)) {
    if (!row || Array.isArray(row) || typeof row !== "object") return undefined;
    let missing = false;
    const formatted = template.replace(
      /\$([A-Za-z_][A-Za-z0-9_]*)/gu,
      (_token, property) => {
        if (!Object.hasOwn(row, property)) {
          missing = true;
          return `$${property}`;
        }
        const value = row[property];
        return typeof value === "string"
          ? `'${value.replaceAll("'", "\\'")}'`
          : JSON.stringify(value);
      }
    );
    return missing || /\$[A-Za-z_]/u.test(formatted) ? undefined : formatted;
  }
  const values = Array.isArray(row) ? row : [row];
  let valueIndex = 0;
  let unsupported = false;
  const formatted = template.replace(/%%|%[sdifj#$]/gu, (token) => {
    if (token === "%%") return "%";
    if (token === "%#") return String(rowIndex);
    if (token === "%$") return String(rowIndex + 1);
    if (valueIndex >= values.length) {
      unsupported = true;
      return token;
    }
    const value = values[valueIndex++];
    if (token === "%s") return String(value);
    if (token === "%j") return JSON.stringify(value);
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) {
      unsupported = true;
      return token;
    }
    if (token === "%f") return String(numeric);
    return String(Math.trunc(numeric));
  });
  if (unsupported || /%(?!%)[A-Za-z#$]/u.test(formatted)) return undefined;
  return formatted;
}

function vitestCallChain(expression) {
  if (ts.isIdentifier(expression) && ["it", "test"].includes(expression.text)) {
    return { modifiers: [], root: expression.text };
  }
  if (ts.isPropertyAccessExpression(expression)) {
    const parent = vitestCallChain(expression.expression);
    return parent
      ? { modifiers: [...parent.modifiers, expression.name.text], root: parent.root }
      : undefined;
  }
  return undefined;
}

function vitestTestInvocation(node) {
  if (!ts.isCallExpression(node)) return undefined;
  const directChain = vitestCallChain(node.expression);
  if (directChain) {
    if (directChain.modifiers.at(-1) === "each") return undefined;
    const recognized =
      directChain.modifiers.length === 0 ||
      JSON.stringify(directChain.modifiers) === JSON.stringify(["concurrent"]);
    const title = node.arguments[0];
    const callback = node.arguments[1];
    return recognized && title && ts.isStringLiteralLike(title) && callback
      ? { callback, titles: [title.text], unsupported: false }
      : { unsupported: true };
  }
  if (!ts.isCallExpression(node.expression)) return undefined;
  const eachFactory = node.expression;
  const eachChain = vitestCallChain(eachFactory.expression);
  if (!eachChain || eachChain.modifiers.at(-1) !== "each") return undefined;
  const precedingModifiers = eachChain.modifiers.slice(0, -1);
  const supportedModifiers =
    precedingModifiers.length === 0 ||
    JSON.stringify(precedingModifiers) === JSON.stringify(["concurrent"]);
  let table = eachFactory.arguments[0];
  while (
    table &&
    (ts.isParenthesizedExpression(table) ||
      ts.isAsExpression(table) ||
      ts.isTypeAssertionExpression(table) ||
      ts.isSatisfiesExpression(table) ||
      ts.isNonNullExpression(table))
  ) {
    table = table.expression;
  }
  const title = node.arguments[0];
  const callback = node.arguments[1];
  if (
    !supportedModifiers ||
    eachFactory.arguments.length !== 1 ||
    !table ||
    !ts.isArrayLiteralExpression(table) ||
    table.elements.length === 0 ||
    !title ||
    !ts.isStringLiteralLike(title) ||
    !callback
  ) {
    return { unsupported: true };
  }
  const rows = table.elements.map(staticEachValue);
  if (rows.includes(unresolvedEachValue)) return { unsupported: true };
  const titles = rows.map((row, index) =>
    formatStaticEachTitle(title.text, row, index)
  );
  if (
    titles.some((entry) => entry === undefined) ||
    new Set(titles).size !== titles.length
  ) {
    return { unsupported: true };
  }
  return { callback, titles, unsupported: false };
}

function testCases(source, sourcePath = workerTestPath) {
  const cacheKey = `${sourcePath}|${createHash("sha256").update(source).digest("hex")}`;
  const cached = testCaseCache.get(cacheKey);
  if (cached) return cached;
  const sourceFile = ts.createSourceFile(
    sourcePath,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const cases = [];
  let unsupportedDeclarations = 0;
  const visit = (node) => {
    const invocation = vitestTestInvocation(node);
    if (invocation?.unsupported) {
      unsupportedDeclarations += 1;
    } else if (invocation) {
        const requestTargets = new Set();
        const callback = invocation.callback;
        const constantStringInitializers = new Map();
        const duplicateConstantNames = new Set();
        const collectConstantStrings = (child) => {
          if (
            ts.isVariableDeclaration(child) &&
            ts.isIdentifier(child.name) &&
            child.initializer &&
            ts.isVariableDeclarationList(child.parent) &&
            (child.parent.flags & ts.NodeFlags.Const) !== 0
          ) {
            if (constantStringInitializers.has(child.name.text)) {
              duplicateConstantNames.add(child.name.text);
            } else {
              constantStringInitializers.set(child.name.text, child.initializer);
            }
          }
          ts.forEachChild(child, collectConstantStrings);
        };
        if (callback) collectConstantStrings(callback);
        const staticRequestString = (child, resolving = new Set()) => {
          while (
            child &&
            (ts.isParenthesizedExpression(child) ||
              ts.isAsExpression(child) ||
              ts.isTypeAssertionExpression(child) ||
              ts.isSatisfiesExpression(child) ||
              ts.isNonNullExpression(child))
          ) {
            child = child.expression;
          }
          if (!child) return undefined;
          if (ts.isStringLiteralLike(child)) return child.text;
          if (ts.isIdentifier(child)) {
            if (
              duplicateConstantNames.has(child.text) ||
              resolving.has(child.text)
            ) {
              return undefined;
            }
            const initializer = constantStringInitializers.get(child.text);
            if (!initializer) return undefined;
            return staticRequestString(
              initializer,
              new Set([...resolving, child.text])
            );
          }
          if (ts.isTemplateExpression(child)) {
            let value = child.head.text;
            for (const span of child.templateSpans) {
              const expression = staticRequestString(span.expression, resolving);
              if (expression === undefined) {
                if (!value.includes("?")) return undefined;
                value += "static-query-value" + span.literal.text;
              } else {
                value += expression + span.literal.text;
              }
            }
            return value;
          }
          if (
            ts.isBinaryExpression(child) &&
            child.operatorToken.kind === ts.SyntaxKind.PlusToken
          ) {
            const left = staticRequestString(child.left, resolving);
            const right = staticRequestString(child.right, resolving);
            return left === undefined || right === undefined
              ? undefined
              : left + right;
          }
          return undefined;
        };
        const requestMethod = (requestInit) => {
          if (!requestInit) return "GET";
          while (
            ts.isParenthesizedExpression(requestInit) ||
            ts.isAsExpression(requestInit) ||
            ts.isTypeAssertionExpression(requestInit) ||
            ts.isSatisfiesExpression(requestInit) ||
            ts.isNonNullExpression(requestInit)
          ) {
            requestInit = requestInit.expression;
          }
          if (
            !ts.isObjectLiteralExpression(requestInit) ||
            requestInit.properties.some(ts.isSpreadAssignment)
          ) {
            return undefined;
          }
          const methodProperties = objectProperties(requestInit, "method");
          if (methodProperties.length === 0) return "GET";
          if (
            methodProperties.length !== 1 ||
            !ts.isStringLiteralLike(methodProperties[0].initializer)
          ) {
            return undefined;
          }
          return methodProperties[0].initializer.text.toUpperCase();
        };
        const addRequestTarget = (child, requestInit) => {
          while (
            child &&
            (ts.isParenthesizedExpression(child) ||
              ts.isAsExpression(child) ||
              ts.isTypeAssertionExpression(child) ||
              ts.isSatisfiesExpression(child) ||
              ts.isNonNullExpression(child))
          ) {
            child = child.expression;
          }
          if (
            child &&
            ts.isNewExpression(child) &&
            ts.isIdentifier(child.expression) &&
            child.expression.text === "Request"
          ) {
            requestInit = child.arguments?.[1];
            child = child.arguments?.[0];
          }
          const requestUrl = staticRequestString(child);
          if (
            requestUrl &&
            (requestUrl.startsWith("https://") || requestUrl.startsWith("http://"))
          ) {
            try {
              const method = requestMethod(requestInit);
              if (method) {
                requestTargets.add(`${method}|${new URL(requestUrl).pathname}`);
              }
            } catch {
              // A malformed request URL cannot provide route ownership evidence.
            }
          }
        };
        const inspectCallback = (child) => {
          if (
            ts.isCallExpression(child) &&
            ((ts.isIdentifier(child.expression) &&
              ["fetch", "request"].includes(child.expression.text)) ||
              (ts.isPropertyAccessExpression(child.expression) &&
                ["fetch", "request"].includes(child.expression.name.text)) ||
              (ts.isElementAccessExpression(child.expression) &&
                ["fetch", "request"].includes(
                  staticStringValue(child.expression.argumentExpression)
                )))
          ) {
            addRequestTarget(child.arguments[0], child.arguments[1]);
          }
          ts.forEachChild(child, inspectCallback);
        };
        if (callback) inspectCallback(callback);
        const targets = [...requestTargets]
          .sort()
          .map((target) => {
            const separator = target.indexOf("|");
            return {
              method: target.slice(0, separator),
              path: target.slice(separator + 1)
            };
          });
        for (const title of invocation.titles) {
          cases.push({
            localIndex: cases.length,
            requestPaths: [...new Set(targets.map((target) => target.path))].sort(),
            requestTargets: targets,
            sourcePath,
            title
          });
        }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  const result = { cases, unsupportedDeclarations };
  testCaseCache.set(cacheKey, result);
  return result;
}

function testTitles(source, sourcePath = workerTestPath) {
  return testCases(source, sourcePath).cases.map((testCase) => testCase.title);
}

function fixtureAssertionEvidence(testSources) {
  const files = testSources
    .map((testSource) => ({
      path: normalizedPath(testSource.path),
      titleSha256: testCases(
        testSource.source,
        normalizedPath(testSource.path)
      ).cases.map((testCase) => sha256(testCase.title)).sort()
    }))
    .sort((left, right) => left.path.localeCompare(right.path));
  const records = files
    .flatMap((file) =>
      file.titleSha256.map((titleSha256) => `${file.path}|${titleSha256}`)
    )
    .sort();
  return {
    digest: sha256(JSON.stringify(records)),
    files,
    schema: "digentra-cloudflare-api-worker-passed-assertions-v1",
    total: records.length
  };
}

function routePathMatches(pattern, requestPath) {
  const patternSegments = pattern.split("/");
  const requestSegments = requestPath.split("/");
  return (
    patternSegments.length === requestSegments.length &&
    patternSegments.every(
      (segment, index) => segment.startsWith(":") || segment === requestSegments[index]
    )
  );
}

function openApiOperations(openApi) {
  const operations = [];
  for (const [routePath, route] of Object.entries(openApi.paths ?? {})) {
    for (const [method, operation] of Object.entries(route ?? {})) {
      if (!["delete", "get", "head", "options", "patch", "post", "put"].includes(method)) {
        continue;
      }
      operations.push({
        method: method.toUpperCase(),
        operationId: operation.operationId,
        path: routePath
      });
    }
  }
  return operations.sort((left, right) =>
    `${left.method} ${left.path}`.localeCompare(`${right.method} ${right.path}`)
  );
}

function registrarSignatureValid(registrar) {
  return Boolean(
    registrar &&
      ts.isFunctionDeclaration(registrar) &&
      registrar.name &&
      /^register.*Routes$/u.test(registrar.name.text) &&
      registrar.modifiers?.some(
        (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword
      ) &&
      !registrar.modifiers?.some(
        (modifier) => modifier.kind === ts.SyntaxKind.AsyncKeyword
      ) &&
      !registrar.asteriskToken &&
      registrar.body &&
      registrar.parameters.length === 2 &&
      registrar.parameters.every(
        (parameter) =>
          ts.isIdentifier(parameter.name) &&
          !parameter.dotDotDotToken &&
          !parameter.questionToken &&
          !parameter.initializer
      ) &&
      registrar.parameters[0].name.text === "app" &&
      registrar.parameters[1].name.text === "input"
  );
}

function registrarOptionsArgumentValid(argument) {
  if (!argument || !ts.isObjectLiteralExpression(argument)) return false;
  const names = new Set();
  for (const property of argument.properties) {
    if (!property.name || !ts.isIdentifier(property.name)) return false;
    if (names.has(property.name.text)) return false;
    names.add(property.name.text);
    if (ts.isShorthandPropertyAssignment(property)) {
      if (property.objectAssignmentInitializer) return false;
      continue;
    }
    if (ts.isPropertyAssignment(property)) {
      if (!ts.isIdentifier(property.initializer)) return false;
      continue;
    }
    if (ts.isMethodDeclaration(property)) {
      if (
        !property.body ||
        property.asteriskToken ||
        property.questionToken ||
        property.modifiers?.length
      ) {
        return false;
      }
      continue;
    }
    return false;
  }
  return names.size > 0;
}

function routeInventory(runtimeSources) {
  const controlFlowRecords = [];
  const declarations = [];
  const effectiveRoutes = [];
  const registrars = [];
  let invalidAppUses = 0;
  let invalidControlFlows = 0;
  const routeMethods = ["delete", "get", "patch", "post", "put"];
  const directRouteCall = (statement, expectedPathBinding) => {
    if (
      !ts.isExpressionStatement(statement) ||
      !ts.isCallExpression(statement.expression) ||
      !ts.isPropertyAccessExpression(statement.expression.expression) ||
      statement.expression.questionDotToken ||
      statement.expression.expression.questionDotToken ||
      !ts.isIdentifier(statement.expression.expression.expression) ||
      statement.expression.expression.expression.text !== "app" ||
      !routeMethods.includes(statement.expression.expression.name.text) ||
      statement.expression.arguments.length < 2 ||
      statement.expression.arguments
        .slice(1)
        .some(
          (argument) =>
            !ts.isIdentifier(argument) &&
            !ts.isArrowFunction(argument) &&
            !ts.isFunctionExpression(argument)
        )
    ) {
      return undefined;
    }
    const routeArgument = statement.expression.arguments[0];
    if (expectedPathBinding) {
      return ts.isIdentifier(routeArgument) && routeArgument.text === expectedPathBinding
        ? statement.expression
        : undefined;
    }
    return ts.isStringLiteralLike(routeArgument) ? statement.expression : undefined;
  };
  const handlerDeclaration = (statement) => {
    if (ts.isFunctionDeclaration(statement)) {
      return Boolean(statement.name && statement.body && !statement.asteriskToken);
    }
    if (
      !ts.isVariableStatement(statement) ||
      (statement.declarationList.flags & ts.NodeFlags.Const) === 0 ||
      statement.declarationList.declarations.length === 0
    ) {
      return false;
    }
    return statement.declarationList.declarations.every(
      (declaration) =>
        ts.isIdentifier(declaration.name) &&
        Boolean(
          declaration.initializer &&
          (ts.isArrowFunction(declaration.initializer) ||
            ts.isFunctionExpression(declaration.initializer))
        )
    );
  };
  const staticRouteLoop = (statement) => {
    if (
      !ts.isForOfStatement(statement) ||
      statement.awaitModifier ||
      !ts.isVariableDeclarationList(statement.initializer) ||
      (statement.initializer.flags & ts.NodeFlags.Const) === 0 ||
      statement.initializer.declarations.length !== 1 ||
      !ts.isIdentifier(statement.initializer.declarations[0].name) ||
      !ts.isArrayLiteralExpression(statement.expression) ||
      statement.expression.elements.length === 0 ||
      !statement.expression.elements.every(ts.isStringLiteralLike) ||
      new Set(statement.expression.elements.map((element) => element.text)).size !==
        statement.expression.elements.length ||
      !ts.isBlock(statement.statement) ||
      statement.statement.statements.length !== 1
    ) {
      return undefined;
    }
    const binding = statement.initializer.declarations[0].name.text;
    return directRouteCall(statement.statement.statements[0], binding)
      ? { binding, call: statement.statement.statements[0].expression }
      : undefined;
  };
  const containsAbruptCompletion = (node) => {
    let abrupt = false;
    const visit = (child) => {
      if (ts.isFunctionLike(child)) return;
      if (ts.isReturnStatement(child) || ts.isThrowStatement(child)) {
        abrupt = true;
        return;
      }
      ts.forEachChild(child, visit);
    };
    visit(node);
    return abrupt;
  };
  const routeInputCalls = (routeCall, registrar) => {
    if (!registrar?.body) return [];
    const localFunctions = new Map();
    for (const statement of registrar.body.statements) {
      if (ts.isFunctionDeclaration(statement) && statement.name && statement.body) {
        localFunctions.set(statement.name.text, statement.body);
      } else if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          if (
            ts.isIdentifier(declaration.name) &&
            declaration.initializer &&
            (ts.isArrowFunction(declaration.initializer) ||
              ts.isFunctionExpression(declaration.initializer))
          ) {
            localFunctions.set(declaration.name.text, declaration.initializer.body);
          }
        }
      }
    }
    const calls = new Set();
    const pending = [...routeCall.arguments.slice(1)];
    const visited = new Set();
    const visit = (node) => {
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        ts.isIdentifier(node.expression.expression) &&
        node.expression.expression.text === "input"
      ) {
        calls.add(node.expression.name.text);
      }
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
        const local = localFunctions.get(node.expression.text);
        if (local && !visited.has(local)) pending.push(local);
      }
      ts.forEachChild(node, visit);
    };
    while (pending.length > 0) {
      const node = pending.shift();
      if (!node || visited.has(node)) continue;
      visited.add(node);
      if (ts.isIdentifier(node)) {
        const local = localFunctions.get(node.text);
        if (local && !visited.has(local)) pending.push(local);
      } else {
        visit(node);
      }
    }
    return [...calls].sort();
  };
  for (const runtimeSource of runtimeSources) {
    const sourcePath = normalizedPath(runtimeSource.path);
    const sourceFile = ts.createSourceFile(
      sourcePath,
      runtimeSource.source,
      ts.ScriptTarget.Latest,
      true,
      sourcePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
    );
    const visit = (node) => {
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        ts.isIdentifier(node.expression.expression) &&
        node.expression.expression.text === "app" &&
        ["delete", "get", "patch", "post", "put"].includes(
          node.expression.name.text
        )
      ) {
        const method = node.expression.name.text.toUpperCase();
        const line = lineNumber(sourceFile, node.getStart(sourceFile));
        const routeArgument = node.arguments[0];
        const handlerDigest = sha256(
          node.arguments
            .slice(1)
            .map((argument) => argument.getText(sourceFile))
            .join("|")
        );
        let ancestor = node.parent;
        let registrar;
        while (ancestor) {
          if (
            ts.isFunctionDeclaration(ancestor) &&
            ancestor.name &&
            /^register.*Routes$/u.test(ancestor.name.text)
          ) {
            registrar = ancestor;
            break;
          }
          ancestor = ancestor.parent;
        }
        const expressionStatement = ts.isExpressionStatement(node.parent)
          ? node.parent
          : undefined;
        let registrationStatement = expressionStatement;
        let staticForOf;
        if (
          registrar?.body &&
          expressionStatement &&
          expressionStatement.parent !== registrar.body &&
          ts.isBlock(expressionStatement.parent) &&
          ts.isForOfStatement(expressionStatement.parent.parent) &&
          expressionStatement.parent.parent.statement === expressionStatement.parent &&
          expressionStatement.parent.parent.parent === registrar.body
        ) {
          const candidate = expressionStatement.parent.parent;
          const initializer = candidate.initializer;
          const loopBinding = ts.isVariableDeclarationList(initializer)
            ? initializer.declarations[0]?.name
            : initializer;
          if (
            routeArgument &&
            ts.isIdentifier(routeArgument) &&
            loopBinding &&
            ts.isIdentifier(loopBinding) &&
            loopBinding.text === routeArgument.text &&
            ts.isArrayLiteralExpression(candidate.expression) &&
            candidate.expression.elements.every(ts.isStringLiteralLike)
          ) {
            staticForOf = candidate;
            registrationStatement = candidate;
          }
        }
        const direct =
          Boolean(registrar?.body) &&
          Boolean(expressionStatement) &&
          (expressionStatement?.parent === registrar?.body || Boolean(staticForOf));
        const registrationIndex =
          registrar?.body && registrationStatement
            ? registrar.body.statements.indexOf(registrationStatement)
            : -1;
        const hasEarlierAbruptCompletion =
          registrar?.body && registrationIndex >= 0
            ? registrar.body.statements
                .slice(0, registrationIndex)
                .some(containsAbruptCompletion)
            : true;
        const guarded =
          !registrarSignatureValid(registrar) ||
          !direct ||
          hasEarlierAbruptCompletion;
        const registrarName = registrar?.name?.text;
        const inputCalls = routeInputCalls(node, registrar);
        declarations.push({
          guarded,
          handlerDigest,
          inputCalls,
          line,
          method,
          registrarName,
          sourcePath
        });
        if (routeArgument && ts.isStringLiteralLike(routeArgument)) {
          effectiveRoutes.push({
            guarded,
            handlerDigest,
            inputCalls,
            line,
            method,
            path: routeArgument.text,
            registrarName,
            sourcePath
          });
        } else if (routeArgument && ts.isIdentifier(routeArgument)) {
          if (staticForOf) {
            for (const element of staticForOf.expression.elements) {
              if (ts.isStringLiteralLike(element)) {
                effectiveRoutes.push({
                  guarded,
                  handlerDigest,
                  inputCalls,
                  line,
                  method,
                  path: element.text,
                  registrarName,
                  sourcePath
                });
              }
            }
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    for (const statement of sourceFile.statements) {
      if (
        !ts.isFunctionDeclaration(statement) ||
        !statement.name ||
        !/^register.*Routes$/u.test(statement.name.text) ||
        !statement.modifiers?.some(
          (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword
        ) ||
        !statement.body
      ) {
        continue;
      }
      if (!registrarSignatureValid(statement)) {
        invalidControlFlows += 1;
        continue;
      }
      const appParameter = statement.parameters[0].name;
      for (const [statementIndex, bodyStatement] of statement.body.statements.entries()) {
        const directCall = directRouteCall(bodyStatement);
        const routeLoop = staticRouteLoop(bodyStatement);
        if (directCall) {
          const handlerDigest = sha256(
            directCall.arguments
              .slice(1)
              .map((argument) => argument.getText(sourceFile))
              .join("|")
          );
          controlFlowRecords.push(
            `${sourcePath}|${statement.name.text}|${statementIndex}|route|${directCall.expression.name.text}|${directCall.arguments[0].text}|${handlerDigest}`
          );
        } else if (routeLoop) {
          const handlerDigest = sha256(
            routeLoop.call.arguments
              .slice(1)
              .map((argument) => argument.getText(sourceFile))
              .join("|")
          );
          controlFlowRecords.push(
            `${sourcePath}|${statement.name.text}|${statementIndex}|route-loop|${routeLoop.call.expression.name.text}|${bodyStatement.expression.elements.map((element) => element.text).join(",")}|${handlerDigest}`
          );
        } else if (handlerDeclaration(bodyStatement)) {
          controlFlowRecords.push(
            `${sourcePath}|${statement.name.text}|${statementIndex}|handler|${ts.SyntaxKind[bodyStatement.kind]}|${sha256(bodyStatement.getText(sourceFile))}`
          );
        } else {
          invalidControlFlows += 1;
        }
      }
      const inspectAppUse = (node) => {
        if (
          ts.isIdentifier(node) &&
          node.text === "app" &&
          node !== appParameter &&
          !ts.isPartOfTypeNode(node)
        ) {
          const propertyAccess = node.parent;
          const call = propertyAccess?.parent;
          const allowed =
            ts.isPropertyAccessExpression(propertyAccess) &&
            propertyAccess.expression === node &&
            ts.isCallExpression(call) &&
            call.expression === propertyAccess &&
            routeMethods.includes(propertyAccess.name.text);
          if (!allowed) invalidAppUses += 1;
        }
        ts.forEachChild(node, inspectAppUse);
      };
      inspectAppUse(statement.body);
      const routeCount = effectiveRoutes.filter(
        (route) =>
          route.sourcePath === sourcePath &&
          route.registrarName === statement.name.text
      ).length;
      registrars.push({
        declarationDigest: sha256(statement.getText(sourceFile)),
        name: statement.name.text,
        routeCount,
        sourcePath
      });
    }
  }
  return {
    controlFlowRecords,
    declarations,
    effectiveRoutes,
    invalidAppUses,
    invalidControlFlows,
    registrars
  };
}

function openApiRouteKey(method, routePath) {
  return `${method.toUpperCase()} ${routePath.replace(
    /:([A-Za-z0-9_]+)/gu,
    "{$1}"
  )}`;
}

function hasDependencyCycle(domains) {
  const dependencies = new Map(
    domains.map((domain) => [domain.id, domain.targetDependencies ?? []])
  );
  const visiting = new Set();
  const visited = new Set();
  const visit = (id) => {
    if (visiting.has(id)) return true;
    if (visited.has(id)) return false;
    visiting.add(id);
    for (const dependency of dependencies.get(id) ?? []) {
      if (visit(dependency)) return true;
    }
    visiting.delete(id);
    visited.add(id);
    return false;
  };
  return [...dependencies.keys()].some(visit);
}

function ownerCounter(domains) {
  return Object.fromEntries(
    domains.map((domain) => [
      domain.id,
      {
        controls: domain.controls,
        crossRuntimeBehaviorTests: 0,
        currentDependencyDebtEdges: 0,
        currentDependencyDebtImports: 0,
        currentDependencyEdges: 0,
        currentDependencyImports: 0,
        currentEffectiveRoutes: 0,
        directModuleTests: 0,
        integrationTests: 0,
        openApiOperations: 0,
        registrarCalls: 0,
        registrarLines: 0,
        routeDeclarations: 0,
        effectiveRoutes: 0,
        forwardDependencyImports: 0,
        forwardDependencyPortEdges: 0,
        runtimeSources: 0,
        sideEffectOperations: 0,
        sqlDeclarations: 0,
        targetDependencies: domain.targetDependencies,
        targetRoot: domain.targetRoot,
        targetSplitBindings: 0,
        topLevelLines: 0,
        topLevelStatements: 0,
        verifierChecks: 0,
        workerOnlyRoutes: 0
      }
    ])
  );
}

export function analyzeCloudflareApiWorkerDomainOwnership(input) {
  const violations = [];
  const manifest = input.manifest;
  const domains = Array.isArray(manifest.domains) ? manifest.domains : [];
  const domainIds = new Set(domains.map((domain) => domain.id));
  const perDomain = ownerCounter(domains);
  let unowned = 0;
  let overlapping = 0;

  const crossRuntimeBehaviorTestOwnerEntries = Array.isArray(
    manifest.crossRuntimeBehaviorTestOwners
  )
    ? manifest.crossRuntimeBehaviorTestOwners
    : [];
  const crossRuntimeBehaviorTestSources = Array.isArray(
    input.crossRuntimeBehaviorTestSources
  )
    ? input.crossRuntimeBehaviorTestSources
    : [];
  const crossRuntimeBehaviorTestOwners = new Map(
    crossRuntimeBehaviorTestOwnerEntries.map((entry) => [
      normalizedPath(entry?.sourcePath),
      entry?.owner
    ])
  );
  const crossRuntimeBehaviorSourceByPath = new Map(
    crossRuntimeBehaviorTestSources.map((entry) => [
      normalizedPath(entry?.path),
      entry?.source
    ])
  );
  const declaredCrossRuntimeBehaviorPaths = crossRuntimeBehaviorTestOwnerEntries
    .map((entry) => normalizedPath(entry?.sourcePath))
    .sort();
  const loadedCrossRuntimeBehaviorPaths = crossRuntimeBehaviorTestSources
    .map((entry) => normalizedPath(entry?.path))
    .sort();
  if (
    !Array.isArray(manifest.crossRuntimeBehaviorTestOwners) ||
    !Array.isArray(input.crossRuntimeBehaviorTestSources) ||
    crossRuntimeBehaviorTestOwners.size !==
      crossRuntimeBehaviorTestOwnerEntries.length ||
    crossRuntimeBehaviorSourceByPath.size !==
      crossRuntimeBehaviorTestSources.length ||
    crossRuntimeBehaviorTestOwnerEntries.some(
      (entry) =>
        canonicalCrossRuntimeBehaviorTestPath(entry?.sourcePath) !==
          entry?.sourcePath ||
        !domainIds.has(entry?.owner)
    ) ||
    crossRuntimeBehaviorTestSources.some(
      (entry) =>
        canonicalCrossRuntimeBehaviorTestPath(entry?.path) !== entry?.path ||
        typeof entry?.source !== "string"
    ) ||
    JSON.stringify(declaredCrossRuntimeBehaviorPaths) !==
      JSON.stringify(loadedCrossRuntimeBehaviorPaths)
  ) {
    addViolation(violations, "cross_runtime_behavior_test_ownership_drift");
  }

  const canonicalTargetRoots = domains.map((domain) =>
    canonicalDomainTargetRoot(domain)
  );
  const validTargetRoots = canonicalTargetRoots.filter(Boolean);
  const targetRootsDisjoint =
    validTargetRoots.length === canonicalTargetRoots.length &&
    new Set(validTargetRoots).size === validTargetRoots.length &&
    validTargetRoots.every((root, index) =>
      validTargetRoots.every(
        (otherRoot, otherIndex) =>
          index === otherIndex ||
          (!root.startsWith(otherRoot + "/") &&
            !otherRoot.startsWith(root + "/"))
      )
    );
  const domainPolicyRecords = domains.map((domain) => {
    const controls = Array.isArray(domain.controls)
      ? [...domain.controls].sort()
      : ["<invalid-controls>"];
    const targetRoot =
      canonicalDomainTargetRoot(domain) ?? "<invalid-target-root>";
    return [domain.id, domain.kind, targetRoot, controls.join(",")].join("|");
  });
  const currentDomainPolicyDigest = digest(domainPolicyRecords);

  if (manifest.schemaVersion !== 1 || domainIds.size !== domains.length) {
    addViolation(violations, "manifest_invalid");
  }
  if (currentDomainPolicyDigest !== approvedDomainPolicyDigest) {
    addViolation(violations, "domain_policy_drift");
  }
  if (!targetRootsDisjoint) {
    addViolation(violations, "manifest_invalid");
    addViolation(violations, "target_root_policy_drift");
  }
  for (const domain of domains) {
    if (
      !canonicalDomainTargetRoot(domain) ||
      !Array.isArray(domain.targetDependencies) ||
      domain.targetDependencies.some((dependency) => !domainIds.has(dependency))
    ) {
      addViolation(violations, "manifest_invalid");
    }
    const mandatory = domain.kind === "domain"
      ? requiredDomainControls
      : ["failClosed", "privacy"];
    if (mandatory.some((control) => !domain.controls?.includes(control))) {
      addViolation(violations, "domain_enterprise_control_gap");
    }
  }
  if (hasDependencyCycle(domains)) addViolation(violations, "target_dependency_cycle");
  const targetDependencyRecords = domains.flatMap((domain) =>
    domain.targetDependencies.map((dependency) => `${domain.id}|${dependency}`)
  );
  if (digest(targetDependencyRecords) !== approvedTargetDependencyDigest) {
    addViolation(violations, "target_dependency_policy_drift");
  }

  const packageScripts = input.packageJson?.scripts ?? {};
  const controlGateNames = new Set(
    (manifest.enterpriseControlGates ?? []).map((entry) => entry.control)
  );
  if (
    requiredControlGateNames.some((control) => !controlGateNames.has(control)) ||
    (manifest.enterpriseControlGates ?? []).some((entry) =>
      !entry.scripts?.length || entry.scripts.some((script) => !packageScripts[script])
    )
  ) {
    addViolation(violations, "domain_enterprise_control_gap");
  }
  const ownershipScriptName = "verify:cloudflare-api-worker-domain-ownership";
  const ownershipAnalyzeScriptName =
    "verify:cloudflare-api-worker-domain-ownership:analyze";
  const wiring = manifest.enterpriseGateWiring ?? {};
  const readinessGate = productionReadinessGateEvidence(
    input.productionReadinessSource,
    ownershipAnalyzeScriptName
  );
  const workflowGate = workflowGateEvidence(
    input.workflowSource,
    ownershipAnalyzeScriptName,
    wiring.workflowJobs ?? []
  );
  const configuredWorkflowJobs = [...(wiring.workflowJobs ?? [])].sort();
  const readinessScriptClosure = mandatoryPackageScriptClosure(
    readinessGate.scripts ?? [],
    packageScripts
  );
  const declaredEnterpriseControlScripts = [
    ...new Set(
      (manifest.enterpriseControlGates ?? []).flatMap((entry) => entry.scripts ?? [])
    )
  ];
  if (
    wiring.packageScript !== approvedOwnershipPackageScript ||
    packageScripts[ownershipScriptName] !== approvedOwnershipPackageScript ||
    packageScripts[ownershipAnalyzeScriptName] !==
      approvedOwnershipAnalyzePackageScript ||
    JSON.stringify(configuredWorkflowJobs) !==
      JSON.stringify(approvedWorkflowOwnershipJobs) ||
    declaredEnterpriseControlScripts.some(
      (script) => !readinessScriptClosure.reached.has(script)
    ) ||
    !readinessGate.valid ||
    !workflowGate.valid
  ) {
    addViolation(violations, "enterprise_gate_wiring_drift");
  }
  const gateWiringRecords = [
    `${ownershipScriptName}|${packageScripts[ownershipScriptName] ?? "missing"}`,
    `${ownershipAnalyzeScriptName}|${packageScripts[ownershipAnalyzeScriptName] ?? "missing"}`,
    ...readinessScriptClosure.records.map(
      (record) => `production-readiness-script-closure|${record}`
    ),
    ...readinessGate.records.map((record) => `production-readiness|${record}`),
    ...workflowGate.records.map((record) => `workflow|${record}`)
  ];
  const workerVerifierInputRecords = input.workerVerifierInputRecords ?? [];
  if (!workerVerifierStabilityGuardValid(input.workerVerifierSource ?? "")) {
    addViolation(violations, "worker_verifier_stability_guard_drift");
  }
  if (
    !workerRequestTracePolicyValid(
      input.workerVerifierSource ?? "",
      input.requestTraceTestSetupSource ?? "",
      input.requestTraceGlobalSetupSource ?? "",
      input.vitestConfigSource ?? ""
    )
  ) {
    addViolation(violations, "worker_request_trace_policy_drift");
  }
  const workerVerifierInputPaths = workerVerifierInputRecords.map((record) =>
    normalizedPath(record.path)
  );
  const recomputedWorkerVerifierPrerequisiteDigest = digest(
    workerVerifierInputRecords.map(
      (record) => `${normalizedPath(record.path)}|${record.sha256}`
    )
  );
  if (
    workerVerifierInputRecords.length === 0 ||
    new Set(workerVerifierInputPaths).size !== workerVerifierInputPaths.length ||
    workerVerifierInputRecords.some(
      (record) =>
        typeof record.path !== "string" ||
        !/^[a-f0-9]{64}$/u.test(record.sha256)
    ) ||
    recomputedWorkerVerifierPrerequisiteDigest !==
      input.currentWorkerVerifierPrerequisiteDigest ||
    input.workerVerifierReportPrerequisiteDigest !==
      input.currentWorkerVerifierPrerequisiteDigest ||
    input.workerVerifierStability?.stable !== true ||
    input.workerVerifierStability?.beforeDigest !==
      input.currentWorkerVerifierPrerequisiteDigest ||
    input.workerVerifierStability?.afterDigest !==
      input.currentWorkerVerifierPrerequisiteDigest
  ) {
    addViolation(violations, "worker_verifier_report_stale");
  }

  const runtimePatterns = compilePatterns(manifest.runtimeModuleRules ?? [], violations);
  const runtimeOwners = new Map([[workerPath, "P00-edge-composition"]]);
  const runtimeOwnershipRecords = [`${workerPath}|P00-edge-composition`];
  for (const runtimeSource of input.runtimeSources) {
    const sourcePath = normalizedPath(runtimeSource.path);
    if (sourcePath === workerPath) continue;
    const matches = runtimePatterns.filter((rule) =>
      rule.patterns.some((pattern) => pattern.test(sourcePath))
    );
    if (matches.length === 0) {
      unowned += 1;
      addViolation(violations, "runtime_source_unowned");
      continue;
    }
    if (matches.length !== 1 || !domainIds.has(matches[0].owner)) {
      overlapping += 1;
      addViolation(violations, "runtime_source_owner_overlap");
      continue;
    }
    runtimeOwners.set(sourcePath, matches[0].owner);
    runtimeOwnershipRecords.push(`${sourcePath}|${matches[0].owner}`);
    perDomain[matches[0].owner].runtimeSources += 1;
  }
  perDomain["P00-edge-composition"].runtimeSources += 1;

  const runtimeSourcePaths = new Set(input.runtimeSources.map((entry) => entry.path));
  const discoveredRuntimeSourceRecords = input.discoveredRuntimeSourceRecords ?? [];
  const discoveredRuntimePaths = discoveredRuntimeSourceRecords.map((record) =>
    normalizedPath(record.path)
  );
  const discoveredRuntimeRealPaths = discoveredRuntimeSourceRecords.map((record) =>
    normalizedPath(record.realPath)
  );
  const reachableWorkerRuntimePaths = [...runtimeSourcePaths]
    .filter((sourcePath) => sourcePath.startsWith("cloudflare/api-worker/"))
    .sort();
  if (
    discoveredRuntimeSourceRecords.length === 0 ||
    discoveredRuntimeSourceRecords.some((record) => record.kind !== "file") ||
    new Set(discoveredRuntimePaths).size !== discoveredRuntimePaths.length ||
    new Set(discoveredRuntimeRealPaths).size !== discoveredRuntimeRealPaths.length ||
    JSON.stringify([...discoveredRuntimePaths].sort()) !==
      JSON.stringify(reachableWorkerRuntimePaths)
  ) {
    addViolation(violations, "runtime_graph_drift");
  }
  const runtimeGraph = runtimeGraphEvidence(input.runtimeSources, input.workerSource);
  if (runtimeGraph.violations.includes("syntax")) {
    addViolation(violations, "runtime_graph_syntax_drift");
  }
  if (runtimeGraph.violations.includes("unsupported_edge")) {
    addViolation(violations, "runtime_graph_unsupported_edge");
  }
  if (
    runtimeGraph.violations.some((violation) =>
      [
        "duplicate_source",
        "missing_import",
        "missing_source",
        "unreferenced_source"
      ].includes(violation)
    )
  ) {
    addViolation(violations, "runtime_graph_drift");
  }
  const currentDependencyEdgeMap = new Map();
  for (const edge of runtimeGraph.localEdges) {
    const from = runtimeOwners.get(edge.from);
    const to = runtimeOwners.get(edge.to);
    if (!from || !to || from === to) continue;
    const key = `${from}|${to}`;
    const current = currentDependencyEdgeMap.get(key) ?? {
      count: 0,
      from,
      to
    };
    current.count += 1;
    currentDependencyEdgeMap.set(key, current);
  }
  const currentDependencyEdges = [...currentDependencyEdgeMap.values()]
    .map((edge) => ({
      ...edge,
      allowed: domains
        .find((domain) => domain.id === edge.from)
        ?.targetDependencies.includes(edge.to) === true
    }))
    .sort((left, right) =>
      `${left.from}|${left.to}`.localeCompare(`${right.from}|${right.to}`)
    );
  const currentDependencyDebtEdges = currentDependencyEdges
    .filter((edge) => !edge.allowed)
    .map(({ count, from, to }) => ({ count, from, to }));
  const currentDependencyDebtImports = currentDependencyDebtEdges.reduce(
    (total, edge) => total + edge.count,
    0
  );
  if (
    currentDependencyDebtEdges.length > currentDependencyDebtMaxEdges ||
    currentDependencyDebtImports > currentDependencyDebtMaxImports
  ) {
    addViolation(violations, "current_dependency_debt_regression");
  }
  const declaredDependencyDebtEdges = Array.isArray(
    manifest.currentDependencyDebtEdges
  )
    ? manifest.currentDependencyDebtEdges
    : [];
  const declaredDebtRecords = declaredDependencyDebtEdges
    .map((edge) => `${edge.from}|${edge.to}|${edge.count}`)
    .sort();
  const actualDebtRecords = currentDependencyDebtEdges
    .map((edge) => `${edge.from}|${edge.to}|${edge.count}`)
    .sort();
  if (
    !Array.isArray(manifest.currentDependencyDebtEdges) ||
    declaredDependencyDebtEdges.some(
      (edge) =>
        !domainIds.has(edge.from) ||
        !domainIds.has(edge.to) ||
        edge.from === edge.to ||
        !Number.isInteger(edge.count) ||
        edge.count <= 0 ||
        domains
          .find((domain) => domain.id === edge.from)
          ?.targetDependencies.includes(edge.to) === true
    ) ||
    new Set(declaredDebtRecords).size !== declaredDebtRecords.length ||
    declaredDebtRecords.length !== actualDebtRecords.length ||
    declaredDebtRecords.some(
      (record, index) => record !== actualDebtRecords[index]
    )
  ) {
    addViolation(violations, "current_dependency_debt_drift");
  }
  for (const edge of currentDependencyEdges) {
    perDomain[edge.from].currentDependencyEdges += 1;
    perDomain[edge.from].currentDependencyImports += edge.count;
    if (!edge.allowed) {
      perDomain[edge.from].currentDependencyDebtEdges += 1;
      perDomain[edge.from].currentDependencyDebtImports += edge.count;
    }
  }
  const runtimeTestsByPath = new Map(
    input.runtimeTestSources.map((entry) => [normalizedPath(entry.path), entry])
  );
  const assertionExecution = executedAssertionEvidence(input);
  const crossRuntimeBehaviorTestInventory = [];
  const crossRuntimeBehaviorTestRecords = [];
  for (const sourcePath of loadedCrossRuntimeBehaviorPaths) {
    const source = crossRuntimeBehaviorSourceByPath.get(sourcePath);
    const owner = crossRuntimeBehaviorTestOwners.get(sourcePath);
    const caseEvidence =
      typeof source === "string"
        ? testCases(source, sourcePath)
        : { cases: [], unsupportedDeclarations: 1 };
    const staticTitleDigests = caseEvidence.cases
      .map((testCase) => sha256(testCase.title))
      .sort();
    const executedTitleCounts = assertionExecution.countsByFile.get(sourcePath);
    const executedTitleDigests = executedTitleCounts
      ? [...executedTitleCounts.entries()]
          .flatMap(([titleDigest, count]) => Array(count).fill(titleDigest))
          .sort()
      : [];
    if (
      caseEvidence.unsupportedDeclarations > 0 ||
      staticTitleDigests.length === 0 ||
      JSON.stringify(staticTitleDigests) !== JSON.stringify(executedTitleDigests)
    ) {
      addViolation(violations, "integration_test_execution_drift");
      addViolation(
        violations,
        "cross_runtime_behavior_test_assertion_drift"
      );
    }
    if (!owner || !domainIds.has(owner) || typeof source !== "string") {
      addViolation(violations, "cross_runtime_behavior_test_ownership_drift");
      continue;
    }
    perDomain[owner].crossRuntimeBehaviorTests += 1;
    const sourceSha256 = sha256(source);
    const titleDigest = digest(staticTitleDigests);
    crossRuntimeBehaviorTestRecords.push(
      `${sourcePath}|${owner}|${sourceSha256}|${titleDigest}`
    );
    crossRuntimeBehaviorTestInventory.push({
      executedTestCases: executedTitleDigests.length,
      owner,
      path: sourcePath,
      sourceSha256,
      testCases: staticTitleDigests.length,
      titleDigest,
      unsupportedDeclarations: caseEvidence.unsupportedDeclarations
    });
  }
  const directTestProgram = createOwnershipProgram(
    input.runtimeSources,
    input.workerSource,
    input.runtimeTestSources
  );
  for (const runtimeSourcePath of runtimeSourcePaths) {
    const directTest = directTestPathForRuntime(runtimeSourcePath);
    if (!runtimeSourcePath.startsWith("cloudflare/api-worker/") || !directTest) {
      continue;
    }
    const testSource = runtimeTestsByPath.get(directTest);
    if (!testSource) {
      addViolation(violations, "direct_runtime_module_test_missing");
      continue;
    }
    const testEdges = runtimeEdgeEvidence(directTest, testSource.source);
    const staticTitleDigests = testTitles(testSource.source, directTest)
      .map(sha256)
      .sort();
    const executedTitleCounts = assertionExecution.countsByFile.get(directTest);
    const executedTitleDigests = executedTitleCounts
      ? [...executedTitleCounts.entries()]
          .flatMap(([titleDigest, count]) => Array(count).fill(titleDigest))
          .sort()
      : [];
    const importsOwnedModule = testEdges.specifiers.some((specifier) =>
      moduleCandidates(directTest, specifier).includes(runtimeSourcePath)
    );
    if (
      !testEdges.syntaxValid ||
      !importsOwnedModule ||
      !hasRuntimeBindingImport(directTest, testSource.source, runtimeSourcePath) ||
      staticTitleDigests.length === 0 ||
      JSON.stringify(staticTitleDigests) !==
        JSON.stringify(executedTitleDigests) ||
      !directTestBindingExecutionValid(
        directTestProgram.program,
        directTestProgram.checker,
        directTest,
        runtimeSourcePath
      )
    ) {
      addViolation(violations, "direct_runtime_module_test_invalid");
    } else if (runtimeOwners.has(runtimeSourcePath)) {
      perDomain[runtimeOwners.get(runtimeSourcePath)].directModuleTests += 1;
    }
  }
  for (const testPath of runtimeTestsByPath.keys()) {
    const expectedRuntimeSource = runtimePathForDirectTest(testPath);
    if (!expectedRuntimeSource || !runtimeSourcePaths.has(expectedRuntimeSource)) {
      addViolation(violations, "direct_runtime_module_test_orphan");
    }
  }

  const workerAst = ts.createSourceFile(
    workerPath,
    input.workerSource,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const statements = [...workerAst.statements];
  const statementKeys = statements.map(statementKey);
  const keyIndexes = new Map();
  for (const [index, key] of statementKeys.entries()) {
    if (!key) continue;
    if (keyIndexes.has(key)) addViolation(violations, "manifest_invalid");
    keyIndexes.set(key, index);
  }
  const topLevelOwners = new Map();
  for (const range of manifest.topLevelRanges ?? []) {
    const first = keyIndexes.get(range.first);
    const last = keyIndexes.get(range.last);
    if (first === undefined || last === undefined || first > last || !domainIds.has(range.owner)) {
      addViolation(violations, "top_level_range_anchor_missing");
      continue;
    }
    for (let index = first; index <= last; index += 1) {
      if (topLevelOwners.has(index)) {
        overlapping += 1;
        addViolation(violations, "top_level_statement_owner_overlap");
      } else {
        topLevelOwners.set(index, range.owner);
      }
    }
  }
  const availableRuntimePaths = new Set(runtimeOwners.keys());
  for (const [index, statement] of statements.entries()) {
    if (!ts.isImportDeclaration(statement)) continue;
    const specifier = ts.isStringLiteral(statement.moduleSpecifier)
      ? statement.moduleSpecifier.text
      : undefined;
    const localPath = importedPathForStatement(statement, availableRuntimePaths);
    const owner = localPath
      ? runtimeOwners.get(localPath)
      : manifest.externalImportOwners?.[specifier];
    if (!owner || !domainIds.has(owner)) {
      unowned += 1;
      addViolation(violations, "top_level_statement_unowned");
    } else {
      topLevelOwners.set(index, owner);
    }
  }

  const topLevelOwnershipRecords = [];
  const topLevelInventory = [];
  for (const [index, statement] of statements.entries()) {
    const owner = topLevelOwners.get(index);
    if (!owner) {
      unowned += 1;
      addViolation(violations, "top_level_statement_unowned");
      continue;
    }
    const key = ts.isImportDeclaration(statement)
      ? `import:${index}:${statement.moduleSpecifier.getText(workerAst).replaceAll(/["']/gu, "")}`
      : statementKeys[index];
    topLevelOwnershipRecords.push(`${index}|${key}|${owner}`);
    const firstLine = lineNumber(workerAst, statement.getStart(workerAst));
    const lastLine = lineNumber(workerAst, statement.getEnd());
    topLevelInventory.push({
      firstLine,
      index,
      key,
      lastLine,
      owner
    });
    perDomain[owner].topLevelStatements += 1;
    perDomain[owner].topLevelLines += lastLine - firstLine + 1;
  }

  const topLevelTargetSplitRecords = [];
  const topLevelTargetSplitInventory = [];
  for (const split of manifest.topLevelTargetSplits ?? []) {
    const index = keyIndexes.get(split.key);
    const statement = index === undefined ? undefined : statements[index];
    const currentOwner = index === undefined ? undefined : topLevelOwners.get(index);
    if (
      index === undefined ||
      !statement ||
      !ts.isVariableStatement(statement) ||
      !currentOwner
    ) {
      addViolation(violations, "top_level_target_split_drift");
      continue;
    }
    const statementMembers = statement.declarationList.declarations
      .flatMap((declaration) => bindingNames(declaration.name))
      .sort();
    const mappedMembers = Object.keys(split.memberOwners ?? {}).sort();
    if (
      JSON.stringify(statementMembers) !== JSON.stringify(mappedMembers) ||
      mappedMembers.some((member) => !domainIds.has(split.memberOwners[member])) ||
      new Set(Object.values(split.memberOwners)).size < 2
    ) {
      addViolation(violations, "top_level_target_split_drift");
      continue;
    }
    for (const member of mappedMembers) {
      const owner = split.memberOwners[member];
      topLevelTargetSplitRecords.push(
        `${split.key}|${member}|${currentOwner}|${owner}`
      );
      topLevelTargetSplitInventory.push({
        currentOwner,
        key: split.key,
        member,
        owner
      });
      perDomain[owner].targetSplitBindings += 1;
    }
  }

  const routeInventoryEvidence = routeInventory(input.runtimeSources);
  const routeRegistrationKeys = routeInventoryEvidence.effectiveRoutes.map(
    (route) =>
      `${route.method} ${route.path.replace(/:[A-Za-z0-9_]+/gu, ":parameter")}`
  );
  const duplicateRouteRegistrations = routeRegistrationKeys.filter(
    (routeKey, index) => routeRegistrationKeys.indexOf(routeKey) !== index
  );
  if (duplicateRouteRegistrations.length > 0) {
    overlapping += new Set(duplicateRouteRegistrations).size;
    addViolation(violations, "effective_route_registration_duplicate");
  }
  const { checker, program } = createOwnershipProgram(
    input.runtimeSources,
    input.workerSource
  );
  const typedWorker = program.getSourceFile(workerPath);
  const compositionControlFlowRecords = [];
  const registrarRecords = [];
  const registrarInventory = [];
  const registrarOptionBindings = new Map();
  let compositionFactoryValid = false;
  if (!typedWorker) {
    addViolation(violations, "registrar_ownership_mismatch");
  } else {
    const createApp = typedWorker.statements.find(
      (statement) =>
        ts.isFunctionDeclaration(statement) &&
        statement.name?.text === "createApiWorkerApp"
    );
    if (!createApp?.body) {
      addViolation(violations, "registrar_ownership_mismatch");
    } else {
      const factoryStatements = [...createApp.body.statements];
      const firstStatement = factoryStatements[0];
      const finalReturn = factoryStatements.at(-1);
      const appDeclaration =
        firstStatement &&
        ts.isVariableStatement(firstStatement) &&
        firstStatement.declarationList.declarations.length === 1
          ? firstStatement.declarationList.declarations[0]
          : undefined;
      const appSymbol = appDeclaration && ts.isIdentifier(appDeclaration.name)
        ? checker.getSymbolAtLocation(appDeclaration.name)
        : undefined;
      const directReturns = factoryStatements.filter(ts.isReturnStatement);
      const returnSymbol =
        finalReturn &&
        ts.isReturnStatement(finalReturn) &&
        finalReturn.expression &&
        ts.isIdentifier(finalReturn.expression)
          ? checker.getSymbolAtLocation(finalReturn.expression)
          : undefined;
      const appInitializer = appDeclaration?.initializer;
      const dependencyParameter = createApp.parameters[0];
      const dependencyParameterValid = Boolean(
        createApp.parameters.length === 1 &&
        dependencyParameter &&
        ts.isIdentifier(dependencyParameter.name) &&
        dependencyParameter.name.text === "dependencies" &&
        !dependencyParameter.dotDotDotToken &&
        !dependencyParameter.questionToken &&
        dependencyParameter.initializer &&
        ts.isIdentifier(dependencyParameter.initializer) &&
        dependencyParameter.initializer.text === "defaultApiWorkerDependencies"
      );
      let factoryGrammarValid = Boolean(
        dependencyParameterValid &&
        !createApp.asteriskToken &&
        !createApp.modifiers?.some(
          (modifier) => modifier.kind === ts.SyntaxKind.AsyncKeyword
        ) &&
        firstStatement &&
        ts.isVariableStatement(firstStatement) &&
        (firstStatement.declarationList.flags & ts.NodeFlags.Const) !== 0 &&
        appDeclaration &&
        ts.isIdentifier(appDeclaration.name) &&
        appDeclaration.name.text === "app" &&
        appInitializer &&
        ts.isNewExpression(appInitializer) &&
        ts.isIdentifier(appInitializer.expression) &&
        appInitializer.expression.text === "Hono" &&
        appInitializer.arguments?.length === 0 &&
        appSymbol &&
        directReturns.length === 1 &&
        returnSymbol &&
        returnSymbol === appSymbol
      );
      if (dependencyParameterValid) {
        compositionControlFlowRecords.push(
          "parameter|dependencies:defaultApiWorkerDependencies"
        );
      }
      if (factoryGrammarValid) compositionControlFlowRecords.push("0|app:new-Hono");
      for (const [statementIndex, statement] of factoryStatements
        .slice(1, -1)
        .entries()) {
        const factoryIndex = statementIndex + 1;
        if (!ts.isExpressionStatement(statement) || !ts.isCallExpression(statement.expression)) {
          factoryGrammarValid = false;
          continue;
        }
        const call = statement.expression;
        if (
          call.questionDotToken ||
          (ts.isPropertyAccessExpression(call.expression) &&
            call.expression.questionDotToken)
        ) {
          factoryGrammarValid = false;
          continue;
        }
        if (
          ts.isPropertyAccessExpression(call.expression) &&
          ts.isIdentifier(call.expression.expression) &&
          checker.getSymbolAtLocation(call.expression.expression) === appSymbol &&
          ["notFound", "onError", "use"].includes(call.expression.name.text)
        ) {
          let nestedAppReference = false;
          const inspectArgument = (node) => {
            if (
              ts.isIdentifier(node) &&
              checker.getSymbolAtLocation(node) === appSymbol
            ) {
              nestedAppReference = true;
              return;
            }
            ts.forEachChild(node, inspectArgument);
          };
          for (const argument of call.arguments) inspectArgument(argument);
          if (nestedAppReference) {
            factoryGrammarValid = false;
            addViolation(violations, "route_control_flow_mismatch");
            continue;
          }
          compositionControlFlowRecords.push(
            `${factoryIndex}|app:${call.expression.name.text}|${sha256(call.arguments.map((argument) => argument.getText(typedWorker)).join("|"))}`
          );
          continue;
        }
        if (
          ts.isIdentifier(call.expression) &&
          /^register.*Routes$/u.test(call.expression.text)
        ) {
          if (
            call.arguments.length !== 2 ||
            !registrarOptionsArgumentValid(call.arguments[1])
          ) {
            factoryGrammarValid = false;
            addViolation(
              violations,
              "registrar_argument_evaluation_mismatch"
            );
            continue;
          }
          compositionControlFlowRecords.push(
            `${factoryIndex}|registrar:${call.expression.text}|${sha256(
              call.arguments
                .map((argument) => argument.getText(typedWorker))
                .join("|")
            )}`
          );
          continue;
        }
        factoryGrammarValid = false;
      }
      if (finalReturn) {
        compositionControlFlowRecords.push(
          `${factoryStatements.length - 1}|return:app`
        );
      }
      if (
        !factoryGrammarValid ||
        !finalReturn ||
        !ts.isReturnStatement(finalReturn) ||
        !finalReturn.expression ||
        !ts.isIdentifier(finalReturn.expression) ||
        finalReturn.expression.text !== "app"
      ) {
        addViolation(violations, "registrar_control_flow_mismatch");
        addViolation(violations, "registrar_ownership_mismatch");
      }
      compositionFactoryValid = Boolean(
        factoryGrammarValid &&
          finalReturn &&
          ts.isReturnStatement(finalReturn) &&
          finalReturn.expression &&
          ts.isIdentifier(finalReturn.expression) &&
          finalReturn.expression.text === "app"
      );
      for (const [factoryIndex, statement] of factoryStatements.entries()) {
        if (
          !ts.isExpressionStatement(statement) ||
          !ts.isCallExpression(statement.expression) ||
          !ts.isIdentifier(statement.expression.expression) ||
          !/^register.*Routes$/u.test(statement.expression.expression.text)
        ) {
          continue;
        }
        const registrar = statement.expression.expression;
        if (
          statement.expression.arguments.length !== 2 ||
          !registrarOptionsArgumentValid(statement.expression.arguments[1])
        ) {
          addViolation(violations, "registrar_argument_evaluation_mismatch");
          addViolation(violations, "registrar_control_flow_mismatch");
          addViolation(violations, "registrar_ownership_mismatch");
          continue;
        }
        const optionsArgument = statement.expression.arguments[1];
        const optionBindings = new Map();
        for (const property of optionsArgument.properties) {
          if (!property.name || !ts.isIdentifier(property.name)) continue;
          if (ts.isShorthandPropertyAssignment(property)) {
            optionBindings.set(property.name.text, [property.name]);
          } else if (ts.isPropertyAssignment(property)) {
            optionBindings.set(property.name.text, [property.initializer]);
          } else if (ts.isMethodDeclaration(property) && property.body) {
            optionBindings.set(property.name.text, [property.body]);
          }
        }
        if (registrarOptionBindings.has(registrar.text)) {
          addViolation(violations, "registrar_ownership_mismatch");
          continue;
        }
        registrarOptionBindings.set(registrar.text, optionBindings);
        const appArgument = statement.expression.arguments[0];
        const appArgumentSymbol =
          appArgument && ts.isIdentifier(appArgument)
            ? checker.getSymbolAtLocation(appArgument)
            : undefined;
        if (!appSymbol || !appArgumentSymbol || appArgumentSymbol !== appSymbol) {
          addViolation(violations, "registrar_app_identity_mismatch");
          addViolation(violations, "registrar_ownership_mismatch");
          continue;
        }
        const symbol = checker.getSymbolAtLocation(registrar);
        const target = symbol && symbol.flags & ts.SymbolFlags.Alias
          ? checker.getAliasedSymbol(symbol)
          : symbol;
        const registrarDeclarations = (target?.declarations ?? []).filter(
          ts.isFunctionDeclaration
        );
        const registrarDeclaration =
          registrarDeclarations.length === 1 ? registrarDeclarations[0] : undefined;
        const declarationPath = registrarDeclaration
          ? normalizedPath(registrarDeclaration.getSourceFile().fileName)
          : undefined;
        const owner = declarationPath ? runtimeOwners.get(declarationPath) : undefined;
        const registrarDefinition = routeInventoryEvidence.registrars.find(
          (definition) =>
            definition.sourcePath === declarationPath &&
            definition.name === registrar.text
        );
        if (
          !owner ||
          owner === "P00-edge-composition" ||
          !registrarDeclaration ||
          !registrarSignatureValid(registrarDeclaration) ||
          registrarDeclaration.name?.text !== registrar.text ||
          !registrarDefinition ||
          registrarDefinition.routeCount < 1 ||
          registrarDefinition.declarationDigest !==
            sha256(registrarDeclaration.getText(registrarDeclaration.getSourceFile()))
        ) {
          addViolation(violations, "registrar_ownership_mismatch");
          continue;
        }
        const firstLine = lineNumber(typedWorker, statement.getStart(typedWorker));
        const lastLine = lineNumber(typedWorker, statement.getEnd());
        registrarRecords.push(
          `${factoryIndex}|${registrar.text}|${declarationPath}|${owner}|${registrarDefinition.declarationDigest}|${registrarDefinition.routeCount}`
        );
        registrarInventory.push({
          factoryIndex,
          firstLine,
          lastLine,
          name: registrar.text,
          owner,
          routeCount: registrarDefinition.routeCount,
          sourcePath: declarationPath
        });
        perDomain[owner].registrarCalls += 1;
        perDomain[owner].registrarLines += lastLine - firstLine + 1;
      }
    }
  }

  const packageIntegrationSources = input.packageIntegrationTestSources ?? [];
  const integrationTestSources = [
    { path: workerTestPath, source: input.workerTestSource },
    ...packageIntegrationSources
  ];
  const integrationSourcePaths = integrationTestSources.map((entry) =>
    normalizedPath(entry.path)
  );
  if (
    new Set(integrationSourcePaths).size !== integrationSourcePaths.length ||
    packageIntegrationSources.some((entry) => {
      const sourcePath = normalizedPath(entry.path);
      return (
        !sourcePath.startsWith("cloudflare/api-worker/") ||
        !sourcePath.split("/").includes("tests") ||
        !directTestSuffixes.some((suffix) => sourcePath.endsWith(suffix))
      );
    })
  ) {
    addViolation(violations, "integration_test_execution_drift");
    addViolation(violations, "integration_test_source_inventory_drift");
  }
  const integrationCaseEvidence = integrationTestSources.map((entry) => ({
    evidence: testCases(entry.source, normalizedPath(entry.path)),
    path: normalizedPath(entry.path)
  }));
  if (
    integrationCaseEvidence.some(
      (entry) => entry.evidence.unsupportedDeclarations > 0
    )
  ) {
    addViolation(violations, "integration_test_execution_drift");
    addViolation(violations, "integration_test_declaration_drift");
  }
  const integrationCases = integrationCaseEvidence.flatMap(
    (entry) => entry.evidence.cases
  );
  const integrationTitles = integrationCases.map((testCase) => testCase.title);
  const integrationRecords = [];
  const integrationTestInventory = [];
  let routeDerivedIntegrationTests = 0;
  let fallbackIntegrationTests = 0;
  const fallbackOwnerEntries = manifest.integrationTestFallbackOwners ?? [];
  const fallbackOwners = new Map(
    fallbackOwnerEntries.map((entry) => [
      `${normalizedPath(entry.sourcePath)}|${entry.title}`,
      entry.owner
    ])
  );
  const matchedFallbackOwners = new Set();
  if (
    fallbackOwners.size !== fallbackOwnerEntries.length ||
    fallbackOwnerEntries.some(
      (entry) =>
        typeof entry.sourcePath !== "string" ||
        !integrationSourcePaths.includes(normalizedPath(entry.sourcePath)) ||
        typeof entry.title !== "string" ||
        !domainIds.has(entry.owner)
    )
  ) {
    addViolation(violations, "manifest_invalid");
  }
  const behaviorChecks = input.verifierChecks.filter(
    (check) => check.name === "cloudflare-api-worker-behavior-tests"
  );
  const behaviorTestPaths =
    behaviorChecks.length === 1 &&
    Array.isArray(behaviorChecks[0].details?.testCommandPaths)
      ? behaviorChecks[0].details.testCommandPaths.map(normalizedPath).sort()
      : [];
  const expectedBehaviorTestPaths = [
    workerTestPath,
    ...input.runtimeTestSources.map((entry) => normalizedPath(entry.path)),
    ...packageIntegrationSources.map((entry) => normalizedPath(entry.path)),
    ...loadedCrossRuntimeBehaviorPaths
  ].sort();
  if (
    new Set(behaviorTestPaths).size !== behaviorTestPaths.length ||
    JSON.stringify(behaviorTestPaths) !== JSON.stringify(expectedBehaviorTestPaths) ||
    !assertionExecution.valid ||
    JSON.stringify(assertionExecution.filePaths) !==
      JSON.stringify(expectedBehaviorTestPaths)
  ) {
    addViolation(violations, "integration_test_execution_drift");
    addViolation(violations, "behavior_test_execution_manifest_drift");
  }

  const verifierRecords = [];
  const verifierInventory = [];
  const verifierOwnerEntries = manifest.verifierCheckOwners ?? [];
  const verifierOwners = new Map(
    verifierOwnerEntries.map((entry) => [entry.name, entry.owner])
  );
  const aggregateVerifierEntries = manifest.aggregateVerifierChecks ?? [];
  const aggregateVerifierChecks = new Set(aggregateVerifierEntries);
  const noDetailVerifierEntries =
    manifest.verifierChecksWithoutRuntimeDetails ?? [];
  const noDetailVerifierChecks = new Set(noDetailVerifierEntries);
  if (
    verifierOwners.size !== verifierOwnerEntries.length ||
    verifierOwnerEntries.some((entry) => !domainIds.has(entry.owner)) ||
    aggregateVerifierChecks.size !== aggregateVerifierEntries.length ||
    aggregateVerifierEntries.some(
      (name) => verifierOwners.get(name) !== "P00-edge-composition"
    ) ||
    noDetailVerifierChecks.size !== noDetailVerifierEntries.length ||
    noDetailVerifierEntries.some(
      (name) => !verifierOwners.has(name) || aggregateVerifierChecks.has(name)
    )
  ) {
    addViolation(violations, "manifest_invalid");
  }
  const seenVerifierChecks = new Set();
  const verifierSummary = input.workerVerifierSummary ?? {};
  const failedVerifierChecks = input.verifierChecks.filter(
    (check) => check.status !== "passed"
  );
  if (
    failedVerifierChecks.length !== 0 ||
    verifierSummary.ok !== true ||
    verifierSummary.failed !== failedVerifierChecks.length ||
    verifierSummary.passed !== input.verifierChecks.length - failedVerifierChecks.length ||
    verifierSummary.total !== input.verifierChecks.length
  ) {
    addViolation(violations, "worker_verifier_report_inconsistent");
  }
  for (const check of input.verifierChecks) {
    const name = check.name;
    const owner = verifierOwners.get(name);
    if (seenVerifierChecks.has(name)) {
      addViolation(violations, "verifier_ownership_drift");
      continue;
    }
    seenVerifierChecks.add(name);
    if (!owner || !domainIds.has(owner)) {
      unowned += 1;
      addViolation(violations, "verifier_ownership_drift");
      continue;
    }
    const referencedRuntimeOwners = nestedStringValues(check.details)
      .map((value) => normalizedPath(value))
      .filter((sourcePath) => sourcePath !== workerTestPath)
      .map((sourcePath) => sourcePath.replace(/\.test\.ts$/u, ".ts"))
      .map((sourcePath) => runtimeOwners.get(sourcePath))
      .filter(Boolean);
    const compositionReferenced = referencedRuntimeOwners.includes(
      "P00-edge-composition"
    );
    const referencedOwners = new Set(
      referencedRuntimeOwners.filter(
        (referencedOwner) => referencedOwner !== "P00-edge-composition"
      )
    );
    const aggregate = aggregateVerifierChecks.has(name);
    const noRuntimeDetails = noDetailVerifierChecks.has(name);
    if (
      (noRuntimeDetails && referencedRuntimeOwners.length !== 0) ||
      (aggregate &&
        (owner !== "P00-edge-composition" || referencedOwners.size < 2)) ||
      (!aggregate &&
        !noRuntimeDetails &&
        (referencedOwners.size !== 1 || !referencedOwners.has(owner)))
    ) {
      addViolation(violations, "verifier_ownership_drift");
    }
    const sortedReferencedOwners = [...referencedOwners].sort();
    verifierRecords.push(
      `${name}|${owner}|${aggregate ? "aggregate" : "single"}|${noRuntimeDetails ? "no-details" : "details"}`
    );
    verifierInventory.push({
      aggregate,
      compositionReferenced,
      name,
      noRuntimeDetails,
      owner,
      referencedOwners: sortedReferencedOwners
    });
    perDomain[owner].verifierChecks += 1;
  }
  if (
    seenVerifierChecks.size !== verifierOwners.size ||
    [...verifierOwners.keys()].some((name) => !seenVerifierChecks.has(name))
  ) {
    addViolation(violations, "verifier_ownership_drift");
  }

  const operations = openApiOperations(input.openApi);
  const operationsByRoute = new Map(
    operations.map((operation) => [
      openApiRouteKey(operation.method, operation.path),
      operation
    ])
  );
  if (
    routeInventoryEvidence.invalidAppUses > 0 ||
    routeInventoryEvidence.invalidControlFlows > 0
  ) {
    addViolation(violations, "route_control_flow_mismatch");
  }
  for (const declaration of routeInventoryEvidence.declarations) {
    const owner = runtimeOwners.get(declaration.sourcePath);
    if (declaration.guarded) {
      addViolation(violations, "route_control_flow_mismatch");
    }
    if (!owner) {
      unowned += 1;
      addViolation(violations, "route_ownership_mismatch");
    } else {
      perDomain[owner].routeDeclarations += 1;
    }
  }
  const allowedWorkerOnlyRoutes = new Map(
    (manifest.workerOnlyRoutes ?? []).map((route) => [
      `${route.method.toUpperCase()} ${route.path}`,
      route.owner
    ])
  );
  const matchedOpenApiRoutes = new Set();
  const matchedWorkerOnlyRoutes = new Set();
  const matchedRouteTargetOverrides = new Set();
  const routeTargetOverrides = new Map();
  for (const route of manifest.routeTargetOverrides ?? []) {
    const routeKey = `${route.method.toUpperCase()} ${route.path}`;
    if (routeTargetOverrides.has(routeKey) || !domainIds.has(route.owner)) {
      addViolation(violations, "manifest_invalid");
    }
    routeTargetOverrides.set(routeKey, route.owner);
  }
  const operationOwners = new Map();
  const openApiRecords = [];
  const effectiveRouteRecords = [];
  const effectiveRouteInventory = [];
  const openApiInventory = [];
  for (const route of routeInventoryEvidence.effectiveRoutes) {
    const currentOwner = runtimeOwners.get(route.sourcePath);
    const workerRouteKey = `${route.method} ${route.path}`;
    const owner = routeTargetOverrides.get(workerRouteKey) ?? currentOwner;
    if (routeTargetOverrides.has(workerRouteKey)) {
      matchedRouteTargetOverrides.add(workerRouteKey);
    }
    const canonicalRouteKey = openApiRouteKey(route.method, route.path);
    const operation = operationsByRoute.get(canonicalRouteKey);
    if (!currentOwner || !owner || !domainIds.has(owner)) {
      unowned += 1;
      addViolation(violations, "route_ownership_mismatch");
      continue;
    }
    perDomain[currentOwner].currentEffectiveRoutes += 1;
    perDomain[owner].effectiveRoutes += 1;
    effectiveRouteRecords.push(
      `${route.method}|${route.path}|${route.registrarName}|${route.sourcePath}|${route.handlerDigest}|${currentOwner}|${owner}`
    );
    const routeInventoryEntry = {
      currentOwner,
      handlerDigest: route.handlerDigest,
      inputCalls: route.inputCalls,
      method: route.method,
      owner,
      path: route.path,
      registrar: route.registrarName,
      sourcePath: route.sourcePath,
      workerOnly: false
    };
    if (operation) {
      matchedOpenApiRoutes.add(canonicalRouteKey);
      if (!operation.operationId) {
        addViolation(violations, "openapi_ownership_drift");
        continue;
      }
      operationOwners.set(operation.operationId, owner);
      openApiRecords.push(
        `${operation.method}|${operation.path}|${operation.operationId}|${route.registrarName}|${route.sourcePath}|${currentOwner}|${owner}`
      );
      routeInventoryEntry.operationId = operation.operationId;
      openApiInventory.push({
        method: operation.method,
        operationId: operation.operationId,
        owner,
        path: operation.path,
        registrar: route.registrarName,
        sourcePath: route.sourcePath,
        currentOwner
      });
      effectiveRouteInventory.push(routeInventoryEntry);
      perDomain[owner].openApiOperations += 1;
      continue;
    }
    if (allowedWorkerOnlyRoutes.get(workerRouteKey) === owner) {
      matchedWorkerOnlyRoutes.add(workerRouteKey);
      routeInventoryEntry.workerOnly = true;
      effectiveRouteInventory.push(routeInventoryEntry);
      perDomain[owner].workerOnlyRoutes += 1;
      continue;
    }
    unowned += 1;
    addViolation(violations, "route_ownership_mismatch");
  }
  if (
    matchedOpenApiRoutes.size !== operations.length ||
    operations.some(
      (operation) =>
        !matchedOpenApiRoutes.has(openApiRouteKey(operation.method, operation.path)) ||
        !operation.operationId
    )
  ) {
    addViolation(violations, "openapi_ownership_drift");
  }
  if (
    matchedWorkerOnlyRoutes.size !== allowedWorkerOnlyRoutes.size ||
    [...allowedWorkerOnlyRoutes.keys()].some(
      (routeKey) => !matchedWorkerOnlyRoutes.has(routeKey)
    )
  ) {
    addViolation(violations, "route_ownership_mismatch");
  }
  if (matchedRouteTargetOverrides.size !== routeTargetOverrides.size) {
    addViolation(violations, "route_ownership_mismatch");
  }

  for (const [index, testCase] of integrationCases.entries()) {
    if (
      assertionExecution.countsByFile
        .get(testCase.sourcePath)
        ?.get(sha256(testCase.title)) !== 1
    ) {
      unowned += 1;
      addViolation(violations, "integration_test_execution_drift");
      addViolation(violations, "integration_test_assertion_identity_drift");
      continue;
    }
    const routeOwners = new Set();
    for (const requestTarget of testCase.requestTargets) {
      for (const route of effectiveRouteInventory) {
        if (
          route.method === requestTarget.method &&
          routePathMatches(route.path, requestTarget.path)
        ) {
          routeOwners.add(route.owner);
        }
      }
    }
    if (routeOwners.size > 1) {
      unowned += 1;
      addViolation(violations, "integration_test_route_ownership_ambiguous");
      continue;
    }
    const routeOwner = [...routeOwners][0];
    const fallbackKey = `${testCase.sourcePath}|${testCase.title}`;
    const fallbackOwner = fallbackOwners.get(fallbackKey);
    if (!routeOwner && fallbackOwner) matchedFallbackOwners.add(fallbackKey);
    const owner = routeOwner ?? fallbackOwner;
    if (!owner || !domainIds.has(owner)) {
      unowned += 1;
      addViolation(violations, "integration_test_ownership_drift");
      continue;
    }
    if (testCase.sourcePath !== workerTestPath) {
      const ownerDefinition = domains.find((domain) => domain.id === owner);
      const expectedTestRoot = ownerDefinition
        ? `${normalizedPath(ownerDefinition.targetRoot)}/tests/`
        : undefined;
      if (!expectedTestRoot || !testCase.sourcePath.startsWith(expectedTestRoot)) {
        addViolation(violations, "integration_test_package_owner_mismatch");
      }
    }
    const ownershipSource = routeOwner ? "route" : "declared-exact-fallback";
    if (routeOwner) routeDerivedIntegrationTests += 1;
    else fallbackIntegrationTests += 1;
    integrationRecords.push(
      `${testCase.sourcePath}|${testCase.localIndex}|${testCase.title}|${owner}|${ownershipSource}|${testCase.requestTargets.map((target) => `${target.method} ${target.path}`).join(",")}`
    );
    integrationTestInventory.push({
      index,
      localIndex: testCase.localIndex,
      owner,
      ownershipSource,
      requestPaths: testCase.requestPaths,
      requestTargets: testCase.requestTargets,
      sourcePath: testCase.sourcePath,
      title: testCase.title
    });
    perDomain[owner].integrationTests += 1;
  }
  if (
    matchedFallbackOwners.size !== fallbackOwners.size ||
    [...fallbackOwners.keys()].some((key) => !matchedFallbackOwners.has(key))
  ) {
    addViolation(violations, "integration_test_ownership_drift");
  }

  const requestExecutionContract = input.requestExecutionContract ?? {};
  const workerTestSourceSha256 = sha256(input.workerTestSource);
  const requestTraceContractSha256 = sha256(input.requestTraceContractSource);
  const requestTraceTestSetupSha256 = sha256(input.requestTraceTestSetupSource);
  const requestTraceGlobalSetupSha256 = sha256(
    input.requestTraceGlobalSetupSource
  );
  const vitestConfigSha256 = sha256(input.vitestConfigSource);
  const requestExecutionPolicyValid = Boolean(
    requestExecutionContract.schemaVersion === 4 &&
      requestExecutionContract.executionMode ===
        approvedRequestExecutionPolicy.executionMode &&
      requestExecutionContract.traceChannel ===
        approvedRequestExecutionPolicy.traceChannel &&
      requestExecutionContract.contractPath ===
        approvedRequestExecutionPolicy.contractPath &&
      requestExecutionContract.contractSha256 === requestTraceContractSha256 &&
      requestExecutionContract.contractSha256 ===
        approvedRequestExecutionPolicy.contractSha256 &&
      requestExecutionContract.harnessPath ===
        approvedRequestExecutionPolicy.harnessPath &&
      requestExecutionContract.harnessSha256 === requestTraceTestSetupSha256 &&
      requestExecutionContract.harnessSha256 ===
        approvedRequestExecutionPolicy.harnessSha256 &&
      requestExecutionContract.globalSetupPath ===
        approvedRequestExecutionPolicy.globalSetupPath &&
      requestExecutionContract.globalSetupSha256 ===
        requestTraceGlobalSetupSha256 &&
      requestExecutionContract.globalSetupSha256 ===
        approvedRequestExecutionPolicy.globalSetupSha256 &&
      requestExecutionContract.vitestConfigPath ===
        approvedRequestExecutionPolicy.vitestConfigPath &&
      requestExecutionContract.vitestConfigSha256 === vitestConfigSha256 &&
      requestExecutionContract.vitestConfigSha256 ===
        approvedRequestExecutionPolicy.vitestConfigSha256 &&
      requestExecutionContract.sourcePath === workerTestPath &&
      requestExecutionContract.sourceSha256 === workerTestSourceSha256 &&
      requestExecutionContract.sourceSha256 ===
        approvedRequestExecutionPolicy.sourceSha256 &&
      requestExecutionContract.rawCallCount ===
        approvedRequestExecutionPolicy.rawCallCount &&
      requestExecutionContract.targetCount ===
        approvedRequestExecutionPolicy.targetCount &&
      requestExecutionContract.targetDigest ===
        approvedRequestExecutionPolicy.targetDigest &&
      requestExecutionContract.routeCoverageCount ===
        approvedRequestExecutionPolicy.routeCoverageCount &&
      requestExecutionContract.routeCoverageDigest ===
        approvedRequestExecutionPolicy.routeCoverageDigest &&
      requestExecutionContract.denialTestCount ===
        approvedRequestExecutionPolicy.denialTestCount &&
      requestExecutionContract.denialTestDigest ===
        approvedRequestExecutionPolicy.denialTestDigest
  );
  const executedRequestTrace = input.executedRequestTrace;
  let requestExecutionTraceValid = requestExecutionPolicyValid;
  let executedRouteKeys = effectiveRouteInventory
    .map((route) => `${route.method} ${route.path}`)
    .sort();
  let executedDenialTestTitles = (manifest.workerControlProofs ?? [])
    .flatMap((proof) => proof.denialTests ?? [])
    .filter((title, index, titles) => titles.indexOf(title) === index)
    .sort();
  const staticTraceTargetEntries = integrationCases.flatMap((testCase) =>
      testCase.requestTargets.map((target) => {
        const titleSha256 = sha256(testCase.title);
        const requestTargetSha256 = sha256(`${target.method}\n${target.path}`);
        return {
          key: `${titleSha256}|${target.method}|${requestTargetSha256}`,
          method: target.method,
          path: target.path,
          requestTargetSha256,
          title: testCase.title,
          titleSha256
        };
      })
    );
  const staticTraceTargets = new Map(
    staticTraceTargetEntries.map((target) => [target.key, target])
  );
  const staticTraceTargetsUnique =
    staticTraceTargets.size === staticTraceTargetEntries.length;
  if (executedRequestTrace !== undefined) {
    const traceTargets = Array.isArray(executedRequestTrace.targets)
      ? executedRequestTrace.targets
      : [];
    const traceTargetRecords = traceTargets.map(
      (target) =>
        `${normalizedPath(target.sourcePath)}|${target.testFullNameSha256}|${target.titleSha256}|${target.method}|${target.requestTargetSha256}|${Array.isArray(target.statuses) ? target.statuses.join(",") : "invalid"}`
    );
    const recomputedTraceDigest = digest(traceTargetRecords);
    const matchedStaticTargets = traceTargets.map((target) => {
      const staticTarget = staticTraceTargets.get(
        `${target.titleSha256}|${target.method}|${target.requestTargetSha256}`
      );
      const targetKeys =
        target && typeof target === "object" ? Object.keys(target).sort() : [];
      const validTarget = Boolean(
        staticTarget &&
          JSON.stringify(targetKeys) ===
            JSON.stringify([
              "method",
              "requestTargetSha256",
              "sourcePath",
              "statuses",
              "testFullNameSha256",
              "titleSha256"
            ]) &&
          normalizedPath(target.sourcePath) === workerTestPath &&
          /^[a-f0-9]{64}$/u.test(target.testFullNameSha256) &&
          target.titleSha256 === staticTarget.titleSha256 &&
          target.method === staticTarget.method &&
          target.requestTargetSha256 === staticTarget.requestTargetSha256 &&
          Array.isArray(target.statuses) &&
          target.statuses.length > 0 &&
          new Set(target.statuses).size === target.statuses.length &&
          target.statuses.every(
            (status) => Number.isInteger(status) && status >= 100 && status <= 599
          )
      );
      return validTarget ? staticTarget : undefined;
    });
    requestExecutionTraceValid &&= Boolean(
      executedRequestTrace.executionMode ===
        approvedRequestExecutionPolicy.executionMode &&
        executedRequestTrace.traceChannel ===
          approvedRequestExecutionPolicy.traceChannel &&
        executedRequestTrace.contractPath === requestTraceContractPath &&
        executedRequestTrace.contractSha256 === requestTraceContractSha256 &&
        executedRequestTrace.valid === true &&
        executedRequestTrace.harnessPath === requestTraceTestSetupPath &&
        executedRequestTrace.harnessSha256 === requestTraceTestSetupSha256 &&
        executedRequestTrace.globalSetupPath === requestTraceGlobalSetupPath &&
        executedRequestTrace.globalSetupSha256 ===
          requestTraceGlobalSetupSha256 &&
        executedRequestTrace.vitestConfigPath === vitestConfigPath &&
        executedRequestTrace.vitestConfigSha256 === vitestConfigSha256 &&
        executedRequestTrace.sourcePath === workerTestPath &&
        executedRequestTrace.sourceSha256 === workerTestSourceSha256 &&
        workerRequestTraceCountMatches(
          requestExecutionContract,
          executedRequestTrace
        ) &&
        staticTraceTargetsUnique &&
        traceTargets.length === staticTraceTargets.size &&
        matchedStaticTargets.every(Boolean) &&
        traceTargets.length === requestExecutionContract.targetCount &&
        recomputedTraceDigest === requestExecutionContract.targetDigest &&
        executedRequestTrace.targetDigest === recomputedTraceDigest
    );
    executedRouteKeys = effectiveRouteInventory
      .filter((route) =>
        matchedStaticTargets.some(
          (target) =>
            target?.method === route.method &&
            routePathMatches(route.path, target.path)
        )
      )
      .map((route) => `${route.method} ${route.path}`)
      .sort();
    const requiredDenialTitlesByHash = new Map(
      executedDenialTestTitles.map((title) => [sha256(title), title])
    );
    executedDenialTestTitles = [
      ...new Set(
        traceTargets
          .map((target) => requiredDenialTitlesByHash.get(target.titleSha256))
          .filter(Boolean)
      )
    ].sort();
  }
  const executedRouteCoverageDigest = digest(executedRouteKeys);
  const executedDenialTestDigest = digest(executedDenialTestTitles);
  const expectedExecutedRouteKeys = effectiveRouteInventory
    .map((route) => `${route.method} ${route.path}`)
    .sort();
  requestExecutionTraceValid &&= Boolean(
    JSON.stringify(executedRouteKeys) ===
        JSON.stringify(expectedExecutedRouteKeys) &&
      executedRouteKeys.length === requestExecutionContract.routeCoverageCount &&
      executedRouteCoverageDigest === requestExecutionContract.routeCoverageDigest &&
      executedDenialTestTitles.length === requestExecutionContract.denialTestCount &&
      executedDenialTestDigest === requestExecutionContract.denialTestDigest
  );
  if (!requestExecutionTraceValid) {
    addViolation(violations, "integration_test_execution_drift");
    addViolation(violations, "worker_request_trace_execution_drift");
  }
  const requestExecutionRecords = [
    `passed-assertions|${assertionExecution.records.length}|${assertionExecution.digest ?? "missing"}`,
    `${requestExecutionContract.contractPath}|${requestTraceContractSha256}`,
    `${requestExecutionContract.harnessPath}|${requestTraceTestSetupSha256}`,
    `${requestExecutionContract.globalSetupPath}|${requestTraceGlobalSetupSha256}`,
    `${requestExecutionContract.vitestConfigPath}|${vitestConfigSha256}`,
    `${requestExecutionContract.sourcePath}|${workerTestSourceSha256}`,
    `${requestExecutionContract.traceChannel}|${requestExecutionContract.rawCallCount}|${requestExecutionContract.targetCount}|${requestExecutionContract.targetDigest}`,
    `${executedRouteKeys.length}|${executedRouteCoverageDigest}`,
    `${executedDenialTestTitles.length}|${executedDenialTestDigest}`
  ];

  const workerControlProofEntries = manifest.workerControlProofs ?? [];
  const workerControlProofs = new Map(
    workerControlProofEntries.map((proof) => [proof.control, proof])
  );
  const workerControlProofRecords = [];
  const routeControlProofRecords = [];
  const routeControlProofInventory = [];
  const sideEffectOperationIds = new Set(
    (input.sideEffectPolicy.groups ?? []).flatMap(
      (group) => group.operations ?? []
    )
  );
  const idempotencyRequiredRouteKeys = new Set([
    "POST /api/enterprise/ai/jobs",
    "POST /api/generate-resource"
  ]);
  if (
    workerControlProofs.size !== workerControlProofEntries.length ||
    JSON.stringify([...workerControlProofs.keys()].sort()) !==
      JSON.stringify([...requiredControlGateNames].sort())
  ) {
    addViolation(violations, "worker_control_proof_gap");
  }
  for (const proof of workerControlProofEntries) {
    const workerChecks = Array.isArray(proof.workerChecks)
      ? [...proof.workerChecks].sort()
      : [];
    const runtimeSymbols = Array.isArray(proof.runtimeSymbols)
      ? proof.runtimeSymbols
      : [];
    const denialTests = Array.isArray(proof.denialTests)
      ? [...proof.denialTests].sort()
      : [];
    const proofPolicyRecord = `${proof.control}|${workerChecks.join(",")}|${runtimeSymbols
      .map((symbol) => `${normalizedPath(symbol.sourcePath ?? "")}|${symbol.name ?? ""}`)
      .sort()
      .join(",")}|${denialTests.join(",")}`;
    if (
      approvedWorkerControlProofDigests[proof.control] !==
      digest([proofPolicyRecord])
    ) {
      addViolation(violations, "worker_control_proof_policy_drift");
    }
    let proofValid = Boolean(
      requiredControlGateNames.includes(proof.control) &&
        workerChecks.length > 1 &&
        new Set(workerChecks).size === workerChecks.length &&
        workerChecks.includes("cloudflare-api-worker-behavior-tests") &&
        workerChecks.some(
          (name) => name !== "cloudflare-api-worker-behavior-tests"
        ) &&
        workerChecks.every((name) => seenVerifierChecks.has(name)) &&
        runtimeSymbols.length > 0 &&
        denialTests.length > 0 &&
        new Set(denialTests).size === denialTests.length &&
        denialTests.every((title) =>
          integrationCases.some(
            (testCase) =>
              testCase.sourcePath === workerTestPath && testCase.title === title
          )
        ) &&
        denialTests.every((title) => executedDenialTestTitles.includes(title))
    );
    const symbolRecords = [];
    for (const symbol of runtimeSymbols) {
      const sourcePath = normalizedPath(symbol.sourcePath ?? "");
      const sourceFile = program.getSourceFile(sourcePath);
      const moduleSymbol = sourceFile
        ? checker.getSymbolAtLocation(sourceFile)
        : undefined;
      const exportedSymbols = moduleSymbol
        ? checker.getExportsOfModule(moduleSymbol).map((entry) => entry.name)
        : [];
      const symbolValid = Boolean(
        sourceFile &&
          runtimeOwners.has(sourcePath) &&
          /^[A-Za-z_$][A-Za-z0-9_$]*$/u.test(symbol.name ?? "") &&
          exportedSymbols.includes(symbol.name)
      );
      proofValid &&= symbolValid;
      symbolRecords.push(`${sourcePath}|${symbol.name}|${symbolValid}`);
    }
    if (!proofValid) addViolation(violations, "worker_control_proof_gap");
    workerControlProofRecords.push(
      `${proof.control}|${workerChecks.join(",")}|${symbolRecords.sort().join(",")}|${denialTests.join(",")}|${proofValid}`
    );
  }
  const appRateLimitSourceFile = program.getSourceFile(
    "cloudflare/api-worker/appRateLimit.ts"
  );
  const trustedNetworkPeerCalls = functionCallRecords(
    appRateLimitSourceFile,
    "workerTrustedNetworkPeer"
  );
  const trustedNetworkPeerControlPathValid = orderedCallRecordEvidence(
    trustedNetworkPeerCalls,
    [
      (record) =>
        record.callee === "request.headers.get" &&
        record.text === 'request.headers.get("CF-Connecting-IP")',
      (record) =>
        record.callee === "workerTrustedNetworkPeerPattern.test" &&
        record.text === "workerTrustedNetworkPeerPattern.test(candidate)"
    ]
  );
  const networkRateLimitCalls = functionCallRecords(
    appRateLimitSourceFile,
    "enforceWorkerEnterpriseNetworkRateLimit"
  );
  const invitationFailureRateLimitCalls = functionCallRecords(
    appRateLimitSourceFile,
    "enforceWorkerInvitationFailureRateLimit"
  );
  const appRateLimitCalls = functionCallRecords(
    appRateLimitSourceFile,
    "enforceWorkerAppRateLimit"
  );
  const networkRateLimitBody = namedFunctionBody(
    appRateLimitSourceFile,
    "enforceWorkerEnterpriseNetworkRateLimit"
  );
  const invitationFailureRateLimitBody = namedFunctionBody(
    appRateLimitSourceFile,
    "enforceWorkerInvitationFailureRateLimit"
  );
  const rateLimitCountAssertionValid = strictRateLimitCountAssertionValid(
    appRateLimitSourceFile,
    checker
  );
  const appRateLimitCountControlPathValid = orderedCallRecordEvidence(
    appRateLimitCalls,
    [
      (record) =>
        record.awaited &&
        record.callee === "input.client.query" &&
        record.text.includes("workerAppRateLimitCounterSql"),
      (record) =>
        record.callee === "assertWorkerRateLimitCount" &&
        record.text.includes("result.rows[0]?.requestCount")
    ]
  );
  const networkRateLimitScopeControlPathValid = Boolean(
    networkRateLimitBody &&
      networkRateLimitBody
        .getText(appRateLimitSourceFile)
        .includes(
          ":operation:${input.operation}:tenant:sha256:${tenantHash}`;"
        ) &&
      orderedCallRecordEvidence(networkRateLimitCalls, [
        (record) =>
          record.callee === "workerTrustedNetworkPeer" &&
          record.text === "workerTrustedNetworkPeer(input.request)",
        (record) =>
          record.callee === "input.tenantExternalKey.trim" &&
          record.text === "input.tenantExternalKey.trim()",
        (record) =>
          record.callee === "workerRateLimitIdentityRefPattern.test" &&
          record.text ===
            "workerRateLimitIdentityRefPattern.test(tenantExternalKey)",
        (record) =>
          record.callee ===
            "workerEnterpriseNetworkRateLimitRequestMatchesOperation" &&
          record.text.includes("input.request") &&
          record.text.includes("input.operation"),
        (record) =>
          record.awaited &&
          record.callee === "sha256Hex" &&
          record.text === "sha256Hex(trustedPeer)",
        (record) =>
          record.awaited &&
          record.callee === "sha256Hex" &&
          record.text === "sha256Hex(tenantExternalKey)",
        (record) =>
          record.awaited &&
          record.callee === "sha256Hex" &&
          record.text === "sha256Hex(scopeKeyPreview)",
        (record) =>
          record.awaited &&
          record.callee === "input.client.query" &&
          record.text.includes("workerEnterpriseNetworkRateLimitCounterSql"),
        (record) =>
          record.callee === "assertWorkerRateLimitCount" &&
          record.text.includes("result.rows[0]?.requestCount")
      ])
  );
  const invitationFailureRateLimitControlPathValid = Boolean(
    invitationFailureRateLimitBody &&
      invitationFailureRateLimitBody
        .getText(appRateLimitSourceFile)
        .includes(
          "tenant:sha256:${tenantHash}:invitation:sha256:${invitationHash}`;"
        ) &&
      invitationFailureRateLimitBody
        .getText(appRateLimitSourceFile)
        .includes(
          "Math.max(1, Math.min(5, input.config.workerAppRateLimitMax))"
        ) &&
      orderedCallRecordEvidence(invitationFailureRateLimitCalls, [
        (record) =>
          record.callee === "workerTrustedNetworkPeer" &&
          record.text === "workerTrustedNetworkPeer(input.request)",
        (record) =>
          record.callee === "input.tenantExternalKey.trim" &&
          record.text === "input.tenantExternalKey.trim()",
        (record) =>
          record.callee === "input.invitationId.trim" &&
          record.text === "input.invitationId.trim()",
        (record) =>
          record.callee ===
            "workerEnterpriseNetworkRateLimitRequestMatchesOperation" &&
          record.text.includes('"invitation-accept"'),
        (record) =>
          record.awaited &&
          record.callee === "Promise.all" &&
          record.text.includes("sha256Hex(trustedPeer)") &&
          record.text.includes("sha256Hex(tenantExternalKey)") &&
          record.text.includes("sha256Hex(invitationId)"),
        (record) =>
          record.awaited &&
          record.callee === "input.client.query" &&
          record.text.includes("workerEnterpriseNetworkRateLimitCounterSql"),
        (record) =>
          record.callee === "assertWorkerRateLimitCount" &&
          record.text.includes("result.rows[0]?.requestCount") &&
          record.text.includes("failureLimit")
      ])
  );
  const invitationWriteModelSourceFile = program.getSourceFile(
    "cloudflare/api-worker/invitationWriteModel.ts"
  );
  const invitationAcceptRateLimitCalls = functionCallRecords(
    invitationWriteModelSourceFile,
    "acceptEnterpriseInvitationInPostgres"
  );
  const invitationAcceptRateLimitOrderValid = orderedCallRecordEvidence(
    invitationAcceptRateLimitCalls,
    [
      (record) => record.callee === "withWorkerPostgresTransaction",
      (record) => record.awaited && record.text.includes("set_config('app.tenant_id'"),
      (record) =>
        record.awaited &&
        record.callee === "dependencies.enforceRateLimit" &&
        record.text.includes('operation: "invitation-accept"') &&
        record.text.includes("tenantExternalKey: input.tenantExternalKey") &&
        record.text.includes("request: input.request"),
      (record) =>
        record.awaited &&
        record.text.includes("client.query(enterpriseInvitationForAcceptForUpdateSql")
    ]
  );
  const invitationFailureDenialCalls = functionCallRecords(
    invitationWriteModelSourceFile,
    "assertInvitationAcceptanceCode"
  );
  const invitationFailureDenialBody = namedFunctionBody(
    invitationWriteModelSourceFile,
    "assertInvitationAcceptanceCode"
  );
  const invitationFailureDenialOrderValid = Boolean(
    invitationFailureDenialBody &&
      invitationFailureDenialBody
        .getText(invitationWriteModelSourceFile)
        .includes("throw new WorkerPostgresCommittedTransactionError(") &&
      orderedCallRecordEvidence(invitationFailureDenialCalls, [
        (record) =>
          record.awaited &&
          record.callee === "invitationAcceptanceCodeDigest",
        (record) =>
          record.awaited && record.callee === "timingSafeTokenMatch",
        (record) =>
          record.awaited &&
          record.callee === "dependencies.enforceInvitationFailureRateLimit"
      ])
  );
  const networkRateLimitBoundaryValid =
    trustedNetworkPeerControlPathValid &&
    rateLimitCountAssertionValid &&
    appRateLimitCountControlPathValid &&
    networkRateLimitScopeControlPathValid &&
    invitationFailureRateLimitControlPathValid &&
    invitationAcceptRateLimitOrderValid &&
    invitationFailureDenialOrderValid;
  const snapshotControlCalls = functionCallRecords(
    program.getSourceFile("cloudflare/api-worker/snapshotReadModel.ts"),
    "readEnterpriseSnapshotCoreAuthorityFromPostgres"
  );
  const snapshotControlPathValid = orderedCallRecordEvidence(
    snapshotControlCalls,
    [
      (record) => record.awaited && record.text.includes('client.query("BEGIN")'),
      (record) => record.awaited && record.text.includes("set_config('app.tenant_id'"),
      (record) =>
        record.awaited &&
        record.callee === "input.dependencies.readSessionAuthority",
      (record) =>
        record.callee ===
        "input.dependencies.assertTokenMatchesSessionAuthority",
      (record) =>
        record.awaited &&
        record.callee === "input.dependencies.assertPermission" &&
        record.text.includes('permission: "enterprise.read"'),
      (record) =>
        record.awaited &&
        record.callee === "input.dependencies.afterSessionAuthorized",
      (record) =>
        record.awaited &&
        record.text.includes("client.query(snapshotTenantCoreReadModelSql")
    ]
  );
  const ssoRouteControlCalls = functionCallRecords(
    program.getSourceFile("cloudflare/api-worker/ssoSessionWriteRoutes.ts"),
    "registerWorkerSsoSessionWriteRoutes"
  );
  const ssoBootstrapRouteOrderValid = orderedCallRecordEvidence(
    ssoRouteControlCalls,
    [
      (record) =>
        record.awaited && record.callee === "input.inputFromRequest",
      (record) => record.awaited && record.callee === "input.resolveInput",
      (record) => record.awaited && record.callee === "input.createSession"
    ]
  );
  const ssoWriteControlCalls = functionCallRecords(
    program.getSourceFile("cloudflare/api-worker/ssoSessionWriteModel.ts"),
    "createEnterpriseSsoSessionInPostgres"
  );
  const ssoBootstrapRateLimitOrderValid = orderedCallRecordEvidence(
    ssoWriteControlCalls,
    [
      (record) => record.callee === "withWorkerPostgresTransaction",
      (record) => record.awaited && record.text.includes("set_config('app.tenant_id'"),
      (record) =>
        record.awaited &&
        record.callee === "dependencies.enforceRateLimit" &&
        record.text.includes("config: input.rateLimitConfig") &&
        record.text.includes('operation: "sso-bootstrap"') &&
        record.text.includes("tenantExternalKey: input.tenantExternalKey") &&
        record.text.includes("request: input.request"),
      (record) =>
        record.awaited &&
        record.text.includes("client.query(dependencies.emailLockSql"),
      (record) =>
        record.awaited &&
        record.text.includes("client.query(ssoSessionTenantProfileForUpdateSql")
    ]
  );
  const demoSessionControlCalls = functionCallRecords(
    program.getSourceFile("cloudflare/api-worker/demoSessionWriteRoutes.ts"),
    "registerWorkerDemoSessionWriteRoutes"
  );
  const demoSessionDisabledControlPathValid = orderedCallRecordEvidence(
    demoSessionControlCalls,
    [
      (record) =>
        record.awaited && record.callee === "input.inputFromRequest",
      (record) =>
        record.callee === "c.json" &&
        record.text.includes('error: "demo_session_creation_disabled"') &&
        record.text.includes("success: false") &&
        /,\s*403\s*\)$/u.test(record.text)
    ]
  );
  const generateResourceControlCalls = functionCallRecords(
    program.getSourceFile("cloudflare/api-worker/generateResourceWriteModel.ts"),
    "initializeGenerateResourceInPostgres"
  );
  const generateResourceTenantControlPathValid = orderedCallRecordEvidence(
    generateResourceControlCalls,
    [
      (record) => record.callee === "withWorkerConnectedPostgresTransaction",
      (record) =>
        record.awaited && record.text.includes("set_config('app.tenant_id'"),
      (record) =>
        record.awaited &&
        record.callee === "dependencies.authorizeWorkerSessionForRoute",
      (record) =>
        record.awaited && record.callee === "dependencies.claimIdempotencyKey"
    ]
  );
  const clerkWebhookRouteControlPathValid = orderedCallRecordEvidence(
    functionCallRecords(
      program.getSourceFile("cloudflare/api-worker/clerkWebhookWriteRoutes.ts"),
      "registerWorkerClerkWebhookWriteRoutes"
    ),
    [
      (record) =>
        record.awaited && record.callee === "input.verifyWebhookSignature",
      (record) =>
        record.awaited && record.callee === "input.processWebhook"
    ]
  );
  const clerkWebhookModelControlPathValid = orderedCallRecordEvidence(
    functionCallRecords(
      program.getSourceFile("cloudflare/api-worker/clerkWebhookWriteModel.ts"),
      "processClerkWebhookInPostgres"
    ),
    [
      (record) => record.callee === "withWorkerPostgresTransaction",
      (record) =>
        record.awaited && record.text.includes("set_config('app.tenant_id'"),
      (record) =>
        record.awaited &&
        record.callee === "dependencies.enforceRateLimit" &&
        record.text.includes("config: input.rateLimitConfig") &&
        record.text.includes('operation: "clerk-webhook"') &&
        record.text.includes("tenantExternalKey: input.tenantExternalKey") &&
        record.text.includes("request: input.request"),
      (record) =>
        record.awaited && record.callee === "insertClerkWebhookEvent"
    ]
  );
  const falWebhookRouteControlPathValid = orderedCallRecordEvidence(
    functionCallRecords(
      program.getSourceFile("cloudflare/api-worker/falWebhookWriteRoutes.ts"),
      "registerWorkerFalWebhookWriteRoutes"
    ),
    [
      (record) =>
        record.awaited && record.callee === "input.verifyWebhookSignature",
      (record) =>
        record.awaited && record.callee === "input.processWebhook"
    ]
  );
  const falWebhookModelControlPathValid = orderedCallRecordEvidence(
    functionCallRecords(
      program.getSourceFile("cloudflare/api-worker/falWebhookWriteModel.ts"),
      "processFalAiWebhookInPostgres"
    ),
    [
      (record) => record.callee === "withWorkerPostgresTransaction",
      (record) =>
        record.awaited && record.text.includes("set_config('app.tenant_id'"),
      (record) =>
        record.awaited &&
        record.callee === "dependencies.enforceRateLimit" &&
        record.text.includes("config: input.rateLimitConfig") &&
        record.text.includes('operation: "fal-webhook"') &&
        record.text.includes("tenantExternalKey: input.tenantExternalKey") &&
        record.text.includes("request: input.request"),
      (record) =>
        record.awaited && record.callee === "insertFalWebhookEvent"
    ]
  );
  const idpWebhookRouteControlPathValid = orderedCallRecordEvidence(
    functionCallRecords(
      program.getSourceFile("cloudflare/api-worker/idpDirectoryWebhookWriteRoutes.ts"),
      "registerWorkerIdpDirectoryWebhookWriteRoutes"
    ),
    [
      (record) => record.awaited && record.callee === "input.inputFromRequest",
      (record) =>
        record.awaited && record.callee === "input.runIdpDirectoryWebhook"
    ]
  );
  const idpWebhookModelControlPathValid = orderedCallRecordEvidence(
    functionCallRecords(
      program.getSourceFile("cloudflare/api-worker/idpDirectoryWriteModel.ts"),
      "runIdpDirectoryWebhookInPostgres"
    ),
    [
      (record) => record.callee === "withWorkerPostgresTransaction",
      (record) =>
        record.awaited && record.text.includes("set_config('app.tenant_id'"),
      (record) =>
        record.awaited &&
        record.text.includes("client.query(idpDirectorySyncJobForUpdateSql"),
      (record) =>
        record.awaited &&
        record.callee === "readWorkerIdpDirectoryWebhookSecret",
      (record) =>
        record.awaited &&
        record.callee === "verifyWorkerIdpDirectoryWebhookSignature",
      (record) =>
        record.awaited &&
        record.callee === "dependencies.enforceRateLimit" &&
        record.text.includes("config: input.rateLimitConfig") &&
        record.text.includes('operation: "idp-directory-webhook"') &&
        record.text.includes("tenantExternalKey: input.tenantExternalKey") &&
        record.text.includes("request: input.request"),
      (record) =>
        record.awaited && record.callee === "workerIdpDirectoryWebhookReplayKey",
      (record) =>
        record.awaited &&
        record.text.includes(
          "client.query(idpDirectoryWebhookEventByReplayKeyForUpdateSql"
        ),
      (record) =>
        record.awaited &&
        record.callee === "dependencies.upsertOperationalRecord"
    ]
  );
  for (const route of effectiveRouteInventory) {
    const routeKey = `${route.method} ${route.path}`;
    const webhookRoute = /\/webhooks?(?:\/|$)/u.test(route.path);
    const authBootstrapRoute =
      route.method === "POST" &&
      route.path === "/api/enterprise/auth/sso-session";
    const aggregateSnapshotRoute =
      route.method === "GET" &&
      route.path === "/api/enterprise/snapshot";
    const disabledDemoSessionRoute =
      route.method === "POST" &&
      route.path === "/api/enterprise/auth/demo-session";
    const generateResourceRoute =
      route.method === "POST" && route.path === "/api/generate-resource";
    const clerkWebhookRoute =
      route.method === "POST" &&
      route.path === "/api/enterprise/clerk/webhook";
    const falWebhookRoute =
      route.method === "POST" &&
      route.path === "/api/enterprise/ai/webhooks/fal";
    const idpWebhookRoute =
      route.method === "POST" &&
      route.path ===
        "/api/enterprise/security/idp-directory-sync/webhook/:jobId";
    const webhookControlPathValid = clerkWebhookRoute
      ? clerkWebhookRouteControlPathValid && clerkWebhookModelControlPathValid
      : falWebhookRoute
        ? falWebhookRouteControlPathValid && falWebhookModelControlPathValid
        : idpWebhookRoute
          ? idpWebhookRouteControlPathValid && idpWebhookModelControlPathValid
          : false;
    const protectedRoute = Boolean(
      route.path === "/api/generate-resource" ||
        (
          route.path.startsWith("/api/enterprise/") &&
          !authBootstrapRoute &&
          !disabledDemoSessionRoute &&
          !webhookRoute
        )
    );
    const routeControls = new Set([
      "failClosed",
      "observability",
      "privacy"
    ]);
    if (protectedRoute) {
      routeControls.add("auth");
      if (!aggregateSnapshotRoute) {
        routeControls.add("objectAuthorization");
      }
      routeControls.add("rateLimit");
      routeControls.add("tenantRls");
    }
    if (authBootstrapRoute) {
      routeControls.add("authBootstrap");
      routeControls.add("rateLimit");
      routeControls.add("tenantRls");
    }
    if (webhookRoute) {
      routeControls.add("rateLimit");
      routeControls.add("replayDefense");
      routeControls.add("tenantRls");
    }
    if (idempotencyRequiredRouteKeys.has(routeKey)) {
      routeControls.add("idempotency");
    }
    if (
      route.method === "POST" &&
      ["/api/generate-resource", "/api/enterprise/ai/jobs"].includes(
        route.path
      )
    ) {
      routeControls.add("aiGovernance");
    }
    const optionBindings = registrarOptionBindings.get(route.registrar);
    const startNodes = (route.inputCalls ?? []).flatMap(
      (inputCall) => optionBindings?.get(inputCall) ?? []
    );
    const closure = resolvedDeclarationClosure(startNodes, checker, program);
    const closureHas = (sourcePath, symbolNames) =>
      symbolNames.some((symbolName) =>
        closure.has(`${sourcePath}|${symbolName}`)
      );
    const witnessedControls = new Set();
    if (compositionFactoryValid) {
      if (!disabledDemoSessionRoute || demoSessionDisabledControlPathValid) {
        witnessedControls.add("failClosed");
      }
      witnessedControls.add("observability");
      witnessedControls.add("privacy");
    }
    if (
      closureHas(workerPath, [
        "authorizeWorkerSessionForAnyRoute",
        "authorizeWorkerSessionForRoute"
      ])
    ) {
      witnessedControls.add("auth");
      witnessedControls.add("objectAuthorization");
    }
    if (
      snapshotControlPathValid &&
      closureHas("cloudflare/api-worker/snapshotReadModel.ts", [
        "readEnterpriseSnapshotCoreAuthorityFromPostgres"
      ])
    ) {
      witnessedControls.add("auth");
      witnessedControls.add("tenantRls");
    }
    if (
      ssoBootstrapRouteOrderValid &&
      closureHas(workerPath, ["resolveWorkerSsoSessionInput"]) &&
      closureHas("cloudflare/api-worker/ssoJwtPrimitives.ts", [
        "verifyWorkerSsoJwt"
      ]) &&
      closureHas("cloudflare/api-worker/ssoSessionWriteModel.ts", [
        "createSsoSessionWriteModel"
      ])
    ) {
      witnessedControls.add("authBootstrap");
    }
    if (
      (generateResourceRoute && generateResourceTenantControlPathValid) ||
      (webhookRoute && webhookControlPathValid) ||
      (!generateResourceRoute &&
        !webhookRoute &&
        closureHas("cloudflare/api-worker/postgresTransaction.ts", [
          "withWorkerPostgresTransaction"
        ]))
    ) {
      witnessedControls.add("tenantRls");
    }
    if (
      authBootstrapRoute
        ? networkRateLimitBoundaryValid &&
          ssoBootstrapRateLimitOrderValid &&
          closureHas("cloudflare/api-worker/appRateLimit.ts", [
            "enforceWorkerEnterpriseNetworkRateLimit"
          ])
        : webhookRoute
          ? networkRateLimitBoundaryValid &&
            webhookControlPathValid &&
            closureHas("cloudflare/api-worker/appRateLimit.ts", [
              "enforceWorkerEnterpriseNetworkRateLimit"
            ])
          : closureHas("cloudflare/api-worker/appRateLimit.ts", [
              "enforceWorkerAppRateLimit"
            ])
    ) {
      witnessedControls.add("rateLimit");
    }
    if (
      closureHas(workerPath, ["claimWorkerIdempotencyKey"]) ||
      closureHas("cloudflare/api-worker/idempotency.ts", ["createIdempotency"])
    ) {
      witnessedControls.add("idempotency");
    }
    if (
      (clerkWebhookRoute &&
        webhookControlPathValid &&
        closureHas("cloudflare/api-worker/clerkWebhookWriteModel.ts", [
          "createClerkWebhookPostgresWriteModel"
        ])) ||
      (falWebhookRoute &&
        webhookControlPathValid &&
        closureHas("cloudflare/api-worker/falWebhookWriteModel.ts", [
          "createFalWebhookPostgresWriteModel"
        ])) ||
      (idpWebhookRoute &&
        webhookControlPathValid &&
        closureHas("cloudflare/api-worker/idpDirectoryWriteModel.ts", [
          "createIdpDirectoryWriteModel"
        ]))
    ) {
      witnessedControls.add("replayDefense");
    }
    if (
      closureHas("cloudflare/api-worker/generateResourceWriteModel.ts", [
        "createGenerateResourceWriteModel"
      ]) ||
      closureHas("cloudflare/api-worker/aiJobSubmissionWriteModel.ts", [
        "createAiJobSubmissionPostgresWriteModel"
      ])
    ) {
      witnessedControls.add("aiGovernance");
    }
    const sortedRouteControls = [...routeControls].sort();
    const missingControls = sortedRouteControls.filter(
      (control) => {
        const globalProofControl = control === "authBootstrap" ? "auth" : control;

        return (
          !workerControlProofs.has(globalProofControl) ||
          !witnessedControls.has(control)
        );
      }
    );
    const controlPathInvariant = aggregateSnapshotRoute
      ? `snapshot:${snapshotControlPathValid}`
      : authBootstrapRoute
        ? `sso-bootstrap:${ssoBootstrapRouteOrderValid}:${ssoBootstrapRateLimitOrderValid}:${networkRateLimitBoundaryValid}`
        : disabledDemoSessionRoute
          ? `disabled-demo-session:${demoSessionDisabledControlPathValid}`
          : generateResourceRoute
            ? `generate-resource:${generateResourceTenantControlPathValid}`
            : clerkWebhookRoute
              ? `clerk-webhook:${clerkWebhookRouteControlPathValid}:${clerkWebhookModelControlPathValid}:${networkRateLimitBoundaryValid}`
              : falWebhookRoute
                ? `fal-webhook:${falWebhookRouteControlPathValid}:${falWebhookModelControlPathValid}:${networkRateLimitBoundaryValid}`
                : idpWebhookRoute
                  ? `idp-webhook:${idpWebhookRouteControlPathValid}:${idpWebhookModelControlPathValid}:${networkRateLimitBoundaryValid}`
                  : "standard:true";
    const controlPathDigest = digest([
      ...closure,
      controlPathInvariant
    ]);
    routeControlProofInventory.push({
      closureDigest: controlPathDigest,
      controlPathInvariant,
      inputCalls: route.inputCalls ?? [],
      method: route.method,
      missingControls,
      path: route.path,
      requiredControls: sortedRouteControls,
      witnessedControls: [...witnessedControls].sort()
    });
    if (missingControls.length > 0) {
      addViolation(violations, "worker_route_control_proof_gap");
      addViolation(violations, "worker_route_control_path_missing");
      continue;
    }
    for (const control of sortedRouteControls) {
      routeControlProofRecords.push(
        `${route.method}|${route.path}|${route.owner}|${route.sourcePath}|${route.registrar}|${route.handlerDigest}|${control}|${controlPathDigest}`
      );
    }
  }

  const sideEffectRecords = [];
  const sideEffectInventory = [];
  const sideEffectOperations = [...sideEffectOperationIds];
  for (const operationId of sideEffectOperations) {
    const owner = operationOwners.get(operationId);
    if (!owner) {
      unowned += 1;
      addViolation(violations, "side_effect_ownership_drift");
      continue;
    }
    sideEffectRecords.push(`${operationId}|${owner}`);
    sideEffectInventory.push({ operationId, owner });
    perDomain[owner].sideEffectOperations += 1;
  }

  const sqlRecords = [];
  const sqlInventory = [];
  let sqlDeclarations = 0;
  for (const [index, statement] of statements.entries()) {
    if (!ts.isVariableStatement(statement)) continue;
    const owner = topLevelOwners.get(index);
    for (const declaration of statement.declarationList.declarations) {
      for (const name of bindingNames(declaration.name)) {
        if (!name.endsWith("Sql")) continue;
        sqlDeclarations += 1;
        if (!owner) {
          unowned += 1;
          addViolation(violations, "sql_ownership_drift");
          continue;
        }
        sqlRecords.push(`${name}|${owner}`);
        sqlInventory.push({ name, owner });
        perDomain[owner].sqlDeclarations += 1;
      }
    }
  }

  const expectedSliceOwners = new Set(
    [...domainIds].filter((domainId) => domainId !== "P00-edge-composition")
  );
  const actualSliceOwners = new Set(
    (manifest.slicePlan ?? []).map((slice) => slice.owner)
  );
  if (
    actualSliceOwners.size !== (manifest.slicePlan ?? []).length ||
    actualSliceOwners.size !== expectedSliceOwners.size ||
    [...expectedSliceOwners].some((owner) => !actualSliceOwners.has(owner))
  ) {
    addViolation(violations, "slice_plan_owner_mismatch");
  }
  const sliceIndexes = new Map(
    (manifest.slicePlan ?? []).map((slice, index) => [slice.owner, index])
  );
  const aggregateClosureEdgeMap = new Map();
  for (const ownership of [
    ...effectiveRouteInventory,
    ...topLevelTargetSplitInventory
  ]) {
    if (ownership.currentOwner === ownership.owner) continue;
    const key = `${ownership.currentOwner}|${ownership.owner}`;
    aggregateClosureEdgeMap.set(key, {
      currentOwner: ownership.currentOwner,
      targetOwner: ownership.owner
    });
  }
  const aggregateClosureEdges = [...aggregateClosureEdgeMap.values()].sort(
    (left, right) =>
      `${left.currentOwner}|${left.targetOwner}`.localeCompare(
        `${right.currentOwner}|${right.targetOwner}`
      )
  );
  if (
    aggregateClosureEdges.some(
      (edge) =>
        sliceIndexes.get(edge.currentOwner) === undefined ||
        sliceIndexes.get(edge.targetOwner) === undefined ||
        sliceIndexes.get(edge.currentOwner) >= sliceIndexes.get(edge.targetOwner)
    )
  ) {
    addViolation(violations, "slice_plan_aggregate_order_mismatch");
  }
  const forwardDependencyPortEdges = domains
    .flatMap((domain) =>
      domain.targetDependencies.map((dependency) => ({
        dependency,
        dependencyWave: sliceIndexes.get(dependency),
        owner: domain.id,
        ownerWave: sliceIndexes.get(domain.id)
      }))
    )
    .filter(
      (edge) =>
        edge.ownerWave !== undefined &&
        edge.dependencyWave !== undefined &&
        edge.dependencyWave > edge.ownerWave
    )
    .map((edge) => ({
      currentImportCount:
        currentDependencyEdges.find(
          (dependency) =>
            dependency.from === edge.owner &&
            dependency.to === edge.dependency
        )?.count ?? 0,
      dependency: edge.dependency,
      dependencyWave: edge.dependencyWave + 1,
      owner: edge.owner,
      ownerWave: edge.ownerWave + 1
    }))
    .sort((left, right) =>
      `${String(left.ownerWave).padStart(2, "0")}|${left.owner}|${left.dependency}`.localeCompare(
        `${String(right.ownerWave).padStart(2, "0")}|${right.owner}|${right.dependency}`
      )
    );
  const forwardDependencyImports = forwardDependencyPortEdges.reduce(
    (total, edge) => total + edge.currentImportCount,
    0
  );
  if (
    forwardDependencyPortEdges.length > forwardDependencyMaxPortEdges ||
    forwardDependencyImports > forwardDependencyMaxImports
  ) {
    addViolation(violations, "slice_plan_dependency_order_regression");
  }
  for (const edge of forwardDependencyPortEdges) {
    perDomain[edge.owner].forwardDependencyPortEdges += 1;
    perDomain[edge.owner].forwardDependencyImports += edge.currentImportCount;
  }
  const forwardPortPlan = manifest.forwardPortPlan ?? [];
  const forwardPortPlanByKey = new Map(
    forwardPortPlan.map((port) => [`${port.owner}|${port.dependency}`, port])
  );
  const expectedForwardPortKeys = forwardDependencyPortEdges
    .map((edge) => `${edge.owner}|${edge.dependency}`)
    .sort();
  const actualForwardPortKeys = [...forwardPortPlanByKey.keys()].sort();
  const runtimeSourceByPath = new Map(
    input.runtimeSources.map((entry) => [normalizedPath(entry.path), entry.source])
  );
  const behaviorTestSourceByPath = new Map(
    [
      { path: workerTestPath, source: input.workerTestSource },
      ...input.runtimeTestSources,
      ...packageIntegrationSources,
      ...crossRuntimeBehaviorTestSources
    ].map((entry) => [normalizedPath(entry.path), entry.source])
  );
  const forwardPortContractRecords = [];
  if (
    forwardPortPlanByKey.size !== forwardPortPlan.length ||
    JSON.stringify(actualForwardPortKeys) !== JSON.stringify(expectedForwardPortKeys)
  ) {
    addViolation(violations, "forward_port_contract_invalid");
  }
  for (const port of forwardPortPlan) {
    const dependency = domains.find((domain) => domain.id === port.dependency);
    const targetPath = normalizedPath(port.targetPath ?? "");
    const testPath = normalizedPath(port.testPath ?? "");
    const exportNames = Array.isArray(port.exportNames) ? port.exportNames : [];
    const structurallyValid = Boolean(
      domainIds.has(port.owner) &&
        dependency &&
        ["frozen", "planned"].includes(port.state) &&
        targetPath.startsWith(`${dependency.targetRoot}/`) &&
        targetPath.endsWith(".ts") &&
        testPath.startsWith(`${dependency.targetRoot}/`) &&
        testPath.endsWith(".test.ts") &&
        exportNames.length > 0 &&
        new Set(exportNames).size === exportNames.length &&
        exportNames.every((name) => /^[A-Za-z_$][A-Za-z0-9_$]*$/u.test(name))
    );
    if (!structurallyValid) {
      addViolation(violations, "forward_port_contract_invalid");
      continue;
    }
    let frozenDigest;
    if (port.state === "frozen") {
      const source = runtimeSourceByPath.get(targetPath);
      const testSource = behaviorTestSourceByPath.get(testPath);
      const exported = source ? exportedNamesFromSource(targetPath, source) : undefined;
      frozenDigest =
        source && testSource
          ? digest([
              `${targetPath}|${sha256(source)}`,
              `${testPath}|${sha256(testSource)}`,
              ...exportNames.map((name) => `export|${name}`)
            ])
          : undefined;
      if (
        !source ||
        !testSource ||
        !exported?.syntaxValid ||
        exportNames.some((name) => !exported.names.has(name)) ||
        port.expectedDigest !== frozenDigest
      ) {
        addViolation(violations, "forward_port_contract_invalid");
      }
    } else if (port.expectedDigest !== undefined) {
      addViolation(violations, "forward_port_contract_invalid");
    }
    forwardPortContractRecords.push(
      `${port.owner}|${port.dependency}|${port.state}|${targetPath}|${exportNames.join(",")}|${testPath}|${frozenDigest ?? "planned"}`
    );
  }
  if (digest(forwardPortContractRecords) !== approvedForwardPortPlanDigest) {
    addViolation(violations, "forward_port_contract_invalid");
  }

  const closedSliceOwners = (manifest.slicePlan ?? [])
    .filter((slice) => slice.state === "closed")
    .map((slice) => slice.owner)
    .sort();
  if (
    JSON.stringify(closedSliceOwners) !==
      JSON.stringify(approvedClosedSliceOwners)
  ) {
    addViolation(violations, "slice_plan_state_policy_drift");
  }
  let sliceProjectedLines = input.workerSource.split("\n").length;
  const sliceLedger = [];
  const closedSliceContractRecords = [];
  for (const [index, slice] of (manifest.slicePlan ?? []).entries()) {
    const ownedLines = perDomain[slice.owner]
      ? perDomain[slice.owner].topLevelLines + perDomain[slice.owner].registrarLines
      : 0;
    if (
      !["closed", "pending"].includes(slice.state) ||
      !Number.isInteger(slice.replacementLines) ||
      slice.replacementLines < 0 ||
      slice.replacementLines > 64 ||
      (slice.state === "pending" && ownedLines <= slice.replacementLines)
    ) {
      addViolation(violations, "slice_plan_line_budget_exceeded");
    }
    if (slice.state === "closed") {
      const ownerDefinition = domains.find((domain) => domain.id === slice.owner);
      const evidence = slice.closedEvidence;
      const targetSourcePaths = Array.isArray(evidence?.targetSourcePaths)
        ? evidence.targetSourcePaths.map(normalizedPath).sort()
        : [];
      const contractTestPaths = Array.isArray(evidence?.contractTestPaths)
        ? evidence.contractTestPaths.map(normalizedPath).sort()
        : [];
      const exportedSymbols = Array.isArray(evidence?.exportedSymbols)
        ? evidence.exportedSymbols
        : [];
      const compositionBindings = Array.isArray(evidence?.compositionBindings)
        ? evidence.compositionBindings
        : [];
      const evidenceRecords = [
        ...targetSourcePaths.map(
          (sourcePath) =>
            `source|${sourcePath}|${sha256(runtimeSourceByPath.get(sourcePath) ?? "missing")}`
        ),
        ...contractTestPaths.map(
          (testPath) =>
            `test|${testPath}|${sha256(behaviorTestSourceByPath.get(testPath) ?? "missing")}`
        ),
        ...exportedSymbols.map(
          (symbol) => `export|${normalizedPath(symbol.sourcePath)}|${symbol.name}`
        ),
        ...compositionBindings.map(
          (binding) =>
            `composition|${normalizedPath(binding.sourcePath)}|${binding.imported}|${binding.local}`
        )
      ];
      const evidenceDigest = digest(evidenceRecords);
      let closedEvidenceValid = Boolean(
        ownerDefinition &&
          evidence &&
          targetSourcePaths.length > 0 &&
          contractTestPaths.length > 0 &&
          exportedSymbols.length > 0 &&
          compositionBindings.length > 0 &&
          evidence.expectedDigest === evidenceDigest &&
          ownedLines <= slice.replacementLines
      );
      closedEvidenceValid &&= targetSourcePaths.every(
        (sourcePath) =>
          sourcePath.startsWith(`${ownerDefinition.targetRoot}/`) &&
          runtimeSourceByPath.has(sourcePath) &&
          runtimeOwners.get(sourcePath) === slice.owner
      );
      closedEvidenceValid &&= contractTestPaths.every(
        (testPath) =>
          testPath.startsWith(`${ownerDefinition.targetRoot}/`) &&
          behaviorTestSourceByPath.has(testPath) &&
          expectedBehaviorTestPaths.includes(testPath)
      );
      closedEvidenceValid &&= exportedSymbols.every((symbol) => {
        const sourcePath = normalizedPath(symbol.sourcePath);
        const source = runtimeSourceByPath.get(sourcePath);
        const exported = source ? exportedNamesFromSource(sourcePath, source) : undefined;
        return Boolean(
          targetSourcePaths.includes(sourcePath) &&
            exported?.syntaxValid &&
            exported.names.has(symbol.name)
        );
      });
      closedEvidenceValid &&= compositionBindings.every((binding) => {
        const sourcePath = normalizedPath(binding.sourcePath);
        return statements.some((statement) => {
          if (
            !ts.isImportDeclaration(statement) ||
            importedPathForStatement(statement, availableRuntimePaths) !== sourcePath ||
            !statement.importClause?.namedBindings ||
            !ts.isNamedImports(statement.importClause.namedBindings)
          ) {
            return false;
          }
          return statement.importClause.namedBindings.elements.some(
            (element) =>
              (element.propertyName?.text ?? element.name.text) === binding.imported &&
              element.name.text === binding.local
          );
        });
      });
      if (
        forwardPortPlan.some(
          (port) => port.owner === slice.owner && port.state !== "frozen"
        )
      ) {
        closedEvidenceValid = false;
      }
      if (!closedEvidenceValid) {
        addViolation(violations, "slice_plan_closed_evidence_missing");
      }
      closedSliceContractRecords.push(
        `${slice.owner}|${evidenceDigest}|${closedEvidenceValid}`
      );
    } else {
      if (slice.closedEvidence !== undefined) {
        addViolation(violations, "slice_plan_closed_evidence_missing");
      }
      sliceProjectedLines =
        sliceProjectedLines - ownedLines + slice.replacementLines;
    }
    sliceLedger.push({
      index: index + 1,
      netReduction:
        slice.state === "pending" ? ownedLines - slice.replacementLines : 0,
      ownedLines,
      owner: slice.owner,
      projectedEntrypointLines: sliceProjectedLines,
      replacementLines: slice.replacementLines,
      state: slice.state
    });
  }
  const projectedEntrypointLines = sliceProjectedLines;
  if (projectedEntrypointLines > manifest.baseline.entrypointLineBudget) {
    addViolation(violations, "slice_plan_line_budget_exceeded");
  }

  const dependencyRecords = targetDependencyRecords;
  const compositionControlFlowDigest = digest(compositionControlFlowRecords);
  if (compositionControlFlowDigest !== approvedCompositionControlFlowDigest) {
    addViolation(violations, "composition_control_flow_policy_drift");
  }
  const controlFlowRecords = [
    ...domains.flatMap((domain) =>
      domain.controls.map((control) => `${domain.id}|${control}`)
    ),
    ...(manifest.enterpriseControlGates ?? []).flatMap((entry) =>
      entry.scripts.map(
        (script) =>
          `${entry.control}|${script}|${packageScripts[script] ?? "missing"}`
      )
    )
  ];
  const computedDigests = {
    aggregateClosureOrder: digest(
      aggregateClosureEdges.map(
        (edge) =>
          `${edge.currentOwner}|${edge.targetOwner}|${sliceIndexes.get(edge.currentOwner)}|${sliceIndexes.get(edge.targetOwner)}`
      )
    ),
    compositionControlFlow: compositionControlFlowDigest,
    controlFlowOwnership: digest(controlFlowRecords),
    crossRuntimeBehaviorTestOwnership: digest(
      crossRuntimeBehaviorTestRecords
    ),
    currentDependencyOwnership: digest(
      currentDependencyEdges.map(
        (edge) => `${edge.from}|${edge.to}|${edge.count}|${edge.allowed}`
      )
    ),
    closedSliceContracts: digest(closedSliceContractRecords),
    dependencyEdges: digest(dependencyRecords),
    domainPolicy: currentDomainPolicyDigest,
    effectiveRouteOwnership: digest(effectiveRouteRecords),
    forwardDependencyPorts: digest(
      forwardDependencyPortEdges.map(
        (edge) =>
          `${edge.owner}|${edge.ownerWave}|${edge.dependency}|${edge.dependencyWave}|${edge.currentImportCount}`
      )
    ),
    forwardPortContracts: digest(forwardPortContractRecords),
    gateWiring: digest(gateWiringRecords),
    integrationTestOwnership: digest(integrationRecords),
    openApiOwnership: digest(openApiRecords),
    requestExecution: digest(requestExecutionRecords),
    registrarOwnership: digest(registrarRecords),
    routeControlFlow: digest(routeInventoryEvidence.controlFlowRecords),
    routeControlProofs: digest(routeControlProofRecords),
    runtimeGraph: digest(runtimeGraph.edgeRecords),
    runtimeSourceOwnership: digest(runtimeOwnershipRecords),
    sideEffectOwnership: digest(sideEffectRecords),
    slicePlan: digest(
      sliceLedger.map(
        (slice) =>
          `${slice.index}|${slice.owner}|${slice.state}|${slice.ownedLines}|${slice.replacementLines}|${slice.projectedEntrypointLines}`
      )
    ),
    sqlOwnership: digest(sqlRecords),
    topLevelTargetSplits: digest(topLevelTargetSplitRecords),
    topLevelOwnership: digest(topLevelOwnershipRecords),
    verifierOwnership: digest(verifierRecords),
    workerControlProofs: digest(workerControlProofRecords)
  };
  if (
    computedDigests.crossRuntimeBehaviorTestOwnership !==
    approvedCrossRuntimeBehaviorTestOwnershipDigest
  ) {
    addViolation(violations, "cross_runtime_behavior_test_ownership_drift");
  }
  for (const [name, actual] of Object.entries(computedDigests)) {
    if (manifest.expectedDigests?.[name] !== actual) {
      addViolation(violations, "ownership_digest_mismatch");
    }
  }

  const evidence = {
    aggregateClosureEdges: aggregateClosureEdges.length,
    behaviorTestFiles: expectedBehaviorTestPaths.length,
    closedSlices: closedSliceOwners.length,
    currentDependencyDebtEdges: currentDependencyDebtEdges.length,
    currentDependencyDebtImports,
    currentDependencyEdges: currentDependencyEdges.length,
    currentDependencyImports: currentDependencyEdges.reduce(
      (total, edge) => total + edge.count,
      0
    ),
    crossRuntimeBehaviorTestFiles: crossRuntimeBehaviorTestSources.length,
    directModuleTests: input.runtimeTestSources.filter((testSource) =>
      runtimeSourcePaths.has(runtimePathForDirectTest(testSource.path))
    ).length,
    directRuntimeModules: [...runtimeSourcePaths].filter((sourcePath) =>
      sourcePath.startsWith("cloudflare/api-worker/") &&
      directTestPathForRuntime(sourcePath)
    ).length,
    domains: domains.length,
    effectiveRoutes: routeInventoryEvidence.effectiveRoutes.length,
    enterpriseGateWiringOccurrences:
      readinessGate.records.length + workflowGate.records.length,
    executedDenialTests: executedDenialTestTitles.length,
    executedRequestTargets: requestExecutionContract.targetCount ?? 0,
    executedRouteCoverage: executedRouteKeys.length,
    fallbackIntegrationTests,
    forwardDependencyImports,
    forwardDependencyPortEdges: forwardDependencyPortEdges.length,
    forwardPortContracts: forwardPortPlan.length,
    integrationRequestTargets: integrationCases.reduce(
      (total, testCase) => total + testCase.requestTargets.length,
      0
    ),
    integrationTestFiles: integrationTestSources.length,
    integrationTests: integrationTitles.length,
    openApiOperations: operations.length,
    overlapping,
    projectedEntrypointLines,
    registrarCalls: registrarRecords.length,
    routeDeclarations: routeInventoryEvidence.declarations.length,
    routeControlProofs: routeControlProofRecords.length,
    routeDerivedIntegrationTests,
    routeTargetOverrides: matchedRouteTargetOverrides.size,
    runtimeEdges: runtimeGraph.edgeRecords.length,
    runtimeSources: runtimeSourcePaths.size,
    sideEffectOperations: sideEffectOperations.length,
    sqlDeclarations,
    topLevelTargetSplits: (manifest.topLevelTargetSplits ?? []).length,
    topLevelStatements: statements.length,
    unowned,
    verifierChecks: input.verifierChecks.length,
    workerOnlyRoutes: matchedWorkerOnlyRoutes.size,
    workerControlProofs: workerControlProofRecords.length,
    workerLines: input.workerSource.split("\n").length
  };
  for (const [name, expected] of Object.entries(manifest.baseline ?? {})) {
    const evidenceName = name === "entrypointLineBudget" ? undefined : name;
    if (evidenceName && evidence[evidenceName] !== expected) {
      const code = [
        "fallbackIntegrationTests",
        "integrationRequestTargets",
        "integrationTests",
        "routeDerivedIntegrationTests"
      ].includes(name)
        ? "integration_test_ownership_drift"
        : [
            "currentDependencyDebtEdges",
            "currentDependencyDebtImports",
            "currentDependencyEdges",
            "currentDependencyImports"
          ].includes(name)
          ? "current_dependency_debt_drift"
        : ["forwardDependencyImports", "forwardDependencyPortEdges"].includes(name)
          ? "slice_plan_dependency_order_regression"
        : ["behaviorTestFiles", "integrationTestFiles"].includes(name)
          ? "integration_test_execution_drift"
        : name === "verifierChecks"
          ? "verifier_ownership_drift"
          : name === "sideEffectOperations"
            ? "side_effect_ownership_drift"
            : name === "sqlDeclarations"
              ? "sql_ownership_drift"
              : name === "topLevelTargetSplits"
                ? "top_level_target_split_drift"
              : name === "registrarCalls"
                ? "registrar_ownership_mismatch"
                : name === "routeTargetOverrides"
                  ? "route_target_ownership_drift"
                : "baseline_inventory_drift";
      addViolation(violations, code);
    }
  }

  violations.sort();
  const runtimeSourceInventory = [...runtimeOwners.entries()]
    .map(([sourcePath, owner]) => ({
      directTestPath: sourcePath.startsWith("cloudflare/api-worker/")
        ? directTestPathForRuntime(sourcePath)
        : undefined,
      owner,
      path: sourcePath
    }))
    .sort((left, right) => left.path.localeCompare(right.path));
  return {
    computedDigests,
    evidence,
    inventories: {
      aggregateClosureEdges,
      crossRuntimeBehaviorTests: crossRuntimeBehaviorTestInventory,
      currentDependencyDebtEdges,
      currentDependencyEdges,
      effectiveRoutes: effectiveRouteInventory,
      forwardDependencyPortEdges,
      forwardPortContracts: forwardPortPlan,
      integrationTests: integrationTestInventory,
      openApiOperations: openApiInventory,
      registrars: registrarInventory,
      routeControlProofs: routeControlProofInventory,
      runtimeEdges: runtimeGraph.edgeRecords,
      runtimeSources: runtimeSourceInventory,
      sideEffectOperations: sideEffectInventory,
      sliceLedger,
      sqlDeclarations: sqlInventory,
      topLevelTargetSplits: topLevelTargetSplitInventory,
      topLevelStatements: topLevelInventory,
      verifierChecks: verifierInventory
    },
    perDomain,
    valid: violations.length === 0,
    violations
  };
}

export async function loadCloudflareApiWorkerDomainOwnershipFixtureInput(rootDir) {
  const manifest = await fs
    .readFile(path.join(rootDir, manifestPath), "utf8")
    .then(JSON.parse);
  const crossRuntimeBehaviorOwnerEntries = Array.isArray(
    manifest.crossRuntimeBehaviorTestOwners
  )
    ? manifest.crossRuntimeBehaviorTestOwners
    : [];
  const crossRuntimeBehaviorPaths = crossRuntimeBehaviorOwnerEntries.map(
    (entry) => canonicalCrossRuntimeBehaviorTestPath(entry?.sourcePath)
  );
  if (
    crossRuntimeBehaviorPaths.some((sourcePath) => sourcePath === undefined) ||
    new Set(crossRuntimeBehaviorPaths).size !== crossRuntimeBehaviorPaths.length
  ) {
    throw new Error(
      "Cross-runtime Worker behavior test ownership paths must be canonical and unique"
    );
  }
  const [
    workerSource,
    workerTestSource,
    runtimeSources,
    testSources,
    packageTestSources,
    sideEffectPolicy,
    openApi,
    packageJson,
    productionReadinessSource,
    workflowSource,
    requestExecutionContract,
    requestTraceContractSource,
    requestTraceTestSetupSource,
    requestTraceGlobalSetupSource,
    vitestConfigSource,
    workerVerifierSource,
    discoveredRuntimeSourceRecords,
    workerVerifierInputRecords,
    crossRuntimeBehaviorTestSources
  ] = await Promise.all([
    fs.readFile(path.join(rootDir, workerPath), "utf8"),
    fs.readFile(path.join(rootDir, workerTestPath), "utf8"),
    loadRuntimeSources(rootDir),
    runtimeTestSources(rootDir),
    packageIntegrationTestSources(rootDir),
    fs.readFile(path.join(rootDir, sideEffectPolicyPath), "utf8").then(JSON.parse),
    fs.readFile(path.join(rootDir, openApiPath), "utf8").then(JSON.parse),
    fs.readFile(path.join(rootDir, "package.json"), "utf8").then(JSON.parse),
    fs.readFile(
      path.join(rootDir, "scripts/verify/enterprise-production-readiness.mjs"),
      "utf8"
    ),
    fs.readFile(path.join(rootDir, ".github/workflows/enterprise-readiness.yml"), "utf8"),
    fs
      .readFile(path.join(rootDir, requestExecutionContractPath), "utf8")
      .then(JSON.parse),
    fs.readFile(path.join(rootDir, requestTraceContractPath), "utf8"),
    fs.readFile(path.join(rootDir, requestTraceTestSetupPath), "utf8"),
    fs.readFile(path.join(rootDir, requestTraceGlobalSetupPath), "utf8"),
    fs.readFile(path.join(rootDir, vitestConfigPath), "utf8"),
    fs.readFile(
      path.join(rootDir, "scripts/verify/cloudflare-api-worker-contract.mjs"),
      "utf8"
    ),
    discoveredWorkerRuntimeSources(rootDir),
    cloudflareApiWorkerOwnershipPrerequisiteRecords(rootDir),
    Promise.all(
      crossRuntimeBehaviorPaths.map(async (sourcePath) => ({
        path: sourcePath,
        source: await fs.readFile(path.join(rootDir, sourcePath), "utf8")
      }))
    )
  ]);
  const currentWorkerVerifierPrerequisiteDigest = digest(
    workerVerifierInputRecords.map((record) => `${record.path}|${record.sha256}`)
  );
  const representativeRuntimeSourceByOwner = new Map([
    ["P00-edge-composition", workerPath]
  ]);
  for (const runtimeSource of runtimeSources) {
    if (runtimeSource.path === workerPath) continue;
    const owners = (manifest.runtimeModuleRules ?? [])
      .filter((rule) =>
        rule.patterns.some((pattern) => new RegExp(pattern, "u").test(runtimeSource.path))
      )
      .map((rule) => rule.owner);
    if (owners.length === 1 && !representativeRuntimeSourceByOwner.has(owners[0])) {
      representativeRuntimeSourceByOwner.set(owners[0], runtimeSource.path);
    }
  }
  const aggregateVerifierChecks = new Set(
    manifest.aggregateVerifierChecks ?? []
  );
  const noDetailVerifierChecks = new Set(
    manifest.verifierChecksWithoutRuntimeDetails ?? []
  );
  const aggregateRuntimeSources = [
    ...representativeRuntimeSourceByOwner.values()
  ];
  const behaviorTestPaths = [
    workerTestPath,
    ...testSources.map((testSource) => testSource.path),
    ...packageTestSources.map((testSource) => testSource.path),
    ...crossRuntimeBehaviorTestSources.map((testSource) => testSource.path)
  ].sort();
  const fixtureExecutedAssertionEvidence = fixtureAssertionEvidence([
    { path: workerTestPath, source: workerTestSource },
    ...testSources,
    ...packageTestSources,
    ...crossRuntimeBehaviorTestSources
  ]);
  return {
    crossRuntimeBehaviorTestSources,
    discoveredRuntimeSourceRecords,
    executedAssertionEvidence: fixtureExecutedAssertionEvidence,
    manifest,
    openApi,
    packageJson,
    packageIntegrationTestSources: packageTestSources,
    productionReadinessSource,
    requestExecutionContract,
    requestTraceContractSource,
    requestTraceGlobalSetupSource,
    requestTraceTestSetupSource,
    runtimeSources,
    runtimeTestSources: testSources,
    sideEffectPolicy,
    verifierChecks: (manifest.verifierCheckOwners ?? []).map((entry) => ({
      details: noDetailVerifierChecks.has(entry.name)
        ? {}
        : aggregateVerifierChecks.has(entry.name)
          ? {
              runtimeSources: aggregateRuntimeSources,
              assertionEvidence:
                entry.name === "cloudflare-api-worker-behavior-tests"
                  ? fixtureExecutedAssertionEvidence
                  : undefined,
              testCommandPaths:
                entry.name === "cloudflare-api-worker-behavior-tests"
                  ? behaviorTestPaths
                  : undefined
            }
          : {
              runtimeSource:
                representativeRuntimeSourceByOwner.get(entry.owner) ??
                "__missing_runtime_owner__"
            },
      name: entry.name,
      status: "passed"
    })),
    workerVerifierSource,
    workerVerifierSummary: {
      failed: 0,
      ok: true,
      passed: (manifest.verifierCheckOwners ?? []).length,
      total: (manifest.verifierCheckOwners ?? []).length
    },
    workerVerifierStability: {
      afterDigest: currentWorkerVerifierPrerequisiteDigest,
      beforeDigest: currentWorkerVerifierPrerequisiteDigest,
      stable: true
    },
    currentWorkerVerifierPrerequisiteDigest,
    workerVerifierReportPrerequisiteDigest:
      currentWorkerVerifierPrerequisiteDigest,
    workerSource,
    workerTestSource,
    workerVerifierInputRecords,
    vitestConfigSource,
    workflowSource
  };
}

export async function loadCloudflareApiWorkerDomainOwnershipInput(
  rootDir,
  options = {}
) {
  const [input, verifierReport] = await Promise.all([
    loadCloudflareApiWorkerDomainOwnershipFixtureInput(rootDir),
    options.workerVerifierReport ??
      fs
        .readFile(path.join(rootDir, workerVerifierReportPath), "utf8")
        .then(JSON.parse)
  ]);
  const reportChecks = Array.isArray(verifierReport.checks)
    ? verifierReport.checks
    : [];
  const failedReportChecks = reportChecks.filter(
    (check) => check?.status !== "passed"
  );
  const reportCheckNames = reportChecks.map((check) => check?.name);
  if (
    verifierReport.ok !== true ||
    verifierReport.ownershipInputsStable !== true ||
    verifierReport.ownershipPrerequisiteDigestBefore !==
      verifierReport.ownershipPrerequisiteDigest ||
    verifierReport.ownershipPrerequisiteDigestAfter !==
      verifierReport.ownershipPrerequisiteDigest ||
    failedReportChecks.length !== 0 ||
    reportCheckNames.some((name) => typeof name !== "string" || !name) ||
    new Set(reportCheckNames).size !== reportCheckNames.length ||
    verifierReport.summary?.failed !== failedReportChecks.length ||
    verifierReport.summary?.passed !==
      reportChecks.length - failedReportChecks.length ||
    verifierReport.summary?.total !== reportChecks.length
  ) {
    throw new Error(
      "Cloudflare API Worker verifier report must be green before ownership analysis"
    );
  }
  const behaviorCheck = verifierReport.checks.find(
    (check) => check.name === "cloudflare-api-worker-behavior-tests"
  );
  const executedRequestTrace = behaviorCheck?.details?.requestTrace;
  if (
    behaviorCheck?.status !== "passed" ||
    executedRequestTrace?.executionMode !== "vitest-setup-runtime" ||
    executedRequestTrace?.traceChannel !== "hmac-sha256-v1" ||
    executedRequestTrace?.valid !== true ||
    !Array.isArray(executedRequestTrace.targets)
  ) {
    throw new Error(
      "Cloudflare API Worker verifier report must contain runtime request trace evidence"
    );
  }
  return {
    ...input,
    executedAssertionEvidence: behaviorCheck.details.assertionEvidence,
    executedRequestTrace,
    verifierChecks: verifierReport.checks.map((check) => ({
      details: check.details ?? {},
      name: check.name,
      status: check.status
    })),
    workerVerifierSummary: {
      ...verifierReport.summary,
      ok: verifierReport.ok
    },
    workerVerifierStability: {
      afterDigest: verifierReport.ownershipPrerequisiteDigestAfter,
      beforeDigest: verifierReport.ownershipPrerequisiteDigestBefore,
      stable: verifierReport.ownershipInputsStable
    },
    workerVerifierReportPrerequisiteDigest:
      verifierReport.ownershipPrerequisiteDigest
  };
}

async function main() {
  const rootDir = process.cwd();
  const ownershipPrerequisiteRecordsBefore =
    await cloudflareApiWorkerOwnershipPrerequisiteRecords(rootDir);
  const ownershipPrerequisiteDigestBefore = digest(
    ownershipPrerequisiteRecordsBefore.map(
      (record) => `${record.path}|${record.sha256}`
    )
  );
  const input = await loadCloudflareApiWorkerDomainOwnershipInput(rootDir);
  const result = analyzeCloudflareApiWorkerDomainOwnership(input);
  const ownershipPrerequisiteRecordsAfter =
    await cloudflareApiWorkerOwnershipPrerequisiteRecords(rootDir);
  const ownershipPrerequisiteDigestAfter = digest(
    ownershipPrerequisiteRecordsAfter.map(
      (record) => `${record.path}|${record.sha256}`
    )
  );
  const ownershipInputsStable = Boolean(
    workerOwnershipInputSnapshotsMatch(
      ownershipPrerequisiteRecordsBefore,
      ownershipPrerequisiteRecordsAfter
    ) &&
      input.currentWorkerVerifierPrerequisiteDigest ===
        ownershipPrerequisiteDigestBefore
  );
  const outputViolations = [...result.violations];
  if (!ownershipInputsStable) {
    addViolation(outputViolations, "ownership_input_snapshot_changed");
  }
  outputViolations.sort();
  const output = {
    computedDigests: result.computedDigests,
    evidence: result.evidence,
    generatedAt: new Date().toISOString(),
    inventories: result.inventories,
    ok: result.valid && ownershipInputsStable,
    ownershipInputsStable,
    ownershipPrerequisiteDigest: ownershipPrerequisiteDigestBefore,
    ownershipPrerequisiteDigestAfter,
    ownershipPrerequisiteDigestBefore,
    perDomain: result.perDomain,
    reportPath,
    schema: "digentra-cloudflare-api-worker-domain-ownership-v1",
    violations: outputViolations
  };
  await fs.mkdir(path.join(rootDir, "work"), { recursive: true });
  await fs.writeFile(
    path.join(rootDir, reportPath),
    `${JSON.stringify(output, null, 2)}\n`,
    "utf8"
  );
  console.log(
    JSON.stringify(
      {
        evidence: output.evidence,
        ok: output.ok,
        reportPath: output.reportPath,
        violations: output.violations
      },
      null,
      2
    )
  );
  if (!output.ok) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
