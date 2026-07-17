import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import ts from "typescript";

const execFileAsync = promisify(execFile);
const rootDir = process.cwd();
const packagePath = path.join(rootDir, "package.json");
const workflowPath = path.join(rootDir, ".github", "workflows", "enterprise-readiness.yml");
const wranglerApiConfigPath = path.join(rootDir, "wrangler.api.jsonc");
const wranglerEdgeConfigPath = path.join(rootDir, "wrangler.jsonc");
const apiWorkerSourcePath = path.join(rootDir, "cloudflare", "api-worker.ts");
const runtimeGuardsSourcePath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "runtimeGuards.ts"
);
const workerConfigSourcePath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "workerConfig.ts"
);
const responsePrimitivesSourcePath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "responsePrimitives.ts"
);
const configPrimitivesSourcePath = path.join(
  rootDir,
  "cloudflare",
  "api-worker",
  "configPrimitives.ts"
);
const reportPath = path.join(rootDir, "work", "cloudflare-remote-resources-report.json");
const checkCurrentEnv = process.argv.includes("--current-env");

const requiredApiWorkerSecretNames = [
  "ENTERPRISE_METRICS_ACCESS_TOKEN"
];

const conditionalApiWorkerSecretRules = [
  {
    flag: "ENABLE_WORKER_INVITATION_CREATE_WRITE_MODEL",
    secretName: "ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY"
  },
  {
    flag: "ENABLE_WORKER_IDP_DIRECTORY_WEBHOOK_WRITE_MODEL",
    secretName: "ENTERPRISE_IDP_WEBHOOK_SECRET_ENCRYPTION_KEY"
  },
  {
    flag: "ENABLE_WORKER_AI_MEDIA_ASSET_ACCESS_READ_MODEL",
    secretName: "ENTERPRISE_MEDIA_STORAGE_SECRET_ACCESS_KEY"
  },
  {
    flag: "ENABLE_WORKER_AI_MEDIA_ASSET_LIFECYCLE_WRITE_MODEL",
    secretName: "ENTERPRISE_MEDIA_STORAGE_SECRET_ACCESS_KEY"
  },
  {
    flag: "ENABLE_WORKER_AI_MEDIA_ASSETS_READ_MODEL",
    secretName: "ENTERPRISE_MEDIA_STORAGE_SECRET_ACCESS_KEY"
  }
];

const forbiddenApiWorkerSecretNames = [
  "CLERK_SECRET_KEY",
  "DATABASE_URL",
  "DATABASE_MIGRATION_URL",
  "DATABASE_BACKUP_URL",
  "DATABASE_BACKUP_ENCRYPTION_KEY",
  "ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET",
  "OPENAI_API_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_GENERATIVE_AI_API_KEY",
  "FAL_KEY",
  "ENTERPRISE_SESSION_TOKEN_SECRET"
];

const expectedScripts = new Map([
  [
    "verify:cloudflare-remote-resources",
    "node scripts/verify/cloudflare-remote-resources-contract.mjs"
  ],
  [
    "verify:cloudflare-remote-resources:env",
    "node scripts/verify/cloudflare-remote-resources-contract.mjs --current-env"
  ]
]);

const requiredWorkflowTokens = [
  "REQUIRE_CLOUDFLARE_REMOTE_RESOURCE_EVIDENCE: \"true\"",
  "Upload Cloudflare API Worker production version",
  "node scripts/deploy/write-cloudflare-api-worker-secrets-file.mjs \"$secrets_file\"",
  "--secrets-file \"$secrets_file\"",
  "npm run verify:cloudflare-remote-resources:env",
  "work/cloudflare-remote-resources-report.json"
];

function stripJsonComments(source) {
  let output = "";
  let inString = false;
  let quote = "";
  let escaped = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    const next = source[index + 1];

    if (inString) {
      output += char;

      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === quote) {
        inString = false;
        quote = "";
      }

      continue;
    }

    if (char === "\"" || char === "'") {
      inString = true;
      quote = char;
      output += char;
      continue;
    }

    if (char === "/" && next === "/") {
      while (index < source.length && source[index] !== "\n") {
        index += 1;
      }
      output += "\n";
      continue;
    }

    if (char === "/" && next === "*") {
      index += 2;
      while (index < source.length && !(source[index] === "*" && source[index + 1] === "/")) {
        index += 1;
      }
      index += 1;
      continue;
    }

    output += char;
  }

  return output;
}

function stripAnsi(value) {
  return String(value ?? "").replace(/\u001b\[[0-9;]*m/gu, "");
}

function excerpt(value, limit = 1600) {
  const clean = stripAnsi(value);

  return clean.length > limit ? clean.slice(-limit) : clean;
}

function envFlagEnabled(value) {
  return ["1", "true", "yes", "enabled", "require", "required"].includes(
    value?.trim().toLowerCase() ?? ""
  );
}

function passed(name, details = {}) {
  return {
    details,
    name,
    required: true,
    status: "passed"
  };
}

function failed(name, details = {}) {
  return {
    details,
    name,
    required: true,
    status: "failed"
  };
}

function skipped(name, details = {}) {
  return {
    details,
    name,
    required: false,
    status: "skipped"
  };
}

function cloudflareRemoteResourceEvidenceRequired(env = process.env) {
  return (
    checkCurrentEnv ||
    envFlagEnabled(env.REQUIRE_CLOUDFLARE_REMOTE_RESOURCE_EVIDENCE) ||
    env.APP_ENV?.trim().toLowerCase() === "production" ||
    env.NODE_ENV?.trim().toLowerCase() === "production" ||
    env.CLOUDFLARE_ENV?.trim().toLowerCase() === "production" ||
    env.DEPLOYMENT_TARGET?.trim().toLowerCase() === "cloudflare-production" ||
    (
      env.DEPLOYMENT_TARGET?.trim().toLowerCase() === "cloudflare" &&
      (
        env.APP_ENV?.trim().toLowerCase() === "production" ||
        env.NODE_ENV?.trim().toLowerCase() === "production" ||
        env.CLOUDFLARE_ENV?.trim().toLowerCase() === "production"
      )
    )
  );
}

async function readJsonc(filePath) {
  return JSON.parse(stripJsonComments(await fs.readFile(filePath, "utf8")));
}

async function runWrangler(args) {
  try {
    const { stdout, stderr } = await execFileAsync("npx", ["wrangler", ...args], {
      cwd: rootDir,
      env: {
        ...process.env,
        CLOUDFLARE_ENV: "production"
      },
      maxBuffer: 1024 * 1024 * 4
    });

    return {
      exitCode: 0,
      stderr,
      stdout
    };
  } catch (error) {
    return {
      exitCode: typeof error.code === "number" ? error.code : 1,
      stderr: error.stderr ?? "",
      stdout: error.stdout ?? ""
    };
  }
}

function parseWranglerJson(stdout) {
  const clean = stripAnsi(stdout);
  const start = clean.indexOf("{");
  const end = clean.lastIndexOf("}");

  if (start === -1 || end === -1 || end <= start) {
    return undefined;
  }

  try {
    return JSON.parse(clean.slice(start, end + 1));
  } catch {
    return undefined;
  }
}

function parseWranglerSecretList(stdout) {
  const clean = stripAnsi(stdout).trim();

  if (!clean) {
    return [];
  }

  const starts = [clean.indexOf("["), clean.indexOf("{")].filter((index) => index !== -1);
  const start = starts.length ? Math.min(...starts) : -1;
  const end = Math.max(clean.lastIndexOf("]"), clean.lastIndexOf("}"));

  if (start === -1 || end === -1 || end <= start) {
    return [];
  }

  try {
    const payload = JSON.parse(clean.slice(start, end + 1));
    const entries = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.secrets)
        ? payload.secrets
        : Array.isArray(payload?.result)
          ? payload.result
          : [];

    return [
      ...new Set(
        entries
          .map((entry) => {
            if (typeof entry === "string") {
              return entry;
            }

            return entry?.name ?? entry?.key ?? entry?.binding ?? entry?.secret_name;
          })
          .filter((entry) => typeof entry === "string" && entry.trim().length > 0)
          .map((entry) => entry.trim())
      )
    ].sort();
  } catch {
    return [];
  }
}

function queueListContains(output, queueName) {
  return stripAnsi(output).split(/\s+/u).includes(queueName);
}

function commandDetails(command, result) {
  return {
    command,
    exitCode: result.exitCode,
    stderr: excerpt(result.stderr),
    stdout: excerpt(result.stdout)
  };
}

function checkPackageScripts(packageJson) {
  const mismatches = [];

  for (const [scriptName, expectedCommand] of expectedScripts.entries()) {
    if (packageJson.scripts?.[scriptName] !== expectedCommand) {
      mismatches.push({
        actual: packageJson.scripts?.[scriptName],
        expected: expectedCommand,
        scriptName
      });
    }
  }

  return mismatches.length
    ? failed("cloudflare-remote-resources-package-scripts", { mismatches })
    : passed("cloudflare-remote-resources-package-scripts", {
        scripts: [...expectedScripts.keys()]
      });
}

function checkWorkflowWiring(workflowSource) {
  const missingTokens = requiredWorkflowTokens.filter((token) => !workflowSource.includes(token));
  const candidateUploadIndex = workflowSource.indexOf(
    "Upload Cloudflare API Worker production version"
  );
  const remoteResourceGateIndex = workflowSource.indexOf("npm run verify:cloudflare-remote-resources:env");

  if (
    candidateUploadIndex === -1 ||
    remoteResourceGateIndex === -1 ||
    remoteResourceGateIndex > candidateUploadIndex
  ) {
    missingTokens.push("cloudflare_remote_resource_gate_before_candidate_upload");
  }

  return missingTokens.length
    ? failed("cloudflare-remote-resources-workflow-wiring", { missingTokens })
    : passed("cloudflare-remote-resources-workflow-wiring", {
        workflow: ".github/workflows/enterprise-readiness.yml"
      });
}

function checkConfigContracts(apiConfig, edgeConfig) {
  const productionApi = apiConfig.env?.production;
  const productionEdge = edgeConfig.env?.production;
  const apiWorkerName = productionApi?.name;
  const edgeWorkerName = productionEdge?.name;
  const hyperdriveBinding = productionApi?.hyperdrive?.find(
    (binding) => binding?.binding === "HYPERDRIVE"
  );
  const producer = productionApi?.queues?.producers?.find(
    (binding) => binding?.binding === "AI_OUTBOX_DISPATCH_QUEUE"
  );
  const consumer = productionApi?.queues?.consumers?.find(
    (entry) => entry?.queue === "digentra-classroom-ai-outbox-dispatch"
  );
  const violations = [];

  if (apiWorkerName !== "digentra-classroom-api-production") {
    violations.push("api_worker_name_mismatch");
  }
  if (edgeWorkerName !== "digentra-classroom-edge-production") {
    violations.push("edge_worker_name_mismatch");
  }
  if (hyperdriveBinding?.id !== "0787991bfd2945038c15ecf606353b4a") {
    violations.push("production_hyperdrive_binding_missing");
  }
  if (producer?.queue !== "digentra-classroom-ai-outbox-dispatch") {
    violations.push("ai_outbox_dispatch_queue_producer_missing");
  }
  if (consumer?.dead_letter_queue !== "digentra-classroom-ai-outbox-dispatch-dlq") {
    violations.push("ai_outbox_dispatch_dlq_consumer_missing");
  }

  return violations.length
    ? failed("cloudflare-remote-resources-config-contract", {
        apiWorkerName,
        edgeWorkerName,
        violations
      })
    : passed("cloudflare-remote-resources-config-contract", {
        apiWorkerName,
        dispatchQueue: producer.queue,
        edgeWorkerName,
        hyperdriveId: hyperdriveBinding.id
      });
}

function expectedApiWorkerSecrets(apiConfig) {
  const productionVars = apiConfig.env?.production?.vars ?? {};
  const expected = new Set(requiredApiWorkerSecretNames);

  for (const rule of conditionalApiWorkerSecretRules) {
    if (productionVars[rule.flag] === "true") {
      expected.add(rule.secretName);
    }
  }

  return [...expected].sort();
}

function staticPropertyName(name) {
  if (!name) return undefined;
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) ||
      ts.isNoSubstitutionTemplateLiteral(name) || ts.isNumericLiteral(name)) {
    return name.text;
  }
  if (ts.isComputedPropertyName(name) &&
      (ts.isStringLiteral(name.expression) ||
        ts.isNoSubstitutionTemplateLiteral(name.expression))) {
    return name.expression.text;
  }
  return undefined;
}

function unwrapExpression(node) {
  while (node && (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) ||
    ts.isTypeAssertionExpression(node) || ts.isSatisfiesExpression(node) ||
    ts.isNonNullExpression(node))) node = node.expression;
  return node;
}

function createSecretOwnershipProgram(
  apiWorkerSource,
  runtimeGuardsSource,
  workerConfigSource,
  responsePrimitivesSource,
  configPrimitivesSource,
  requestObservationSource
) {
  const virtualRoot = path.join(path.sep, "__digentra_worker_secret_contract__");
  const fileNames = {
    apiWorker: path.join(virtualRoot, "cloudflare", "api-worker.ts"),
    configPrimitives: path.join(
      virtualRoot,
      "cloudflare",
      "api-worker",
      "configPrimitives.ts"
    ),
    lib: path.join(virtualRoot, "lib.d.ts"),
    hono: path.join(virtualRoot, "node_modules", "hono", "index.ts"),
    honoSecureHeaders: path.join(
      virtualRoot,
      "node_modules",
      "hono",
      "secure-headers",
      "index.ts"
    ),
    requestPrimitives: path.join(
      virtualRoot,
      "cloudflare",
      "api-worker",
      "requestPrimitives.ts"
    ),
    requestObservation: path.join(
      virtualRoot,
      "cloudflare",
      "api-worker",
      "requestObservation.ts"
    ),
    responsePrimitives: path.join(
      virtualRoot,
      "cloudflare",
      "api-worker",
      "responsePrimitives.ts"
    ),
    runtimeGuards: path.join(
      virtualRoot,
      "cloudflare",
      "api-worker",
      "runtimeGuards.ts"
    ),
    secretTextRedaction: path.join(
      virtualRoot,
      "src",
      "features",
      "enterprise",
      "enterpriseSecretTextRedaction.ts"
    ),
    workerConfig: path.join(
      virtualRoot,
      "cloudflare",
      "api-worker",
      "workerConfig.ts"
    )
  };
  const sources = new Map([
    [fileNames.apiWorker, apiWorkerSource],
    [fileNames.configPrimitives, configPrimitivesSource],
    [
      fileNames.hono,
      "export class Hono { fetch(...input: unknown[]): unknown; " +
        "use(...input: unknown[]): void; }"
    ],
    [
      fileNames.honoSecureHeaders,
      "export function secureHeaders(input?: unknown): unknown;"
    ],
    [
      fileNames.lib,
      "interface Response {}\n" +
        "declare const Response: { new(body?: unknown, init?: unknown): Response };\n" +
        "interface URL { host: string; pathname: string }\n" +
        "declare const URL: { new(value: string): URL };\n" +
        "declare const JSON: { stringify(value: unknown): string };\n" +
        "declare const console: { error(value?: unknown): void; info(value?: unknown): void };\n" +
        "declare const Promise: { resolve(value?: unknown): { then(callback: unknown): unknown } };\n" +
        "declare const Math: { max(...values: number[]): number };\n" +
        "interface Date { toISOString(): string }\n" +
        "declare const Date: { new(): Date; now(): number };\n" +
        "declare const globalThis: Record<string, unknown>;"
    ],
    [
      fileNames.requestPrimitives,
      "export function nonEmptyString(value: unknown): string | undefined;"
    ],
    [fileNames.responsePrimitives, responsePrimitivesSource],
    [fileNames.runtimeGuards, runtimeGuardsSource],
    [fileNames.workerConfig, workerConfigSource]
  ]);
  if (requestObservationSource !== undefined) {
    sources.set(fileNames.requestObservation, requestObservationSource);
    sources.set(
      fileNames.secretTextRedaction,
      "export function redactEnterpriseKnownCredentialText(" +
        "value: string, replacement: string): string;"
    );
  }
  const compilerOptions = {
    module: ts.ModuleKind.ESNext,
    noLib: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.Latest
  };
  const host = ts.createCompilerHost(compilerOptions, true);
  host.fileExists = (fileName) => sources.has(path.normalize(fileName));
  host.readFile = (fileName) => sources.get(path.normalize(fileName));
  host.getCurrentDirectory = () => virtualRoot;
  host.getDefaultLibFileName = () => path.join(virtualRoot, "lib.d.ts");
  host.getDirectories = () => [];
  host.directoryExists = (directoryName) => path.normalize(directoryName).startsWith(virtualRoot);
  host.getSourceFile = (fileName, languageVersion) => {
    const normalized = path.normalize(fileName);
    const source = sources.get(normalized);
    return source === undefined
      ? undefined
      : ts.createSourceFile(normalized, source, languageVersion, true, ts.ScriptKind.TS);
  };
  host.resolveModuleNames = (moduleNames, containingFile) => {
    const normalizedContainingFile = path.normalize(containingFile);
    return moduleNames.map((moduleName) => {
      let resolvedFileName;
      if (normalizedContainingFile === fileNames.apiWorker &&
          moduleName === "hono") {
        resolvedFileName = fileNames.hono;
      } else if (normalizedContainingFile === fileNames.apiWorker &&
          moduleName === "hono/secure-headers") {
        resolvedFileName = fileNames.honoSecureHeaders;
      } else if (normalizedContainingFile === fileNames.apiWorker &&
          moduleName === "./api-worker/runtimeGuards") {
        resolvedFileName = fileNames.runtimeGuards;
      } else if (normalizedContainingFile === fileNames.apiWorker &&
          moduleName === "./api-worker/workerConfig") {
        resolvedFileName = fileNames.workerConfig;
      } else if ((normalizedContainingFile === fileNames.apiWorker &&
          moduleName === "./api-worker/requestPrimitives") ||
          (normalizedContainingFile === fileNames.workerConfig &&
          moduleName === "./requestPrimitives")) {
        resolvedFileName = fileNames.requestPrimitives;
      } else if (normalizedContainingFile === fileNames.workerConfig &&
          moduleName === "./configPrimitives") {
        resolvedFileName = fileNames.configPrimitives;
      } else if (normalizedContainingFile === fileNames.apiWorker &&
          moduleName === "./api-worker/responsePrimitives") {
        resolvedFileName = fileNames.responsePrimitives;
      } else if (normalizedContainingFile === fileNames.apiWorker &&
          moduleName === "./api-worker/requestObservation" &&
          requestObservationSource !== undefined) {
        resolvedFileName = fileNames.requestObservation;
      } else if (normalizedContainingFile === fileNames.requestObservation &&
          moduleName ===
            "../../src/features/enterprise/enterpriseSecretTextRedaction") {
        resolvedFileName = fileNames.secretTextRedaction;
      }

      return resolvedFileName
        ? {
            extension: ts.Extension.Ts,
            isExternalLibraryImport: false,
            resolvedFileName
          }
        : undefined;
    });
  };
  const program = ts.createProgram({
    host,
    options: compilerOptions,
    rootNames: [...sources.keys()]
  });

  return {
    apiWorkerAst: program.getSourceFile(fileNames.apiWorker),
    checker: program.getTypeChecker(),
    configPrimitivesAst: program.getSourceFile(fileNames.configPrimitives),
    libAst: program.getSourceFile(fileNames.lib),
    honoAst: program.getSourceFile(fileNames.hono),
    honoSecureHeadersAst: program.getSourceFile(fileNames.honoSecureHeaders),
    program,
    requestObservationAst: requestObservationSource === undefined
      ? undefined
      : program.getSourceFile(fileNames.requestObservation),
    responsePrimitivesAst: program.getSourceFile(fileNames.responsePrimitives),
    runtimeGuardsAst: program.getSourceFile(fileNames.runtimeGuards),
    workerConfigAst: program.getSourceFile(fileNames.workerConfig)
  };
}

function syntaxValid(program, sourceFile) {
  return Boolean(sourceFile) && program.getSyntacticDiagnostics(sourceFile).length === 0;
}

function topLevelVariable(sourceFile, name) {
  const matches = sourceFile.statements.filter(ts.isVariableStatement)
    .flatMap((statement) => statement.declarationList.declarations)
    .filter((declaration) => ts.isIdentifier(declaration.name) && declaration.name.text === name);
  return matches.length === 1 ? matches[0] : undefined;
}

function topLevelFunction(sourceFile, name) {
  const matches = sourceFile.statements.filter(ts.isFunctionDeclaration).filter((statement) =>
    statement.name?.text === name);
  return matches.length === 1 ? matches[0] : undefined;
}

function topLevelDeclarationsNamed(sourceFile, name) {
  const matches = [];
  for (const statement of sourceFile.statements) {
    if (ts.isVariableStatement(statement)) {
      matches.push(...statement.declarationList.declarations.filter((declaration) =>
        ts.isIdentifier(declaration.name) && declaration.name.text === name));
      continue;
    }
    if ((ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement) ||
        ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement) ||
        ts.isEnumDeclaration(statement) || ts.isModuleDeclaration(statement)) &&
        statement.name && ts.isIdentifier(statement.name) && statement.name.text === name) {
      matches.push(statement);
      continue;
    }
    if (!ts.isImportDeclaration(statement) || !statement.importClause) continue;
    if (statement.importClause.name?.text === name) matches.push(statement.importClause);
    const bindings = statement.importClause.namedBindings;
    if (bindings && ts.isNamespaceImport(bindings) && bindings.name.text === name) {
      matches.push(bindings);
    } else if (bindings && ts.isNamedImports(bindings)) {
      matches.push(...bindings.elements.filter((element) => element.name.text === name));
    }
  }
  return matches;
}

function hasOnlyExportModifier(node) {
  const modifiers = node?.modifiers ?? [];
  return modifiers.length === 1 && modifiers[0].kind === ts.SyntaxKind.ExportKeyword;
}

function exportedFunction(sourceFile, name) {
  const declaration = topLevelFunction(sourceFile, name);
  return declaration && hasOnlyExportModifier(declaration) ? declaration : undefined;
}

function exportedConstVariable(sourceFile, name) {
  const declaration = topLevelVariable(sourceFile, name);
  const statement = declaration?.parent?.parent;
  return declaration && declaration.parent.declarations.length === 1 &&
    isConstVariable(declaration) && ts.isVariableStatement(statement) &&
    hasOnlyExportModifier(statement)
    ? declaration
    : undefined;
}

function stringArrayValues(declaration) {
  if (!declaration?.initializer || !ts.isArrayLiteralExpression(declaration.initializer)) return [];
  const values = declaration.initializer.elements.map((element) =>
    ts.isStringLiteral(element) || ts.isNoSubstitutionTemplateLiteral(element)
      ? element.text
      : undefined);
  return values.every((value) => value !== undefined) ? values : [];
}

function isConstVariable(declaration) {
  return Boolean(declaration?.parent.flags & ts.NodeFlags.Const);
}

function valueImportSpecifier(sourceFile, moduleName, importedName) {
  const matches = [];
  for (const statement of sourceFile.statements.filter(ts.isImportDeclaration)) {
    if (!ts.isStringLiteral(statement.moduleSpecifier) ||
        statement.moduleSpecifier.text !== moduleName ||
        !statement.importClause || statement.importClause.isTypeOnly ||
        !statement.importClause.namedBindings ||
        !ts.isNamedImports(statement.importClause.namedBindings)) continue;
    for (const element of statement.importClause.namedBindings.elements) {
      if (!element.isTypeOnly && !element.propertyName && element.name.text === importedName) {
        matches.push(element);
      }
    }
  }
  return matches.length === 1 ? matches[0] : undefined;
}

function symbolAt(checker, node) {
  return node ? checker.getSymbolAtLocation(node) : undefined;
}

function identifiersShareSymbol(checker, left, right) {
  const leftSymbol = symbolAt(checker, left);
  const rightSymbol = symbolAt(checker, right);
  return Boolean(leftSymbol && rightSymbol && leftSymbol === rightSymbol);
}

function propertyAccessPathMatches(node, root, pathSegments, checker) {
  let current = unwrapExpression(node);
  for (let index = pathSegments.length - 1; index >= 0; index -= 1) {
    if (!current || !ts.isPropertyAccessExpression(current) ||
        current.name.text !== pathSegments[index]) return false;
    current = unwrapExpression(current.expression);
  }
  return Boolean(current) && ts.isIdentifier(current) &&
    identifiersShareSymbol(checker, current, root);
}

function identifierExpressionMatches(node, declaration, checker) {
  const expression = unwrapExpression(node);
  if (!expression || !ts.isIdentifier(expression)) return false;
  const expressionSymbol = ts.isShorthandPropertyAssignment(expression.parent) &&
      expression.parent.name === expression
    ? checker.getShorthandAssignmentValueSymbol(expression.parent)
    : symbolAt(checker, expression);
  return Boolean(expressionSymbol) && expressionSymbol === symbolAt(checker, declaration);
}

function referenceMatchesImport(checker, reference, importSpecifier) {
  if (!ts.isIdentifier(reference) || !importSpecifier) return false;
  const referenceSymbol = symbolAt(checker, reference);
  const importSymbol = symbolAt(checker, importSpecifier.name);
  return Boolean(
    referenceSymbol && importSymbol && referenceSymbol === importSymbol &&
    (importSymbol.flags & ts.SymbolFlags.Alias) !== 0 &&
    importSymbol.declarations?.length === 1 &&
    importSymbol.declarations[0] === importSpecifier
  );
}

function referenceResolvesToExport(checker, reference, importSpecifier, targetDeclaration) {
  if (!referenceMatchesImport(checker, reference, importSpecifier) || !targetDeclaration) {
    return false;
  }
  const importSymbol = symbolAt(checker, importSpecifier.name);
  const targetSymbol = checker.getAliasedSymbol(importSymbol);
  return Boolean(
    targetSymbol && targetSymbol.declarations?.length === 1 &&
    targetSymbol.declarations[0] === targetDeclaration
  );
}

function referenceMatchesDeclaration(checker, reference, declaration) {
  if (!ts.isIdentifier(reference) || !declaration?.name ||
      !ts.isIdentifier(declaration.name)) return false;
  return identifiersShareSymbol(checker, reference, declaration.name);
}

function descendantNodesMatching(node, predicate) {
  const matches = [];
  function visit(current) {
    if (predicate(current)) matches.push(current);
    ts.forEachChild(current, visit);
  }
  visit(node);
  return matches;
}

function declarationReferenceCount(sourceFile, declaration, checker) {
  if (!declaration?.name || !ts.isIdentifier(declaration.name)) return 0;
  return descendantNodesMatching(sourceFile, (node) =>
    ts.isIdentifier(node) && identifiersShareSymbol(checker, node, declaration.name)).length;
}

function allCallExpressions(node) {
  return descendantNodesMatching(node, ts.isCallExpression);
}

function typeReferenceNamed(node, name) {
  return Boolean(
    node && ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName) &&
    node.typeName.text === name
  );
}

function recordStringUnknownType(node) {
  return Boolean(
    node && typeReferenceNamed(node, "Record") && node.typeArguments?.length === 2 &&
    node.typeArguments[0].kind === ts.SyntaxKind.StringKeyword &&
    node.typeArguments[1].kind === ts.SyntaxKind.UnknownKeyword
  );
}

function canonicalForbiddenDeclarationValid(declaration, expectedValues) {
  const declarationList = declaration?.parent;
  const statement = declarationList?.parent;
  return Boolean(
    declaration && declarationList && ts.isVariableDeclarationList(declarationList) &&
    statement && ts.isVariableStatement(statement) && !statement.modifiers?.length &&
    declarationList.declarations.length === 1 && isConstVariable(declaration) &&
    !declaration.type &&
    JSON.stringify(stringArrayValues(declaration)) === JSON.stringify(expectedValues)
  );
}

function runtimeGuardFunctionValid(node, forbiddenDeclaration, checker) {
  if (!node?.body || node.parameters.length !== 1 ||
      !ts.isIdentifier(node.parameters[0].name) || node.asteriskToken ||
      !hasOnlyExportModifier(node) ||
      node.parameters[0].type?.kind !== ts.SyntaxKind.ObjectKeyword ||
      node.type?.kind !== ts.SyntaxKind.BooleanKeyword ||
      node.body.statements.length !== 3) return false;
  const [runtimeEnvStatement, guardLoop, returnStatement] = node.body.statements;
  if (!ts.isVariableStatement(runtimeEnvStatement) ||
      !isConstVariable(runtimeEnvStatement.declarationList.declarations[0]) ||
      runtimeEnvStatement.declarationList.declarations.length !== 1 ||
      !ts.isForStatement(guardLoop) ||
      !ts.isReturnStatement(returnStatement) ||
      returnStatement.expression?.kind !== ts.SyntaxKind.FalseKeyword) return false;
  const runtimeEnvDeclaration = runtimeEnvStatement.declarationList.declarations[0];
  if (!ts.isIdentifier(runtimeEnvDeclaration.name) ||
      runtimeEnvDeclaration.name.text !== "runtimeEnv" ||
      !runtimeEnvDeclaration.initializer ||
      !ts.isAsExpression(runtimeEnvDeclaration.initializer) ||
      !ts.isIdentifier(runtimeEnvDeclaration.initializer.expression) ||
      !identifiersShareSymbol(
        checker,
        runtimeEnvDeclaration.initializer.expression,
        node.parameters[0].name
      ) || !recordStringUnknownType(runtimeEnvDeclaration.initializer.type)) return false;
  if (!guardLoop.initializer || !ts.isVariableDeclarationList(guardLoop.initializer) ||
      !(guardLoop.initializer.flags & ts.NodeFlags.Let) ||
      guardLoop.initializer.declarations.length !== 1) return false;
  const indexDeclaration = guardLoop.initializer.declarations[0];
  if (!ts.isIdentifier(indexDeclaration.name) || indexDeclaration.name.text !== "index" ||
      indexDeclaration.type || !indexDeclaration.initializer ||
      !ts.isNumericLiteral(unwrapExpression(indexDeclaration.initializer)) ||
      unwrapExpression(indexDeclaration.initializer).text !== "0") return false;
  const condition = unwrapExpression(guardLoop.condition);
  if (!ts.isBinaryExpression(condition) ||
      condition.operatorToken.kind !== ts.SyntaxKind.LessThanToken ||
      !identifierExpressionMatches(condition.left, indexDeclaration.name, checker) ||
      !propertyAccessPathMatches(
        condition.right,
        forbiddenDeclaration.name,
        ["length"],
        checker
      )) return false;
  const incrementor = unwrapExpression(guardLoop.incrementor);
  if (!ts.isBinaryExpression(incrementor) ||
      incrementor.operatorToken.kind !== ts.SyntaxKind.PlusEqualsToken ||
      !identifierExpressionMatches(incrementor.left, indexDeclaration.name, checker) ||
      !ts.isNumericLiteral(unwrapExpression(incrementor.right)) ||
      unwrapExpression(incrementor.right).text !== "1" ||
      !ts.isBlock(guardLoop.statement) ||
      guardLoop.statement.statements.length !== 2) return false;
  const [keyStatement, forbiddenGuard] = guardLoop.statement.statements;
  if (!ts.isVariableStatement(keyStatement) ||
      keyStatement.declarationList.declarations.length !== 1 ||
      !isConstVariable(keyStatement.declarationList.declarations[0])) return false;
  const keyDeclaration = keyStatement.declarationList.declarations[0];
  const keyInitializer = unwrapExpression(keyDeclaration.initializer);
  if (!ts.isIdentifier(keyDeclaration.name) || keyDeclaration.name.text !== "key" ||
      keyDeclaration.type || !keyInitializer || !ts.isElementAccessExpression(keyInitializer) ||
      !ts.isIdentifier(keyInitializer.expression) ||
      !referenceMatchesDeclaration(checker, keyInitializer.expression, forbiddenDeclaration) ||
      !identifierExpressionMatches(
        keyInitializer.argumentExpression,
        indexDeclaration.name,
        checker
      ) || !ts.isIfStatement(forbiddenGuard) || forbiddenGuard.elseStatement ||
      !ts.isBlock(forbiddenGuard.thenStatement) ||
      forbiddenGuard.thenStatement.statements.length !== 1 ||
      !ts.isReturnStatement(forbiddenGuard.thenStatement.statements[0]) ||
      forbiddenGuard.thenStatement.statements[0].expression?.kind !==
        ts.SyntaxKind.TrueKeyword) return false;
  const body = unwrapExpression(forbiddenGuard.expression);
  if (!ts.isBinaryExpression(body) ||
      body.operatorToken.kind !== ts.SyntaxKind.ExclamationEqualsEqualsToken) return false;
  const left = unwrapExpression(body.left);
  const right = unwrapExpression(body.right);
  const undefinedSymbol = ts.isIdentifier(right) ? symbolAt(checker, right) : undefined;
  return ts.isElementAccessExpression(left) && ts.isIdentifier(left.expression) &&
    identifiersShareSymbol(checker, left.expression, runtimeEnvDeclaration.name) &&
    left.argumentExpression && ts.isIdentifier(left.argumentExpression) &&
    identifiersShareSymbol(
      checker,
      left.argumentExpression,
      keyDeclaration.name
    ) && ts.isIdentifier(right) && right.text === "undefined" &&
    !undefinedSymbol?.declarations?.some((declaration) =>
      declaration.getSourceFile() === node.getSourceFile());
}

function workerHostGuardConfigValid(sourceFile) {
  const aliases = sourceFile.statements.filter(ts.isTypeAliasDeclaration).filter((statement) =>
    statement.name.text === "WorkerHostGuardConfig");
  if (aliases.length !== 1 || aliases[0].modifiers?.length ||
      !ts.isTypeLiteralNode(aliases[0].type) || aliases[0].type.members.length !== 2) return false;
  const members = aliases[0].type.members;
  const allowedHosts = members.filter((member) =>
    ts.isPropertySignature(member) && staticPropertyName(member.name) === "allowedHosts");
  const isProduction = members.filter((member) =>
    ts.isPropertySignature(member) && staticPropertyName(member.name) === "isProduction");
  return allowedHosts.length === 1 && !allowedHosts[0].questionToken &&
    !allowedHosts[0].modifiers?.length && typeReferenceNamed(allowedHosts[0].type, "ReadonlySet") &&
    allowedHosts[0].type.typeArguments?.length === 1 &&
    allowedHosts[0].type.typeArguments[0].kind === ts.SyntaxKind.StringKeyword &&
    isProduction.length === 1 && !isProduction[0].questionToken &&
    !isProduction[0].modifiers?.length &&
    isProduction[0].type?.kind === ts.SyntaxKind.BooleanKeyword;
}

function isAllowedHostFunctionValid(node, libSourceFile, checker) {
  if (!node?.body || node.parameters.length !== 2 || node.asteriskToken ||
      !hasOnlyExportModifier(node) || node.type?.kind !== ts.SyntaxKind.BooleanKeyword ||
      node.body.statements.length !== 2 ||
      !ts.isIdentifier(node.parameters[0].name) ||
      !typeReferenceNamed(node.parameters[0].type, "Request") ||
      !ts.isIdentifier(node.parameters[1].name) ||
      !typeReferenceNamed(node.parameters[1].type, "WorkerHostGuardConfig")) return false;
  const [emptySetGuard, allowedHostReturn] = node.body.statements;
  if (!ts.isIfStatement(emptySetGuard) || emptySetGuard.elseStatement ||
      !ts.isBlock(emptySetGuard.thenStatement) ||
      emptySetGuard.thenStatement.statements.length !== 1 ||
      !ts.isReturnStatement(emptySetGuard.thenStatement.statements[0]) ||
      !ts.isReturnStatement(allowedHostReturn)) return false;
  const emptyCondition = unwrapExpression(emptySetGuard.expression);
  if (!ts.isBinaryExpression(emptyCondition) ||
      emptyCondition.operatorToken.kind !== ts.SyntaxKind.EqualsEqualsEqualsToken ||
      !propertyAccessPathMatches(
        emptyCondition.left,
        node.parameters[1].name,
        ["allowedHosts", "size"],
        checker
      ) || !ts.isNumericLiteral(unwrapExpression(emptyCondition.right)) ||
      unwrapExpression(emptyCondition.right).text !== "0") return false;
  const emptyReturn = unwrapExpression(emptySetGuard.thenStatement.statements[0].expression);
  if (!ts.isPrefixUnaryExpression(emptyReturn) ||
      emptyReturn.operator !== ts.SyntaxKind.ExclamationToken ||
      !propertyAccessPathMatches(
        emptyReturn.operand,
        node.parameters[1].name,
        ["isProduction"],
        checker
      )) return false;
  const returned = unwrapExpression(allowedHostReturn.expression);
  if (!ts.isCallExpression(returned) || returned.arguments.length !== 1 ||
      !ts.isPropertyAccessExpression(returned.expression) ||
      returned.expression.name.text !== "has" ||
      !propertyAccessPathMatches(
        returned.expression.expression,
        node.parameters[1].name,
        ["allowedHosts"],
        checker
      )) return false;
  const host = unwrapExpression(returned.arguments[0]);
  if (!ts.isPropertyAccessExpression(host) || host.name.text !== "host") return false;
  const url = unwrapExpression(host.expression);
  return ts.isNewExpression(url) && ts.isIdentifier(url.expression) &&
    url.expression.text === "URL" &&
    identifierResolvesToSourceFile(checker, url.expression, libSourceFile) &&
    url.arguments?.length === 1 &&
    propertyAccessPathMatches(
      url.arguments[0],
      node.parameters[0].name,
      ["url"],
      checker
    );
}

function runtimeGuardsModuleValid(
  sourceFile,
  forbiddenDeclaration,
  guardFunction,
  libSourceFile,
  checker
) {
  const hostGuardFunction = exportedFunction(sourceFile, "isAllowedHost");
  const hostGuardConfig = sourceFile.statements.find((statement) =>
    ts.isTypeAliasDeclaration(statement) && statement.name.text === "WorkerHostGuardConfig");
  const forbiddenStatement = forbiddenDeclaration?.parent?.parent;
  return sourceFile.statements.length === 4 &&
    sourceFile.statements[0] === hostGuardConfig &&
    sourceFile.statements[1] === forbiddenStatement &&
    sourceFile.statements[2] === hostGuardFunction &&
    sourceFile.statements[3] === guardFunction &&
    topLevelDeclarationsNamed(sourceFile, "WorkerHostGuardConfig").length === 1 &&
    topLevelDeclarationsNamed(sourceFile, "forbiddenRuntimeBindings").length === 1 &&
    topLevelDeclarationsNamed(sourceFile, "isAllowedHost").length === 1 &&
    topLevelDeclarationsNamed(sourceFile, "hasForbiddenRuntimeBinding").length === 1 &&
    workerHostGuardConfigValid(sourceFile) &&
    isAllowedHostFunctionValid(hostGuardFunction, libSourceFile, checker);
}

function apiWorkerBindingsValid(sourceFile, expectedSecrets) {
  const aliases = sourceFile.statements.filter(ts.isTypeAliasDeclaration).filter((statement) =>
    statement.name.text === "ApiWorkerBindings" && hasOnlyExportModifier(statement));
  if (aliases.length !== 1 ||
      topLevelDeclarationsNamed(sourceFile, "ApiWorkerBindings").length !== 1 ||
      !ts.isTypeLiteralNode(aliases[0].type)) return false;
  const members = aliases[0].type.members;
  return expectedSecrets.every((secretName) => {
    const matches = members.filter((member) =>
      ts.isPropertySignature(member) && staticPropertyName(member.name) === secretName);
    return matches.length === 1 && Boolean(matches[0].questionToken) &&
      matches[0].type?.kind === ts.SyntaxKind.StringKeyword &&
      !matches[0].initializer && !matches[0].modifiers?.length;
  });
}

function assignmentOperator(kind) {
  return kind >= ts.SyntaxKind.FirstAssignment && kind <= ts.SyntaxKind.LastAssignment;
}

function propertyAccessIsRead(access) {
  const parent = access.parent;
  if (ts.isDeleteExpression(parent) && parent.expression === access) return false;
  if (ts.isBinaryExpression(parent) && parent.left === access &&
      assignmentOperator(parent.operatorToken.kind)) return false;
  if ((ts.isPrefixUnaryExpression(parent) || ts.isPostfixUnaryExpression(parent)) &&
      parent.operand === access &&
      [ts.SyntaxKind.PlusPlusToken, ts.SyntaxKind.MinusMinusToken].includes(parent.operator)) {
    return false;
  }
  return true;
}

const trustedConfigEnvironmentReaderNames = [
  "boundedIntegerEnv",
  "generateResourceTextModelFromEnv",
  "generateResourceTextProviderFromEnv",
  "sessionTokenAudienceFor",
  "workerAppRateLimitStoreFor"
];

function elementAccessIsRead(access) {
  const parent = access.parent;
  if (ts.isDeleteExpression(parent) && parent.expression === access) return false;
  if (ts.isBinaryExpression(parent) && parent.left === access &&
      assignmentOperator(parent.operatorToken.kind)) return false;
  if ((ts.isPrefixUnaryExpression(parent) || ts.isPostfixUnaryExpression(parent)) &&
      parent.operand === access &&
      [ts.SyntaxKind.PlusPlusToken, ts.SyntaxKind.MinusMinusToken].includes(parent.operator)) {
    return false;
  }
  return true;
}

function containsDynamicCode(node) {
  return descendantNodesMatching(node, (current) => {
    if (ts.isCallExpression(current) && ts.isIdentifier(current.expression)) {
      return current.expression.text === "eval" || current.expression.text === "Function";
    }
    return ts.isNewExpression(current) && ts.isIdentifier(current.expression) &&
      current.expression.text === "Function";
  }).length > 0;
}

const workerBundleEntrypointPath = "cloudflare/api-worker.ts";
const runtimeSourceExtensions = [".ts", ".tsx", ".mts", ".cts"];
const protectedRuntimeGlobalNames = new Set([
  "Date",
  "Function",
  "Headers",
  "JSON",
  "Math",
  "Object",
  "Promise",
  "Reflect",
  "Response",
  "Set",
  "URL",
  "console",
  "eval",
  "globalThis"
]);

function normalizedBundleSourcePath(value) {
  if (typeof value !== "string" || !value || value.includes("\0")) return undefined;
  const slashPath = value.replaceAll("\\", "/");
  if (slashPath.startsWith("/") || /^[A-Za-z]:\//u.test(slashPath)) return undefined;
  const normalized = path.posix.normalize(slashPath).replace(/^\.\//u, "");
  return normalized && normalized !== "." && normalized !== ".." &&
      !normalized.startsWith("../")
    ? normalized
    : undefined;
}

function runtimeModuleBasePath(containingPath, moduleName) {
  if (moduleName.startsWith("./") || moduleName.startsWith("../")) {
    return path.posix.normalize(path.posix.join(path.posix.dirname(containingPath), moduleName));
  }
  if (moduleName.startsWith("@/")) {
    return path.posix.normalize(path.posix.join("src", moduleName.slice(2)));
  }
  return undefined;
}

function runtimeModuleCandidates(containingPath, moduleName) {
  const base = runtimeModuleBasePath(containingPath, moduleName);
  if (!base || base === ".." || base.startsWith("../")) return [];
  const extension = path.posix.extname(base);
  if (runtimeSourceExtensions.includes(extension)) return [base];
  if ([".js", ".jsx", ".mjs", ".cjs"].includes(extension)) {
    const withoutExtension = base.slice(0, -extension.length);
    return runtimeSourceExtensions.flatMap((sourceExtension) => [
      `${withoutExtension}${sourceExtension}`,
      `${withoutExtension}/index${sourceExtension}`
    ]);
  }
  if (extension) return [base];
  return [
    base,
    ...runtimeSourceExtensions.map((sourceExtension) => `${base}${sourceExtension}`),
    ...runtimeSourceExtensions.map((sourceExtension) => `${base}/index${sourceExtension}`)
  ];
}

function resolveRuntimeModulePath(containingPath, moduleName, availablePaths) {
  return runtimeModuleCandidates(containingPath, moduleName)
    .find((candidate) => availablePaths.has(candidate));
}

function scriptKindForPath(sourcePath) {
  return sourcePath.endsWith(".tsx")
    ? ts.ScriptKind.TSX
    : sourcePath.endsWith(".jsx")
      ? ts.ScriptKind.JSX
      : ts.ScriptKind.TS;
}

function runtimeModuleSpecifiers(sourcePath, source) {
  const sourceFile = ts.createSourceFile(
    sourcePath,
    source,
    ts.ScriptTarget.Latest,
    true,
    scriptKindForPath(sourcePath)
  );
  if (sourceFile.parseDiagnostics.length > 0) {
    return { specifiers: [], syntaxValid: false, unsupportedEdges: [] };
  }
  const unsupportedEdges = [];
  const inspectRuntimeEdges = (node) => {
    if (ts.isIdentifier(node) && ["createRequire", "require"].includes(node.text) &&
        !ts.isPartOfTypeNode(node)) {
      unsupportedEdges.push(
        node.text === "require" ? "commonjs_require" : "commonjs_create_require"
      );
    } else if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
        node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) &&
        ["module", "node:module"].includes(node.moduleSpecifier.text)) {
      unsupportedEdges.push("commonjs_module_import");
    } else if (ts.isImportEqualsDeclaration(node)) {
      unsupportedEdges.push("commonjs_import_equals");
    } else if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) &&
        node.expression.text === "require") {
      unsupportedEdges.push("commonjs_require");
    } else if (ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      if (node.arguments.length === 1 && ts.isStringLiteralLike(node.arguments[0]) &&
          ["module", "node:module"].includes(node.arguments[0].text)) {
        unsupportedEdges.push("commonjs_module_import");
      } else if (node.arguments.length !== 1 ||
          !ts.isStringLiteralLike(node.arguments[0])) {
        unsupportedEdges.push("non_literal_dynamic_import");
      }
    }
    ts.forEachChild(node, inspectRuntimeEdges);
  };
  inspectRuntimeEdges(sourceFile);
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      jsx: ts.JsxEmit.Preserve,
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ESNext
    },
    fileName: sourcePath,
    reportDiagnostics: true
  });
  if (transpiled.diagnostics?.some((diagnostic) =>
    diagnostic.category === ts.DiagnosticCategory.Error)) {
    return { specifiers: [], syntaxValid: false, unsupportedEdges };
  }
  const emitted = ts.createSourceFile(
    `${sourcePath}.js`,
    transpiled.outputText,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS
  );
  if (emitted.parseDiagnostics.length > 0) {
    return { specifiers: [], syntaxValid: false, unsupportedEdges };
  }
  const specifiers = [];
  const visit = (node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
        node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier)) {
      specifiers.push(node.moduleSpecifier.text);
    } else if (ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        node.arguments.length === 1 && ts.isStringLiteralLike(node.arguments[0])) {
      specifiers.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  };
  visit(emitted);
  return {
    specifiers: [...new Set(specifiers)].sort(),
    syntaxValid: true,
    unsupportedEdges: [...new Set(unsupportedEdges)].sort()
  };
}

function bundleImportGraphCoverageEvidence(bundleRuntimeSources) {
  const sources = new Map();
  const violations = [];
  for (const input of Array.isArray(bundleRuntimeSources) ? bundleRuntimeSources : []) {
    if (!input || typeof input.path !== "string" || typeof input.source !== "string") {
      violations.push("invalid_bundle_runtime_source");
      continue;
    }
    const normalizedPath = normalizedBundleSourcePath(input.path);
    if (!normalizedPath) {
      violations.push("invalid_bundle_runtime_source_path");
      continue;
    }
    if (sources.has(normalizedPath)) {
      violations.push(`${normalizedPath}:duplicate_bundle_runtime_source`);
      continue;
    }
    sources.set(normalizedPath, { path: normalizedPath, source: input.source });
  }
  if (!sources.has(workerBundleEntrypointPath)) {
    violations.push(`${workerBundleEntrypointPath}:missing_bundle_entrypoint`);
  }
  const reachablePaths = new Set();
  const queue = sources.has(workerBundleEntrypointPath) ? [workerBundleEntrypointPath] : [];
  while (queue.length > 0) {
    const currentPath = queue.shift();
    if (reachablePaths.has(currentPath)) continue;
    reachablePaths.add(currentPath);
    const input = sources.get(currentPath);
    const runtimeImports = runtimeModuleSpecifiers(currentPath, input.source);
    if (!runtimeImports.syntaxValid) {
      violations.push(`${currentPath}:syntax`);
      continue;
    }
    for (const unsupportedEdge of runtimeImports.unsupportedEdges) {
      violations.push(`${currentPath}:unsupported_runtime_edge:${unsupportedEdge}`);
    }
    for (const moduleName of runtimeImports.specifiers) {
      if (!runtimeModuleBasePath(currentPath, moduleName)) continue;
      const resolvedPath = resolveRuntimeModulePath(currentPath, moduleName, sources);
      if (!resolvedPath) {
        violations.push(`${currentPath}:missing_runtime_import:${moduleName}`);
        continue;
      }
      if (!reachablePaths.has(resolvedPath)) queue.push(resolvedPath);
    }
  }
  for (const sourcePath of sources.keys()) {
    if (!reachablePaths.has(sourcePath)) {
      violations.push(`${sourcePath}:unreferenced_bundle_runtime_source`);
    }
  }
  const sourcePaths = [...reachablePaths].sort();
  return {
    reachableSources: sourcePaths.map((sourcePath) => sources.get(sourcePath)),
    sourcePaths,
    valid: violations.length === 0,
    violations: [...new Set(violations)].sort()
  };
}

function bundleCanonicalOwnerIdentityEvidence(bundleRuntimeSources, canonicalOwners) {
  const sources = new Map();
  const duplicatePaths = new Set();
  for (const input of Array.isArray(bundleRuntimeSources) ? bundleRuntimeSources : []) {
    const sourcePath = normalizedBundleSourcePath(input?.path);
    if (!sourcePath || typeof input?.source !== "string") continue;
    if (sources.has(sourcePath)) duplicatePaths.add(sourcePath);
    sources.set(sourcePath, input.source);
  }
  const violations = [];
  for (const [sourcePath, canonicalSource] of Object.entries(canonicalOwners)) {
    if (duplicatePaths.has(sourcePath)) {
      violations.push(`${sourcePath}:duplicate_canonical_owner_source`);
    } else if (!sources.has(sourcePath)) {
      violations.push(`${sourcePath}:missing_canonical_owner_source`);
    } else if (sources.get(sourcePath) !== canonicalSource) {
      violations.push(`${sourcePath}:canonical_owner_source_mismatch`);
    }
  }
  return {
    valid: violations.length === 0,
    violations: [...new Set(violations)].sort()
  };
}

const bundleRuntimeLibSource =
  "interface Date {}\n" +
  "interface Headers {}\n" +
  "interface Promise<T> {}\n" +
  "interface Response {}\n" +
  "interface Set<T> {}\n" +
  "interface URL { host: string; pathname: string }\n" +
  "declare const Date: { new(value?: unknown): Date; now(): number };\n" +
  "declare const Function: { new(...input: unknown[]): Function };\n" +
  "declare const Headers: { new(init?: unknown): Headers };\n" +
  "declare const JSON: { parse(value: string): unknown; stringify(value: unknown): string };\n" +
  "declare const Math: Record<string, unknown>;\n" +
  "declare const Object: Record<string, unknown>;\n" +
  "declare const Promise: Record<string, unknown>;\n" +
  "declare const Reflect: Record<string, unknown>;\n" +
  "declare const Response: { new(body?: unknown, init?: unknown): Response };\n" +
  "declare const Set: { new<T>(values?: unknown): Set<T> };\n" +
  "declare const URL: { new(value: string): URL };\n" +
  "declare const console: Record<string, unknown>;\n" +
  "declare function eval(value: string): unknown;\n" +
  "declare const globalThis: Record<string, unknown>;";

function createBundleRuntimeProgram(bundleRuntimeSources) {
  const virtualRoot = path.join(path.sep, "__digentra_worker_bundle_contract__");
  const libFileName = path.join(virtualRoot, "lib.d.ts");
  const sources = new Map([[libFileName, bundleRuntimeLibSource]]);
  const fileNameForPath = new Map();
  const pathForFileName = new Map();
  for (const input of bundleRuntimeSources) {
    const fileName = path.join(virtualRoot, ...input.path.split("/"));
    const normalizedFileName = path.normalize(fileName);
    sources.set(normalizedFileName, input.source);
    fileNameForPath.set(input.path, normalizedFileName);
    pathForFileName.set(normalizedFileName, input.path);
  }
  const compilerOptions = {
    jsx: ts.JsxEmit.Preserve,
    module: ts.ModuleKind.ESNext,
    noLib: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.Latest
  };
  const host = ts.createCompilerHost(compilerOptions, true);
  host.fileExists = (fileName) => sources.has(path.normalize(fileName));
  host.readFile = (fileName) => sources.get(path.normalize(fileName));
  host.getCurrentDirectory = () => virtualRoot;
  host.getDefaultLibFileName = () => libFileName;
  host.getDirectories = () => [];
  host.directoryExists = (directoryName) => path.normalize(directoryName).startsWith(virtualRoot);
  host.getSourceFile = (fileName, languageVersion) => {
    const normalizedFileName = path.normalize(fileName);
    const source = sources.get(normalizedFileName);
    if (source === undefined) return undefined;
    const bundlePath = pathForFileName.get(normalizedFileName) ?? normalizedFileName;
    return ts.createSourceFile(
      normalizedFileName,
      source,
      languageVersion,
      true,
      scriptKindForPath(bundlePath)
    );
  };
  host.resolveModuleNames = (moduleNames, containingFile) => {
    const containingPath = pathForFileName.get(path.normalize(containingFile));
    return moduleNames.map((moduleName) => {
      if (!containingPath) return undefined;
      const resolvedPath = resolveRuntimeModulePath(
        containingPath,
        moduleName,
        fileNameForPath
      );
      return resolvedPath
        ? {
            extension: resolvedPath.endsWith(".tsx")
              ? ts.Extension.Tsx
              : ts.Extension.Ts,
            isExternalLibraryImport: false,
            resolvedFileName: fileNameForPath.get(resolvedPath)
          }
        : undefined;
    });
  };
  const program = ts.createProgram({
    host,
    options: compilerOptions,
    rootNames: [...sources.keys()]
  });
  return {
    checker: program.getTypeChecker(),
    libSourceFile: program.getSourceFile(libFileName),
    sourceFiles: bundleRuntimeSources.map((input) => ({
      input,
      sourceFile: program.getSourceFile(fileNameForPath.get(input.path))
    }))
  };
}

const workerRouteRegistrationMethodNames = new Set([
  "all",
  "delete",
  "get",
  "options",
  "patch",
  "post",
  "put",
  "route",
  "use"
]);

function routeRegistrarAppReferenceValid(reference, parameter) {
  if (reference === parameter.name) return true;
  if (!ts.isPropertyAccessExpression(reference.parent) ||
      reference.parent.expression !== reference ||
      !workerRouteRegistrationMethodNames.has(reference.parent.name.text)) return false;
  const call = reference.parent.parent;
  return ts.isCallExpression(call) && call.expression === reference.parent;
}

function bundleRouteRegistrarOwnershipEvidence(bundleRuntimeSources) {
  const violations = [];
  const registrarPaths = new Set();
  const { checker, sourceFiles } = createBundleRuntimeProgram(bundleRuntimeSources);
  const pathBySourceFile = new Map(sourceFiles.map(({ input, sourceFile }) => [
    sourceFile,
    input.path
  ]));
  const rootSourceFile = sourceFiles.find(({ input }) =>
    input.path === workerBundleEntrypointPath)?.sourceFile;
  const appFactory = rootSourceFile
    ? topLevelFunction(rootSourceFile, "createApiWorkerApp")
    : undefined;
  const appDeclaration = appFactory?.body?.statements.filter(ts.isVariableStatement)
    .flatMap((statement) => statement.declarationList.declarations)
    .find((declaration) => ts.isIdentifier(declaration.name) && declaration.name.text === "app");
  if (!rootSourceFile || !appFactory?.body || !appDeclaration ||
      !ts.isIdentifier(appDeclaration.name)) {
    return {
      count: 0,
      paths: [],
      valid: true,
      violations: []
    };
  }
  const registrarCallUsesApp = (call) =>
    ts.isIdentifier(call.expression) &&
    /^registerWorker[A-Z][A-Za-z0-9]*Routes$/u.test(call.expression.text) &&
    call.arguments[0] && identifierExpressionMatches(
      call.arguments[0],
      appDeclaration.name,
      checker
    );
  const allRegistrarCalls = allCallExpressions(appFactory.body).filter(
    registrarCallUsesApp
  );
  const registrarCalls = appFactory.body.statements
    .map(directCallFromStatement)
    .filter((call) => call && registrarCallUsesApp(call));
  if (registrarCalls.length !== allRegistrarCalls.length) {
    violations.push(`${workerBundleEntrypointPath}:route_registrar_control_flow_invalid`);
  }
  for (const call of registrarCalls) {
    const registrarName = call.expression.text;
    const importSymbol = symbolAt(checker, call.expression);
    const targetSymbol = importSymbol && (importSymbol.flags & ts.SymbolFlags.Alias) !== 0
      ? checker.getAliasedSymbol(importSymbol)
      : undefined;
    const declarations = targetSymbol?.declarations?.filter(ts.isFunctionDeclaration) ?? [];
    const declaration = declarations.length === 1 ? declarations[0] : undefined;
    const sourcePath = declaration
      ? pathBySourceFile.get(declaration.getSourceFile())
      : undefined;
    if (!declaration?.body || !declaration.name || !sourcePath ||
        declaration.name.text !== registrarName || declaration.asteriskToken ||
        !hasOnlyExportModifier(declaration) ||
        topLevelDeclarationsNamed(declaration.getSourceFile(), registrarName).length !== 1 ||
        declarationReferenceCount(declaration.getSourceFile(), declaration, checker) !== 1 ||
        declaration.parameters.length !== 2 ||
        !declaration.parameters.every((parameter, index) =>
          ts.isIdentifier(parameter.name) &&
          parameter.name.text === (index === 0 ? "app" : "input") &&
          Boolean(parameter.type) && !parameter.initializer && !parameter.questionToken &&
          !parameter.dotDotDotToken && !parameter.modifiers?.length) ||
        descendantNodesMatching(declaration, (node) =>
          ts.isIdentifier(node) && node.text === "arguments" &&
          !ts.isPartOfTypeNode(node)).length > 0) {
      violations.push(
        `${sourcePath ?? workerBundleEntrypointPath}:route_registrar_owner_invalid:${registrarName}`
      );
      continue;
    }
    registrarPaths.add(sourcePath);
    const parameter = declaration.parameters[0];
    const parameterReferences = descendantNodesMatching(declaration.body, (node) =>
      ts.isIdentifier(node) && identifiersShareSymbol(checker, node, parameter.name));
    if (!parameterReferences.every((reference) =>
      routeRegistrarAppReferenceValid(reference, parameter))) {
      violations.push(`${sourcePath}:route_registrar_app_ownership_invalid:${registrarName}`);
    }
  }
  return {
    count: registrarCalls.length,
    paths: [...registrarPaths].sort(),
    valid: violations.length === 0,
    violations: [...new Set(violations)].sort()
  };
}

const protectedRuntimeGlobalCallPaths = new Map([
  ["Date", new Set(["UTC", "now", "parse"])],
  ["JSON", new Set(["parse", "stringify"])],
  ["Math", new Set(["abs", "ceil", "floor", "max", "min", "round", "trunc"])],
  ["Object", new Set(["entries", "fromEntries", "keys", "prototype.hasOwnProperty.call"])],
  ["Promise", new Set(["all", "resolve"])],
  ["console", new Set(["error", "info"])]
]);
const protectedRuntimeConstructorNames = new Set([
  "Date",
  "Headers",
  "Response",
  "Set",
  "URL"
]);
const forbiddenRuntimeMetaPropertyNames = new Set([
  "__defineGetter__",
  "__defineSetter__",
  "__lookupGetter__",
  "__lookupSetter__",
  "__proto__",
  "constructor"
]);
const protectedRuntimeInstanceConstructorNames = new Set(["Headers", "Set"]);

function staticStringExpression(node, checker, seenSymbols = new Set()) {
  const expression = unwrapExpression(node);
  if (!expression) return undefined;
  if (ts.isStringLiteral(expression) || ts.isNoSubstitutionTemplateLiteral(expression)) {
    return expression.text;
  }
  if (ts.isBinaryExpression(expression) &&
      expression.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const left = staticStringExpression(expression.left, checker, seenSymbols);
    const right = staticStringExpression(expression.right, checker, seenSymbols);
    return left !== undefined && right !== undefined ? left + right : undefined;
  }
  if (!ts.isIdentifier(expression)) return undefined;
  const symbol = symbolAt(checker, expression);
  if (!symbol || seenSymbols.has(symbol)) return undefined;
  const declarations = symbol.declarations?.filter(ts.isVariableDeclaration) ?? [];
  const declaration = declarations.length === 1 ? declarations[0] : undefined;
  if (!declaration?.initializer || !isConstVariable(declaration) ||
      declaration.parent.declarations.length !== 1) return undefined;
  const nextSeenSymbols = new Set(seenSymbols);
  nextSeenSymbols.add(symbol);
  return staticStringExpression(declaration.initializer, checker, nextSeenSymbols);
}

function protectedRuntimeInstanceExpression(
  node,
  checker,
  libSourceFile,
  seenSymbols = new Set()
) {
  const expression = unwrapExpression(node);
  if (!expression) return false;
  if (ts.isNewExpression(expression) && ts.isIdentifier(expression.expression)) {
    return protectedRuntimeInstanceConstructorNames.has(expression.expression.text) &&
      identifierResolvesToSourceFile(checker, expression.expression, libSourceFile);
  }
  if (ts.isConditionalExpression(expression)) {
    return protectedRuntimeInstanceExpression(
      expression.whenTrue,
      checker,
      libSourceFile,
      seenSymbols
    ) || protectedRuntimeInstanceExpression(
      expression.whenFalse,
      checker,
      libSourceFile,
      seenSymbols
    );
  }
  if (!ts.isIdentifier(expression)) return false;
  const symbol = symbolAt(checker, expression);
  if (!symbol || seenSymbols.has(symbol)) return false;
  const declarations = symbol.declarations?.filter(ts.isVariableDeclaration) ?? [];
  const declaration = declarations.length === 1 ? declarations[0] : undefined;
  if (!declaration?.initializer) return false;
  const nextSeenSymbols = new Set(seenSymbols);
  nextSeenSymbols.add(symbol);
  return protectedRuntimeInstanceExpression(
    declaration.initializer,
    checker,
    libSourceFile,
    nextSeenSymbols
  );
}

function forbiddenRuntimeMetaAccess(node, checker, libSourceFile) {
  if (ts.isPropertyAccessExpression(node)) {
    return forbiddenRuntimeMetaPropertyNames.has(node.name.text);
  }
  if (ts.isElementAccessExpression(node)) {
    const propertyName = staticStringExpression(node.argumentExpression, checker);
    return propertyName !== undefined
      ? forbiddenRuntimeMetaPropertyNames.has(propertyName)
      : protectedRuntimeInstanceExpression(node.expression, checker, libSourceFile);
  }
  if ((ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node)) &&
      ts.isObjectLiteralExpression(node.parent)) {
    let assignmentTarget = node.parent;
    while (assignmentTarget.parent &&
        (ts.isParenthesizedExpression(assignmentTarget.parent) ||
          ts.isAsExpression(assignmentTarget.parent) ||
          ts.isTypeAssertionExpression(assignmentTarget.parent) ||
          ts.isSatisfiesExpression(assignmentTarget.parent)) &&
        assignmentTarget.parent.expression === assignmentTarget) {
      assignmentTarget = assignmentTarget.parent;
    }
    const assignment = assignmentTarget.parent;
    if (ts.isBinaryExpression(assignment) && assignment.left === assignmentTarget &&
        assignment.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      const propertyName = ts.isComputedPropertyName(node.name)
        ? staticStringExpression(node.name.expression, checker)
        : staticPropertyName(node.name);
      return propertyName !== undefined
        ? forbiddenRuntimeMetaPropertyNames.has(propertyName)
        : protectedRuntimeInstanceExpression(assignment.right, checker, libSourceFile);
    }
  }
  if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
    const propertyNode = node.propertyName ?? node.name;
    const propertyName = ts.isComputedPropertyName(propertyNode)
      ? staticStringExpression(propertyNode.expression, checker)
      : staticPropertyName(propertyNode);
    if (propertyName !== undefined) {
      return forbiddenRuntimeMetaPropertyNames.has(propertyName);
    }
    const declaration = node.parent.parent;
    return ts.isVariableDeclaration(declaration) &&
      protectedRuntimeInstanceExpression(declaration.initializer, checker, libSourceFile);
  }
  return false;
}

function runtimeGlobalAccessEvidence(identifier) {
  let current = identifier;
  const pathSegments = [];
  while (current.parent) {
    const parent = current.parent;
    if ((ts.isParenthesizedExpression(parent) || ts.isAsExpression(parent) ||
        ts.isTypeAssertionExpression(parent) || ts.isSatisfiesExpression(parent) ||
        ts.isNonNullExpression(parent)) && parent.expression === current) {
      current = parent;
      continue;
    }
    if (ts.isPropertyAccessExpression(parent) && parent.expression === current) {
      pathSegments.push(parent.name.text);
      current = parent;
      continue;
    }
    if (ts.isElementAccessExpression(parent) && parent.expression === current) {
      const argument = unwrapExpression(parent.argumentExpression);
      if (!argument || (!ts.isStringLiteral(argument) &&
          !ts.isNoSubstitutionTemplateLiteral(argument))) {
        return { access: parent, path: undefined };
      }
      pathSegments.push(argument.text);
      current = parent;
      continue;
    }
    break;
  }
  return { access: current, path: pathSegments.join(".") };
}

function protectedRuntimeGlobalUseIsSafe(identifier) {
  if (ts.isPartOfTypeNode(identifier)) return true;
  if (["Function", "eval", "globalThis"].includes(identifier.text)) return false;
  const { access, path: accessPath } = runtimeGlobalAccessEvidence(identifier);
  const parent = access.parent;
  if (ts.isCallExpression(parent) && parent.expression === access) {
    return Boolean(accessPath) &&
      protectedRuntimeGlobalCallPaths.get(identifier.text)?.has(accessPath) === true;
  }
  if (ts.isNewExpression(parent) && parent.expression === access) {
    return !accessPath && protectedRuntimeConstructorNames.has(identifier.text);
  }
  if (ts.isTypeOfExpression(parent) && parent.expression === access) return true;
  return ts.isBinaryExpression(parent) &&
    parent.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword &&
    parent.right === access;
}

function identifierResolvesToProtectedRuntimeGlobal(checker, identifier, libSourceFile) {
  const symbol = symbolAt(checker, identifier);
  if (identifier.text === "globalThis") {
    return Boolean(symbol) && (!symbol.declarations || symbol.declarations.length === 0);
  }
  return identifierResolvesToSourceFile(checker, identifier, libSourceFile);
}

function bundleGlobalRuntimeIntegrityEvidence(bundleRuntimeSources) {
  const violations = [];
  const { checker, libSourceFile, sourceFiles } = createBundleRuntimeProgram(
    bundleRuntimeSources
  );
  for (const { input, sourceFile } of sourceFiles) {
    if (!sourceFile || sourceFile.parseDiagnostics.length > 0) {
      violations.push(`${input.path}:syntax`);
      continue;
    }
    const invalidUses = descendantNodesMatching(sourceFile, (node) =>
      ts.isIdentifier(node) && protectedRuntimeGlobalNames.has(node.text) &&
      identifierResolvesToProtectedRuntimeGlobal(checker, node, libSourceFile) &&
      !protectedRuntimeGlobalUseIsSafe(node));
    const invalidMetaAccesses = descendantNodesMatching(
      sourceFile,
      (node) => forbiddenRuntimeMetaAccess(node, checker, libSourceFile)
    );
    if (invalidUses.length > 0 || invalidMetaAccesses.length > 0) {
      violations.push(`${input.path}:protected_global_mutation`);
    }
  }
  return {
    valid: violations.length === 0,
    violations: [...new Set(violations)].sort()
  };
}

function configEnvironmentReaderValid(node, trustedDeclarations, checker) {
  if (!node?.body || node.asteriskToken || !hasOnlyExportModifier(node) ||
      node.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.AsyncKeyword) ||
      node.parameters.length === 0 || !ts.isIdentifier(node.parameters[0].name) ||
      topLevelDeclarationsNamed(node.getSourceFile(), node.name.text).length !== 1 ||
      containsDynamicCode(node.body)) return false;
  const parameter = node.parameters[0].name;
  const references = descendantNodesMatching(node.body, (current) =>
    ts.isIdentifier(current) && identifiersShareSymbol(checker, current, parameter));
  return references.length > 0 && references.every((reference) => {
    if (ts.isPropertyAccessExpression(reference.parent) &&
        reference.parent.expression === reference) {
      return propertyAccessIsRead(reference.parent);
    }
    if (ts.isElementAccessExpression(reference.parent) &&
        reference.parent.expression === reference) {
      return elementAccessIsRead(reference.parent);
    }
    if (!ts.isCallExpression(reference.parent) ||
        reference.parent.arguments[0] !== reference ||
        !ts.isIdentifier(reference.parent.expression)) return false;
    const target = trustedDeclarations.get(reference.parent.expression.text);
    return Boolean(target) && referenceMatchesDeclaration(
      checker,
      reference.parent.expression,
      target
    );
  });
}

function configPrimitivesOwnershipEvidence(sourceFile, checker) {
  const trustedDeclarations = new Map(trustedConfigEnvironmentReaderNames.map((name) => [
    name,
    exportedFunction(sourceFile, name)
  ]));
  const readerChecks = new Map([...trustedDeclarations].map(([name, declaration]) => [
    name,
    Boolean(declaration) && configEnvironmentReaderValid(
      declaration,
      trustedDeclarations,
      checker
    ) && declarationReferenceCount(sourceFile, declaration, checker) ===
      (name === "generateResourceTextProviderFromEnv" ? 2 : 1)
  ]));
  return {
    readerChecks: Object.fromEntries(readerChecks),
    trustedDeclarations,
    valid: [...readerChecks.values()].every(Boolean)
  };
}

function loadConfigEnvironmentReferencesValid(
  node,
  sourceFile,
  configPrimitivesSourceFile,
  checker
) {
  if (!node?.body || node.parameters.length !== 1 ||
      !ts.isIdentifier(node.parameters[0].name)) return false;
  const parameter = node.parameters[0].name;
  const references = descendantNodesMatching(node.body, (current) =>
    ts.isIdentifier(current) && identifiersShareSymbol(checker, current, parameter));
  if (references.length === 0 || !references.every((reference) => {
    if (ts.isPropertyAccessExpression(reference.parent) &&
        reference.parent.expression === reference) {
      return propertyAccessIsRead(reference.parent);
    }
    if (!ts.isCallExpression(reference.parent) ||
        reference.parent.arguments[0] !== reference ||
        !ts.isIdentifier(reference.parent.expression) ||
        !trustedConfigEnvironmentReaderNames.includes(
          reference.parent.expression.text
        )) return false;
    const helperName = reference.parent.expression.text;
    const importSpecifier = valueImportSpecifier(
      sourceFile,
      "./configPrimitives",
      helperName
    );
    const target = exportedFunction(configPrimitivesSourceFile, helperName);
    return referenceResolvesToExport(
      checker,
      reference.parent.expression,
      importSpecifier,
      target
    );
  })) return false;
  return !containsDynamicCode(node.body);
}

function ownershipCollisionDiagnosticsValid(program, sourceFile) {
  const ownershipDiagnosticCodes = new Set([2300, 2393, 2394, 2395, 2428, 2451]);
  return !program.getSemanticDiagnostics(sourceFile).some((diagnostic) =>
    ownershipDiagnosticCodes.has(diagnostic.code));
}

function loadConfigMetricsMappingValid(
  node,
  sourceFile,
  configPrimitivesSourceFile,
  checker
) {
  if (!node?.body || node.parameters.length === 0 ||
      !ts.isIdentifier(node.parameters[0].name) || node.parameters.length !== 1 ||
      node.asteriskToken || !hasOnlyExportModifier(node) ||
      !typeReferenceNamed(node.parameters[0].type, "ApiWorkerBindings") ||
      !typeReferenceNamed(node.type, "ApiWorkerConfig") ||
      topLevelDeclarationsNamed(sourceFile, "loadConfig").length !== 1 ||
      !loadConfigEnvironmentReferencesValid(
        node,
        sourceFile,
        configPrimitivesSourceFile,
        checker
      )) return false;
  const returns = descendantNodesMatching(node.body, ts.isReturnStatement);
  if (returns.length !== 1 || !node.body.statements.includes(returns[0])) return false;
  const returnValue = unwrapExpression(returns[0].expression);
  if (!ts.isObjectLiteralExpression(returnValue)) return false;
  if (!returnValue.properties.every((property) =>
    ts.isPropertyAssignment(property) || ts.isShorthandPropertyAssignment(property))) return false;
  const propertyNames = returnValue.properties.map((property) => staticPropertyName(property.name));
  if (propertyNames.some((name) => name === undefined) ||
      new Set(propertyNames).size !== propertyNames.length) return false;
  const mappings = returnValue.properties.filter((property) =>
    ts.isPropertyAssignment(property) && staticPropertyName(property.name) === "metricsAccessToken");
  if (mappings.length !== 1) return false;
  const initializer = unwrapExpression(mappings[0].initializer);
  if (!ts.isCallExpression(initializer) || !ts.isIdentifier(initializer.expression) ||
      initializer.arguments.length !== 1) return false;
  const nonEmptyStringImport = valueImportSpecifier(
    sourceFile,
    "./requestPrimitives",
    "nonEmptyString"
  );
  if (!referenceMatchesImport(checker, initializer.expression, nonEmptyStringImport)) return false;
  const secretRead = unwrapExpression(initializer.arguments[0]);
  if (!ts.isPropertyAccessExpression(secretRead) ||
      !ts.isIdentifier(secretRead.expression) ||
      !identifiersShareSymbol(checker, secretRead.expression, node.parameters[0].name) ||
      secretRead.name.text !== "ENTERPRISE_METRICS_ACCESS_TOKEN") return false;
  const secretReferences = descendantNodesMatching(node.body, (current) =>
    ts.isPropertyAccessExpression(current) &&
    ts.isIdentifier(current.expression) &&
    identifiersShareSymbol(checker, current.expression, node.parameters[0].name) &&
    current.name.text === "ENTERPRISE_METRICS_ACCESS_TOKEN");
  return secretReferences.length === 1 && secretReferences[0] === secretRead;
}

function ownerCallMatches(
  call,
  importSpecifier,
  targetDeclaration,
  receiverDeclaration,
  propertyName,
  checker
) {
  if (!call || !ts.isIdentifier(call.expression) || call.arguments.length !== 1 ||
      !referenceResolvesToExport(
        checker,
        call.expression,
        importSpecifier,
        targetDeclaration
      )) return false;
  const argument = unwrapExpression(call.arguments[0]);
  return ts.isPropertyAccessExpression(argument) && ts.isIdentifier(argument.expression) &&
    identifiersShareSymbol(checker, argument.expression, receiverDeclaration) &&
    argument.name.text === propertyName;
}

function directCallFromStatement(statement) {
  if (!statement || !ts.isExpressionStatement(statement)) return undefined;
  const expression = unwrapExpression(statement.expression);
  return ts.isCallExpression(expression) ? expression : undefined;
}

function callTargetsDeclaration(call, declaration, checker) {
  return Boolean(
    call && ts.isIdentifier(call.expression) &&
    referenceMatchesDeclaration(checker, call.expression, declaration)
  );
}

function stringArgument(call, index, expected) {
  const argument = call?.arguments[index] ? unwrapExpression(call.arguments[index]) : undefined;
  return Boolean(
    argument && (ts.isStringLiteral(argument) || ts.isNoSubstitutionTemplateLiteral(argument)) &&
    argument.text === expected
  );
}

function numericArgument(call, index, expected) {
  const argument = call?.arguments[index] ? unwrapExpression(call.arguments[index]) : undefined;
  return Boolean(argument && ts.isNumericLiteral(argument) && argument.text === expected);
}

function functionReferencesAreCalls(sourceFile, declaration, checker) {
  if (!declaration?.name) return false;
  return descendantNodesMatching(sourceFile, (node) =>
    ts.isIdentifier(node) && identifiersShareSymbol(checker, node, declaration.name))
    .every((reference) => reference === declaration.name ||
      (ts.isCallExpression(reference.parent) && reference.parent.expression === reference));
}

function functionReferencesAreCallsOrExports(sourceFile, declaration, checker) {
  if (!declaration?.name) return false;
  return descendantNodesMatching(sourceFile, (node) =>
    ts.isIdentifier(node) && identifiersShareSymbol(checker, node, declaration.name))
    .every((reference) => reference === declaration.name ||
      (ts.isCallExpression(reference.parent) && reference.parent.expression === reference) ||
      ts.isExportSpecifier(reference.parent));
}

function serviceNameOwnerValid(sourceFile, checker) {
  const declaration = topLevelVariable(sourceFile, "serviceName");
  if (!declaration || !isConstVariable(declaration) || declaration.type ||
      declaration.parent.declarations.length !== 1 ||
      !declaration.initializer || !ts.isStringLiteral(declaration.initializer) ||
      declaration.initializer.text !== "digentra-classroom-api") return false;
  return descendantNodesMatching(sourceFile, (node) =>
    ts.isIdentifier(node) && identifiersShareSymbol(checker, node, declaration.name))
    .every((reference) => reference === declaration.name ||
      !(ts.isBinaryExpression(reference.parent) && reference.parent.left === reference &&
        assignmentOperator(reference.parent.operatorToken.kind)));
}

function callTargetsIdentifierBinding(call, sourceFile, name, checker) {
  const declarations = topLevelDeclarationsNamed(sourceFile, name);
  const declarationName = declarations.length === 1 ? declarations[0].name : undefined;
  return Boolean(
    call && ts.isIdentifier(call.expression) && call.expression.text === name &&
    declarationName && ts.isIdentifier(declarationName) &&
    identifiersShareSymbol(checker, call.expression, declarationName)
  );
}

function queueRetryCallValid(
  call,
  retryFunction,
  inputParameter,
  configDeclaration,
  reason,
  checker
) {
  return Boolean(
    callTargetsDeclaration(call, retryFunction, checker) && call.arguments.length === 3 &&
    propertyAccessPathMatches(call.arguments[0], inputParameter, ["batch"], checker) &&
    propertyAccessPathMatches(
      call.arguments[1],
      configDeclaration,
      ["aiOutboxDispatchQueueRetryDelaySeconds"],
      checker
    ) && stringArgument(call, 2, reason)
  );
}

function retryQueueMessageFunctionValid(sourceFile, declaration, checker) {
  if (!declaration?.body || declaration.asteriskToken ||
      declaration.modifiers?.some((modifier) =>
        modifier.kind === ts.SyntaxKind.AsyncKeyword) ||
      declaration.parameters.length !== 2 ||
      !declaration.parameters.every((parameter) => ts.isIdentifier(parameter.name)) ||
      topLevelDeclarationsNamed(sourceFile, "retryQueueMessage").length !== 1 ||
      !functionReferencesAreCalls(sourceFile, declaration, checker) ||
      declaration.body.statements.length !== 1) return false;
  const retryCall = directCallFromStatement(declaration.body.statements[0]);
  if (!retryCall || !ts.isPropertyAccessExpression(retryCall.expression) ||
      retryCall.expression.name.text !== "retry" ||
      !identifierExpressionMatches(
        retryCall.expression.expression,
        declaration.parameters[0].name,
        checker
      ) || retryCall.arguments.length !== 1) return false;
  const options = unwrapExpression(retryCall.arguments[0]);
  if (!objectHasExactPropertyNames(options, ["delaySeconds"])) return false;
  return identifierExpressionMatches(
    objectPropertyValue(options, "delaySeconds"),
    declaration.parameters[1].name,
    checker
  );
}

function scheduleRequestObservationFunctionValid(
  sourceFile,
  libSourceFile,
  serviceOwnerValid,
  checker
) {
  const declaration = topLevelFunction(sourceFile, "scheduleRequestObservation");
  if (!declaration?.body || declaration.asteriskToken ||
      declaration.modifiers?.some((modifier) =>
        modifier.kind === ts.SyntaxKind.AsyncKeyword) ||
      declaration.parameters.length !== 1 ||
      !ts.isIdentifier(declaration.parameters[0].name) ||
      topLevelDeclarationsNamed(sourceFile, "scheduleRequestObservation").length !== 1 ||
      !functionReferencesAreCalls(sourceFile, declaration, checker) ||
      !serviceOwnerValid ||
      declaration.body.statements.length !== 1) return false;
  const waitUntilCall = directCallFromStatement(declaration.body.statements[0]);
  if (!waitUntilCall || !ts.isPropertyAccessExpression(waitUntilCall.expression) ||
      waitUntilCall.expression.name.text !== "waitUntil" ||
      !propertyAccessPathMatches(
        waitUntilCall.expression.expression,
        declaration.parameters[0].name,
        ["context"],
        checker
      ) || waitUntilCall.arguments.length !== 1) return false;
  const thenCall = unwrapExpression(waitUntilCall.arguments[0]);
  if (!thenCall || !ts.isCallExpression(thenCall) || thenCall.arguments.length !== 1 ||
      !ts.isPropertyAccessExpression(thenCall.expression) ||
      thenCall.expression.name.text !== "then") return false;
  const resolveCall = unwrapExpression(thenCall.expression.expression);
  if (!resolveCall || !ts.isCallExpression(resolveCall) || resolveCall.arguments.length !== 0 ||
      !ts.isPropertyAccessExpression(resolveCall.expression) ||
      !ts.isIdentifier(resolveCall.expression.expression) ||
      resolveCall.expression.expression.text !== "Promise" ||
      !identifierResolvesToSourceFile(
        checker,
        resolveCall.expression.expression,
        libSourceFile
      ) ||
      resolveCall.expression.name.text !== "resolve") return false;
  const callback = unwrapExpression(thenCall.arguments[0]);
  if (!callback || !ts.isArrowFunction(callback) || callback.parameters.length !== 0 ||
      !ts.isBlock(callback.body) || callback.body.statements.length !== 1) return false;
  const observationCall = directCallFromStatement(callback.body.statements[0]);
  if (!observationCall || observationCall.arguments.length !== 1 ||
      !ts.isPropertyAccessExpression(observationCall.expression) ||
      !ts.isIdentifier(observationCall.expression.expression) ||
      observationCall.expression.expression.text !== "console" ||
      !identifierResolvesToSourceFile(
        checker,
        observationCall.expression.expression,
        libSourceFile
      ) ||
      observationCall.expression.name.text !== "info") return false;
  const stringifyCall = unwrapExpression(observationCall.arguments[0]);
  if (!stringifyCall || !ts.isCallExpression(stringifyCall) ||
      stringifyCall.arguments.length !== 1 ||
      !ts.isPropertyAccessExpression(stringifyCall.expression) ||
      !ts.isIdentifier(stringifyCall.expression.expression) ||
      stringifyCall.expression.expression.text !== "JSON" ||
      !identifierResolvesToSourceFile(
        checker,
        stringifyCall.expression.expression,
        libSourceFile
      ) ||
      stringifyCall.expression.name.text !== "stringify") return false;
  const payload = unwrapExpression(stringifyCall.arguments[0]);
  if (!objectHasExactPropertyNames(
    payload,
    ["durationMs", "path", "releaseChannel", "requestId", "service", "status"]
  )) return false;
  const durationCall = objectPropertyValue(payload, "durationMs");
  if (!durationCall || !ts.isCallExpression(durationCall) ||
      durationCall.arguments.length !== 2 ||
      !ts.isPropertyAccessExpression(durationCall.expression) ||
      !ts.isIdentifier(durationCall.expression.expression) ||
      durationCall.expression.expression.text !== "Math" ||
      !identifierResolvesToSourceFile(
        checker,
        durationCall.expression.expression,
        libSourceFile
      ) ||
      durationCall.expression.name.text !== "max" ||
      !ts.isNumericLiteral(unwrapExpression(durationCall.arguments[0])) ||
      unwrapExpression(durationCall.arguments[0]).text !== "0") return false;
  const elapsed = unwrapExpression(durationCall.arguments[1]);
  const service = objectPropertyValue(payload, "service");
  const serviceDeclaration = topLevelVariable(sourceFile, "serviceName");
  return ts.isBinaryExpression(elapsed) &&
    elapsed.operatorToken.kind === ts.SyntaxKind.MinusToken &&
    ts.isCallExpression(unwrapExpression(elapsed.left)) &&
    ts.isPropertyAccessExpression(unwrapExpression(elapsed.left).expression) &&
    ts.isIdentifier(unwrapExpression(elapsed.left).expression.expression) &&
    unwrapExpression(elapsed.left).expression.expression.text === "Date" &&
    identifierResolvesToSourceFile(
      checker,
      unwrapExpression(elapsed.left).expression.expression,
      libSourceFile
    ) &&
    unwrapExpression(elapsed.left).expression.name.text === "now" &&
    unwrapExpression(elapsed.left).arguments.length === 0 &&
    propertyAccessPathMatches(
      elapsed.right,
      declaration.parameters[0].name,
      ["startedAt"],
      checker
    ) && propertyAccessPathMatches(
      objectPropertyValue(payload, "path"),
      declaration.parameters[0].name,
      ["path"],
      checker
    ) && propertyAccessPathMatches(
      objectPropertyValue(payload, "releaseChannel"),
      declaration.parameters[0].name,
      ["config", "releaseChannel"],
      checker
    ) && propertyAccessPathMatches(
      objectPropertyValue(payload, "requestId"),
      declaration.parameters[0].name,
      ["requestId"],
      checker
    ) && serviceDeclaration && identifierExpressionMatches(
      service,
      serviceDeclaration.name,
      checker
    ) && propertyAccessPathMatches(
      objectPropertyValue(payload, "status"),
      declaration.parameters[0].name,
      ["status"],
      checker
    );
}

function scheduleRequestObservationModuleFunctionValid(
  sourceFile,
  libSourceFile,
  checker
) {
  const declaration = exportedFunction(sourceFile, "scheduleRequestObservation");
  const routeOwner = exportedFunction(sourceFile, "workerObservationRouteId");
  if (!declaration?.body || declaration.asteriskToken ||
      declaration.modifiers?.some((modifier) =>
        modifier.kind === ts.SyntaxKind.AsyncKeyword) ||
      declaration.parameters.length !== 1 ||
      !ts.isIdentifier(declaration.parameters[0].name) ||
      declaration.type?.kind !== ts.SyntaxKind.VoidKeyword ||
      topLevelDeclarationsNamed(sourceFile, "scheduleRequestObservation").length !== 1 ||
      !routeOwner ||
      !functionReferencesAreCalls(sourceFile, declaration, checker) ||
      !functionReferencesAreCalls(sourceFile, routeOwner, checker) ||
      declaration.body.statements.length !== 1) return false;

  const input = declaration.parameters[0].name;
  const waitUntilCall = directCallFromStatement(declaration.body.statements[0]);
  if (!waitUntilCall || !ts.isPropertyAccessExpression(waitUntilCall.expression) ||
      waitUntilCall.expression.name.text !== "waitUntil" ||
      !propertyAccessPathMatches(
        waitUntilCall.expression.expression,
        input,
        ["context"],
        checker
      ) || waitUntilCall.arguments.length !== 1) return false;

  const thenCall = unwrapExpression(waitUntilCall.arguments[0]);
  if (!thenCall || !ts.isCallExpression(thenCall) || thenCall.arguments.length !== 1 ||
      !ts.isPropertyAccessExpression(thenCall.expression) ||
      thenCall.expression.name.text !== "then") return false;
  const resolveCall = unwrapExpression(thenCall.expression.expression);
  if (!resolveCall || !ts.isCallExpression(resolveCall) || resolveCall.arguments.length !== 0 ||
      !ts.isPropertyAccessExpression(resolveCall.expression) ||
      !ts.isIdentifier(resolveCall.expression.expression) ||
      resolveCall.expression.expression.text !== "Promise" ||
      !identifierResolvesToSourceFile(
        checker,
        resolveCall.expression.expression,
        libSourceFile
      ) || resolveCall.expression.name.text !== "resolve") return false;

  const callback = unwrapExpression(thenCall.arguments[0]);
  if (!callback || !ts.isArrowFunction(callback) || callback.parameters.length !== 0 ||
      !ts.isBlock(callback.body) || callback.body.statements.length !== 1) return false;
  const consoleCall = directCallFromStatement(callback.body.statements[0]);
  if (!consoleCall || consoleCall.arguments.length !== 1 ||
      !ts.isPropertyAccessExpression(consoleCall.expression) ||
      !ts.isIdentifier(consoleCall.expression.expression) ||
      consoleCall.expression.expression.text !== "console" ||
      !identifierResolvesToSourceFile(
        checker,
        consoleCall.expression.expression,
        libSourceFile
      ) || consoleCall.expression.name.text !== "info") return false;

  const stringifyCall = unwrapExpression(consoleCall.arguments[0]);
  if (!stringifyCall || !ts.isCallExpression(stringifyCall) ||
      stringifyCall.arguments.length !== 1 ||
      !ts.isPropertyAccessExpression(stringifyCall.expression) ||
      !ts.isIdentifier(stringifyCall.expression.expression) ||
      stringifyCall.expression.expression.text !== "JSON" ||
      !identifierResolvesToSourceFile(
        checker,
        stringifyCall.expression.expression,
        libSourceFile
      ) || stringifyCall.expression.name.text !== "stringify") return false;

  const payload = unwrapExpression(stringifyCall.arguments[0]);
  if (!objectHasExactPropertyNames(payload, [
    "durationMs",
    "identityContext",
    "level",
    "method",
    "path",
    "releaseChannel",
    "requestId",
    "service",
    "status",
    "timestamp"
  ])) return false;

  const stringPropertyEquals = (name, expected) => {
    const value = objectPropertyValue(payload, name);
    return Boolean(value && ts.isStringLiteral(value) && value.text === expected);
  };
  const durationCall = objectPropertyValue(payload, "durationMs");
  if (!durationCall || !ts.isCallExpression(durationCall) ||
      durationCall.arguments.length !== 2 ||
      !ts.isPropertyAccessExpression(durationCall.expression) ||
      !ts.isIdentifier(durationCall.expression.expression) ||
      durationCall.expression.expression.text !== "Math" ||
      !identifierResolvesToSourceFile(
        checker,
        durationCall.expression.expression,
        libSourceFile
      ) || durationCall.expression.name.text !== "max" ||
      !numericArgument(durationCall, 0, "0")) return false;
  const elapsed = unwrapExpression(durationCall.arguments[1]);
  const nowCall = elapsed && ts.isBinaryExpression(elapsed)
    ? unwrapExpression(elapsed.left)
    : undefined;
  if (!elapsed || !ts.isBinaryExpression(elapsed) ||
      elapsed.operatorToken.kind !== ts.SyntaxKind.MinusToken ||
      !nowCall || !ts.isCallExpression(nowCall) || nowCall.arguments.length !== 0 ||
      !ts.isPropertyAccessExpression(nowCall.expression) ||
      !ts.isIdentifier(nowCall.expression.expression) ||
      nowCall.expression.expression.text !== "Date" ||
      !identifierResolvesToSourceFile(
        checker,
        nowCall.expression.expression,
        libSourceFile
      ) || nowCall.expression.name.text !== "now" ||
      !propertyAccessPathMatches(elapsed.right, input, ["startedAt"], checker)) {
    return false;
  }

  const methodCall = objectPropertyValue(payload, "method");
  const trimCall = methodCall && ts.isCallExpression(methodCall) &&
      methodCall.arguments.length === 0 &&
      ts.isPropertyAccessExpression(methodCall.expression) &&
      methodCall.expression.name.text === "toUpperCase"
    ? unwrapExpression(methodCall.expression.expression)
    : undefined;
  if (!trimCall || !ts.isCallExpression(trimCall) || trimCall.arguments.length !== 0 ||
      !ts.isPropertyAccessExpression(trimCall.expression) ||
      trimCall.expression.name.text !== "trim" ||
      !propertyAccessPathMatches(trimCall.expression.expression, input, ["method"], checker)) {
    return false;
  }

  const pathCall = objectPropertyValue(payload, "path");
  if (!pathCall || !ts.isCallExpression(pathCall) ||
      !callTargetsDeclaration(pathCall, routeOwner, checker) ||
      pathCall.arguments.length !== 1 ||
      !propertyAccessPathMatches(pathCall.arguments[0], input, ["routeTemplate"], checker)) {
    return false;
  }

  const timestampCall = objectPropertyValue(payload, "timestamp");
  const dateConstruction = timestampCall && ts.isCallExpression(timestampCall) &&
      timestampCall.arguments.length === 0 &&
      ts.isPropertyAccessExpression(timestampCall.expression) &&
      timestampCall.expression.name.text === "toISOString"
    ? unwrapExpression(timestampCall.expression.expression)
    : undefined;
  return Boolean(
    stringPropertyEquals("identityContext", "enterprise_audit_log") &&
    stringPropertyEquals("level", "info") &&
    propertyAccessPathMatches(
      objectPropertyValue(payload, "releaseChannel"),
      input,
      ["config", "releaseChannel"],
      checker
    ) &&
    propertyAccessPathMatches(
      objectPropertyValue(payload, "requestId"),
      input,
      ["requestId"],
      checker
    ) &&
    propertyAccessPathMatches(
      objectPropertyValue(payload, "service"),
      input,
      ["serviceName"],
      checker
    ) &&
    propertyAccessPathMatches(
      objectPropertyValue(payload, "status"),
      input,
      ["status"],
      checker
    ) &&
    dateConstruction && ts.isNewExpression(dateConstruction) &&
    ts.isIdentifier(dateConstruction.expression) &&
    dateConstruction.expression.text === "Date" &&
    identifierResolvesToSourceFile(checker, dateConstruction.expression, libSourceFile) &&
    dateConstruction.arguments?.length === 0
  );
}

function retryQueueBatchFunctionEvidence(
  sourceFile,
  libSourceFile,
  serviceOwnerValid,
  checker
) {
  const declaration = topLevelFunction(sourceFile, "retryQueueBatch");
  const retryMessage = topLevelFunction(sourceFile, "retryQueueMessage");
  const messageRetryOwnerValid = retryQueueMessageFunctionValid(
    sourceFile,
    retryMessage,
    checker
  );
  const invalid = () => ({
    batchObservationValid: false,
    declaration,
    messageRetryOwnerValid,
    serviceNameOwnerValid: serviceOwnerValid,
    valid: false
  });
  if (!declaration?.body || declaration.asteriskToken ||
      declaration.modifiers?.some((modifier) =>
        modifier.kind === ts.SyntaxKind.AsyncKeyword) ||
      declaration.parameters.length !== 3 ||
      !declaration.parameters.every((parameter) => ts.isIdentifier(parameter.name)) ||
      topLevelDeclarationsNamed(sourceFile, "retryQueueBatch").length !== 1 ||
      !retryMessage || topLevelDeclarationsNamed(sourceFile, "retryQueueMessage").length !== 1 ||
      !functionReferencesAreCalls(sourceFile, declaration, checker) ||
      !serviceOwnerValid ||
      declaration.body.statements.length !== 2) {
    return invalid();
  }
  const [retryLoop, observationStatement] = declaration.body.statements;
  if (!ts.isForOfStatement(retryLoop) || retryLoop.awaitModifier ||
      !ts.isVariableDeclarationList(retryLoop.initializer) ||
      !(retryLoop.initializer.flags & ts.NodeFlags.Const) ||
      retryLoop.initializer.declarations.length !== 1 ||
      !ts.isIdentifier(retryLoop.initializer.declarations[0].name) ||
      !propertyAccessPathMatches(
        retryLoop.expression,
        declaration.parameters[0].name,
        ["messages"],
        checker
      ) || !ts.isBlock(retryLoop.statement) ||
      retryLoop.statement.statements.length !== 1) {
    return invalid();
  }
  const messageDeclaration = retryLoop.initializer.declarations[0].name;
  const retryCall = directCallFromStatement(retryLoop.statement.statements[0]);
  if (!callTargetsDeclaration(retryCall, retryMessage, checker) ||
      retryCall.arguments.length !== 2 ||
      !identifierExpressionMatches(retryCall.arguments[0], messageDeclaration, checker) ||
      !identifierExpressionMatches(
        retryCall.arguments[1],
        declaration.parameters[1].name,
        checker
      )) return invalid();
  const observationCall = directCallFromStatement(observationStatement);
  if (!observationCall || !ts.isPropertyAccessExpression(observationCall.expression) ||
      !ts.isIdentifier(observationCall.expression.expression) ||
      observationCall.expression.expression.text !== "console" ||
      !identifierResolvesToSourceFile(
        checker,
        observationCall.expression.expression,
        libSourceFile
      ) ||
      observationCall.expression.name.text !== "error" ||
      observationCall.arguments.length !== 1) return invalid();
  const stringifyCall = unwrapExpression(observationCall.arguments[0]);
  if (!ts.isCallExpression(stringifyCall) || stringifyCall.arguments.length !== 1 ||
      !ts.isPropertyAccessExpression(stringifyCall.expression) ||
      !ts.isIdentifier(stringifyCall.expression.expression) ||
      stringifyCall.expression.expression.text !== "JSON" ||
      !identifierResolvesToSourceFile(
        checker,
        stringifyCall.expression.expression,
        libSourceFile
      ) ||
      stringifyCall.expression.name.text !== "stringify") {
    return invalid();
  }
  const payload = unwrapExpression(stringifyCall.arguments[0]);
  if (!ts.isObjectLiteralExpression(payload) || !payload.properties.every(ts.isPropertyAssignment)) {
    return invalid();
  }
  const propertyNames = payload.properties.map((property) => staticPropertyName(property.name));
  const exactPropertyNames = ["deadLetterQueue", "error", "queue", "service"];
  if (JSON.stringify([...propertyNames].sort()) !==
      JSON.stringify([...exactPropertyNames].sort())) return invalid();
  const deadLetterQueue = objectPropertyValue(payload, "deadLetterQueue");
  const error = objectPropertyValue(payload, "error");
  const queue = objectPropertyValue(payload, "queue");
  const service = objectPropertyValue(payload, "service");
  const deadLetterQueueDeclarations = topLevelDeclarationsNamed(
    sourceFile,
    "aiOutboxDispatchDeadLetterQueueName"
  );
  const deadLetterQueueDeclaration = deadLetterQueueDeclarations.length === 1
    ? deadLetterQueueDeclarations[0]
    : undefined;
  const serviceDeclaration = topLevelVariable(sourceFile, "serviceName");
  const batchObservationValid = Boolean(
    deadLetterQueueDeclaration?.name && serviceDeclaration &&
    identifierExpressionMatches(
      deadLetterQueue,
      deadLetterQueueDeclaration.name,
      checker
    ) && identifierExpressionMatches(error, declaration.parameters[2].name, checker) &&
    propertyAccessPathMatches(
      queue,
      declaration.parameters[0].name,
      ["queue"],
      checker
    ) && identifierExpressionMatches(service, serviceDeclaration.name, checker)
  );
  return {
    batchObservationValid,
    declaration,
    messageRetryOwnerValid,
    serviceNameOwnerValid: serviceOwnerValid,
    valid: batchObservationValid && messageRetryOwnerValid
  };
}

function queueRetryReturnIfValid(
  statement,
  conditionValid,
  retryFunction,
  inputParameter,
  configDeclaration,
  reason,
  checker
) {
  if (!statement || !ts.isIfStatement(statement) || statement.elseStatement ||
      !conditionValid(unwrapExpression(statement.expression)) ||
      !ts.isBlock(statement.thenStatement) ||
      statement.thenStatement.statements.length !== 2 ||
      !ts.isReturnStatement(statement.thenStatement.statements[1]) ||
      statement.thenStatement.statements[1].expression) return false;
  return queueRetryCallValid(
    directCallFromStatement(statement.thenStatement.statements[0]),
    retryFunction,
    inputParameter,
    configDeclaration,
    reason,
    checker
  );
}

function queueWiringEvidence(
  sourceFile,
  libSourceFile,
  serviceOwnerValid,
  checker,
  loadConfigImport,
  loadConfigFunction,
  guardImport,
  guardFunction
) {
  const handler = topLevelFunction(sourceFile, "handleAiOutboxDispatchQueueBatch");
  const retryEvidence = retryQueueBatchFunctionEvidence(
    sourceFile,
    libSourceFile,
    serviceOwnerValid,
    checker
  );
  const retryFunction = retryEvidence.declaration;
  if (!handler?.body || handler.parameters.length !== 1 ||
      !ts.isIdentifier(handler.parameters[0].name) || handler.asteriskToken || !retryFunction) {
    return {
      guardCall: undefined,
      guardValid: false,
      loadCall: undefined,
      loadValid: false,
      messageRetryOwnerValid: retryEvidence.messageRetryOwnerValid,
      batchObservationValid: retryEvidence.batchObservationValid,
      serviceNameOwnerValid: retryEvidence.serviceNameOwnerValid,
      retryOwnerValid: retryEvidence.valid
    };
  }
  const configDeclarations = handler.body.statements.filter(ts.isVariableStatement)
    .flatMap((statement) => statement.declarationList.declarations)
    .filter((declaration) => ts.isIdentifier(declaration.name) && declaration.name.text === "config");
  const configDeclaration = configDeclarations.length === 1 ? configDeclarations[0] : undefined;
  const tryEvidence = handler.body.statements.filter(ts.isTryStatement).map((statement) => {
    if (!configDeclaration || statement.tryBlock.statements.length !== 1 ||
        statement.finallyBlock || !statement.catchClause) return undefined;
    const assignmentStatement = statement.tryBlock.statements[0];
    if (!ts.isExpressionStatement(assignmentStatement)) return undefined;
    const assignment = unwrapExpression(assignmentStatement.expression);
    if (!ts.isBinaryExpression(assignment) ||
        assignment.operatorToken.kind !== ts.SyntaxKind.EqualsToken ||
        !ts.isIdentifier(assignment.left) ||
        !identifiersShareSymbol(checker, assignment.left, configDeclaration.name)) return undefined;
    const loadCall = unwrapExpression(assignment.right);
    if (!ts.isCallExpression(loadCall) || !ownerCallMatches(
      loadCall,
      loadConfigImport,
      loadConfigFunction,
      handler.parameters[0].name,
      "env",
      checker
    )) return undefined;
    const catchStatements = statement.catchClause.block.statements;
    if (![2, 3].includes(catchStatements.length) ||
        !ts.isReturnStatement(catchStatements.at(-1)) ||
        catchStatements.at(-1).expression) return undefined;
    const retryCall = directCallFromStatement(catchStatements[0]);
    if (!callTargetsDeclaration(retryCall, retryFunction, checker) ||
        retryCall.arguments.length !== 3 ||
        !propertyAccessPathMatches(
          retryCall.arguments[0],
          handler.parameters[0].name,
          ["batch"],
          checker
        ) || !numericArgument(retryCall, 1, "300") ||
        !stringArgument(
          retryCall,
          2,
          "ai_outbox_dispatch_queue_consumer_config_invalid"
        )) return undefined;
    if (catchStatements.length === 3) {
      const observationCall = directCallFromStatement(catchStatements[1]);
      if (!observationCall || !ts.isPropertyAccessExpression(observationCall.expression) ||
          !ts.isIdentifier(observationCall.expression.expression) ||
          observationCall.expression.expression.text !== "console" ||
          observationCall.expression.name.text !== "error") return undefined;
    }
    return { loadCall, statement };
  }).filter(Boolean);
  const guardEvidence = handler.body.statements.filter(ts.isIfStatement).map((statement) => {
    const condition = unwrapExpression(statement.expression);
    if (!ts.isCallExpression(condition) || !ownerCallMatches(
      condition,
      guardImport,
      guardFunction,
      handler.parameters[0].name,
      "env",
      checker
    ) || statement.elseStatement || !ts.isBlock(statement.thenStatement) ||
        statement.thenStatement.statements.length !== 2) return undefined;
    const retryCall = directCallFromStatement(statement.thenStatement.statements[0]);
    const denialReturn = statement.thenStatement.statements[1];
    if (!queueRetryCallValid(
      retryCall,
      retryFunction,
      handler.parameters[0].name,
      configDeclaration?.name,
      "forbidden_worker_secret_binding",
      checker
    ) ||
        !ts.isReturnStatement(denialReturn) || denialReturn.expression) return undefined;
    return { condition, statement };
  }).filter(Boolean);
  const tryMatch = tryEvidence.length === 1 ? tryEvidence[0] : undefined;
  const guardMatch = guardEvidence.length === 1 ? guardEvidence[0] : undefined;
  const statements = handler.body.statements;
  const disabledGuardValid = configDeclaration && retryFunction
    ? queueRetryReturnIfValid(
        statements[2],
        (condition) => ts.isPrefixUnaryExpression(condition) &&
          condition.operator === ts.SyntaxKind.ExclamationToken &&
          propertyAccessPathMatches(
            condition.operand,
            configDeclaration.name,
            ["aiOutboxDispatchQueueConsumerEnabled"],
            checker
          ),
        retryFunction,
        handler.parameters[0].name,
        configDeclaration.name,
        "ai_outbox_dispatch_queue_consumer_disabled",
        checker
      )
    : false;
  const queueNameGuardValid = configDeclaration && retryFunction
    ? queueRetryReturnIfValid(
        statements[3],
        (condition) => ts.isBinaryExpression(condition) &&
          condition.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken &&
          propertyAccessPathMatches(
            condition.left,
            handler.parameters[0].name,
            ["batch", "queue"],
            checker
          ) && ts.isIdentifier(unwrapExpression(condition.right)) &&
          unwrapExpression(condition.right).text === "aiOutboxDispatchQueueName" &&
          topLevelDeclarationsNamed(sourceFile, "aiOutboxDispatchQueueName").length === 1,
        retryFunction,
        handler.parameters[0].name,
        configDeclaration.name,
        "ai_outbox_dispatch_queue_name_mismatch",
        checker
      )
    : false;
  const dominanceValid = Boolean(
    configDeclaration && configDeclaration.parent.parent === statements[0] &&
    tryMatch?.statement === statements[1] && disabledGuardValid && queueNameGuardValid &&
    guardMatch?.statement === statements[4]
  );
  return {
    guardCall: dominanceValid && retryEvidence.valid ? guardMatch?.condition : undefined,
    guardValid: dominanceValid && retryEvidence.valid && Boolean(guardMatch),
    loadCall: dominanceValid ? tryMatch?.loadCall : undefined,
    loadValid: dominanceValid && Boolean(tryMatch),
    messageRetryOwnerValid: retryEvidence.messageRetryOwnerValid,
    batchObservationValid: retryEvidence.batchObservationValid,
    serviceNameOwnerValid: retryEvidence.serviceNameOwnerValid,
    retryOwnerValid: retryEvidence.valid
  };
}

function objectPropertyValue(object, name) {
  if (!object || !ts.isObjectLiteralExpression(object)) return undefined;
  const matches = object.properties.filter((property) =>
    (ts.isPropertyAssignment(property) || ts.isShorthandPropertyAssignment(property)) &&
    staticPropertyName(property.name) === name);
  if (matches.length !== 1) return undefined;
  return ts.isPropertyAssignment(matches[0])
    ? unwrapExpression(matches[0].initializer)
    : matches[0].name;
}

function objectHasExactPropertyNames(object, expectedNames) {
  if (!object || !ts.isObjectLiteralExpression(object)) return false;
  const names = object.properties.map((property) => staticPropertyName(property.name));
  return names.every(Boolean) && new Set(names).size === names.length &&
    JSON.stringify([...names].sort()) === JSON.stringify([...expectedNames].sort());
}

function identifierResolvesToSourceFile(checker, identifier, sourceFile) {
  const symbol = symbolAt(checker, identifier);
  return Boolean(symbol?.declarations?.length) && symbol.declarations.every((declaration) =>
    declaration.getSourceFile() === sourceFile);
}

function templatePropertyValueValid(node, head, tail, root, pathSegments, checker) {
  const value = unwrapExpression(node);
  return Boolean(
    value && ts.isTemplateExpression(value) && value.head.text === head &&
    value.templateSpans.length === 1 && value.templateSpans[0].literal.text === tail &&
    propertyAccessPathMatches(
      value.templateSpans[0].expression,
      root,
      pathSegments,
      checker
    )
  );
}

function templateIdentifierValueValid(node, head, tail, identifier, checker) {
  const value = unwrapExpression(node);
  return Boolean(
    value && ts.isTemplateExpression(value) && value.head.text === head &&
    value.templateSpans.length === 1 && value.templateSpans[0].literal.text === tail &&
    identifierExpressionMatches(
      value.templateSpans[0].expression,
      identifier,
      checker
    )
  );
}

function enterpriseHeaderCallValid(
  statement,
  responseParameter,
  headerName,
  valueValid,
  checker
) {
  const call = directCallFromStatement(statement);
  return Boolean(
    call && ts.isPropertyAccessExpression(call.expression) &&
    propertyAccessPathMatches(
      call.expression,
      responseParameter,
      ["headers", "set"],
      checker
    ) && call.arguments.length === 2 && stringArgument(call, 0, headerName) &&
    valueValid(unwrapExpression(call.arguments[1]))
  );
}

function applyEnterpriseHeadersFunctionValid(sourceFile, checker) {
  const declaration = exportedFunction(sourceFile, "applyEnterpriseHeaders");
  if (!declaration?.body || declaration.asteriskToken ||
      declaration.modifiers?.some((modifier) =>
        modifier.kind === ts.SyntaxKind.AsyncKeyword) ||
      declaration.parameters.length !== 3 ||
      !declaration.parameters.every((parameter) => ts.isIdentifier(parameter.name)) ||
      !typeReferenceNamed(declaration.parameters[0].type, "Response") ||
      !typeReferenceNamed(declaration.parameters[1].type, "WorkerEnterpriseHeaderConfig") ||
      declaration.parameters[2].type?.kind !== ts.SyntaxKind.StringKeyword ||
      declaration.type?.kind !== ts.SyntaxKind.VoidKeyword ||
      topLevelDeclarationsNamed(sourceFile, "applyEnterpriseHeaders").length !== 1 ||
      !functionReferencesAreCalls(sourceFile, declaration, checker) ||
      declaration.body.statements.length !== 13) return false;
  const [response, config, requestId] = declaration.parameters.map((parameter) => parameter.name);
  const literalHeader = (index, name, value) => enterpriseHeaderCallValid(
    declaration.body.statements[index],
    response,
    name,
    (node) => ts.isStringLiteral(node) && node.text === value,
    checker
  );
  const configHeader = (index, name, property) => enterpriseHeaderCallValid(
    declaration.body.statements[index],
    response,
    name,
    (node) => propertyAccessPathMatches(node, config, [property], checker),
    checker
  );
  if (!literalHeader(0, "Cache-Control", "no-store") ||
      !enterpriseHeaderCallValid(
        declaration.body.statements[1],
        response,
        "Content-Security-Policy",
        (node) => templatePropertyValueValid(
          node,
          "frame-ancestors ",
          "",
          config,
          ["frameAncestors"],
          checker
        ),
        checker
      ) ||
      !literalHeader(2, "Permissions-Policy", "camera=(), microphone=(), geolocation=()") ||
      !literalHeader(3, "Referrer-Policy", "strict-origin-when-cross-origin") ||
      !literalHeader(4, "X-Content-Type-Options", "nosniff") ||
      !literalHeader(5, "X-Digentra-Edge", "cloudflare-workers") ||
      !configHeader(6, "X-Digentra-Edge-Deployment", "deploymentId") ||
      !configHeader(7, "X-Digentra-Edge-Release-Channel", "releaseChannel") ||
      !configHeader(8, "X-Digentra-Edge-Security-Policy", "securityPolicyId") ||
      !enterpriseHeaderCallValid(
        declaration.body.statements[9],
        response,
        "X-Digentra-Request-Id",
        (node) => identifierExpressionMatches(node, requestId, checker),
        checker
      ) || !literalHeader(10, "X-Frame-Options", "DENY") ||
      !literalHeader(11, "X-Permitted-Cross-Domain-Policies", "none")) return false;
  const productionGuard = declaration.body.statements[12];
  if (!ts.isIfStatement(productionGuard) || productionGuard.elseStatement ||
      !propertyAccessPathMatches(
        productionGuard.expression,
        config,
        ["isProduction"],
        checker
      ) || !ts.isBlock(productionGuard.thenStatement) ||
      productionGuard.thenStatement.statements.length !== 1) return false;
  return enterpriseHeaderCallValid(
    productionGuard.thenStatement.statements[0],
    response,
    "Strict-Transport-Security",
    (node) => templatePropertyValueValid(
      node,
      "max-age=",
      "; includeSubDomains; preload",
      config,
      ["hstsMaxAge"],
      checker
    ),
    checker
  );
}

function applyWorkerSecurityHeadersFunctionValid(sourceFile, checker) {
  const declaration = exportedFunction(sourceFile, "applyWorkerSecurityHeaders");
  if (!declaration?.body || declaration.asteriskToken ||
      declaration.modifiers?.some((modifier) =>
        modifier.kind === ts.SyntaxKind.AsyncKeyword) ||
      declaration.parameters.length !== 2 ||
      !declaration.parameters.every((parameter) => ts.isIdentifier(parameter.name)) ||
      !typeReferenceNamed(declaration.parameters[0].type, "Response") ||
      !declaration.parameters[1].initializer ||
      !ts.isStringLiteral(declaration.parameters[1].initializer) ||
      declaration.parameters[1].initializer.text !== "'none'" ||
      declaration.type?.kind !== ts.SyntaxKind.VoidKeyword ||
      topLevelDeclarationsNamed(sourceFile, "applyWorkerSecurityHeaders").length !== 1 ||
      !functionReferencesAreCalls(sourceFile, declaration, checker) ||
      declaration.body.statements.length !== 11) return false;

  const [response, frameAncestors] = declaration.parameters.map((parameter) => parameter.name);
  const literalHeader = (index, name, value) => enterpriseHeaderCallValid(
    declaration.body.statements[index],
    response,
    name,
    (node) => ts.isStringLiteral(node) && node.text === value,
    checker
  );
  return literalHeader(0, "Cache-Control", "no-store") &&
    enterpriseHeaderCallValid(
      declaration.body.statements[1],
      response,
      "Content-Security-Policy",
      (node) => templateIdentifierValueValid(
        node,
        "frame-ancestors ",
        "; object-src 'none'",
        frameAncestors,
        checker
      ),
      checker
    ) &&
    literalHeader(2, "Cross-Origin-Opener-Policy", "same-origin") &&
    literalHeader(3, "Cross-Origin-Resource-Policy", "cross-origin") &&
    literalHeader(4, "Origin-Agent-Cluster", "?1") &&
    literalHeader(5, "Permissions-Policy", "camera=(), microphone=(), geolocation=()") &&
    literalHeader(6, "Referrer-Policy", "strict-origin-when-cross-origin") &&
    literalHeader(7, "X-Content-Type-Options", "nosniff") &&
    literalHeader(8, "X-Frame-Options", "DENY") &&
    literalHeader(9, "X-Permitted-Cross-Domain-Policies", "none") &&
    literalHeader(10, "X-XSS-Protection", "0");
}

function applyWorkerHstsHeaderFunctionValid(sourceFile, checker) {
  const declaration = exportedFunction(sourceFile, "applyWorkerHstsHeader");
  const defaultMaxAge = exportedConstVariable(sourceFile, "defaultWorkerHstsMaxAge");
  if (!declaration?.body || declaration.asteriskToken ||
      declaration.modifiers?.some((modifier) =>
        modifier.kind === ts.SyntaxKind.AsyncKeyword) ||
      !defaultMaxAge?.initializer || !ts.isStringLiteral(defaultMaxAge.initializer) ||
      defaultMaxAge.initializer.text !== "63072000" ||
      declaration.parameters.length !== 2 ||
      !declaration.parameters.every((parameter) => ts.isIdentifier(parameter.name)) ||
      !typeReferenceNamed(declaration.parameters[0].type, "Response") ||
      !identifierExpressionMatches(
        declaration.parameters[1].initializer,
        defaultMaxAge.name,
        checker
      ) || declaration.type?.kind !== ts.SyntaxKind.VoidKeyword ||
      topLevelDeclarationsNamed(sourceFile, "applyWorkerHstsHeader").length !== 1 ||
      !functionReferencesAreCalls(sourceFile, declaration, checker) ||
      declaration.body.statements.length !== 1) return false;

  return enterpriseHeaderCallValid(
    declaration.body.statements[0],
    declaration.parameters[0].name,
    "Strict-Transport-Security",
    (node) => templateIdentifierValueValid(
      node,
      "max-age=",
      "; includeSubDomains; preload",
      declaration.parameters[1].name,
      checker
    ),
    checker
  );
}

function applyEnterpriseHeadersModuleFunctionValid(sourceFile, checker) {
  const declaration = exportedFunction(sourceFile, "applyEnterpriseHeaders");
  const securityOwner = exportedFunction(sourceFile, "applyWorkerSecurityHeaders");
  const hstsOwner = exportedFunction(sourceFile, "applyWorkerHstsHeader");
  if (!declaration?.body || declaration.asteriskToken ||
      declaration.modifiers?.some((modifier) =>
        modifier.kind === ts.SyntaxKind.AsyncKeyword) ||
      declaration.parameters.length !== 3 ||
      !declaration.parameters.every((parameter) => ts.isIdentifier(parameter.name)) ||
      !typeReferenceNamed(declaration.parameters[0].type, "Response") ||
      !typeReferenceNamed(declaration.parameters[1].type, "WorkerEnterpriseHeaderConfig") ||
      declaration.parameters[2].type?.kind !== ts.SyntaxKind.StringKeyword ||
      declaration.type?.kind !== ts.SyntaxKind.VoidKeyword ||
      !securityOwner || !hstsOwner ||
      topLevelDeclarationsNamed(sourceFile, "applyEnterpriseHeaders").length !== 1 ||
      !functionReferencesAreCalls(sourceFile, declaration, checker) ||
      declaration.body.statements.length !== 7) return false;

  const [response, config, requestId] = declaration.parameters.map((parameter) => parameter.name);
  const securityCall = directCallFromStatement(declaration.body.statements[0]);
  if (!callTargetsDeclaration(securityCall, securityOwner, checker) ||
      securityCall.arguments.length !== 2 ||
      !identifierExpressionMatches(securityCall.arguments[0], response, checker) ||
      !propertyAccessPathMatches(
        securityCall.arguments[1],
        config,
        ["frameAncestors"],
        checker
      )) return false;

  const literalHeader = (index, name, value) => enterpriseHeaderCallValid(
    declaration.body.statements[index],
    response,
    name,
    (node) => ts.isStringLiteral(node) && node.text === value,
    checker
  );
  const configHeader = (index, name, property) => enterpriseHeaderCallValid(
    declaration.body.statements[index],
    response,
    name,
    (node) => propertyAccessPathMatches(node, config, [property], checker),
    checker
  );
  if (!literalHeader(1, "X-Digentra-Edge", "cloudflare-workers") ||
      !configHeader(2, "X-Digentra-Edge-Deployment", "deploymentId") ||
      !configHeader(3, "X-Digentra-Edge-Release-Channel", "releaseChannel") ||
      !configHeader(4, "X-Digentra-Edge-Security-Policy", "securityPolicyId") ||
      !enterpriseHeaderCallValid(
        declaration.body.statements[5],
        response,
        "X-Digentra-Request-Id",
        (node) => identifierExpressionMatches(node, requestId, checker),
        checker
      )) return false;

  const productionGuard = declaration.body.statements[6];
  if (!ts.isIfStatement(productionGuard) || productionGuard.elseStatement ||
      !propertyAccessPathMatches(productionGuard.expression, config, ["isProduction"], checker) ||
      !ts.isBlock(productionGuard.thenStatement) ||
      productionGuard.thenStatement.statements.length !== 1) return false;
  const hstsCall = directCallFromStatement(productionGuard.thenStatement.statements[0]);
  return Boolean(
    callTargetsDeclaration(hstsCall, hstsOwner, checker) &&
    hstsCall.arguments.length === 2 &&
    identifierExpressionMatches(hstsCall.arguments[0], response, checker) &&
    propertyAccessPathMatches(hstsCall.arguments[1], config, ["hstsMaxAge"], checker)
  );
}

function responsePrimitivesModuleShapeValid(sourceFile) {
  const headerConfig = sourceFile.statements[0];
  const safeStatus = sourceFile.statements[1];
  const corsDeclaration = topLevelVariable(sourceFile, "defaultCorsHeaders");
  const corsStatement = corsDeclaration?.parent?.parent;
  const applyHeaders = exportedFunction(sourceFile, "applyEnterpriseHeaders");
  const safeJson = exportedFunction(sourceFile, "safeJson");
  return sourceFile.statements.length === 5 &&
    ts.isTypeAliasDeclaration(headerConfig) &&
    headerConfig.name.text === "WorkerEnterpriseHeaderConfig" &&
    ts.isTypeAliasDeclaration(safeStatus) &&
    safeStatus.name.text === "WorkerSafeJsonStatus" &&
    sourceFile.statements[2] === corsStatement &&
    sourceFile.statements[3] === applyHeaders &&
    sourceFile.statements[4] === safeJson &&
    topLevelDeclarationsNamed(sourceFile, "WorkerEnterpriseHeaderConfig").length === 1 &&
    topLevelDeclarationsNamed(sourceFile, "WorkerSafeJsonStatus").length === 1 &&
    topLevelDeclarationsNamed(sourceFile, "defaultCorsHeaders").length === 1 &&
    topLevelDeclarationsNamed(sourceFile, "applyEnterpriseHeaders").length === 1 &&
    topLevelDeclarationsNamed(sourceFile, "safeJson").length === 1;
}

function responsePrimitivesModuleShapeV2Valid(sourceFile) {
  const headerConfig = sourceFile.statements[0];
  const safeStatus = sourceFile.statements[1];
  const defaultHsts = exportedConstVariable(sourceFile, "defaultWorkerHstsMaxAge");
  const cors = exportedConstVariable(sourceFile, "defaultCorsHeaders");
  const securityHeaders = exportedFunction(sourceFile, "applyWorkerSecurityHeaders");
  const hsts = exportedFunction(sourceFile, "applyWorkerHstsHeader");
  const applyHeaders = exportedFunction(sourceFile, "applyEnterpriseHeaders");
  const safeJson = exportedFunction(sourceFile, "safeJson");
  return sourceFile.statements.length === 8 &&
    ts.isTypeAliasDeclaration(headerConfig) &&
    headerConfig.name.text === "WorkerEnterpriseHeaderConfig" &&
    ts.isTypeAliasDeclaration(safeStatus) &&
    safeStatus.name.text === "WorkerSafeJsonStatus" &&
    sourceFile.statements[2] === defaultHsts?.parent?.parent &&
    sourceFile.statements[3] === cors?.parent?.parent &&
    sourceFile.statements[4] === securityHeaders &&
    sourceFile.statements[5] === hsts &&
    sourceFile.statements[6] === applyHeaders &&
    sourceFile.statements[7] === safeJson &&
    [
      "WorkerEnterpriseHeaderConfig",
      "WorkerSafeJsonStatus",
      "defaultWorkerHstsMaxAge",
      "defaultCorsHeaders",
      "applyWorkerSecurityHeaders",
      "applyWorkerHstsHeader",
      "applyEnterpriseHeaders",
      "safeJson"
    ].every((name) => topLevelDeclarationsNamed(sourceFile, name).length === 1);
}

function safeJsonFunctionValid(sourceFile, libSourceFile, checker) {
  const declaration = exportedFunction(sourceFile, "safeJson");
  if (!declaration?.body || declaration.asteriskToken ||
      declaration.modifiers?.some((modifier) =>
        modifier.kind === ts.SyntaxKind.AsyncKeyword) ||
      topLevelDeclarationsNamed(sourceFile, "safeJson").length !== 1 ||
      declaration.parameters.length !== 2 ||
      !declaration.parameters.every((parameter) =>
        ts.isIdentifier(parameter.name) && !parameter.questionToken &&
        !parameter.initializer && !parameter.dotDotDotToken) ||
      !recordStringUnknownType(declaration.parameters[0].type) ||
      !typeReferenceNamed(declaration.parameters[1].type, "WorkerSafeJsonStatus") ||
      !typeReferenceNamed(declaration.type, "Response") ||
      !functionReferencesAreCalls(sourceFile, declaration, checker) ||
      declaration.body.statements.length !== 1 ||
      !ts.isReturnStatement(declaration.body.statements[0])) return false;
  const returned = unwrapExpression(declaration.body.statements[0].expression);
  if (!ts.isNewExpression(returned) || !ts.isIdentifier(returned.expression) ||
      returned.expression.text !== "Response" ||
      !identifierResolvesToSourceFile(checker, returned.expression, libSourceFile) ||
      returned.arguments?.length !== 2) return false;
  const serializedBody = unwrapExpression(returned.arguments[0]);
  if (!ts.isCallExpression(serializedBody) || serializedBody.arguments.length !== 1 ||
      !ts.isPropertyAccessExpression(serializedBody.expression) ||
      !ts.isIdentifier(serializedBody.expression.expression) ||
      serializedBody.expression.expression.text !== "JSON" ||
      !identifierResolvesToSourceFile(
        checker,
        serializedBody.expression.expression,
        libSourceFile
      ) ||
      serializedBody.expression.name.text !== "stringify" ||
      !identifierExpressionMatches(
        serializedBody.arguments[0],
        declaration.parameters[0].name,
        checker
      )) return false;
  const options = unwrapExpression(returned.arguments[1]);
  if (!objectHasExactPropertyNames(options, ["headers", "status"])) return false;
  const headers = objectPropertyValue(options, "headers");
  if (!headers || !objectHasExactPropertyNames(headers, ["Content-Type"])) return false;
  const contentType = objectPropertyValue(headers, "Content-Type");
  const statusProperties = options.properties.filter((property) =>
    staticPropertyName(property.name) === "status");
  return Boolean(
    contentType && ts.isStringLiteral(contentType) &&
    contentType.text === "application/json; charset=utf-8" &&
    statusProperties.length === 1 &&
    ts.isShorthandPropertyAssignment(statusProperties[0]) &&
    checker.getShorthandAssignmentValueSymbol(statusProperties[0]) ===
      symbolAt(checker, declaration.parameters[1].name)
  );
}

function finalizedEarlyResponseFunctionEvidence(
  sourceFile,
  responsePrimitivesSourceFile,
  requestObservationSourceFile,
  libSourceFile,
  applyHeadersOwnerValid,
  requestObservationOwnerValid,
  serviceOwnerValid,
  checker
) {
  const declaration = topLevelFunction(sourceFile, "finalizedEarlyResponse");
  const applyHeadersImport = valueImportSpecifier(
    sourceFile,
    "./api-worker/responsePrimitives",
    "applyEnterpriseHeaders"
  );
  const applyHeadersFunction = exportedFunction(
    responsePrimitivesSourceFile,
    "applyEnterpriseHeaders"
  );
  const modularObservation = Boolean(requestObservationSourceFile);
  const observationFunction = modularObservation
    ? exportedFunction(requestObservationSourceFile, "scheduleRequestObservation")
    : topLevelFunction(sourceFile, "scheduleRequestObservation");
  const observationImport = modularObservation
    ? valueImportSpecifier(
        sourceFile,
        "./api-worker/requestObservation",
        "scheduleRequestObservation"
      )
    : undefined;
  const preRoutingImport = modularObservation
    ? valueImportSpecifier(
        sourceFile,
        "./api-worker/requestObservation",
        "workerPreRoutingObservationRouteId"
      )
    : undefined;
  const preRoutingOwner = modularObservation
    ? exportedConstVariable(
        requestObservationSourceFile,
        "workerPreRoutingObservationRouteId"
      )
    : undefined;
  const observationOwnerValid = modularObservation
    ? requestObservationOwnerValid
    : scheduleRequestObservationFunctionValid(
        sourceFile,
        libSourceFile,
        serviceOwnerValid,
        checker
      );
  const invalid = () => ({
    declaration,
    headerOwnerValid: applyHeadersOwnerValid,
    observationOwnerValid,
    valid: false
  });
  if (!declaration?.body || declaration.asteriskToken ||
      declaration.modifiers?.some((modifier) =>
        modifier.kind === ts.SyntaxKind.AsyncKeyword) ||
      topLevelDeclarationsNamed(sourceFile, "finalizedEarlyResponse").length !== 1 ||
      declaration.parameters.length !== 2 ||
      !declaration.parameters.every((parameter) => ts.isIdentifier(parameter.name)) ||
      !functionReferencesAreCalls(sourceFile, declaration, checker) ||
      declaration.body.statements.length !== 3) return invalid();
  const [headerStatement, observationStatement, returnStatement] = declaration.body.statements;
  const headerCall = directCallFromStatement(headerStatement);
  if (!headerCall || !ts.isIdentifier(headerCall.expression) ||
      !referenceResolvesToExport(
        checker,
        headerCall.expression,
        applyHeadersImport,
        applyHeadersFunction
      ) ||
      headerCall.arguments.length !== 3 ||
      !identifierExpressionMatches(
        headerCall.arguments[0],
        declaration.parameters[0].name,
        checker
      ) || !propertyAccessPathMatches(
        headerCall.arguments[1],
        declaration.parameters[1].name,
        ["config"],
        checker
      ) || !propertyAccessPathMatches(
        headerCall.arguments[2],
        declaration.parameters[1].name,
        ["requestId"],
        checker
      )) return invalid();
  const observationCall = directCallFromStatement(observationStatement);
  const observationCallOwnerValid = modularObservation
    ? observationCall && ts.isIdentifier(observationCall.expression) &&
      referenceResolvesToExport(
        checker,
        observationCall.expression,
        observationImport,
        observationFunction
      )
    : callTargetsDeclaration(observationCall, observationFunction, checker);
  if (!observationCallOwnerValid || observationCall.arguments.length !== 1) {
    return invalid();
  }
  const observation = unwrapExpression(observationCall.arguments[0]);
  const commonValuesValid = propertyAccessPathMatches(
    objectPropertyValue(observation, "config"),
    declaration.parameters[1].name,
    ["config"],
    checker
  ) && propertyAccessPathMatches(
    objectPropertyValue(observation, "context"),
    declaration.parameters[1].name,
    ["context"],
    checker
  ) && propertyAccessPathMatches(
    objectPropertyValue(observation, "requestId"),
    declaration.parameters[1].name,
    ["requestId"],
    checker
  ) && propertyAccessPathMatches(
    objectPropertyValue(observation, "startedAt"),
    declaration.parameters[1].name,
    ["startedAt"],
    checker
  ) && propertyAccessPathMatches(
    objectPropertyValue(observation, "status"),
    declaration.parameters[0].name,
    ["status"],
    checker
  );
  let valuesValid = false;
  if (modularObservation) {
    if (!objectHasExactPropertyNames(observation, [
      "config",
      "context",
      "method",
      "requestId",
      "routeTemplate",
      "serviceName",
      "startedAt",
      "status"
    ])) return invalid();
    const routeTemplate = objectPropertyValue(observation, "routeTemplate");
    const serviceDeclaration = topLevelVariable(sourceFile, "serviceName");
    valuesValid = Boolean(
      commonValuesValid &&
      propertyAccessPathMatches(
        objectPropertyValue(observation, "method"),
        declaration.parameters[1].name,
        ["request", "method"],
        checker
      ) &&
      routeTemplate && ts.isIdentifier(routeTemplate) &&
      referenceResolvesToExport(
        checker,
        routeTemplate,
        preRoutingImport,
        preRoutingOwner
      ) &&
      serviceDeclaration && identifierExpressionMatches(
        objectPropertyValue(observation, "serviceName"),
        serviceDeclaration.name,
        checker
      )
    );
  } else {
    if (!objectHasExactPropertyNames(
      observation,
      ["config", "context", "path", "requestId", "startedAt", "status"]
    )) return invalid();
    const pathValue = objectPropertyValue(observation, "path");
    const pathProperty = unwrapExpression(pathValue);
    const pathUrl = ts.isPropertyAccessExpression(pathProperty) &&
        pathProperty.name.text === "pathname"
      ? unwrapExpression(pathProperty.expression)
      : undefined;
    valuesValid = Boolean(
      commonValuesValid && pathUrl && ts.isNewExpression(pathUrl) &&
      ts.isIdentifier(pathUrl.expression) && pathUrl.expression.text === "URL" &&
      identifierResolvesToSourceFile(checker, pathUrl.expression, libSourceFile) &&
      pathUrl.arguments?.length === 1 &&
      propertyAccessPathMatches(
        pathUrl.arguments[0],
        declaration.parameters[1].name,
        ["request", "url"],
        checker
      )
    );
  }
  return {
    declaration,
    headerOwnerValid: applyHeadersOwnerValid,
    observationOwnerValid,
    valid: applyHeadersOwnerValid && observationOwnerValid && valuesValid &&
      ts.isReturnStatement(returnStatement) &&
      identifierExpressionMatches(
        returnStatement.expression,
        declaration.parameters[0].name,
        checker
      )
  };
}

function httpFinalizationInputValid(input, context, checker) {
  return objectHasExactPropertyNames(
    input,
    ["config", "context", "request", "requestId", "startedAt"]
  ) && identifierExpressionMatches(
    objectPropertyValue(input, "config"),
    context.configDeclaration,
    checker
  ) && propertyAccessPathMatches(
    objectPropertyValue(input, "context"),
    context.callbackContext,
    ["executionCtx"],
    checker
  ) && propertyAccessPathMatches(
    objectPropertyValue(input, "request"),
    context.callbackContext,
    ["req", "raw"],
    checker
  ) && identifierExpressionMatches(
    objectPropertyValue(input, "requestId"),
    context.requestIdDeclaration,
    checker
  ) && identifierExpressionMatches(
    objectPropertyValue(input, "startedAt"),
    context.startedAtDeclaration,
    checker
  );
}

function httpOwnedEarlyResponseEvidence(
  statement,
  finalizedFunction,
  safeJsonImport,
  safeJsonFunction,
  context,
  expectedError,
  expectedStatus,
  checker
) {
  const evidence = {
    bodyValid: false,
    finalizationInputValid: false,
    finalizedCallValid: false,
    safeJsonCallValid: false,
    valid: false
  };
  if (!statement || !ts.isReturnStatement(statement) || !statement.expression) return evidence;
  const finalizedCall = unwrapExpression(statement.expression);
  if (!ts.isCallExpression(finalizedCall) ||
      !callTargetsDeclaration(finalizedCall, finalizedFunction, checker) ||
      finalizedCall.arguments.length !== 2) return evidence;
  evidence.finalizedCallValid = true;
  const safeJsonCall = unwrapExpression(finalizedCall.arguments[0]);
  if (!ts.isCallExpression(safeJsonCall) || !ts.isIdentifier(safeJsonCall.expression) ||
      !referenceResolvesToExport(
        checker,
        safeJsonCall.expression,
        safeJsonImport,
        safeJsonFunction
      ) ||
      safeJsonCall.arguments.length !== 2) {
    return evidence;
  }
  evidence.safeJsonCallValid = true;
  const body = unwrapExpression(safeJsonCall.arguments[0]);
  const status = unwrapExpression(safeJsonCall.arguments[1]);
  if (!body || !ts.isObjectLiteralExpression(body) || !status ||
      !ts.isNumericLiteral(status) || status.text !== expectedStatus ||
      !objectHasExactPropertyNames(body, ["error", "success"])) return evidence;
  const error = objectPropertyValue(body, "error");
  const success = objectPropertyValue(body, "success");
  evidence.bodyValid = Boolean(
    error && ts.isStringLiteral(error) && error.text === expectedError &&
    success?.kind === ts.SyntaxKind.FalseKeyword
  );
  const finalizationInput = unwrapExpression(finalizedCall.arguments[1]);
  evidence.finalizationInputValid = httpFinalizationInputValid(
    finalizationInput,
    context,
    checker
  );
  evidence.valid = evidence.bodyValid && evidence.finalizationInputValid;
  return evidence;
}

function pureRuntimeLiteral(node) {
  const expression = unwrapExpression(node);
  if (!expression) return false;
  if (ts.isStringLiteral(expression) || ts.isNoSubstitutionTemplateLiteral(expression) ||
      ts.isNumericLiteral(expression) || expression.kind === ts.SyntaxKind.TrueKeyword ||
      expression.kind === ts.SyntaxKind.FalseKeyword ||
      expression.kind === ts.SyntaxKind.NullKeyword) return true;
  if (ts.isPrefixUnaryExpression(expression) &&
      [ts.SyntaxKind.PlusToken, ts.SyntaxKind.MinusToken].includes(expression.operator)) {
    return ts.isNumericLiteral(unwrapExpression(expression.operand));
  }
  if (ts.isArrayLiteralExpression(expression)) {
    return expression.elements.every((element) =>
      !ts.isSpreadElement(element) && !ts.isOmittedExpression(element) &&
      pureRuntimeLiteral(element));
  }
  return ts.isObjectLiteralExpression(expression) && expression.properties.every((property) =>
    ts.isPropertyAssignment(property) && staticPropertyName(property.name) !== undefined &&
    pureRuntimeLiteral(property.initializer));
}

function functionControlFlowReturns(declaration) {
  const returns = [];
  if (!declaration?.body) return returns;
  const visit = (node) => {
    if (node !== declaration.body && ts.isFunctionLike(node)) return;
    if (ts.isReturnStatement(node)) returns.push(node);
    ts.forEachChild(node, visit);
  };
  visit(declaration.body);
  return returns;
}

function importedRouteRegistrarCallUsesApp(reference, checker) {
  const call = reference.parent;
  if (!ts.isCallExpression(call) || call.arguments[0] !== reference ||
      !ts.isIdentifier(call.expression) ||
      !/^registerWorker[A-Z][A-Za-z0-9]*Routes$/u.test(call.expression.text)) return false;
  const callSymbol = symbolAt(checker, call.expression);
  if (!callSymbol || (callSymbol.flags & ts.SymbolFlags.Alias) === 0 ||
      callSymbol.declarations?.length !== 1 ||
      !ts.isImportSpecifier(callSymbol.declarations[0])) return false;
  const importDeclaration = callSymbol.declarations[0].parent?.parent?.parent;
  return Boolean(
    importDeclaration && ts.isImportDeclaration(importDeclaration) &&
    ts.isStringLiteral(importDeclaration.moduleSpecifier) &&
    importDeclaration.moduleSpecifier.text.startsWith("./api-worker/")
  );
}

function appReferenceUsageValid(reference, declaration, finalReturn, checker) {
  if (reference === declaration.name) return true;
  if (reference.parent === finalReturn && finalReturn.expression === reference) return true;
  if (ts.isPropertyAccessExpression(reference.parent) &&
      reference.parent.expression === reference &&
      ["notFound", "onError", "use"].includes(reference.parent.name.text)) {
    const call = reference.parent.parent;
    return ts.isCallExpression(call) && call.expression === reference.parent;
  }
  if (!importedRouteRegistrarCallUsesApp(reference, checker)) return false;
  const call = reference.parent;
  const appFactoryBody = declaration.parent?.parent?.parent;
  return ts.isExpressionStatement(call.parent) && call.parent.parent === appFactoryBody;
}

function appRuntimeBindingEvidence(appFactory, appDeclaration, finalReturn, checker) {
  const bindingValid = Boolean(
    appDeclaration && isConstVariable(appDeclaration) &&
    appDeclaration.parent.declarations.length === 1
  );
  const references = appDeclaration?.name && ts.isIdentifier(appDeclaration.name)
    ? descendantNodesMatching(appFactory, (node) =>
      ts.isIdentifier(node) && identifiersShareSymbol(checker, node, appDeclaration.name))
    : [];
  return {
    bindingValid,
    fetchMutationFree: Boolean(appDeclaration) && references.every((reference) =>
      appReferenceUsageValid(reference, appDeclaration, finalReturn, checker))
  };
}

function httpWiringEvidence(
  sourceFile,
  checker,
  loadConfigImport,
  loadConfigFunction,
  guardImport,
  guardFunction,
  safeJsonFunction,
  responsePrimitivesSourceFile,
  requestObservationSourceFile,
  libSourceFile,
  honoSourceFile,
  honoSecureHeadersSourceFile,
  applyHeadersOwnerValid,
  requestObservationOwnerValid,
  serviceOwnerValid,
  responseOwnerValid
) {
  const appFactory = topLevelFunction(sourceFile, "createApiWorkerApp");
  const finalizedEvidence = finalizedEarlyResponseFunctionEvidence(
    sourceFile,
    responsePrimitivesSourceFile,
    requestObservationSourceFile,
    libSourceFile,
    applyHeadersOwnerValid,
    requestObservationOwnerValid,
    serviceOwnerValid,
    checker
  );
  const finalizedFunction = finalizedEvidence.declaration;
  const safeJsonImport = valueImportSpecifier(
    sourceFile,
    "./api-worker/responsePrimitives",
    "safeJson"
  );
  if (!appFactory?.body || !finalizedFunction || !safeJsonImport) {
    return {
      finalizedOwnerValid: finalizedEvidence.valid,
      guardCall: undefined,
      guardValid: false,
      headerOwnerValid: finalizedEvidence.headerOwnerValid,
      appBindingValid: false,
      appConstructionValid: false,
      appFetchMutationFree: false,
      appFactoryReturnValid: false,
      singleReturnValid: false,
      middlewarePriorityValid: false,
      observationOwnerValid: finalizedEvidence.observationOwnerValid,
      secureHeadersArgumentsValid: false,
      secureHeadersOwnerValid: false,
      loadCall: undefined,
      loadValid: false
    };
  }
  const appDeclarations = appFactory.body.statements.filter(ts.isVariableStatement)
    .flatMap((statement) => statement.declarationList.declarations)
    .filter((declaration) => ts.isIdentifier(declaration.name) && declaration.name.text === "app");
  const appDeclaration = appDeclarations.length === 1 ? appDeclarations[0] : undefined;
  const appStatements = appFactory.body.statements;
  const middlewareRegistrations = appStatements.map((statement, index) => ({
    call: directCallFromStatement(statement),
    index,
    statement
  })).filter(({ call }) => call && ts.isPropertyAccessExpression(call.expression) &&
      call.expression.name.text === "use" && ts.isIdentifier(call.expression.expression) &&
      appDeclaration && identifiersShareSymbol(
        checker,
        call.expression.expression,
        appDeclaration.name
      ) && stringArgument(call, 0, "*") && call.arguments.length === 2 &&
      ts.isArrowFunction(unwrapExpression(call.arguments[1])));
  if (middlewareRegistrations.length !== 1) {
    return {
      finalizedOwnerValid: finalizedEvidence.valid,
      guardCall: undefined,
      guardValid: false,
      headerOwnerValid: finalizedEvidence.headerOwnerValid,
      appBindingValid: false,
      appConstructionValid: false,
      appFetchMutationFree: false,
      appFactoryReturnValid: false,
      singleReturnValid: false,
      middlewarePriorityValid: false,
      observationOwnerValid: finalizedEvidence.observationOwnerValid,
      secureHeadersArgumentsValid: false,
      secureHeadersOwnerValid: false,
      loadCall: undefined,
      loadValid: false
    };
  }
  const middlewareRegistration = middlewareRegistrations[0];
  const callback = unwrapExpression(middlewareRegistration.call.arguments[1]);
  if (!ts.isArrowFunction(callback) || !ts.isBlock(callback.body) ||
      callback.parameters.length !== 2 ||
      !callback.parameters.every((parameter) => ts.isIdentifier(parameter.name)) ||
      callback.parameters[0].name.text !== "c" || callback.parameters[1].name.text !== "next" ||
      !callback.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.AsyncKeyword)) {
    return {
      finalizedOwnerValid: finalizedEvidence.valid,
      guardCall: undefined,
      guardValid: false,
      headerOwnerValid: finalizedEvidence.headerOwnerValid,
      appBindingValid: false,
      appConstructionValid: false,
      appFetchMutationFree: false,
      appFactoryReturnValid: false,
      singleReturnValid: false,
      middlewarePriorityValid: false,
      observationOwnerValid: finalizedEvidence.observationOwnerValid,
      secureHeadersArgumentsValid: false,
      secureHeadersOwnerValid: false,
      loadCall: undefined,
      loadValid: false
    };
  }
  const appDeclarationStatement = appDeclaration?.parent?.parent;
  const appDeclarationIndex = appStatements.indexOf(appDeclarationStatement);
  const honoImport = valueImportSpecifier(sourceFile, "hono", "Hono");
  const honoDeclarations = topLevelDeclarationsNamed(honoSourceFile, "Hono");
  const honoDeclaration = honoDeclarations.length === 1 ? honoDeclarations[0] : undefined;
  const appInitializer = unwrapExpression(appDeclaration?.initializer);
  const appConstructionValid = Boolean(
    appInitializer && ts.isNewExpression(appInitializer) &&
    ts.isIdentifier(appInitializer.expression) &&
    referenceResolvesToExport(
      checker,
      appInitializer.expression,
      honoImport,
      honoDeclaration
    ) && appInitializer.arguments?.length === 0
  );
  const appReturn = appStatements.at(-1);
  const appFactoryReturnValid = Boolean(
    appReturn && ts.isReturnStatement(appReturn) &&
    identifierExpressionMatches(appReturn.expression, appDeclaration?.name, checker)
  );
  const singleReturnValid = appFactoryReturnValid &&
    functionControlFlowReturns(appFactory).length === 1;
  const appRuntimeBinding = appRuntimeBindingEvidence(
    appFactory,
    appDeclaration,
    appReturn,
    checker
  );
  const secureHeadersRegistration = directCallFromStatement(
    appStatements[appDeclarationIndex + 1]
  );
  const secureHeadersFactory = secureHeadersRegistration?.arguments[1]
    ? unwrapExpression(secureHeadersRegistration.arguments[1])
    : undefined;
  const secureHeadersImport = valueImportSpecifier(
    sourceFile,
    "hono/secure-headers",
    "secureHeaders"
  );
  const secureHeadersFunction = exportedFunction(
    honoSecureHeadersSourceFile,
    "secureHeaders"
  );
  const secureHeadersOwnerValid = Boolean(
    secureHeadersFactory && ts.isCallExpression(secureHeadersFactory) &&
    ts.isIdentifier(secureHeadersFactory.expression) &&
    referenceResolvesToExport(
      checker,
      secureHeadersFactory.expression,
      secureHeadersImport,
      secureHeadersFunction
    )
  );
  const secureHeadersArgument = secureHeadersFactory?.arguments[0]
    ? unwrapExpression(secureHeadersFactory.arguments[0])
    : undefined;
  const secureHeadersArgumentsValid = Boolean(
    secureHeadersFactory && ts.isCallExpression(secureHeadersFactory) &&
    secureHeadersFactory.arguments.length === 1 && secureHeadersArgument &&
    ts.isObjectLiteralExpression(secureHeadersArgument) &&
    pureRuntimeLiteral(secureHeadersArgument)
  );
  const middlewarePriorityValid = Boolean(
    appRuntimeBinding.bindingValid && appConstructionValid && appDeclarationIndex === 0 &&
    secureHeadersRegistration &&
    ts.isPropertyAccessExpression(secureHeadersRegistration.expression) &&
    secureHeadersRegistration.expression.name.text === "use" &&
    ts.isIdentifier(secureHeadersRegistration.expression.expression) &&
    identifiersShareSymbol(
      checker,
      secureHeadersRegistration.expression.expression,
      appDeclaration.name
    ) && secureHeadersRegistration.arguments.length === 2 &&
    stringArgument(secureHeadersRegistration, 0, "*") &&
    secureHeadersOwnerValid && secureHeadersArgumentsValid &&
    middlewareRegistration.index === appDeclarationIndex + 2
  );
  const statements = callback.body.statements;
  const firstStatement = statements[0];
  const configDeclaration = ts.isVariableStatement(firstStatement) &&
      isConstVariable(firstStatement.declarationList.declarations[0]) &&
      firstStatement.declarationList.declarations.length === 1
    ? firstStatement.declarationList.declarations[0]
    : undefined;
  const loadCall = configDeclaration?.initializer
    ? unwrapExpression(configDeclaration.initializer)
    : undefined;
  const loadValid = Boolean(
    configDeclaration && ts.isIdentifier(configDeclaration.name) &&
    configDeclaration.name.text === "config" && ts.isCallExpression(loadCall) &&
    ownerCallMatches(
      loadCall,
      loadConfigImport,
      loadConfigFunction,
      callback.parameters[0].name,
      "env",
      checker
    )
  );
  const constDeclarationAt = (index, name) => {
    const statement = statements[index];
    if (!ts.isVariableStatement(statement) ||
        statement.declarationList.declarations.length !== 1 ||
        !isConstVariable(statement.declarationList.declarations[0])) return undefined;
    const declaration = statement.declarationList.declarations[0];
    return ts.isIdentifier(declaration.name) && declaration.name.text === name
      ? declaration
      : undefined;
  };
  const requestIdDeclaration = constDeclarationAt(1, "requestId");
  const startedAtDeclaration = constDeclarationAt(2, "startedAt");
  const requestIdCall = requestIdDeclaration?.initializer
    ? unwrapExpression(requestIdDeclaration.initializer)
    : undefined;
  const requestIdValid = Boolean(
    callTargetsIdentifierBinding(requestIdCall, sourceFile, "requestIdFor", checker) &&
    requestIdCall.arguments.length === 1 && propertyAccessPathMatches(
      requestIdCall.arguments[0],
      callback.parameters[0].name,
      ["req", "raw"],
      checker
    )
  );
  const startedAtCall = startedAtDeclaration?.initializer
    ? unwrapExpression(startedAtDeclaration.initializer)
    : undefined;
  const startedAtValid = Boolean(
    startedAtCall && ts.isCallExpression(startedAtCall) &&
    startedAtCall.arguments.length === 0 &&
    ts.isPropertyAccessExpression(startedAtCall.expression) &&
    ts.isIdentifier(startedAtCall.expression.expression) &&
    startedAtCall.expression.expression.text === "Date" &&
    identifierResolvesToSourceFile(
      checker,
      startedAtCall.expression.expression,
      libSourceFile
    ) &&
    startedAtCall.expression.name.text === "now"
  );
  const setStatementValid = (index, key, declaration) => {
    const call = directCallFromStatement(statements[index]);
    return Boolean(
      call && ts.isPropertyAccessExpression(call.expression) &&
      call.expression.name.text === "set" &&
      ts.isIdentifier(call.expression.expression) &&
      identifiersShareSymbol(
        checker,
        call.expression.expression,
        callback.parameters[0].name
      ) && call.arguments.length === 2 && stringArgument(call, 0, key) &&
      identifierExpressionMatches(call.arguments[1], declaration, checker)
    );
  };
  const responseContext = {
    callbackContext: callback.parameters[0].name,
    configDeclaration: configDeclaration?.name,
    requestIdDeclaration: requestIdDeclaration?.name,
    startedAtDeclaration: startedAtDeclaration?.name
  };
  const hostStatement = statements[6];
  const hostCondition = hostStatement && ts.isIfStatement(hostStatement)
    ? unwrapExpression(hostStatement.expression)
    : undefined;
  const hostCall = hostCondition && ts.isPrefixUnaryExpression(hostCondition) &&
      hostCondition.operator === ts.SyntaxKind.ExclamationToken
    ? unwrapExpression(hostCondition.operand)
    : undefined;
  const hostResponseEvidence = hostStatement && ts.isIfStatement(hostStatement) &&
      ts.isBlock(hostStatement.thenStatement) &&
      hostStatement.thenStatement.statements.length === 1
    ? httpOwnedEarlyResponseEvidence(
        hostStatement.thenStatement.statements[0],
        finalizedFunction,
        safeJsonImport,
        safeJsonFunction,
        responseContext,
        "host_not_allowed",
        "421",
        checker
      )
    : { valid: false };
  const hostGuardValid = Boolean(
    hostStatement && ts.isIfStatement(hostStatement) && !hostStatement.elseStatement &&
    hostCall && ts.isCallExpression(hostCall) &&
    callTargetsIdentifierBinding(hostCall, sourceFile, "isAllowedHost", checker) &&
    hostCall.arguments.length === 2 && propertyAccessPathMatches(
      hostCall.arguments[0],
      callback.parameters[0].name,
      ["req", "raw"],
      checker
    ) && identifierExpressionMatches(
      hostCall.arguments[1],
      configDeclaration?.name,
      checker
    ) && ts.isBlock(hostStatement.thenStatement) &&
    hostStatement.thenStatement.statements.length === 1 &&
    hostResponseEvidence.valid
  );
  const guardMatches = statements.filter(ts.isIfStatement).map((statement) => {
    const condition = unwrapExpression(statement.expression);
    if (!ts.isCallExpression(condition) || !ownerCallMatches(
      condition,
      guardImport,
      guardFunction,
      callback.parameters[0].name,
      "env",
      checker
    ) || statement.elseStatement || !ts.isBlock(statement.thenStatement) ||
        statement.thenStatement.statements.length !== 1 ||
        !httpOwnedEarlyResponseEvidence(
          statement.thenStatement.statements[0],
          finalizedFunction,
          safeJsonImport,
          safeJsonFunction,
          responseContext,
          "forbidden_worker_secret_binding",
          "503",
          checker
        ).valid) return undefined;
    return { condition, statement };
  }).filter(Boolean);
  const guardMatch = guardMatches.length === 1 ? guardMatches[0] : undefined;
  const dominanceValid = Boolean(
    middlewarePriorityValid && appRuntimeBinding.fetchMutationFree && singleReturnValid &&
    loadValid && requestIdValid && startedAtValid &&
    setStatementValid(3, "config", configDeclaration?.name) &&
    setStatementValid(4, "requestId", requestIdDeclaration?.name) &&
    setStatementValid(5, "startedAt", startedAtDeclaration?.name) &&
    hostGuardValid && guardMatch?.statement === statements[7]
  );
  const ownershipValid = finalizedEvidence.valid && responseOwnerValid;
  return {
    dominanceValid,
    appBindingValid: appRuntimeBinding.bindingValid,
    appConstructionValid,
    appFetchMutationFree: appRuntimeBinding.fetchMutationFree,
    appFactoryReturnValid,
    finalizedOwnerValid: finalizedEvidence.valid,
    guardCall: dominanceValid && ownershipValid ? guardMatch?.condition : undefined,
    guardValid: dominanceValid && ownershipValid && Boolean(guardMatch),
    hostGuardValid,
    hostResponseEvidence,
    headerOwnerValid: finalizedEvidence.headerOwnerValid,
    loadCall: dominanceValid ? loadCall : undefined,
    loadOwnerCallValid: loadValid,
    loadValid: dominanceValid,
    middlewarePriorityValid,
    observationOwnerValid: finalizedEvidence.observationOwnerValid,
    requestIdValid,
    responseOwnerValid,
    secureHeadersArgumentsValid,
    secureHeadersOwnerValid,
    singleReturnValid,
    startedAtValid
  };
}

function objectMethodNamed(object, name) {
  const matches = object.properties.filter((property) =>
    ts.isMethodDeclaration(property) && staticPropertyName(property.name) === name);
  return matches.length === 1 ? matches[0] : undefined;
}

function entrypointWiringEvidence(sourceFile, checker) {
  const appFactory = topLevelFunction(sourceFile, "createApiWorkerApp");
  const entrypointFactory = topLevelFunction(sourceFile, "createApiWorkerEntrypoint");
  const defaultDependencies = topLevelVariable(sourceFile, "defaultApiWorkerDependencies");
  const queueHandler = topLevelFunction(sourceFile, "handleAiOutboxDispatchQueueBatch");
  const workerEntrypoint = topLevelVariable(sourceFile, "workerEntrypoint");
  const evidence = {
    bindingValid: false,
    constructionValid: false,
    defaultExportValid: false,
    fetchValid: false,
    namedExportsValid: false,
    queueValid: false,
    valid: false
  };
  if (!appFactory || !entrypointFactory?.body || !defaultDependencies ||
      !queueHandler || !workerEntrypoint ||
      topLevelDeclarationsNamed(sourceFile, "createApiWorkerApp").length !== 1 ||
      topLevelDeclarationsNamed(sourceFile, "createApiWorkerEntrypoint").length !== 1 ||
      topLevelDeclarationsNamed(sourceFile, "workerEntrypoint").length !== 1 ||
      !functionReferencesAreCallsOrExports(sourceFile, appFactory, checker) ||
      !functionReferencesAreCallsOrExports(sourceFile, entrypointFactory, checker) ||
      !functionReferencesAreCalls(sourceFile, queueHandler, checker) ||
      entrypointFactory.parameters.length !== 1 ||
      !ts.isIdentifier(entrypointFactory.parameters[0].name) ||
      !identifierExpressionMatches(
        entrypointFactory.parameters[0].initializer,
        defaultDependencies.name,
        checker
      ) ||
      entrypointFactory.body.statements.length !== 2) return evidence;
  const dependencies = entrypointFactory.parameters[0].name;
  const [appStatement, returnStatement] = entrypointFactory.body.statements;
  if (!ts.isVariableStatement(appStatement) ||
      appStatement.declarationList.declarations.length !== 1 ||
      !isConstVariable(appStatement.declarationList.declarations[0])) return evidence;
  const appDeclaration = appStatement.declarationList.declarations[0];
  const appCall = unwrapExpression(appDeclaration.initializer);
  if (!ts.isIdentifier(appDeclaration.name) || appDeclaration.name.text !== "app" ||
      !appCall || !ts.isCallExpression(appCall) ||
      !callTargetsDeclaration(appCall, appFactory, checker) || appCall.arguments.length !== 1 ||
      !identifierExpressionMatches(appCall.arguments[0], dependencies, checker) ||
      !ts.isReturnStatement(returnStatement)) return evidence;
  const returned = unwrapExpression(returnStatement.expression);
  if (!returned || !objectHasExactPropertyNames(returned, ["fetch", "queue"])) return evidence;
  const fetchMethod = objectMethodNamed(returned, "fetch");
  const queueMethod = objectMethodNamed(returned, "queue");
  if (!fetchMethod?.body || fetchMethod.parameters.length !== 3 ||
      !fetchMethod.parameters.every((parameter) => ts.isIdentifier(parameter.name)) ||
      fetchMethod.body.statements.length !== 1 ||
      !ts.isReturnStatement(fetchMethod.body.statements[0])) return evidence;
  const fetchCall = unwrapExpression(fetchMethod.body.statements[0].expression);
  evidence.fetchValid = Boolean(
    fetchCall && ts.isCallExpression(fetchCall) &&
    ts.isPropertyAccessExpression(fetchCall.expression) &&
    fetchCall.expression.name.text === "fetch" &&
    identifierExpressionMatches(fetchCall.expression.expression, appDeclaration.name, checker) &&
    fetchCall.arguments.length === 3 && fetchCall.arguments.every((argument, index) =>
      identifierExpressionMatches(
        argument,
        fetchMethod.parameters[index].name,
        checker
      ))
  );
  if (!queueMethod?.body || queueMethod.parameters.length !== 3 ||
      !queueMethod.parameters.every((parameter) => ts.isIdentifier(parameter.name)) ||
      queueMethod.body.statements.length !== 2 ||
      !ts.isExpressionStatement(queueMethod.body.statements[0]) ||
      !ts.isVoidExpression(unwrapExpression(queueMethod.body.statements[0].expression)) ||
      !identifierExpressionMatches(
        unwrapExpression(queueMethod.body.statements[0].expression).expression,
        queueMethod.parameters[2].name,
        checker
      ) || !ts.isReturnStatement(queueMethod.body.statements[1])) return evidence;
  const queueCall = unwrapExpression(queueMethod.body.statements[1].expression);
  const queueInput = queueCall?.arguments[0] ? unwrapExpression(queueCall.arguments[0]) : undefined;
  evidence.queueValid = Boolean(
    queueCall && ts.isCallExpression(queueCall) &&
    callTargetsDeclaration(queueCall, queueHandler, checker) && queueCall.arguments.length === 1 &&
    objectHasExactPropertyNames(queueInput, ["batch", "dependencies", "env"]) &&
    identifierExpressionMatches(
      objectPropertyValue(queueInput, "batch"),
      queueMethod.parameters[0].name,
      checker
    ) && identifierExpressionMatches(
      objectPropertyValue(queueInput, "dependencies"),
      dependencies,
      checker
    ) && identifierExpressionMatches(
      objectPropertyValue(queueInput, "env"),
      queueMethod.parameters[1].name,
      checker
    )
  );
  const constructionCall = unwrapExpression(workerEntrypoint.initializer);
  evidence.constructionValid = Boolean(
    constructionCall && ts.isCallExpression(constructionCall) &&
    callTargetsDeclaration(constructionCall, entrypointFactory, checker) &&
    constructionCall.arguments.length === 0
  );
  evidence.bindingValid = isConstVariable(workerEntrypoint) &&
    workerEntrypoint.parent.declarations.length === 1 &&
    declarationReferenceCount(sourceFile, workerEntrypoint, checker) === 2;
  const defaultExports = sourceFile.statements.filter(ts.isExportAssignment).filter((statement) =>
    !statement.isExportEquals);
  evidence.defaultExportValid = defaultExports.length === 1 &&
    identifierExpressionMatches(
      defaultExports[0].expression,
      workerEntrypoint.name,
      checker
    );
  const namedExportTargets = sourceFile.statements.filter(ts.isExportDeclaration)
    .filter((statement) => statement.exportClause && ts.isNamedExports(statement.exportClause))
    .flatMap((statement) => statement.exportClause.elements)
    .filter((specifier) => ["createApiWorkerApp", "createApiWorkerEntrypoint"].includes(
      specifier.name.text
    ));
  evidence.namedExportsValid = namedExportTargets.length === 2 &&
    namedExportTargets.every((specifier) => {
      const expected = specifier.name.text === "createApiWorkerApp"
        ? appFactory
        : entrypointFactory;
      return checker.getExportSpecifierLocalTargetSymbol(specifier) === symbolAt(
        checker,
        expected.name
      );
    });
  evidence.valid = evidence.bindingValid && evidence.fetchValid && evidence.queueValid &&
    evidence.constructionValid && evidence.defaultExportValid && evidence.namedExportsValid;
  return evidence;
}

function ownerCallCount(sourceFile, checker, importSpecifier, targetDeclaration) {
  return allCallExpressions(sourceFile).filter((call) =>
    ts.isIdentifier(call.expression) && referenceResolvesToExport(
      checker,
      call.expression,
      importSpecifier,
      targetDeclaration
    )).length;
}

function secretOwnershipEvidence(
  apiWorkerSource,
  runtimeGuardsSource,
  workerConfigSource,
  responsePrimitivesSource,
  configPrimitivesSource,
  bundleRuntimeSources,
  expectedSecrets
) {
  const requestObservationSource = bundleRuntimeSources.find(
    (entry) => entry.path === "cloudflare/api-worker/requestObservation.ts"
  )?.source;
  const {
    apiWorkerAst,
    checker,
    configPrimitivesAst,
    honoAst,
    honoSecureHeadersAst,
    libAst,
    program,
    requestObservationAst,
    responsePrimitivesAst,
    runtimeGuardsAst,
    workerConfigAst
  } = createSecretOwnershipProgram(
    apiWorkerSource,
    runtimeGuardsSource,
    workerConfigSource,
    responsePrimitivesSource,
    configPrimitivesSource,
    requestObservationSource
  );
  const apiWorkerSyntaxValid = syntaxValid(program, apiWorkerAst);
  const bundleImportGraph = bundleImportGraphCoverageEvidence(bundleRuntimeSources);
  const canonicalOwnerSources = {
      "cloudflare/api-worker.ts": apiWorkerSource,
      "cloudflare/api-worker/configPrimitives.ts": configPrimitivesSource,
      "cloudflare/api-worker/responsePrimitives.ts": responsePrimitivesSource,
      "cloudflare/api-worker/runtimeGuards.ts": runtimeGuardsSource,
      "cloudflare/api-worker/workerConfig.ts": workerConfigSource
  };
  if (requestObservationSource !== undefined) {
    canonicalOwnerSources["cloudflare/api-worker/requestObservation.ts"] =
      requestObservationSource;
  }
  const bundleCanonicalOwnerIdentity = bundleCanonicalOwnerIdentityEvidence(
    bundleRuntimeSources,
    canonicalOwnerSources
  );
  const globalRuntimeIntegrity = bundleGlobalRuntimeIntegrityEvidence(
    bundleImportGraph.reachableSources
  );
  const routeRegistrarOwnership = bundleRouteRegistrarOwnershipEvidence(
    bundleImportGraph.reachableSources
  );
  const apiWorkerCollisionDiagnosticsValid = ownershipCollisionDiagnosticsValid(
    program,
    apiWorkerAst
  );
  const configPrimitivesSyntaxValid = syntaxValid(program, configPrimitivesAst);
  const responsePrimitivesSyntaxValid = syntaxValid(program, responsePrimitivesAst);
  const requestObservationSyntaxValid = requestObservationSource === undefined ||
    syntaxValid(program, requestObservationAst);
  const runtimeGuardsSyntaxValid = syntaxValid(program, runtimeGuardsAst);
  const workerConfigSyntaxValid = syntaxValid(program, workerConfigAst);
  const forbiddenDeclaration = topLevelVariable(
    runtimeGuardsAst,
    "forbiddenRuntimeBindings"
  );
  const forbiddenValues = stringArrayValues(forbiddenDeclaration);
  const forbiddenExpected = [...forbiddenApiWorkerSecretNames];
  const guardFunction = exportedFunction(runtimeGuardsAst, "hasForbiddenRuntimeBinding");
  const forbiddenDeclarationReferenceCount = declarationReferenceCount(
    runtimeGuardsAst,
    forbiddenDeclaration,
    checker
  );
  const guardDefinitionReferenceCount = declarationReferenceCount(
    runtimeGuardsAst,
    guardFunction,
    checker
  );
  const forbiddenDeclarationValid = canonicalForbiddenDeclarationValid(
    forbiddenDeclaration,
    forbiddenExpected
  );
  const runtimeGuardFunctionShapeValid = runtimeGuardFunctionValid(
    guardFunction,
    forbiddenDeclaration,
    checker
  );
  const runtimeGuardModuleShapeValid = runtimeGuardsModuleValid(
    runtimeGuardsAst,
    forbiddenDeclaration,
    guardFunction,
    libAst,
    checker
  );
  const runtimeGuardOwnershipValid =
    runtimeGuardsSyntaxValid &&
    forbiddenDeclarationValid && runtimeGuardFunctionShapeValid &&
    runtimeGuardModuleShapeValid &&
    forbiddenDeclarationReferenceCount === 3 &&
    guardDefinitionReferenceCount === 1;
  const missingRuntimeGuardSourceTokens = [
    ...(!forbiddenDeclaration ? ["forbiddenRuntimeBindings"] : []),
    ...forbiddenExpected.filter((name) => !forbiddenValues.includes(name)),
    ...(!guardFunction ? ["hasForbiddenRuntimeBinding"] : []),
    ...(!runtimeGuardsSyntaxValid ? ["runtimeGuards.ts:syntax"] : []),
    ...(!runtimeGuardOwnershipValid ? ["runtime_guard_semantics_invalid"] : [])
  ].sort();
  const loadConfigFunction = exportedFunction(workerConfigAst, "loadConfig");
  const loadConfigDefinitionReferenceCount = declarationReferenceCount(
    workerConfigAst,
    loadConfigFunction,
    checker
  );
  const bindingsValid = apiWorkerBindingsValid(workerConfigAst, expectedSecrets);
  const environmentReferencesValid = loadConfigEnvironmentReferencesValid(
    loadConfigFunction,
    workerConfigAst,
    configPrimitivesAst,
    checker
  );
  const metricsMappingValid = loadConfigMetricsMappingValid(
    loadConfigFunction,
    workerConfigAst,
    configPrimitivesAst,
    checker
  );
  const workerConfigCollisionDiagnosticsValid = ownershipCollisionDiagnosticsValid(
    program,
    workerConfigAst
  );
  const configPrimitivesCollisionDiagnosticsValid = ownershipCollisionDiagnosticsValid(
    program,
    configPrimitivesAst
  );
  const configPrimitivesEvidence = configPrimitivesOwnershipEvidence(
    configPrimitivesAst,
    checker
  );
  const helperOwnershipValid = configPrimitivesSyntaxValid &&
    configPrimitivesCollisionDiagnosticsValid && configPrimitivesEvidence.valid &&
    environmentReferencesValid;
  const workerConfigOwnershipValid =
    workerConfigSyntaxValid && workerConfigCollisionDiagnosticsValid && bindingsValid &&
    metricsMappingValid && helperOwnershipValid && loadConfigDefinitionReferenceCount === 1;
  const missingWorkerConfigSourceTokens = [
    ...(!bindingsValid ? expectedSecrets : []),
    ...(!loadConfigFunction ? ["loadConfig"] : []),
    ...(expectedSecrets.includes("ENTERPRISE_METRICS_ACCESS_TOKEN") &&
        !metricsMappingValid
      ? ["ENTERPRISE_METRICS_ACCESS_TOKEN"]
      : []),
    ...(!workerConfigSyntaxValid ? ["workerConfig.ts:syntax"] : []),
    ...(!workerConfigCollisionDiagnosticsValid
      ? ["workerConfig.ts:ownership_collisions"]
      : []),
    ...(!configPrimitivesSyntaxValid ? ["configPrimitives.ts:syntax"] : []),
    ...(!helperOwnershipValid ? ["configPrimitives.ts:environment_readers"] : []),
    ...(!workerConfigOwnershipValid ? ["worker_config_semantics_invalid"] : [])
  ].filter((value, index, values) => values.indexOf(value) === index).sort();
  const safeJsonFunction = exportedFunction(responsePrimitivesAst, "safeJson");
  const serviceOwnerValid = serviceNameOwnerValid(apiWorkerAst, checker);
  const responsePrimitivesCollisionDiagnosticsValid = ownershipCollisionDiagnosticsValid(
    program,
    responsePrimitivesAst
  );
  const legacyApplyHeadersOwnerValid = applyEnterpriseHeadersFunctionValid(
    responsePrimitivesAst,
    checker
  );
  const legacyResponsePrimitivesModuleValid = responsePrimitivesModuleShapeValid(
    responsePrimitivesAst
  );
  const modularSecurityHeadersOwnerValid = applyWorkerSecurityHeadersFunctionValid(
    responsePrimitivesAst,
    checker
  );
  const modularHstsOwnerValid = applyWorkerHstsHeaderFunctionValid(
    responsePrimitivesAst,
    checker
  );
  const modularApplyHeadersOwnerValid = applyEnterpriseHeadersModuleFunctionValid(
    responsePrimitivesAst,
    checker
  );
  const modularResponsePrimitivesModuleValid = responsePrimitivesModuleShapeV2Valid(
    responsePrimitivesAst
  );
  const legacyResponseProfileValid = legacyApplyHeadersOwnerValid &&
    legacyResponsePrimitivesModuleValid;
  const modularResponseProfileValid = modularSecurityHeadersOwnerValid &&
    modularHstsOwnerValid && modularApplyHeadersOwnerValid &&
    modularResponsePrimitivesModuleValid;
  const applyHeadersOwnerValid = legacyResponseProfileValid ||
    modularResponseProfileValid;
  const responsePrimitivesModuleValid = legacyResponsePrimitivesModuleValid ||
    modularResponsePrimitivesModuleValid;
  const safeJsonOwnerValid = safeJsonFunctionValid(
    responsePrimitivesAst,
    libAst,
    checker
  );
  const responsePrimitivesOwnershipValid = responsePrimitivesSyntaxValid &&
    responsePrimitivesCollisionDiagnosticsValid && safeJsonOwnerValid &&
    (legacyResponseProfileValid || modularResponseProfileValid);
  const requestObservationCollisionDiagnosticsValid =
    requestObservationSource === undefined || ownershipCollisionDiagnosticsValid(
      program,
      requestObservationAst
    );
  const requestObservationOwnerValid = requestObservationSource === undefined ||
    (requestObservationSyntaxValid && requestObservationCollisionDiagnosticsValid &&
      scheduleRequestObservationModuleFunctionValid(
        requestObservationAst,
        libAst,
        checker
      ));
  const guardImport = valueImportSpecifier(
    apiWorkerAst,
    "./api-worker/runtimeGuards",
    "hasForbiddenRuntimeBinding"
  );
  const loadConfigImport = valueImportSpecifier(
    apiWorkerAst,
    "./api-worker/workerConfig",
    "loadConfig"
  );
  const safeJsonImport = valueImportSpecifier(
    apiWorkerAst,
    "./api-worker/responsePrimitives",
    "safeJson"
  );
  const requestObservationImport = requestObservationSource === undefined
    ? undefined
    : valueImportSpecifier(
        apiWorkerAst,
        "./api-worker/requestObservation",
        "scheduleRequestObservation"
      );
  const guardOwnerCallCount = ownerCallCount(
    apiWorkerAst,
    checker,
    guardImport,
    guardFunction
  );
  const loadConfigOwnerCallCount = ownerCallCount(
    apiWorkerAst,
    checker,
    loadConfigImport,
    loadConfigFunction
  );
  const queue = queueWiringEvidence(
    apiWorkerAst,
    libAst,
    serviceOwnerValid,
    checker,
    loadConfigImport,
    loadConfigFunction,
    guardImport,
    guardFunction
  );
  const entrypoint = entrypointWiringEvidence(apiWorkerAst, checker);
  const http = httpWiringEvidence(
    apiWorkerAst,
    checker,
    loadConfigImport,
    loadConfigFunction,
    guardImport,
    guardFunction,
    safeJsonFunction,
    responsePrimitivesAst,
    requestObservationAst,
    libAst,
    honoAst,
    honoSecureHeadersAst,
    applyHeadersOwnerValid,
    requestObservationOwnerValid,
    serviceOwnerValid,
    responsePrimitivesOwnershipValid
  );
  const appFetchMutationFree = http.appFetchMutationFree &&
    routeRegistrarOwnership.valid;
  const workerWiringChecks = new Map([
    ["./api-worker/runtimeGuards", Boolean(guardImport)],
    ["./api-worker/workerConfig", Boolean(loadConfigImport)],
    ["./api-worker/responsePrimitives", Boolean(safeJsonImport)],
    ...(requestObservationSource === undefined
      ? []
      : [["./api-worker/requestObservation", Boolean(requestObservationImport)]]),
    ["responsePrimitives.ts:syntax", responsePrimitivesSyntaxValid],
    ["responsePrimitives.ts:safeJson", responsePrimitivesOwnershipValid],
    ...(requestObservationSource === undefined
      ? []
      : [
          ["requestObservation.ts:syntax", requestObservationSyntaxValid],
          ["requestObservation.ts:owner", requestObservationOwnerValid]
        ]),
    ["configPrimitives.ts:syntax", configPrimitivesSyntaxValid],
    ["configPrimitives.ts:environmentReaders", helperOwnershipValid],
    ["api-worker.ts:ownershipCollisions", apiWorkerCollisionDiagnosticsValid],
    ["bundle:canonicalOwnerIdentity", bundleCanonicalOwnerIdentity.valid],
    ["bundle:importGraphCoverage", bundleImportGraph.valid],
    ["bundle:globalRuntimeIntegrity", globalRuntimeIntegrity.valid],
    ["bundle:routeRegistrarOwnership", routeRegistrarOwnership.valid],
    ["createApiWorkerEntrypoint", entrypoint.valid],
    ["createApiWorkerApp:binding", http.appBindingValid],
    ["createApiWorkerApp:return", http.appFactoryReturnValid],
    ["createApiWorkerApp:singleReturn", http.singleReturnValid],
    ["createApiWorkerApp:construction", http.appConstructionValid],
    ["createApiWorkerApp:fetchMutationFree", appFetchMutationFree],
    ["workerEntrypoint:binding", entrypoint.bindingValid],
    ["retryQueueBatch", queue.retryOwnerValid],
    ["retryQueueMessage", queue.messageRetryOwnerValid],
    ["retryQueueBatch:observation", queue.batchObservationValid],
    ["finalizedEarlyResponse", http.finalizedOwnerValid],
    ["applyEnterpriseHeaders", http.headerOwnerValid],
    ["scheduleRequestObservation", http.observationOwnerValid],
    ["http:middlewarePriority", http.middlewarePriorityValid],
    ["http:secureHeadersArguments", http.secureHeadersArgumentsValid],
    ["http:secureHeadersOwner", http.secureHeadersOwnerValid],
    ["serviceName", serviceOwnerValid],
    ["hasForbiddenRuntimeBinding", guardOwnerCallCount === 2],
    ["loadConfig", loadConfigOwnerCallCount === 2],
    ...((guardImport && loadConfigImport)
      ? [
          ["queue:hasForbiddenRuntimeBinding", queue.guardValid],
          ["queue:loadConfig", queue.loadValid],
          ["http:hasForbiddenRuntimeBinding", http.guardValid],
          ["http:loadConfig", http.loadValid]
        ]
      : []),
    ["api-worker.ts:syntax", apiWorkerSyntaxValid]
  ]);
  const missingWorkerWiringTokens = [...workerWiringChecks]
    .filter(([, valid]) => !valid)
    .map(([name]) => name)
    .sort();
  const workerWiringValid = missingWorkerWiringTokens.length === 0;
  return {
    forbiddenRuntimeBindings: forbiddenValues,
    missingRuntimeGuardSourceTokens,
    missingWorkerConfigSourceTokens,
    missingWorkerWiringTokens,
    runtimeGuardOwnershipValid,
    runtimeGuardEvidence: {
      forbiddenDeclarationValid,
      functionShapeValid: runtimeGuardFunctionShapeValid,
      moduleShapeValid: runtimeGuardModuleShapeValid
    },
    responsePrimitivesOwnershipValid,
    responsePrimitivesEvidence: {
      applyHeadersOwnerValid,
      collisionDiagnosticsValid: responsePrimitivesCollisionDiagnosticsValid,
      legacyProfileValid: legacyResponseProfileValid,
      modularApplyHeadersOwnerValid,
      modularHstsOwnerValid,
      modularProfileValid: modularResponseProfileValid,
      modularSecurityHeadersOwnerValid,
      moduleShapeValid: responsePrimitivesModuleValid,
      safeJsonOwnerValid
    },
    requestObservationEvidence: {
      collisionDiagnosticsValid: requestObservationCollisionDiagnosticsValid,
      ownerValid: requestObservationOwnerValid,
      syntaxValid: requestObservationSyntaxValid
    },
    workerConfigEvidence: {
      collisionDiagnosticsValid: workerConfigCollisionDiagnosticsValid,
      configPrimitivesCollisionDiagnosticsValid,
      configPrimitivesSyntaxValid,
      environmentReferencesValid,
      helperOwnershipValid,
      readerChecks: configPrimitivesEvidence.readerChecks
    },
    workerConfigOwnershipValid,
    workerWiringEvidence: {
      apiWorkerSyntaxValid,
      apiWorkerCollisionDiagnosticsValid,
      appFactoryReturnValid: http.appFactoryReturnValid,
      bundleCanonicalOwnerIdentityValid: bundleCanonicalOwnerIdentity.valid,
      bundleCanonicalOwnerIdentityViolations: bundleCanonicalOwnerIdentity.violations,
      bundleGlobalRuntimeViolations: globalRuntimeIntegrity.violations,
      bundleImportGraphCoverageValid: bundleImportGraph.valid,
      bundleImportGraphSourceCount: bundleImportGraph.sourcePaths.length,
      bundleImportGraphSourcePaths: bundleImportGraph.sourcePaths,
      bundleImportGraphViolations: bundleImportGraph.violations,
      bundleRouteRegistrarCount: routeRegistrarOwnership.count,
      bundleRouteRegistrarPaths: routeRegistrarOwnership.paths,
      bundleRouteRegistrarOwnershipValid: routeRegistrarOwnership.valid,
      bundleRouteRegistrarViolations: routeRegistrarOwnership.violations,
      entrypointConstructionValid: entrypoint.constructionValid,
      entrypointBindingValid: entrypoint.bindingValid,
      entrypointDefaultExportValid: entrypoint.defaultExportValid,
      entrypointFetchValid: entrypoint.fetchValid,
      entrypointNamedExportsValid: entrypoint.namedExportsValid,
      entrypointQueueValid: entrypoint.queueValid,
      globalRuntimeIntegrityValid: globalRuntimeIntegrity.valid,
      forbiddenDeclarationReferenceCount,
      guardDefinitionReferenceCount,
      guardOwnerCallCount,
      httpForbiddenGuardValid: http.guardValid,
      httpAppBindingValid: http.appBindingValid,
      httpAppConstructionValid: http.appConstructionValid,
      httpAppFetchMutationFree: appFetchMutationFree,
      httpGuardDominanceValid: http.dominanceValid,
      httpFinalizedResponseOwnerValid: http.finalizedOwnerValid,
      httpHostGuardValid: http.hostGuardValid,
      httpHostResponseEvidence: http.hostResponseEvidence,
      httpHeaderOwnerValid: http.headerOwnerValid,
      httpLoadConfigValid: http.loadValid,
      httpLoadOwnerCallValid: http.loadOwnerCallValid,
      httpMiddlewarePriorityValid: http.middlewarePriorityValid,
      httpObservationOwnerValid: http.observationOwnerValid,
      httpRequestIdValid: http.requestIdValid,
      httpResponseOwnerValid: http.responseOwnerValid,
      httpSecureHeadersArgumentsValid: http.secureHeadersArgumentsValid,
      httpSecureHeadersOwnerValid: http.secureHeadersOwnerValid,
      httpSingleReturnValid: http.singleReturnValid,
      httpStartedAtValid: http.startedAtValid,
      loadConfigDefinitionReferenceCount,
      loadConfigOwnerCallCount,
      queueForbiddenGuardValid: queue.guardValid,
      queueBatchObservationValid: queue.batchObservationValid,
      queueLoadConfigValid: queue.loadValid,
      queueMessageRetryOwnerValid: queue.messageRetryOwnerValid,
      queueRetryOwnerValid: queue.retryOwnerValid,
      serviceNameOwnerValid: serviceOwnerValid,
      responsePrimitivesCollisionDiagnosticsValid,
      responsePrimitivesSyntaxValid,
      runtimeGuardsSyntaxValid,
      workerConfigCollisionDiagnosticsValid,
      workerConfigSyntaxValid
    },
    workerWiringValid
  };
}

export function checkSecretConfigContract(
  apiConfig,
  edgeConfig,
  apiWorkerSource,
  runtimeGuardsSource,
  workerConfigSource,
  responsePrimitivesSource,
  configPrimitivesSource,
  bundleRuntimeSources
) {
  const productionApiVars = apiConfig.env?.production?.vars ?? {};
  const productionEdgeVars = edgeConfig.env?.production?.vars ?? {};
  const expectedSecrets = expectedApiWorkerSecrets(apiConfig);
  const expectedSecretsInPlainVars = expectedSecrets.filter(
    (secretName) => productionApiVars[secretName] !== undefined
  );
  const forbiddenPlainApiVars = forbiddenApiWorkerSecretNames.filter(
    (secretName) => productionApiVars[secretName] !== undefined
  );
  const edgeSecretPlainVars = [
    ...requiredApiWorkerSecretNames,
    ...conditionalApiWorkerSecretRules.map((rule) => rule.secretName),
    ...forbiddenApiWorkerSecretNames
  ].filter((secretName, index, names) => (
    names.indexOf(secretName) === index && productionEdgeVars[secretName] !== undefined
  ));
  const ownership = secretOwnershipEvidence(
    apiWorkerSource,
    runtimeGuardsSource,
    workerConfigSource,
    responsePrimitivesSource,
    configPrimitivesSource,
    bundleRuntimeSources,
    expectedSecrets
  );
  const missingWorkerSourceTokens = [
    ...ownership.missingRuntimeGuardSourceTokens,
    ...ownership.missingWorkerConfigSourceTokens,
    ...ownership.missingWorkerWiringTokens
  ].filter((value, index, values) => values.indexOf(value) === index).sort();
  const violations = [];

  if (expectedSecretsInPlainVars.length > 0) {
    violations.push("required_api_worker_secret_in_plain_vars");
  }
  if (forbiddenPlainApiVars.length > 0) {
    violations.push("forbidden_api_worker_secret_in_plain_vars");
  }
  if (edgeSecretPlainVars.length > 0) {
    violations.push("edge_worker_secret_in_plain_vars");
  }
  if (missingWorkerSourceTokens.length > 0 ||
      !ownership.runtimeGuardOwnershipValid ||
      !ownership.responsePrimitivesOwnershipValid ||
      !ownership.workerConfigOwnershipValid ||
      !ownership.workerWiringValid) {
    violations.push("api_worker_secret_contract_token_missing");
  }

  return violations.length
    ? failed("cloudflare-worker-secret-config-contract", {
        edgeSecretPlainVars,
        expectedSecrets,
        expectedSecretsInPlainVars,
        forbiddenPlainApiVars,
        missingWorkerSourceTokens,
        ...ownership,
        violations
      })
    : passed("cloudflare-worker-secret-config-contract", {
      edgeWorkerSecretPolicy: "no_runtime_secrets",
      expectedApiWorkerSecrets: expectedSecrets,
      forbiddenApiWorkerSecrets: forbiddenApiWorkerSecretNames,
      ...ownership
    });
}

async function checkWorkerSecretInventory(apiConfig) {
  const expectedSecrets = expectedApiWorkerSecrets(apiConfig);
  const apiCommand = "wrangler secret list --config wrangler.api.jsonc --env production --format json";
  const edgeCommand = "wrangler secret list --config wrangler.jsonc --env production --format json";
  const [apiResult, edgeResult] = await Promise.all([
    runWrangler([
      "secret",
      "list",
      "--config",
      "wrangler.api.jsonc",
      "--env",
      "production",
      "--format",
      "json"
    ]),
    runWrangler([
      "secret",
      "list",
      "--config",
      "wrangler.jsonc",
      "--env",
      "production",
      "--format",
      "json"
    ])
  ]);

  if (apiResult.exitCode !== 0) {
    return failed("cloudflare-remote-api-worker-secrets", {
      ...commandDetails(apiCommand, apiResult),
      reason: "api_worker_secret_inventory_unavailable"
    });
  }
  if (edgeResult.exitCode !== 0) {
    return failed("cloudflare-remote-edge-worker-secrets", {
      ...commandDetails(edgeCommand, edgeResult),
      reason: "edge_worker_secret_inventory_unavailable"
    });
  }

  const apiSecretNames = parseWranglerSecretList(apiResult.stdout);
  const edgeSecretNames = parseWranglerSecretList(edgeResult.stdout);
  const apiSecretSet = new Set(apiSecretNames);
  const missingRequired = expectedSecrets.filter((secretName) => !apiSecretSet.has(secretName));
  const forbiddenPresent = forbiddenApiWorkerSecretNames.filter((secretName) => (
    apiSecretSet.has(secretName)
  ));
  const unexpectedEdgeSecrets = edgeSecretNames;

  if (
    missingRequired.length > 0 ||
    forbiddenPresent.length > 0 ||
    unexpectedEdgeSecrets.length > 0
  ) {
    return failed("cloudflare-remote-worker-secret-inventory", {
      apiCommand,
      apiSecretNames,
      edgeCommand,
      edgeSecretNames,
      expectedApiWorkerSecrets: expectedSecrets,
      forbiddenPresent,
      missingRequired,
      unexpectedEdgeSecrets
    });
  }

  return passed("cloudflare-remote-worker-secret-inventory", {
    apiCommand,
    apiSecretNames,
    edgeCommand,
    edgeSecretNames,
    expectedApiWorkerSecrets: expectedSecrets
  });
}

async function checkWorkerDeployment(name, configPath) {
  const command = `wrangler deployments list --config ${configPath} --env production`;
  const result = await runWrangler([
    "deployments",
    "list",
    "--config",
    configPath,
    "--env",
    "production"
  ]);

  if (result.exitCode === 0) {
    return passed(`cloudflare-remote-${name}-worker`, commandDetails(command, result));
  }

  return failed(`cloudflare-remote-${name}-worker`, {
    ...commandDetails(command, result),
    reason: "worker_not_deployed_or_not_accessible"
  });
}

async function checkQueues() {
  const command = "wrangler queues list --config wrangler.api.jsonc --env production";
  const result = await runWrangler([
    "queues",
    "list",
    "--config",
    "wrangler.api.jsonc",
    "--env",
    "production"
  ]);

  if (result.exitCode !== 0) {
    return failed("cloudflare-remote-ai-outbox-queues", commandDetails(command, result));
  }

  const output = `${result.stdout}\n${result.stderr}`;
  const dispatchQueuePresent = queueListContains(output, "digentra-classroom-ai-outbox-dispatch");
  const deadLetterQueuePresent = queueListContains(output, "digentra-classroom-ai-outbox-dispatch-dlq");

  return dispatchQueuePresent && deadLetterQueuePresent
    ? passed("cloudflare-remote-ai-outbox-queues", {
        command,
        deadLetterQueuePresent,
        dispatchQueuePresent
      })
    : failed("cloudflare-remote-ai-outbox-queues", {
        command,
        deadLetterQueuePresent,
        dispatchQueuePresent,
        reason: "queue_or_dlq_missing"
      });
}

async function checkHyperdrive(apiConfig) {
  const hyperdriveId = apiConfig.env?.production?.hyperdrive?.find(
    (binding) => binding?.binding === "HYPERDRIVE"
  )?.id;
  const command = `wrangler hyperdrive get ${hyperdriveId} --config wrangler.api.jsonc --env production`;
  const result = await runWrangler([
    "hyperdrive",
    "get",
    hyperdriveId,
    "--config",
    "wrangler.api.jsonc",
    "--env",
    "production"
  ]);
  const payload = parseWranglerJson(result.stdout);
  const violations = [];

  if (result.exitCode !== 0 || !payload) {
    return failed("cloudflare-remote-hyperdrive", commandDetails(command, result));
  }
  if (payload.id !== hyperdriveId) {
    violations.push("hyperdrive_id_mismatch");
  }
  if (payload.name !== "digentra-classroom-postgres-production") {
    violations.push("hyperdrive_name_mismatch");
  }
  if (payload.origin?.database !== "digentra_classroom") {
    violations.push("hyperdrive_database_mismatch");
  }
  if (payload.origin?.user !== "digentra_app") {
    violations.push("hyperdrive_user_mismatch");
  }
  if (payload.caching?.disabled !== true) {
    violations.push("hyperdrive_query_cache_must_be_disabled");
  }
  if (payload.mtls?.sslmode !== "require") {
    violations.push("hyperdrive_sslmode_must_require");
  }

  return violations.length
    ? failed("cloudflare-remote-hyperdrive", { command, violations })
    : passed("cloudflare-remote-hyperdrive", {
        command,
        hyperdriveId,
        originDatabase: payload.origin.database,
        originUser: payload.origin.user,
        queryCacheDisabled: payload.caching.disabled,
        sslmode: payload.mtls.sslmode
      });
}

async function workerBundleRuntimeSources() {
  const sources = new Map();
  const queue = [workerBundleEntrypointPath];
  const readCandidate = async (candidatePath) => {
    try {
      return await fs.readFile(path.join(rootDir, ...candidatePath.split("/")), "utf8");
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
      throw new Error(`Worker bundle runtime source is missing: ${currentPath}`);
    }
    sources.set(currentPath, { path: currentPath, source });
    const runtimeImports = runtimeModuleSpecifiers(currentPath, source);
    if (!runtimeImports.syntaxValid) {
      throw new Error(`Worker bundle runtime source has invalid syntax: ${currentPath}`);
    }
    if (runtimeImports.unsupportedEdges.length > 0) {
      throw new Error(
        `Worker bundle runtime source has unsupported edges: ${currentPath} ` +
          runtimeImports.unsupportedEdges.join(",")
      );
    }
    for (const moduleName of runtimeImports.specifiers) {
      if (!runtimeModuleBasePath(currentPath, moduleName)) continue;
      let resolvedPath;
      for (const candidatePath of runtimeModuleCandidates(currentPath, moduleName)) {
        if (sources.has(candidatePath) || await readCandidate(candidatePath) !== undefined) {
          resolvedPath = candidatePath;
          break;
        }
      }
      if (!resolvedPath) {
        throw new Error(
          `Worker bundle runtime import is unresolved: ${currentPath} -> ${moduleName}`
        );
      }
      if (!sources.has(resolvedPath)) queue.push(resolvedPath);
    }
  }
  return [...sources.values()].sort((left, right) => left.path.localeCompare(right.path));
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const [
    packageJson,
    workflowSource,
    apiConfig,
    edgeConfig,
    apiWorkerSource,
    runtimeGuardsSource,
    workerConfigSource,
    responsePrimitivesSource,
    configPrimitivesSource,
    bundleRuntimeSources
  ] = await Promise.all([
    readJsonc(packagePath),
    fs.readFile(workflowPath, "utf8"),
    readJsonc(wranglerApiConfigPath),
    readJsonc(wranglerEdgeConfigPath),
    fs.readFile(apiWorkerSourcePath, "utf8"),
    fs.readFile(runtimeGuardsSourcePath, "utf8"),
    fs.readFile(workerConfigSourcePath, "utf8"),
    fs.readFile(responsePrimitivesSourcePath, "utf8"),
    fs.readFile(configPrimitivesSourcePath, "utf8"),
    workerBundleRuntimeSources()
  ]);
  const required = cloudflareRemoteResourceEvidenceRequired();
  const checks = [
    checkPackageScripts(packageJson),
    checkWorkflowWiring(workflowSource),
    checkConfigContracts(apiConfig, edgeConfig),
    checkSecretConfigContract(
      apiConfig,
      edgeConfig,
      apiWorkerSource,
      runtimeGuardsSource,
      workerConfigSource,
      responsePrimitivesSource,
      configPrimitivesSource,
      bundleRuntimeSources
    )
  ];

  if (required) {
    checks.push(
      await checkWorkerDeployment("api", "wrangler.api.jsonc"),
      await checkWorkerDeployment("edge", "wrangler.jsonc"),
      await checkQueues(),
      await checkHyperdrive(apiConfig),
      await checkWorkerSecretInventory(apiConfig)
    );
  } else {
    checks.push(
      skipped("cloudflare-remote-resource-inventory", {
        reason: "current environment evidence not required outside production/protected mode"
      })
    );
  }

  const failedChecks = checks.filter((check) => check.status === "failed");
  const report = {
    checkCurrentEnv,
    cloudflareRemoteResourceEvidenceRequired: required,
    generatedAt: new Date().toISOString(),
    ok: failedChecks.length === 0,
    reportPath,
    results: checks,
    summary: {
      failed: failedChecks.length,
      passed: checks.filter((check) => check.status === "passed").length,
      skipped: checks.filter((check) => check.status === "skipped").length,
      total: checks.length
    }
  };

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(
    JSON.stringify(
      {
        ok: report.ok,
        reportPath,
        summary: report.summary
      },
      null,
      2
    )
  );

  if (!report.ok) {
    process.exitCode = 1;
  }
}

const invokedPath = process.argv[1]
  ? pathToFileURL(path.resolve(process.argv[1])).href
  : undefined;

if (invokedPath === import.meta.url) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
