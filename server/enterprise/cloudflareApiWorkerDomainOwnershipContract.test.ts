import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  analyzeCloudflareApiWorkerDomainOwnership,
  cloudflareApiWorkerOwnershipPrerequisiteRecords,
  loadCloudflareApiWorkerDomainOwnershipFixtureInput,
  loadCloudflareApiWorkerDomainOwnershipInput,
  workerOwnershipInputSnapshotsMatch,
  workerRequestTraceCountMatches,
  type CloudflareApiWorkerDomainOwnershipInput
} from "../../scripts/verify/cloudflare-api-worker-domain-ownership-contract.mjs";

let canonicalInput: CloudflareApiWorkerDomainOwnershipInput;
const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { force: true, recursive: true }))
  );
});

function copyInput(): CloudflareApiWorkerDomainOwnershipInput {
  return structuredClone(canonicalInput);
}

function violations(input: CloudflareApiWorkerDomainOwnershipInput): string[] {
  return analyzeCloudflareApiWorkerDomainOwnership(input).violations;
}

async function workerPrerequisiteFixtureRoot(): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), "digentra-worker-prerequisites-"));
  temporaryRoots.push(root);
  const directories = [
    "cloudflare",
    "server",
    "src",
    "scripts",
    "docs/openapi",
    ".github/workflows"
  ];
  const files = [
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
  await Promise.all(
    directories.map((directory) =>
      mkdir(path.join(root, directory), { recursive: true })
    )
  );
  await Promise.all(
    files.map(async (file) => {
      await mkdir(path.dirname(path.join(root, file)), { recursive: true });
      await writeFile(path.join(root, file), "fixture", "utf8");
    })
  );
  return root;
}

type ExecutedAssertionEvidence = {
  digest: string;
  files: { path: string; titleSha256: string[] }[];
  schema: string;
  total: number;
};

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function emptyExecutedRequestTraceFixture(
  input: CloudflareApiWorkerDomainOwnershipInput
): NonNullable<CloudflareApiWorkerDomainOwnershipInput["executedRequestTrace"]> {
  return {
    contractPath: input.requestExecutionContract.contractPath,
    contractSha256: sha256(input.requestTraceContractSource),
    executionMode: input.requestExecutionContract.executionMode,
    globalSetupPath: input.requestExecutionContract.globalSetupPath,
    globalSetupSha256: sha256(input.requestTraceGlobalSetupSource),
    harnessPath: input.requestExecutionContract.harnessPath,
    harnessSha256: sha256(input.requestTraceTestSetupSource),
    rawCalls: input.requestExecutionContract.rawCallCount,
    sourcePath: input.requestExecutionContract.sourcePath,
    sourceSha256: sha256(input.workerTestSource),
    targetDigest: sha256(JSON.stringify([])),
    targets: [],
    traceChannel: "hmac-sha256-v1",
    valid: true,
    vitestConfigPath: input.requestExecutionContract.vitestConfigPath,
    vitestConfigSha256: sha256(input.vitestConfigSource)
  };
}

function assertionEvidence(
  input: CloudflareApiWorkerDomainOwnershipInput
): ExecutedAssertionEvidence {
  const evidence = (
    input as CloudflareApiWorkerDomainOwnershipInput & {
      executedAssertionEvidence?: ExecutedAssertionEvidence;
    }
  ).executedAssertionEvidence;

  expect(evidence).toBeDefined();
  return evidence!;
}

function refreshAssertionEvidence(evidence: ExecutedAssertionEvidence): void {
  const records = evidence.files
    .flatMap((file) =>
      file.titleSha256.map((titleSha256) => `${file.path}|${titleSha256}`)
    )
    .sort();
  evidence.total = records.length;
  evidence.digest = sha256(JSON.stringify(records));
}

function addExecutedAssertion(
  input: CloudflareApiWorkerDomainOwnershipInput,
  sourcePath: string,
  title: string
): void {
  const evidence = assertionEvidence(input);
  let file = evidence.files.find((entry) => entry.path === sourcePath);
  if (!file) {
    file = { path: sourcePath, titleSha256: [] };
    evidence.files.push(file);
    evidence.files.sort((left, right) => left.path.localeCompare(right.path));
  }
  file.titleSha256.push(sha256(title));
  file.titleSha256.sort();
  refreshAssertionEvidence(evidence);
}

function refreshSelfAuthoredManifestEvidence(
  input: CloudflareApiWorkerDomainOwnershipInput
): void {
  const result = analyzeCloudflareApiWorkerDomainOwnership(input);

  input.manifest.expectedDigests = { ...result.computedDigests };
  for (const [name, value] of Object.entries(result.evidence)) {
    if (name in input.manifest.baseline && Number.isFinite(value)) {
      input.manifest.baseline[name] = value;
    }
  }
}

beforeAll(async () => {
  canonicalInput =
    await loadCloudflareApiWorkerDomainOwnershipFixtureInput(process.cwd());
});

describe(
  "Cloudflare API Worker domain ownership contract",
  { timeout: 60_000 },
  () => {
  it("fails closed when ownership inputs change during analysis", () => {
    const before = [
      { path: "cloudflare/api-worker.ts", sha256: "a".repeat(64) },
      { path: "package.json", sha256: "b".repeat(64) }
    ];

    expect(workerOwnershipInputSnapshotsMatch(before, structuredClone(before))).toBe(true);
    expect(
      workerOwnershipInputSnapshotsMatch(before, [
        before[0],
        { ...before[1], sha256: "c".repeat(64) }
      ])
    ).toBe(false);
    expect(workerOwnershipInputSnapshotsMatch(before, [...before].reverse())).toBe(false);
  });

  it("keeps production ownership loading fail-closed without a green runtime report", async () => {
    await expect(
      loadCloudflareApiWorkerDomainOwnershipInput(process.cwd(), {
        workerVerifierReport: {}
      })
    ).rejects.toThrow(
      "Cloudflare API Worker verifier report must be green before ownership analysis"
    );
  });

  it("rejects missing or duplicated Worker request calls", () => {
    expect(
      workerRequestTraceCountMatches({ rawCallCount: 1003 }, { rawCalls: 1003 })
    ).toBe(true);
    expect(
      workerRequestTraceCountMatches({ rawCallCount: 1003 }, { rawCalls: 1004 })
    ).toBe(false);
    expect(
      workerRequestTraceCountMatches({ rawCallCount: 1003 }, { rawCalls: 1002 })
    ).toBe(false);
  });

  it("maps every Worker surface to one explicit enterprise package", () => {
    const result = analyzeCloudflareApiWorkerDomainOwnership(canonicalInput);

    expect(canonicalInput.workerTestSource).not.toContain("tracedWorkerFetch");
    expect(canonicalInput.requestExecutionContract).toMatchObject({
      rawCallCount: 1005,
      traceChannel: "hmac-sha256-v1"
    });
    expect(canonicalInput.requestExecutionContract).not.toHaveProperty(
      "minimumRawCalls"
    );
    expect(result.violations).toEqual([]);
    expect(result.valid).toBe(true);
    expect(result.evidence).toMatchObject({
      aggregateClosureEdges: 18,
      behaviorTestFiles: 276,
      closedSlices: 1,
      currentDependencyDebtEdges: 21,
      currentDependencyDebtImports: 51,
      currentDependencyEdges: 108,
      currentDependencyImports: 667,
      crossRuntimeBehaviorTestFiles: 14,
      directModuleTests: 261,
      directRuntimeModules: 261,
      domains: 26,
      effectiveRoutes: 148,
      enterpriseGateWiringOccurrences: 4,
      executedDenialTests: 11,
      executedRequestTargets: 992,
      executedRouteCoverage: 148,
      fallbackIntegrationTests: 5,
      forwardDependencyImports: 2,
      forwardDependencyPortEdges: 8,
      forwardPortContracts: 8,
      integrationRequestTargets: 992,
      integrationTestFiles: 1,
      integrationTests: 992,
      openApiOperations: 138,
      registrarCalls: 113,
      routeDeclarations: 146,
      routeControlProofs: 1003,
      routeDerivedIntegrationTests: 987,
      routeTargetOverrides: 11,
      runtimeEdges: 727,
      runtimeSources: 270,
      sideEffectOperations: 97,
      sqlDeclarations: 85,
      topLevelTargetSplits: 9,
      topLevelStatements: 1249,
      verifierChecks: 151,
      workerOnlyRoutes: 10,
      workerControlProofs: 11,
      workerLines: 24514
    });
    expect(result.evidence.projectedEntrypointLines).toBeLessThanOrEqual(2_000);
    expect(result.evidence.unowned).toBe(0);
    expect(result.evidence.overlapping).toBe(0);
  });

  it("rejects a new top-level declaration without an explicit package owner", () => {
    const input = copyInput();
    input.workerSource +=
      "\nfunction unexpectedDomainOwnershipEscape(): boolean { return true; }\n";

    expect(violations(input)).toContain("top_level_statement_unowned");
  });

  it("rejects a runtime module matching two package rules", () => {
    const input = copyInput();
    input.manifest.runtimeModuleRules.push({
      owner: "P00-edge-composition",
      patterns: ["^cloudflare/api-worker/clerkWebhookPrimitives\\.ts$"]
    });

    expect(violations(input)).toContain("runtime_source_owner_overlap");
  });

  it("rejects a runtime source with no declared package rule", () => {
    const input = copyInput();
    input.runtimeSources.push({
      path: "cloudflare/api-worker/unownedRuntimeEscape.ts",
      source: "export const unownedRuntimeEscape = true;\n"
    });
    input.runtimeTestSources.push({
      path: "cloudflare/api-worker/unownedRuntimeEscape.test.ts",
      source:
        'import { it } from "vitest";\nimport { unownedRuntimeEscape } from "./unownedRuntimeEscape";\nit("owns the fixture", () => void unownedRuntimeEscape);\n'
    });

    expect(violations(input)).toContain("runtime_source_unowned");
  });

  it("rejects an unreachable physical Worker module omitted by CLI graph discovery", () => {
    const input = copyInput();
    input.discoveredRuntimeSourceRecords.push({
      kind: "file",
      path: "cloudflare/api-worker/deadOwnershipEscape.ts",
      realPath: "cloudflare/api-worker/deadOwnershipEscape.ts"
    });

    expect(violations(input)).toContain("runtime_graph_drift");
  });

  it("rejects CommonJS and non-literal loader edges hidden inside an owned module", () => {
    const input = copyInput();
    const source = input.runtimeSources.find(
      (entry) => entry.path === "cloudflare/api-worker/healthRoutes.ts"
    );

    expect(source).toBeDefined();
    source!.source += `
declare const require: (specifier: string) => unknown;
void require("./requestPrimitives");
`;

    expect(violations(input)).toContain("runtime_graph_unsupported_edge");
  });

  it("rejects code-evaluated imports hidden inside an owned module", () => {
    const input = copyInput();
    const source = input.runtimeSources.find(
      (entry) => entry.path === "cloudflare/api-worker/healthRoutes.ts"
    );

    expect(source).toBeDefined();
    source!.source += '\nvoid eval("import(\\\"./requestPrimitives\\\")");\n';

    expect(violations(input)).toContain("runtime_graph_unsupported_edge");
  });

  it("rejects aliased and computed dynamic runtime loaders", () => {
    const fixtures = [
      'const hiddenEval = eval;\nvoid hiddenEval("import(\\\"./requestPrimitives\\\")");',
      'const HiddenFunction = Function;\nvoid new HiddenFunction("return import(\\\"./requestPrimitives\\\")");',
      'const hiddenRequire = globalThis["requ" + "ire"];\nvoid hiddenRequire("./requestPrimitives");',
      'const hiddenGlobalEval = globalThis["ev" + "al"];\nvoid hiddenGlobalEval("import(\\\"./requestPrimitives\\\")");',
      'const HiddenConstructor = (() => undefined).constructor;\nvoid new HiddenConstructor("return import(\\\"./requestPrimitives\\\")");'
    ];

    for (const fixture of fixtures) {
      const input = copyInput();
      const source = input.runtimeSources.find(
        (entry) => entry.path === "cloudflare/api-worker/healthRoutes.ts"
      );

      expect(source).toBeDefined();
      source!.source += `\n${fixture}\n`;
      expect(violations(input)).toContain("runtime_graph_unsupported_edge");
    }
  });

  it("rejects immutable-key aliases and unresolved computed callable loaders", () => {
    const fixtures = [
      'const hiddenName = "constructor";\nconst HiddenAliasedConstructor = (() => undefined)[hiddenName];\nvoid new HiddenAliasedConstructor("return import(\\\"./requestPrimitives\\\")");',
      'const unresolvedName = String("constructor");\nconst HiddenComputedConstructor = (() => undefined)[unresolvedName];\nvoid new HiddenComputedConstructor("return import(\\\"./requestPrimitives\\\")");'
    ];

    for (const fixture of fixtures) {
      const input = copyInput();
      const source = input.runtimeSources.find(
        (entry) => entry.path === "cloudflare/api-worker/healthRoutes.ts"
      );

      expect(source).toBeDefined();
      source!.source += "\n" + fixture + "\n";
      expect(violations(input)).toContain("runtime_graph_unsupported_edge");
    }
  });

  it("rejects reflective and descriptor-derived dynamic runtime loaders", () => {
    const fixtures = [
      'const hiddenEval = Reflect.get(globalThis, "eval");\nvoid hiddenEval("import(\\\"./requestPrimitives\\\")");',
      'const hiddenEvalDescriptor = Object.getOwnPropertyDescriptor(globalThis, "eval")?.value;\nvoid hiddenEvalDescriptor?.("import(\\\"./requestPrimitives\\\")");',
      'const hiddenEvalProxy = new Proxy(globalThis, {}).eval;\nvoid hiddenEvalProxy("import(\\\"./requestPrimitives\\\")");',
      'const hiddenConstructor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(async function () {}), "constructor")?.value;\nvoid hiddenConstructor?.("return import(\\\"./requestPrimitives\\\")")();'
    ];

    for (const fixture of fixtures) {
      const input = copyInput();
      const source = input.runtimeSources.find(
        (entry) => entry.path === "cloudflare/api-worker/healthRoutes.ts"
      );

      expect(source).toBeDefined();
      source!.source += `\n${fixture}\n`;
      expect(violations(input)).toContain("runtime_graph_unsupported_edge");
    }
  });

  it("rejects a literal runtime edge whose source is absent from the closed graph", () => {
    const input = copyInput();
    input.workerSource += '\nimport "./api-worker/missingRuntimeEscape";\n';

    expect(violations(input)).toContain("runtime_graph_drift");
  });

  it("rejects a runtime module without its identically named direct test", () => {
    const input = copyInput();
    input.runtimeTestSources = input.runtimeTestSources.filter(
      (testSource) =>
        testSource.path !== "cloudflare/api-worker/clerkWebhookPrimitives.test.ts"
    );

    expect(violations(input)).toContain("direct_runtime_module_test_missing");
  });

  it("requires an identically named direct test for every accepted runtime extension", () => {
    for (const extension of [".tsx", ".mts", ".cts"]) {
      const input = copyInput();
      const sourcePath = `cloudflare/api-worker/runtimeExtensionEscape${extension}`;
      const healthRoutes = input.runtimeSources.find(
        (entry) => entry.path === "cloudflare/api-worker/healthRoutes.ts"
      );

      expect(healthRoutes).toBeDefined();
      healthRoutes!.source +=
        `\nimport { runtimeExtensionEscape } from "./runtimeExtensionEscape${extension}";\nvoid runtimeExtensionEscape;\n`;
      input.runtimeSources.push({
        path: sourcePath,
        source: "export const runtimeExtensionEscape = true;\n"
      });
      input.discoveredRuntimeSourceRecords.push({
        kind: "file",
        path: sourcePath,
        realPath: sourcePath
      });
      input.manifest.runtimeModuleRules.push({
        owner: "D27-service-readiness",
        patterns: [
          `^cloudflare/api-worker/runtimeExtensionEscape\\${extension}$`
        ]
      });
      refreshSelfAuthoredManifestEvidence(input);

      expect(violations(input)).toContain("direct_runtime_module_test_missing");
    }
  });

  it("rejects a direct test that does not execute its identically named module", () => {
    const input = copyInput();
    const test = input.runtimeTestSources.find(
      (entry) =>
        entry.path === "cloudflare/api-worker/clerkWebhookPrimitives.test.ts"
    );

    expect(test).toBeDefined();
    test!.source = 'import { it } from "vitest";\nit("orphan", () => undefined);\n';

    expect(violations(input)).toContain("direct_runtime_module_test_invalid");
  });

  it("rejects a side-effect-only direct test import with no runtime binding", () => {
    const input = copyInput();
    const test = input.runtimeTestSources.find(
      (entry) =>
        entry.path === "cloudflare/api-worker/clerkWebhookPrimitives.test.ts"
    );

    expect(test).toBeDefined();
    test!.source =
      'import { it } from "vitest";\nimport "./clerkWebhookPrimitives";\nit("placeholder", () => undefined);\n';

    expect(violations(input)).toContain("direct_runtime_module_test_invalid");
  });

  it("rejects an unused value import and stale passed-title evidence", () => {
    const input = copyInput();
    const test = input.runtimeTestSources.find(
      (entry) =>
        entry.path === "cloudflare/api-worker/clerkWebhookPrimitives.test.ts"
    );

    expect(test).toBeDefined();
    test!.source = `
import { it } from "vitest";
import { verifyWorkerClerkWebhookSignature } from "./clerkWebhookPrimitives";
it("placeholder", () => { void verifyWorkerClerkWebhookSignature; });
`;

    expect(violations(input)).toContain("direct_runtime_module_test_invalid");
  });

  it("rejects an orphan direct test with no reachable runtime owner", () => {
    const input = copyInput();
    input.runtimeTestSources.push({
      path: "cloudflare/api-worker/orphanOwnershipEscape.test.ts",
      source: 'import { it } from "vitest";\nit("is orphaned", () => undefined);\n'
    });

    expect(violations(input)).toContain("direct_runtime_module_test_orphan");
  });

  it("rejects removing a top-level ownership range even when names still look related", () => {
    const input = copyInput();
    input.manifest.topLevelRanges = input.manifest.topLevelRanges.filter(
      (range) => range.last !== "function:buildWorkerRiskRegister"
    );

    expect(violations(input)).toContain("top_level_statement_unowned");
  });

  it("rejects overlapping top-level ownership ranges", () => {
    const input = copyInput();
    input.manifest.topLevelRanges.push({
      owner: "P00-edge-composition",
      first: "function:buildWorkerRiskRegister",
      last: "function:buildWorkerRiskRegister"
    });

    expect(violations(input)).toContain(
      "top_level_statement_owner_overlap"
    );
  });

  it("rejects hiding a registrar behind conditional control flow", () => {
    const input = copyInput();
    input.workerSource = input.workerSource.replace(
      "  registerWorkerHealthRoutes(app, {",
      "  if (false) registerWorkerHealthRoutes(app, {"
    );

    expect(violations(input)).toContain("registrar_ownership_mismatch");
  });

  it("rejects an abrupt expression before the first registrar", () => {
    const input = copyInput();
    input.workerSource = input.workerSource.replace(
      "  registerWorkerHealthRoutes(app, {",
      '  (() => { throw new Error("unreachable registrars"); })(); registerWorkerHealthRoutes(app, {'
    );

    expect(violations(input)).toContain("registrar_control_flow_mismatch");

    const parameterInput = copyInput();
    parameterInput.workerSource = parameterInput.workerSource.replace(
      "function createApiWorkerApp(dependencies: ApiWorkerDependencies = defaultApiWorkerDependencies)",
      'function createApiWorkerApp(dependencies: ApiWorkerDependencies = (() => { throw new Error("factory default aborted"); })())'
    );

    expect(violations(parameterInput)).toContain(
      "registrar_control_flow_mismatch"
    );
  });

  it("rejects a mutable returned Hono app binding", () => {
    const input = copyInput();
    input.workerSource = input.workerSource.replace(
      "  const app = new Hono<",
      "  let app = new Hono<"
    );

    expect(violations(input)).toContain("registrar_control_flow_mismatch");
  });

  it("rejects an eager spread that can abort before registrar invocation", () => {
    const input = copyInput();
    const anchor = "  registerWorkerHealthRoutes(app, {\n    dependencies,";

    expect(input.workerSource).toContain(anchor);
    input.workerSource = input.workerSource.replace(
      anchor,
      `  registerWorkerHealthRoutes(app, {
    ...(dependencies.now ? {} : (() => { throw new Error("abort"); })()),
    dependencies,`
    );
    refreshSelfAuthoredManifestEvidence(input);

    expect(violations(input)).toContain(
      "registrar_argument_evaluation_mismatch"
    );
  });

  it("rejects an eagerly called registrar option initializer", () => {
    const input = copyInput();
    const anchor = "  registerWorkerHealthRoutes(app, {\n    dependencies,";

    expect(input.workerSource).toContain(anchor);
    input.workerSource = input.workerSource.replace(
      anchor,
      `  registerWorkerHealthRoutes(app, {
    dependencies: (() => { throw new Error("abort"); })(),`
    );
    refreshSelfAuthoredManifestEvidence(input);

    expect(violations(input)).toContain(
      "registrar_argument_evaluation_mismatch"
    );
  });

  it("rejects an extra eagerly evaluated registrar argument", () => {
    const input = copyInput();
    const anchor = `  registerWorkerHealthRoutes(app, {
    dependencies,
    serviceName
  });`;

    expect(input.workerSource).toContain(anchor);
    input.workerSource = input.workerSource.replace(
      anchor,
      `  registerWorkerHealthRoutes(app, {
    dependencies,
    serviceName
  }, (() => { throw new Error("abort"); })());`
    );
    refreshSelfAuthoredManifestEvidence(input);

    expect(violations(input)).toContain(
      "registrar_argument_evaluation_mismatch"
    );
  });

  it("rejects a type-compatible registrar binding change after evidence refresh", () => {
    const input = copyInput();
    const anchor = "  registerWorkerHealthRoutes(app, {\n    dependencies,";

    expect(input.workerSource).toContain(anchor);
    input.workerSource = input.workerSource.replace(
      anchor,
      `  registerWorkerHealthRoutes(app, {
    dependencies: defaultApiWorkerDependencies,`
    );
    refreshSelfAuthoredManifestEvidence(input);

    expect(violations(input)).toContain(
      "composition_control_flow_policy_drift"
    );
  });

  it("rejects registering routes on a Hono instance other than the returned app", () => {
    const input = copyInput();
    input.workerSource = input.workerSource.replace(
      "  registerWorkerHealthRoutes(app, {",
      "  registerWorkerHealthRoutes(new Hono(), {"
    );

    expect(violations(input)).toContain("registrar_app_identity_mismatch");
  });

  it("rejects aliasing a no-op export as a route-declaring Worker registrar", () => {
    const input = copyInput();
    const source = input.runtimeSources.find(
      (entry) => entry.path === "cloudflare/api-worker/healthRoutes.ts"
    );

    expect(source).toBeDefined();
    input.workerSource = input.workerSource.replace(
      'import { registerWorkerHealthRoutes } from "./api-worker/healthRoutes";',
      'import { noOpRegistrar as registerWorkerHealthRoutes } from "./api-worker/healthRoutes";'
    );
    source!.source += `
export function noOpRegistrar(..._args: unknown[]): void {}
`;

    expect(violations(input)).toContain("registrar_ownership_mismatch");
  });

  it("rejects a route absent from OpenAPI and the reviewed Worker-only contract", () => {
    const input = copyInput();
    const source = input.runtimeSources.find(
      (entry) => entry.path === "cloudflare/api-worker/healthRoutes.ts"
    );

    expect(source).toBeDefined();
    source!.source += `
export function registerUnexpectedWorkerRoute(app: { get: (...args: unknown[]) => void }): void {
  app.get("/api/enterprise/unowned-route", () => null);
}
`;

    expect(violations(input)).toContain("route_ownership_mismatch");
  });

  it("rejects a route registration hidden behind conditional control flow", () => {
    const input = copyInput();
    const source = input.runtimeSources.find(
      (entry) => entry.path === "cloudflare/api-worker/healthRoutes.ts"
    );

    expect(source).toBeDefined();
    source!.source = source!.source.replace(
      '  app.get("/health", handleWorkerHealth);',
      '  if (false) app.get("/health", handleWorkerHealth);'
    );

    expect(violations(input)).toContain("route_control_flow_mismatch");

    const generatorInput = copyInput();
    const generatorSource = generatorInput.runtimeSources.find(
      (entry) => entry.path === "cloudflare/api-worker/healthRoutes.ts"
    );

    expect(generatorSource).toBeDefined();
    generatorSource!.source = generatorSource!.source.replace(
      "export function registerWorkerHealthRoutes(",
      "export function* registerWorkerHealthRoutes("
    );
    expect(violations(generatorInput)).toContain("route_control_flow_mismatch");
  });

  it("rejects a route made unreachable by an earlier infinite loop", () => {
    const input = copyInput();
    const source = input.runtimeSources.find(
      (entry) => entry.path === "cloudflare/api-worker/healthRoutes.ts"
    );

    expect(source).toBeDefined();
    source!.source = source!.source.replace(
      '  app.get("/health", handleWorkerHealth);',
      '  while (true) {} app.get("/health", handleWorkerHealth);'
    );

    expect(violations(input)).toContain("route_control_flow_mismatch");
  });

  it("rejects an unreachable route inside a nominally static route loop", () => {
    const input = copyInput();
    const source = input.runtimeSources.find(
      (entry) => entry.path === "cloudflare/api-worker/healthRoutes.ts"
    );

    expect(source).toBeDefined();
    source!.source = source!.source.replace(
      "    app.get(path, handleWorkerHealth);",
      "    continue; app.get(path, handleWorkerHealth);"
    );

    expect(violations(input)).toContain("route_control_flow_mismatch");
  });

  it("rejects a route registration deferred inside an uninvoked closure", () => {
    const input = copyInput();
    const source = input.runtimeSources.find(
      (entry) => entry.path === "cloudflare/api-worker/healthRoutes.ts"
    );

    expect(source).toBeDefined();
    source!.source = source!.source.replace(
      '  app.get("/health", handleWorkerHealth);',
      '  const registerHealthLater = () => app.get("/health", handleWorkerHealth);\n  void registerHealthLater;'
    );

    expect(violations(input)).toContain("route_control_flow_mismatch");
  });

  it("rejects a route handler factory that can abort registration", () => {
    const input = copyInput();
    const source = input.runtimeSources.find(
      (entry) => entry.path === "cloudflare/api-worker/healthRoutes.ts"
    );

    expect(source).toBeDefined();
    source!.source = source!.source.replace(
      '  app.get("/health", handleWorkerHealth);',
      '  app.get("/health", (() => { throw new Error("registration aborted"); })());'
    );

    expect(violations(input)).toContain("route_control_flow_mismatch");
  });

  it("rejects computed or aliased access to a registrar app parameter", () => {
    const input = copyInput();
    const source = input.runtimeSources.find(
      (entry) => entry.path === "cloudflare/api-worker/healthRoutes.ts"
    );

    expect(source).toBeDefined();
    source!.source = source!.source.replace(
      '  app.get("/health", handleWorkerHealth);',
      '  app["get"]("/health", handleWorkerHealth);'
    );

    expect(violations(input)).toContain("route_control_flow_mismatch");
  });

  it("rejects a route registration hidden inside composition middleware after manifest refresh", () => {
    const input = copyInput();
    const anchor = '  app.use(\n    "*",\n    secureHeaders({';
    const hiddenRoute = `  app.use("*", async (_c, next) => {
    const hiddenApp = app;
    hiddenApp.get("/api/enterprise/hidden-review-route", () => new Response(null, { status: 200 }));
    await next();
  });

`;

    expect(input.workerSource).toContain(anchor);
    input.workerSource = input.workerSource.replace(anchor, hiddenRoute + anchor);
    refreshSelfAuthoredManifestEvidence(input);

    expect(violations(input)).toContain("route_control_flow_mismatch");
  });

  it("rejects silently removing an explicitly reviewed Worker-only route", () => {
    const input = copyInput();
    input.manifest.workerOnlyRoutes = input.manifest.workerOnlyRoutes.filter(
      (route) => route.path !== "/api/enterprise/clerk/webhook"
    );

    expect(violations(input)).toContain("route_ownership_mismatch");
  });

  it("rejects a same-owner duplicate effective method and path", () => {
    const input = copyInput();
    const source = input.runtimeSources.find(
      (entry) => entry.path === "cloudflare/api-worker/healthRoutes.ts"
    );

    expect(source).toBeDefined();
    source!.source = source!.source.replace(
      '  app.get("/health", handleWorkerHealth);',
      '  app.get("/health", handleWorkerHealth);\n  app.get("/health", handleWorkerHealth);'
    );
    refreshSelfAuthoredManifestEvidence(input);

    expect(violations(input)).toContain("effective_route_registration_duplicate");
  });

  it("rejects a protected route whose handler has no control path", () => {
    const input = copyInput();
    const source = input.runtimeSources.find(
      (entry) => entry.path === "cloudflare/api-worker/snapshotRoutes.ts"
    );

    expect(source).toBeDefined();
    source!.source = source!.source.replace(
      "const snapshot = await input.readSnapshot({",
      "const snapshot = await Promise.resolve({"
    );
    refreshSelfAuthoredManifestEvidence(input);

    expect(violations(input)).toContain("worker_route_control_path_missing");
  });

  it(
    "classifies snapshot authority, SSO bootstrap, and public health paths by their real control profiles",
    () => {
      const result = analyzeCloudflareApiWorkerDomainOwnership(canonicalInput);
      const proofs = result.inventories.routeControlProofs;
      const snapshot = proofs.find(
        (proof) => proof.method === "GET" && proof.path === "/api/enterprise/snapshot"
      );
      const ssoBootstrap = proofs.find(
        (proof) =>
          proof.method === "POST" && proof.path === "/api/enterprise/auth/sso-session"
      );
      const enterpriseHealth = proofs.find(
        (proof) => proof.path === "/api/enterprise/health"
      );
      const demoSession = proofs.find(
        (proof) =>
          proof.method === "POST" &&
          proof.path === "/api/enterprise/auth/demo-session"
      );
      const generateResource = proofs.find(
        (proof) =>
          proof.method === "POST" && proof.path === "/api/generate-resource"
      );
      const clerkWebhook = proofs.find(
        (proof) =>
          proof.method === "POST" &&
          proof.path === "/api/enterprise/clerk/webhook"
      );
      const falWebhook = proofs.find(
        (proof) =>
          proof.method === "POST" &&
          proof.path === "/api/enterprise/ai/webhooks/fal"
      );
      const idpWebhook = proofs.find(
        (proof) =>
          proof.method === "POST" &&
          proof.path ===
            "/api/enterprise/security/idp-directory-sync/webhook/:jobId"
      );

      expect(snapshot).toMatchObject({
        missingControls: [],
        requiredControls: expect.arrayContaining([
          "auth",
          "failClosed",
          "observability",
          "privacy",
          "rateLimit",
          "tenantRls"
        ])
      });
      expect(snapshot?.requiredControls).not.toContain("objectAuthorization");
      expect(ssoBootstrap).toMatchObject({
        missingControls: [],
        requiredControls: expect.arrayContaining([
          "authBootstrap",
          "failClosed",
          "observability",
          "privacy",
          "rateLimit",
          "tenantRls"
        ])
      });
      expect(ssoBootstrap?.requiredControls).not.toEqual(
        expect.arrayContaining(["auth", "idempotency", "objectAuthorization"])
      );
      expect(demoSession).toMatchObject({
        missingControls: [],
        requiredControls: ["failClosed", "observability", "privacy"]
      });
      expect(generateResource).toMatchObject({
        missingControls: [],
        requiredControls: expect.arrayContaining([
          "aiGovernance",
          "auth",
          "idempotency",
          "objectAuthorization",
          "rateLimit",
          "tenantRls"
        ])
      });
      for (const webhook of [clerkWebhook, falWebhook, idpWebhook]) {
        expect(webhook).toMatchObject({
          missingControls: [],
          requiredControls: expect.arrayContaining([
            "failClosed",
            "observability",
            "privacy",
            "rateLimit",
            "replayDefense",
            "tenantRls"
          ])
        });
      }
      expect(enterpriseHealth).toBeUndefined();
    },
    15_000
  );

  it(
    "rejects enabling the permanently disabled demo-session response",
    () => {
      const input = copyInput();
      const source = input.runtimeSources.find(
        (entry) => entry.path === "cloudflare/api-worker/demoSessionWriteRoutes.ts"
      );

      expect(source).toBeDefined();
      expect(source!.source).toContain('          error: "demo_session_creation_disabled"');
      source!.source = source!.source.replace(
        '          error: "demo_session_creation_disabled",\n          success: false\n        },\n        403',
        '          result: { enabled: true },\n          success: true\n        },\n        201'
      );
      refreshSelfAuthoredManifestEvidence(input);

      expect(violations(input)).toContain("worker_route_control_path_missing");
    },
    15_000
  );

  it(
    "rejects removing generate-resource tenant GUC setup before authorization",
    () => {
      const input = copyInput();
      const source = input.runtimeSources.find(
        (entry) => entry.path === "cloudflare/api-worker/generateResourceWriteModel.ts"
      );

      expect(source).toBeDefined();
      expect(source!.source).toContain(
        'await client.query("SELECT set_config(\'app.tenant_id\', $1, true)", [tenantUuid]);'
      );
      source!.source = source!.source.replace(
        'await client.query("SELECT set_config(\'app.tenant_id\', $1, true)", [tenantUuid]);',
        'await client.query("SELECT set_config(\'app.tenant_id.removed\', $1, true)", [tenantUuid]);'
      );
      refreshSelfAuthoredManifestEvidence(input);

      expect(violations(input)).toContain("worker_route_control_path_missing");
    },
    15_000
  );

  for (const fixture of [
    {
      label: "Clerk",
      path: "cloudflare/api-worker/clerkWebhookWriteModel.ts"
    },
    {
      label: "fal",
      path: "cloudflare/api-worker/falWebhookWriteModel.ts"
    },
    {
      label: "IdP directory",
      path: "cloudflare/api-worker/idpDirectoryWriteModel.ts"
    }
  ]) {
    it(
      `rejects an unawaited ${fixture.label} webhook rate limit before replay registration`,
      () => {
        const input = copyInput();
        const source = input.runtimeSources.find(
          (entry) => entry.path === fixture.path
        );

        expect(source).toBeDefined();
        expect(source!.source).toContain("        await dependencies.enforceRateLimit({");
        source!.source = source!.source.replace(
          "        await dependencies.enforceRateLimit({",
          "        void dependencies.enforceRateLimit({"
        );
        refreshSelfAuthoredManifestEvidence(input);

        expect(violations(input)).toContain("worker_route_control_path_missing");
      },
      15_000
    );
  }

  it(
    "rejects bypassing the IdP webhook replay-key lookup before business writes",
    () => {
      const input = copyInput();
      const source = input.runtimeSources.find(
        (entry) => entry.path === "cloudflare/api-worker/idpDirectoryWriteModel.ts"
      );
      const replayLookup =
        "await client.query(idpDirectoryWebhookEventByReplayKeyForUpdateSql";

      expect(source).toBeDefined();
      expect(source!.source).toContain(replayLookup);
      source!.source = source!.source.replace(
        replayLookup,
        "await client.query(idpDirectorySyncJobForUpdateSql"
      );
      refreshSelfAuthoredManifestEvidence(input);

      expect(violations(input)).toContain("worker_route_control_path_missing");
    },
    15_000
  );

  it(
    "rejects removing the snapshot permission check while retaining its route and helper symbols",
    () => {
      const input = copyInput();
      const source = input.runtimeSources.find(
        (entry) => entry.path === "cloudflare/api-worker/snapshotReadModel.ts"
      );

      expect(source).toBeDefined();
      expect(source!.source).toContain('permission: "enterprise.read"');
      source!.source = source!.source.replace(
        'permission: "enterprise.read"',
        'permission: "enterprise.read.removed"'
      );
      refreshSelfAuthoredManifestEvidence(input);

      expect(violations(input)).toContain("worker_route_control_path_missing");
    },
    15_000
  );

  it(
    "rejects bypassing the signed SSO resolver before session creation",
    () => {
      const input = copyInput();
      const source = input.runtimeSources.find(
        (entry) => entry.path === "cloudflare/api-worker/ssoSessionWriteRoutes.ts"
      );
      const resolverCall = `      const resolvedInput = await input.resolveInput({
        config,
        env: c.env,
        parsedInput,
        request: c.req.raw,
        tenantExternalKey: guardResult.tenantExternalKey
      });`;

      expect(source).toBeDefined();
      expect(source!.source).toContain(resolverCall);
      source!.source = source!.source.replace(
        resolverCall,
        `      const resolvedInput = {
        requestBody: parsedInput as unknown as RequestBody,
        verifiedIdentityProofDigest: "unsafe"
      };`
      );
      refreshSelfAuthoredManifestEvidence(input);

      expect(violations(input)).toContain("worker_route_control_path_missing");
    },
    15_000
  );

  it(
    "rejects an SSO bootstrap rate-limit dependency replaced by a no-op",
    () => {
      const input = copyInput();

      expect(input.workerSource).toContain(
        "  enforceRateLimit: enforceWorkerEnterpriseNetworkRateLimit,"
      );
      input.workerSource = input.workerSource.replace(
        "  enforceRateLimit: enforceWorkerEnterpriseNetworkRateLimit,",
        "  enforceRateLimit: async () => undefined,"
      );
      refreshSelfAuthoredManifestEvidence(input);

      expect(violations(input)).toContain("worker_route_control_path_missing");
    },
    15_000
  );

  it(
    "rejects an unawaited SSO bootstrap rate limit before write locks",
    () => {
      const input = copyInput();
      const source = input.runtimeSources.find(
        (entry) => entry.path === "cloudflare/api-worker/ssoSessionWriteModel.ts"
      );

      expect(source).toBeDefined();
      expect(source!.source).toContain("        await dependencies.enforceRateLimit({");
      source!.source = source!.source.replace(
        "        await dependencies.enforceRateLimit({",
        "        void dependencies.enforceRateLimit({"
      );
      refreshSelfAuthoredManifestEvidence(input);

      expect(violations(input)).toContain("worker_route_control_path_missing");
    },
    15_000
  );

  it.each([
    {
      expected: 'operation: "invitation-accept",',
      path: "cloudflare/api-worker/invitationWriteModel.ts",
      replacement: 'operation: "sso-bootstrap",'
    },
    {
      expected: 'operation: "sso-bootstrap",',
      path: "cloudflare/api-worker/ssoSessionWriteModel.ts",
      replacement: 'operation: "clerk-webhook",'
    },
    {
      expected: 'operation: "clerk-webhook",',
      path: "cloudflare/api-worker/clerkWebhookWriteModel.ts",
      replacement: 'operation: "fal-webhook",'
    },
    {
      expected: 'operation: "fal-webhook",',
      path: "cloudflare/api-worker/falWebhookWriteModel.ts",
      replacement: 'operation: "sso-bootstrap",'
    },
    {
      expected: 'operation: "idp-directory-webhook",',
      path: "cloudflare/api-worker/idpDirectoryWriteModel.ts",
      replacement: 'operation: "sso-bootstrap",'
    }
  ])(
    "rejects a protected network rate-limit operation drift in $path",
    ({ expected, path: sourcePath, replacement }) => {
      const input = copyInput();
      const source = input.runtimeSources.find((entry) => entry.path === sourcePath);

      expect(source).toBeDefined();
      expect(source!.source).toContain(expected);
      source!.source = source!.source.replace(expected, replacement);
      refreshSelfAuthoredManifestEvidence(input);

      expect(violations(input)).toContain("worker_route_control_path_missing");
    },
    15_000
  );

  it(
    "rejects a rate-limit counter assertion that coerces absent PostgreSQL rows to zero",
    () => {
      const input = copyInput();
      const source = input.runtimeSources.find(
        (entry) => entry.path === "cloudflare/api-worker/appRateLimit.ts"
      );
      const strictAssertion = `function assertWorkerRateLimitCount(requestCountValue: unknown, max: number): void {
  if (
    typeof requestCountValue !== "number" ||
    !Number.isSafeInteger(requestCountValue) ||
    requestCountValue < 1
  ) {
    throw new WorkerAuthorizationError(503, "worker_rate_limit_unavailable");
  }

  if (requestCountValue > max) {
    throw new WorkerAuthorizationError(429, "worker_rate_limit_exceeded");
  }
}`;
      const coercingAssertion = `function assertWorkerRateLimitCount(requestCountValue: unknown, max: number): void {
  const requestCount = Number(requestCountValue ?? 0);
  if (!Number.isFinite(requestCount)) {
    throw new WorkerAuthorizationError(503, "worker_rate_limit_unavailable");
  }
  if (requestCount > max) {
    throw new WorkerAuthorizationError(429, "worker_rate_limit_exceeded");
  }
}`;

      expect(source).toBeDefined();
      expect(source!.source).toContain(strictAssertion);
      source!.source = source!.source.replace(strictAssertion, coercingAssertion);
      refreshSelfAuthoredManifestEvidence(input);

      expect(violations(input)).toContain("worker_route_control_path_missing");
    },
    15_000
  );

  it(
    "rejects trusting a spoofable forwarding header for protected network rate limits",
    () => {
      const input = copyInput();
      const source = input.runtimeSources.find(
        (entry) => entry.path === "cloudflare/api-worker/appRateLimit.ts"
      );

      expect(source).toBeDefined();
      expect(source!.source).toContain('request.headers.get("CF-Connecting-IP")');
      source!.source = source!.source.replace(
        'request.headers.get("CF-Connecting-IP")',
        'request.headers.get("X-Forwarded-For")'
      );
      refreshSelfAuthoredManifestEvidence(input);

      expect(violations(input)).toContain("worker_route_control_path_missing");
    },
    15_000
  );

  it(
    "rejects removing the tenant digest from protected network rate-limit scopes",
    () => {
      const input = copyInput();
      const source = input.runtimeSources.find(
        (entry) => entry.path === "cloudflare/api-worker/appRateLimit.ts"
      );
      const tenantScopeFragment =
        ":operation:${input.operation}:tenant:sha256:${tenantHash}`;";

      expect(source).toBeDefined();
      expect(source!.source).toContain(tenantScopeFragment);
      source!.source = source!.source.replace(
        tenantScopeFragment,
        ":operation:${input.operation}`;"
      );
      refreshSelfAuthoredManifestEvidence(input);

      expect(violations(input)).toContain("worker_route_control_path_missing");
    },
    15_000
  );

  it(
    "rejects removing the invitation digest from invitation failure budgets",
    () => {
      const invitationDigestInput = copyInput();
      const digestSource = invitationDigestInput.runtimeSources.find(
        (entry) => entry.path === "cloudflare/api-worker/appRateLimit.ts"
      );
      const invitationScopeFragment =
        "tenant:sha256:${tenantHash}:invitation:sha256:${invitationHash}`;";

      expect(digestSource).toBeDefined();
      expect(digestSource!.source).toContain(invitationScopeFragment);
      digestSource!.source = digestSource!.source.replace(
        invitationScopeFragment,
        "tenant:sha256:${tenantHash}`;"
      );
      refreshSelfAuthoredManifestEvidence(invitationDigestInput);
      expect(violations(invitationDigestInput)).toContain(
        "worker_route_control_path_missing"
      );
    },
    15_000
  );

  it(
    "rejects removing the five-attempt cap from invitation failure budgets",
    () => {
      const capInput = copyInput();
      const capSource = capInput.runtimeSources.find(
        (entry) => entry.path === "cloudflare/api-worker/appRateLimit.ts"
      );

      expect(capSource).toBeDefined();
      expect(capSource!.source).toContain(
        "Math.max(1, Math.min(5, input.config.workerAppRateLimitMax))"
      );
      capSource!.source = capSource!.source.replace(
        "Math.max(1, Math.min(5, input.config.workerAppRateLimitMax))",
        "input.config.workerAppRateLimitMax"
      );
      refreshSelfAuthoredManifestEvidence(capInput);
      expect(violations(capInput)).toContain("worker_route_control_path_missing");
    },
    15_000
  );

  it(
    "rejects an unawaited invitation failure limiter before the denial response",
    () => {
      const input = copyInput();
      const source = input.runtimeSources.find(
        (entry) => entry.path === "cloudflare/api-worker/invitationWriteModel.ts"
      );

      expect(source).toBeDefined();
      expect(source!.source).toContain(
        "    await dependencies.enforceInvitationFailureRateLimit({"
      );
      source!.source = source!.source.replace(
        "    await dependencies.enforceInvitationFailureRateLimit({",
        "    void dependencies.enforceInvitationFailureRateLimit({"
      );
      refreshSelfAuthoredManifestEvidence(input);

      expect(violations(input)).toContain("worker_route_control_path_missing");
    },
    15_000
  );

  it("rejects silently collapsing a cross-domain route into its current aggregate module", () => {
    const input = copyInput();
    input.manifest.routeTargetOverrides = input.manifest.routeTargetOverrides.filter(
      (route) => route.path !== "/api/enterprise/procurement-readiness"
    );

    expect(violations(input)).toContain("route_target_ownership_drift");
  });

  it("rejects dropping a member from an explicit cross-domain top-level split", () => {
    const input = copyInput();
    const split = input.manifest.topLevelTargetSplits.find((entry) =>
      entry.key.includes("readAiBudgetFromPostgres")
    );

    expect(split).toBeDefined();
    delete split!.memberOwners.readAiBudgetFromPostgres;

    expect(violations(input)).toContain("top_level_target_split_drift");
  });

  it("rejects a target package dependency cycle", () => {
    const input = copyInput();
    const sharedContracts = input.manifest.domains.find(
      (domain) => domain.id === "P06-shared-contracts"
    );

    expect(sharedContracts).toBeDefined();
    sharedContracts!.targetDependencies.push("P00-edge-composition");

    expect(violations(input)).toContain("target_dependency_cycle");
  });

  it("binds every current cross-package runtime edge to the target dependency DAG", () => {
    const result = analyzeCloudflareApiWorkerDomainOwnership(canonicalInput);

    expect(result.inventories.currentDependencyEdges).toContainEqual({
      allowed: false,
      count: 2,
      from: "D10-identity-access",
      to: "D19-ai-jobs-outbox"
    });
    expect(result.inventories.currentDependencyEdges).toContainEqual({
      allowed: true,
      count: 2,
      from: "D19-ai-jobs-outbox",
      to: "D18-ai-governance"
    });
  });

  it("rejects current cross-package dependency debt that is hidden or miscounted", () => {
    const missingInput = copyInput();
    missingInput.manifest.currentDependencyDebtEdges =
      missingInput.manifest.currentDependencyDebtEdges.filter(
        (edge) =>
          !(
            edge.from === "D10-identity-access" &&
            edge.to === "D19-ai-jobs-outbox"
          )
      );

    expect(violations(missingInput)).toContain(
      "current_dependency_debt_drift"
    );

    const miscountedInput = copyInput();
    const edge = miscountedInput.manifest.currentDependencyDebtEdges.find(
      (candidate) =>
        candidate.from === "D10-identity-access" &&
        candidate.to === "D19-ai-jobs-outbox"
    );

    expect(edge).toBeDefined();
    edge!.count += 1;
    expect(violations(miscountedInput)).toContain(
      "current_dependency_debt_drift"
    );
  });

  it("rejects manifest-only dependency debt reclassification after self-authored evidence refresh", () => {
    const input = copyInput();
    const identityAccess = input.manifest.domains.find(
      (domain) => domain.id === "D10-identity-access"
    );

    expect(identityAccess).toBeDefined();
    identityAccess!.targetDependencies.push("D19-ai-jobs-outbox");
    input.manifest.currentDependencyDebtEdges =
      input.manifest.currentDependencyDebtEdges.filter(
        (edge) =>
          !(
            edge.from === "D10-identity-access" &&
            edge.to === "D19-ai-jobs-outbox"
          )
      );
    refreshSelfAuthoredManifestEvidence(input);

    expect(violations(input)).toContain("target_dependency_policy_drift");
  });

  it("rejects removal of a mandatory enterprise control from a route owner", () => {
    const input = copyInput();
    const assignments = input.manifest.domains.find(
      (domain) => domain.id === "D15-assignments-assessment"
    );

    expect(assignments).toBeDefined();
    assignments!.controls = assignments!.controls.filter(
      (control) => control !== "failClosed"
    );

    expect(violations(input)).toContain("domain_enterprise_control_gap");
  });

  it("rejects self-authored package reclassification after evidence refresh", () => {
    const input = copyInput();
    const identityAccess = input.manifest.domains.find(
      (domain) => domain.id === "D10-identity-access"
    );

    expect(identityAccess).toBeDefined();
    identityAccess!.kind = "platform";
    identityAccess!.controls = ["failClosed", "privacy"];
    refreshSelfAuthoredManifestEvidence(input);

    expect(violations(input)).toContain("domain_policy_drift");
  });

  it("rejects duplicate, nested, and out-of-tree package target roots after evidence refresh", () => {
    const fixtures = [
      (input: CloudflareApiWorkerDomainOwnershipInput) => {
        const identityAccess = input.manifest.domains.find(
          (domain) => domain.id === "D10-identity-access"
        );
        const tenantAdministration = input.manifest.domains.find(
          (domain) => domain.id === "D12-tenant-administration"
        );
        expect(identityAccess).toBeDefined();
        expect(tenantAdministration).toBeDefined();
        identityAccess!.targetRoot = tenantAdministration!.targetRoot;
      },
      (input: CloudflareApiWorkerDomainOwnershipInput) => {
        const identityAccess = input.manifest.domains.find(
          (domain) => domain.id === "D10-identity-access"
        );
        const tenantAdministration = input.manifest.domains.find(
          (domain) => domain.id === "D12-tenant-administration"
        );
        expect(identityAccess).toBeDefined();
        expect(tenantAdministration).toBeDefined();
        identityAccess!.targetRoot =
          tenantAdministration!.targetRoot + "/nested";
      },
      (input: CloudflareApiWorkerDomainOwnershipInput) => {
        const identityAccess = input.manifest.domains.find(
          (domain) => domain.id === "D10-identity-access"
        );
        expect(identityAccess).toBeDefined();
        identityAccess!.targetRoot = "server/enterprise/identity-access";
      }
    ];

    for (const mutate of fixtures) {
      const input = copyInput();
      mutate(input);
      refreshSelfAuthoredManifestEvidence(input);

      expect(violations(input)).toContain("target_root_policy_drift");
    }
  });

  it("rejects removal of package-specific control floors after evidence refresh", () => {
    const input = copyInput();
    const identityAccess = input.manifest.domains.find(
      (domain) => domain.id === "D10-identity-access"
    );

    expect(identityAccess).toBeDefined();
    identityAccess!.controls = identityAccess!.controls.filter(
      (control) =>
        !["idempotency", "replayDefense", "signedWebhook"].includes(control)
    );
    refreshSelfAuthoredManifestEvidence(input);

    expect(violations(input)).toContain("domain_policy_drift");
  });

  it("rejects unknown package classifications and control labels", () => {
    const input = copyInput();
    const identityAccess = input.manifest.domains.find(
      (domain) => domain.id === "D10-identity-access"
    );

    expect(identityAccess).toBeDefined();
    identityAccess!.kind = "unknown" as "domain";
    identityAccess!.controls.push("inventedControl");
    refreshSelfAuthoredManifestEvidence(input);

    expect(violations(input)).toContain("domain_policy_drift");
  });

  it("rejects an enterprise control whose executable gate disappears", () => {
    const input = copyInput();
    delete input.packageJson.scripts!["verify:enterprise-object-auth"];

    expect(violations(input)).toContain("domain_enterprise_control_gap");
  });

  it("rejects removing a Worker-native control proof while legacy scripts remain green", () => {
    const input = copyInput();
    input.verifierChecks = input.verifierChecks.filter(
      (check) => check.name !== "cloudflare-api-worker-session-authority-boundary"
    );
    input.manifest.verifierCheckOwners = input.manifest.verifierCheckOwners.filter(
      (entry) => entry.name !== "cloudflare-api-worker-session-authority-boundary"
    );
    refreshSelfAuthoredManifestEvidence(input);

    expect(violations(input)).toContain("worker_control_proof_gap");
  });

  it("rejects semantic relabeling of complete Worker-native control proof tuples", () => {
    const input = copyInput();
    const auth = input.manifest.workerControlProofs.find(
      (proof) => proof.control === "auth"
    );
    const rateLimit = input.manifest.workerControlProofs.find(
      (proof) => proof.control === "rateLimit"
    );

    expect(auth).toBeDefined();
    expect(rateLimit).toBeDefined();
    const authTuple = {
      denialTests: auth!.denialTests,
      runtimeSymbols: auth!.runtimeSymbols,
      workerChecks: auth!.workerChecks
    };
    auth!.denialTests = rateLimit!.denialTests;
    auth!.runtimeSymbols = rateLimit!.runtimeSymbols;
    auth!.workerChecks = rateLimit!.workerChecks;
    rateLimit!.denialTests = authTuple.denialTests;
    rateLimit!.runtimeSymbols = authTuple.runtimeSymbols;
    rateLimit!.workerChecks = authTuple.workerChecks;
    refreshSelfAuthoredManifestEvidence(input);

    expect(violations(input)).toContain("worker_control_proof_policy_drift");
  });

  it("rejects removing the ownership verifier from the canonical enterprise chain", () => {
    const input = copyInput();
    input.productionReadinessSource = input.productionReadinessSource.replace(
      "verify:cloudflare-api-worker-domain-ownership:analyze",
      "verify:removed-domain-ownership"
    );

    expect(violations(input)).toContain("enterprise_gate_wiring_drift");
  });

  it("rejects a public ownership command that does not produce its Worker prerequisite", () => {
    const input = copyInput();
    input.packageJson.scripts!["verify:cloudflare-api-worker-domain-ownership"] =
      "vitest run server/enterprise/cloudflareApiWorkerDomainOwnershipContract.test.ts server/enterprise/cloudflareApiWorkerRequestTraceContract.test.ts server/enterprise/cloudflareApiWorkerRequestTraceSetup.test.ts && node scripts/verify/cloudflare-api-worker-domain-ownership-contract.mjs";

    expect(violations(input)).toContain("enterprise_gate_wiring_drift");
  });

  it("rejects rerunning the Worker prerequisite inside ordered enterprise chains", () => {
    const input = copyInput();
    const analyzeScript =
      "verify:cloudflare-api-worker-domain-ownership:analyze";
    const publicScript = "verify:cloudflare-api-worker-domain-ownership";

    expect(input.productionReadinessSource).toContain(analyzeScript);
    expect(input.workflowSource).toContain(`npm run ${analyzeScript}`);
    input.productionReadinessSource = input.productionReadinessSource.replace(
      analyzeScript,
      publicScript
    );
    input.workflowSource = input.workflowSource.replaceAll(
      `npm run ${analyzeScript}`,
      `npm run ${publicScript}`
    );

    expect(violations(input)).toContain("enterprise_gate_wiring_drift");
  });

  it("rejects a commented ownership token that does not execute in readiness", () => {
    const input = copyInput();
    input.productionReadinessSource = input.productionReadinessSource.replace(
      '    command: ["run", "verify:cloudflare-api-worker-domain-ownership:analyze"],',
      '    // verify:cloudflare-api-worker-domain-ownership:analyze is intentionally dead\n    command: ["run", "verify:cloudflare-api-worker"],'
    );

    expect(violations(input)).toContain("enterprise_gate_wiring_drift");
  });

  it("rejects a conditional or commented ownership step in protected workflow jobs", () => {
    const input = copyInput();
    input.workflowSource = input.workflowSource.replace(
      "        run: npm run verify:cloudflare-api-worker-domain-ownership:analyze",
      "        if: false # npm run verify:cloudflare-api-worker-domain-ownership:analyze\n        run: npm run verify:cloudflare-api-worker"
    );

    expect(violations(input)).toContain("enterprise_gate_wiring_drift");
  });

  it("rejects an ownership workflow step allowed to continue on failure", () => {
    for (const bypass of ["continue-on-error: true", "shell: echo {0}"]) {
      const input = copyInput();
      input.workflowSource = input.workflowSource.replace(
        "        run: npm run verify:cloudflare-api-worker-domain-ownership:analyze",
        `        ${bypass}\n        run: npm run verify:cloudflare-api-worker-domain-ownership:analyze`
      );

      expect(violations(input)).toContain("enterprise_gate_wiring_drift");
    }
  });

  it("rejects readiness command overrides hidden by duplicate or spread properties", () => {
    for (const override of [
      '    command: ["run", "verify:cloudflare-api-worker-domain-ownership:analyze"],\n    command: ["run", "verify:cloudflare-api-worker"],',
      '    command: ["run", "verify:cloudflare-api-worker-domain-ownership:analyze"],\n    ...{ command: ["run", "verify:cloudflare-api-worker"] },'
    ]) {
      const input = copyInput();
      input.productionReadinessSource = input.productionReadinessSource.replace(
        '    command: ["run", "verify:cloudflare-api-worker-domain-ownership:analyze"],',
        override
      );

      expect(violations(input)).toContain("enterprise_gate_wiring_drift");
    }
  });

  it("rejects a dead readiness check inventory that main never executes", () => {
    for (const [from, to] of [
      ["    ...baseChecks,", "    ...[],"],
      [
        "  const checks = buildProductionReadinessChecks(checkSelectionEnv, { protectedRelease });",
        "  const checks = [];"
      ],
      ["  let shouldRunChecks = true;", "  let shouldRunChecks = false;"]
    ]) {
      const input = copyInput();
      input.productionReadinessSource = input.productionReadinessSource.replace(
        from,
        to
      );

      expect(violations(input)).toContain("enterprise_gate_wiring_drift");
    }
  });

  it("rejects mutation of readiness checks and job-level workflow bypasses", () => {
    const readinessInput = copyInput();
    readinessInput.productionReadinessSource =
      readinessInput.productionReadinessSource.replace(
        "  const readinessEnv =",
        '  const removedOwnershipGate = baseChecks.splice(baseChecks.findIndex((check) => check.name === "cloudflare-api-worker-domain-ownership"), 1);\n  void removedOwnershipGate;\n  const readinessEnv ='
      );

    expect(violations(readinessInput)).toContain("enterprise_gate_wiring_drift");

    const workflowInput = copyInput();
    workflowInput.workflowSource = workflowInput.workflowSource.replace(
      "  readiness:\n",
      "  readiness:\n    if: false\n"
    );

    expect(violations(workflowInput)).toContain("enterprise_gate_wiring_drift");
  });

  it("rejects a readiness runner that fabricates passing check results", () => {
    const input = copyInput();
    input.productionReadinessSource = input.productionReadinessSource.replace(
      "    const result = await runCheck(check);",
      '    const result = { ...check, durationMs: 0, exitCode: 0, status: "passed" };'
    );

    expect(violations(input)).toContain("enterprise_gate_wiring_drift");
  });

  it("rejects workflow and job defaults that replace required command shells", () => {
    const workflowInput = copyInput();
    workflowInput.workflowSource = workflowInput.workflowSource.replace(
      "jobs:\n",
      'defaults:\n  run:\n    shell: "true {0}"\njobs:\n'
    );

    expect(violations(workflowInput)).toContain("enterprise_gate_wiring_drift");

    const jobInput = copyInput();
    jobInput.workflowSource = jobInput.workflowSource.replace(
      "  readiness:\n",
      '  readiness:\n    defaults:\n      run:\n        shell: "true {0}"\n'
    );

    expect(violations(jobInput)).toContain("enterprise_gate_wiring_drift");
  });

  it("rejects enterprise control scripts that exist but are not mandatorily executed", () => {
    const directInput = copyInput();
    directInput.productionReadinessSource = directInput.productionReadinessSource.replace(
      '    command: ["run", "verify:enterprise-object-auth"],',
      '    command: ["run", "verify:enterprise-api-contract"],'
    );

    expect(violations(directInput)).toContain("enterprise_gate_wiring_drift");

    const transitiveInput = copyInput();
    transitiveInput.packageJson.scripts!["verify:enterprise-db"] =
      "npm run db:verify";

    expect(violations(transitiveInput)).toContain("enterprise_gate_wiring_drift");
  });

  it("derives retained integration-test owners from their exercised routes", () => {
    const result = analyzeCloudflareApiWorkerDomainOwnership(canonicalInput);
    const owners = new Map(
      result.inventories.integrationTests.map((entry) => [entry.title, entry.owner])
    );
    const ownershipSources = new Map(
      result.inventories.integrationTests.map((entry) => [
        entry.title,
        entry.ownershipSource
      ])
    );

    expect(
      owners.get("fails root readiness closed when live Hyperdrive database proof fails")
    ).toBe("D27-service-readiness");
    expect(
      owners.get(
        "rolls back Worker AI outbox dispatch-result failures without leaking the Hyperdrive connection string"
      )
    ).toBe("D19-ai-jobs-outbox");
    expect(
      owners.get("rejects Worker student creation when tenant Hyperdrive query cache is not disabled")
    ).toBe("D13-roster-people");
    expect(
      owners.get("rolls back Worker launch readiness hardening when persistence fails")
    ).toBe("D23-launch-implementation");
    expect(
      owners.get("keeps Worker assignment LMS sync writes disabled by default")
    ).toBe("D16-lms-integration");
    expect(
      ownershipSources.get(
        "updates Worker role permissions through Hyperdrive with sealed audit"
      )
    ).toBe("route");
  });

  it("requires every declared fallback integration test to have a passed assertion identity", () => {
    const input = copyInput();
    const fallback = input.manifest.integrationTestFallbackOwners[0];
    const evidence = assertionEvidence(input);
    const file = evidence.files.find((entry) => entry.path === fallback.sourcePath);

    expect(file).toBeDefined();
    file!.titleSha256 = file!.titleSha256.filter(
      (titleSha256) => titleSha256 !== sha256(fallback.title)
    );
    refreshAssertionEvidence(evidence);

    expect(violations(input)).toContain("integration_test_execution_drift");
  });

  it("rejects duplicate, unowned, or unexecuted cross-runtime behavior custody", () => {
    const duplicateInput = copyInput();
    const firstOwner = duplicateInput.manifest.crossRuntimeBehaviorTestOwners[0];

    expect(firstOwner).toBeDefined();
    duplicateInput.manifest.crossRuntimeBehaviorTestOwners.push({ ...firstOwner });
    refreshSelfAuthoredManifestEvidence(duplicateInput);
    expect(violations(duplicateInput)).toContain(
      "cross_runtime_behavior_test_ownership_drift"
    );

    const unownedInput = copyInput();
    unownedInput.manifest.crossRuntimeBehaviorTestOwners[0].owner =
      "D99-unknown-owner";
    refreshSelfAuthoredManifestEvidence(unownedInput);
    expect(violations(unownedInput)).toContain(
      "cross_runtime_behavior_test_ownership_drift"
    );

    const unexecutedInput = copyInput();
    const evidence = assertionEvidence(unexecutedInput);
    evidence.files = evidence.files.filter(
      (entry) => entry.path !== firstOwner.sourcePath
    );
    refreshAssertionEvidence(evidence);
    expect(violations(unexecutedInput)).toContain(
      "integration_test_execution_drift"
    );
  });

  it("binds each focused cross-runtime behavior file to one domain owner", () => {
    const result = analyzeCloudflareApiWorkerDomainOwnership(canonicalInput);

    expect(result.inventories.crossRuntimeBehaviorTests).toHaveLength(14);
    expect(
      result.inventories.crossRuntimeBehaviorTests.map((entry) => [
        entry.path,
        entry.owner
      ])
    ).toEqual([
      ["server/api/enterpriseIdentityAccessRoutes.test.ts", "D10-identity-access"],
      ["server/enterprise/authorization.test.ts", "P03-identity-authority"],
      [
        "server/enterprise/cloudflareApiWorkerInvitationAcceptCredentialCustodyContract.test.ts",
        "D10-identity-access"
      ],
      [
        "server/enterprise/cloudflareApiWorkerInvitationCredentialCustodyContract.test.ts",
        "D10-identity-access"
      ],
      [
        "server/enterprise/cloudflareApiWorkerRuntimeResponseBoundariesContract.test.ts",
        "P01-http-runtime"
      ],
      [
        "server/enterprise/cloudflareApiWorkerSharedContractsOwnershipContract.test.ts",
        "P06-shared-contracts"
      ],
      [
        "server/enterprise/cloudflareApiWorkerSsoClaimEvaluationOwnershipContract.test.ts",
        "D11-sso-directory"
      ],
      [
        "server/enterprise/enterpriseApiSessionCustodyContract.test.ts",
        "P06-shared-contracts"
      ],
      [
        "server/enterprise/enterpriseRepositoryIdentityAccess.test.ts",
        "D10-identity-access"
      ],
      [
        "server/enterprise/enterpriseSessionCookies.test.ts",
        "P03-identity-authority"
      ],
      [
        "src/features/enterprise/enterpriseApiAuthNativeBootstrap.test.ts",
        "P03-identity-authority"
      ],
      [
        "src/features/enterprise/enterpriseApiContract.test.ts",
        "P06-shared-contracts"
      ],
      [
        "src/features/enterprise/enterpriseApiRuntime.test.ts",
        "P03-identity-authority"
      ],
      [
        "src/features/enterprise/enterpriseSessionResponsePolicy.test.ts",
        "P03-identity-authority"
      ]
    ]);
  });

  it("owns concurrent and statically parameterized package integration cases", () => {
    const input = copyInput();
    const sourcePath =
      "cloudflare/api-worker/domains/service-readiness/tests/parameterized.test.ts";
    const behaviorCheck = input.verifierChecks.find(
      (check) => check.name === "cloudflare-api-worker-behavior-tests"
    );
    const details = behaviorCheck?.details as { testCommandPaths?: string[] };

    expect(details.testCommandPaths).toBeDefined();
    input.packageIntegrationTestSources.push({
      path: sourcePath,
      source: `import { expect, it } from "vitest";
it.concurrent("covers concurrent health", async () => {
  expect(true).toBe(true);
});
it.each([1, 2])("covers parameterized health %s", async (caseId) => {
  expect(caseId).toBeGreaterThan(0);
});
`
    });
    input.manifest.integrationTestFallbackOwners.push(
      {
        owner: "D27-service-readiness",
        sourcePath,
        title: "covers concurrent health"
      },
      {
        owner: "D27-service-readiness",
        sourcePath,
        title: "covers parameterized health 1"
      },
      {
        owner: "D27-service-readiness",
        sourcePath,
        title: "covers parameterized health 2"
      }
    );
    details.testCommandPaths!.push(sourcePath);
    details.testCommandPaths!.sort();
    addExecutedAssertion(input, sourcePath, "covers concurrent health");
    addExecutedAssertion(input, sourcePath, "covers parameterized health 1");
    addExecutedAssertion(input, sourcePath, "covers parameterized health 2");
    refreshSelfAuthoredManifestEvidence(input);

    const result = analyzeCloudflareApiWorkerDomainOwnership(input);
    expect(
      result.inventories.integrationTests
        .filter((entry) => entry.sourcePath === sourcePath)
        .map((entry) => entry.title)
    ).toEqual([
      "covers concurrent health",
      "covers parameterized health 1",
      "covers parameterized health 2"
    ]);
    expect(result.violations).not.toContain("integration_test_execution_drift");
    expect(result.violations).not.toContain("integration_test_ownership_drift");
  });

  it("fails closed on a parameterized package test whose cases cannot be statically inventoried", () => {
    const input = copyInput();
    const sourcePath =
      "cloudflare/api-worker/domains/service-readiness/tests/dynamic-parameterized.test.ts";
    const behaviorCheck = input.verifierChecks.find(
      (check) => check.name === "cloudflare-api-worker-behavior-tests"
    );
    const details = behaviorCheck?.details as { testCommandPaths?: string[] };

    expect(details.testCommandPaths).toBeDefined();
    input.packageIntegrationTestSources.push({
      path: sourcePath,
      source: `import { it } from "vitest";
const dynamicCases = loadCasesAtRuntime();
it.each(dynamicCases)("covers dynamic health %s", async () => {
  await fetch("https://api.digentra.example/health");
});
`
    });
    details.testCommandPaths!.push(sourcePath);
    details.testCommandPaths!.sort();
    addExecutedAssertion(input, sourcePath, "covers dynamic health 1");
    refreshSelfAuthoredManifestEvidence(input);

    expect(violations(input)).toContain("integration_test_execution_drift");
  });

  it("rejects an unrelated URL literal used to disguise the exercised request route", () => {
    const input = copyInput();
    input.workerTestSource = input.workerTestSource
      .replace(
        "        headers: {\n          Origin:",
        '        headers: {\n          "x-route-evidence": "https://api.digentra.example/healthz",\n          Origin:'
      )
      .replace(
        'new Request("https://api.digentra.example/healthz", {',
        'new Request("https://api.digentra.example/api/enterprise/" + ["invitations"].join(""), {'
      );

    expect(violations(input)).toContain("integration_test_ownership_drift");
  });

  it("rejects route ownership inferred without the exercised HTTP method", () => {
    const input = copyInput();
    input.workerTestSource = input.workerTestSource.replace(
      'new Request("https://api.digentra.example/healthz", {\n        headers:',
      'new Request("https://api.digentra.example/healthz", {\n        method: "POST",\n        headers:'
    );

    expect(violations(input)).toContain("integration_test_ownership_drift");
  });

  it("rejects retained request evidence hidden in a dead test branch", () => {
    const input = copyInput();
    input.workerTestSource = input.workerTestSource
      .replace(
        '  it("serves the first migrated read-only health endpoint with enterprise headers", async () => {',
        '  it("serves the first migrated read-only health endpoint with enterprise headers", async () => {\n    if (false) {'
      )
      .replace(
        "    expect(executionContext.waitUntil).toHaveBeenCalledOnce();\n  });",
        "    expect(executionContext.waitUntil).toHaveBeenCalledOnce();\n    }\n  });"
      );

    expect(violations(input)).toContain("integration_test_execution_drift");
  });

  it("rejects a self-refreshed request trace harness that fabricates response status", () => {
    const input = copyInput();
    input.requestTraceTestSetupSource = input.requestTraceTestSetupSource.replace(
      "status: response.status",
      "status: 200"
    );
    input.requestExecutionContract.harnessSha256 = createHash("sha256")
      .update(input.requestTraceTestSetupSource)
      .digest("hex");
    refreshSelfAuthoredManifestEvidence(input);

    expect(violations(input)).toContain("integration_test_execution_drift");
  });

  it("rejects a trace verifier that accepts records after reordering sequences", () => {
    const input = copyInput();
    input.workerVerifierSource = input.workerVerifierSource.replace(
      "if (!workerRequestTraceSequencesValid(records)) {",
      "if (records.length === 0) {"
    );

    expect(violations(input)).toContain("worker_request_trace_policy_drift");
  });

  it("rejects a trace verifier that preserves platform-specific Vitest paths", () => {
    const input = copyInput();
    const normalizedPathDeclaration =
      'const normalized = relative.replaceAll("\\\\", "/");';

    expect(input.workerVerifierSource).toContain(normalizedPathDeclaration);
    input.workerVerifierSource = input.workerVerifierSource.replace(
      normalizedPathDeclaration,
      "const normalized = relative;"
    );

    expect(violations(input)).toContain("worker_request_trace_policy_drift");
  });

  it("rejects canonicalizing reported Windows paths but not expected command paths", () => {
    const input = copyInput();
    input.workerVerifierSource = input.workerVerifierSource.replace(
      ".map((relativePath) => normalizeBehaviorTestPath(relativePath))",
      ".map((relativePath) => relativePath)"
    );

    expect(violations(input)).toContain("worker_request_trace_policy_drift");
  });

  it("rejects storing verifier authorization in the child-readable directory", () => {
    const input = copyInput();
    input.requestTraceGlobalSetupSource +=
      '\nexport const workerRequestTraceVerifierSecretFile = "verifier-secret";\n';
    input.requestExecutionContract.globalSetupSha256 = createHash("sha256")
      .update(input.requestTraceGlobalSetupSource)
      .digest("hex");
    refreshSelfAuthoredManifestEvidence(input);

    expect(violations(input)).toContain("worker_request_trace_policy_drift");
  });

  it("rejects bypassing the run-bound verifier authorization parser", () => {
    const input = copyInput();
    input.workerVerifierSource = input.workerVerifierSource.replace(
      "const emittedTraceAuthorization =\n      parseWorkerRequestTraceAuthorizationFromStdout(\n        traceChildResult.stdout,\n        traceAuthorization.runId\n      );",
      "const emittedTraceAuthorization = {\n      runId: traceAuthorization.runId,\n      secretHex: 'a'.repeat(64)\n    };"
    );

    expect(violations(input)).toContain("worker_request_trace_policy_drift");
  });

  it("rejects a trace collector that bypasses HMAC verification", () => {
    const input = copyInput();
    input.workerVerifierSource = input.workerVerifierSource.replace(
      "const verification = verifyWorkerRequestTraceEnvelope(\n        envelope,\n        traceAuthorization\n      );",
      "const verification = { payload: envelope.payload, valid: true };"
    );

    expect(violations(input)).toContain("worker_request_trace_policy_drift");
  });

  it("keeps the trace signing secret out of the Vitest child environment", () => {
    expect(canonicalInput.workerVerifierSource).not.toContain(
      "DIGENTRA_WORKER_REQUEST_TRACE_SECRET"
    );
  });

  it("rejects a Worker verifier that omits passed assertion identity evidence", () => {
    const input = copyInput();
    input.workerVerifierSource = input.workerVerifierSource.replace(
      "assertionEvidence: behaviorReport.assertionEvidence,",
      ""
    );

    expect(violations(input)).toContain("worker_request_trace_policy_drift");
  });

  it("rejects raw Worker diagnostics persisted in evidence", () => {
    const input = copyInput();
    input.workerVerifierSource = input.workerVerifierSource.replace(
      "behaviorStderr: summarizeWorkerTestDiagnostics(childResult.stderr)",
      "behaviorStderr: childResult.stderr"
    );

    expect(violations(input)).toContain("worker_request_trace_policy_drift");
  });

  it("rejects a request-trace harness that exposes signing authority", () => {
    const input = copyInput();
    input.requestTraceTestSetupSource +=
      "\nexport function signWorkerRequestTraceRecord(): never { throw new Error('forged'); }\n";

    expect(violations(input)).toContain("worker_request_trace_policy_drift");
  });

  it("binds each Worker verifier check to its exact runtime owner", () => {
    const result = analyzeCloudflareApiWorkerDomainOwnership(canonicalInput);
    const owners = new Map(
      result.inventories.verifierChecks.map((entry) => [entry.name, entry.owner])
    );

    expect(
      owners.get("cloudflare-api-worker-ai-job-submission-write-model-boundary")
    ).toBe("D19-ai-jobs-outbox");
    expect(
      owners.get("cloudflare-api-worker-assignment-lms-sync-primitives-boundary")
    ).toBe("D16-lms-integration");
    expect(
      owners.get("cloudflare-api-worker-launch-approval-hardening-primitives-boundary")
    ).toBe("D23-launch-implementation");
    expect(
      owners.get("cloudflare-api-worker-ai-provider-config-write-model-boundary")
    ).toBe("D18-ai-governance");
  });

  it("rejects missing or multi-owner detail on a single-owner verifier check", () => {
    const multiOwnerInput = copyInput();
    const check = multiOwnerInput.verifierChecks.find(
      (entry) =>
        entry.name ===
        "cloudflare-api-worker-ai-job-submission-write-model-boundary"
    );

    expect(check).toBeDefined();
    check!.details = {
      sources: [
        "cloudflare/api-worker/aiJobSubmissionWriteModel.ts",
        "cloudflare/api-worker/assignmentLmsSyncPrimitives.ts"
      ]
    };

    expect(violations(multiOwnerInput)).toContain("verifier_ownership_drift");

    const missingOwnerInput = copyInput();
    const missingOwnerCheck = missingOwnerInput.verifierChecks.find(
      (entry) =>
        entry.name ===
        "cloudflare-api-worker-ai-job-submission-write-model-boundary"
    );

    expect(missingOwnerCheck).toBeDefined();
    missingOwnerCheck!.details = {};
    expect(violations(missingOwnerInput)).toContain("verifier_ownership_drift");

    const collapsedAggregateInput = copyInput();
    const aggregateCheck = collapsedAggregateInput.verifierChecks.find(
      (entry) => entry.name === "cloudflare-api-worker-behavior-tests"
    );

    expect(aggregateCheck).toBeDefined();
    aggregateCheck!.details = {
      runtimeSource: "cloudflare/api-worker/aiJobSubmissionWriteModel.ts"
    };
    expect(violations(collapsedAggregateInput)).toContain(
      "verifier_ownership_drift"
    );

    const unexpectedDetailInput = copyInput();
    const noDetailCheck = unexpectedDetailInput.verifierChecks.find(
      (entry) => entry.name === "cloudflare-api-worker-source"
    );

    expect(noDetailCheck).toBeDefined();
    noDetailCheck!.details = {
      runtimeSource: "cloudflare/api-worker.ts"
    };
    expect(violations(unexpectedDetailInput)).toContain(
      "verifier_ownership_drift"
    );
  });

  it("rejects a slice ledger that cannot reach the entrypoint line budget", () => {
    const input = copyInput();

    for (const slice of input.manifest.slicePlan) {
      slice.replacementLines += 2_000;
    }

    expect(violations(input)).toContain("slice_plan_line_budget_exceeded");
  });

  it("rejects marking a slice closed without frozen target and composition evidence", () => {
    const input = copyInput();
    const pendingSlice = input.manifest.slicePlan.find(
      (slice) => slice.state === "pending"
    );

    expect(pendingSlice).toBeDefined();
    pendingSlice!.state = "closed";

    expect(violations(input)).toContain("slice_plan_closed_evidence_missing");
  });

  it("rejects closing a target package before its current aggregate owner", () => {
    const input = copyInput();
    const currentOwnerIndex = input.manifest.slicePlan.findIndex(
      (slice) => slice.owner === "D19-ai-jobs-outbox"
    );
    const targetOwnerIndex = input.manifest.slicePlan.findIndex(
      (slice) => slice.owner === "D20-ai-media-webhooks"
    );

    expect(currentOwnerIndex).toBeGreaterThanOrEqual(0);
    expect(targetOwnerIndex).toBeGreaterThanOrEqual(0);
    [input.manifest.slicePlan[currentOwnerIndex], input.manifest.slicePlan[targetOwnerIndex]] =
      [input.manifest.slicePlan[targetOwnerIndex], input.manifest.slicePlan[currentOwnerIndex]];

    expect(violations(input)).toContain(
      "slice_plan_aggregate_order_mismatch"
    );
  });

  it("rejects a slice order that reintroduces avoidable forward dependency ports", () => {
    const input = copyInput();
    const httpRuntimeIndex = input.manifest.slicePlan.findIndex(
      (slice) => slice.owner === "P01-http-runtime"
    );

    expect(httpRuntimeIndex).toBeGreaterThanOrEqual(0);
    const [httpRuntime] = input.manifest.slicePlan.splice(httpRuntimeIndex, 1);
    input.manifest.slicePlan.push(httpRuntime);

    expect(violations(input)).toContain(
      "slice_plan_dependency_order_regression"
    );
  });

  it("rejects a forward port without a final path, symbol, test, and freeze state", () => {
    const input = copyInput();
    const port = input.manifest.forwardPortPlan[0];

    expect(port).toBeDefined();
    port.testPath = "";

    expect(violations(input)).toContain("forward_port_contract_invalid");
  });

  it("rejects integration-test inventory drift instead of silently reclassifying it", () => {
    const input = copyInput();
    input.workerTestSource = input.workerTestSource.replace("  it(", "  it.skip(");

    expect(violations(input)).toContain("integration_test_ownership_drift");

    const fallbackInput = copyInput();
    fallbackInput.workerTestSource = fallbackInput.workerTestSource.replace(
      "exposes the Cloudflare Queue consumer and keeps AI outbox dispatch disabled by default",
      "exposes an unowned Queue consumer and keeps AI outbox dispatch disabled by default"
    );

    expect(violations(fallbackInput)).toContain(
      "integration_test_ownership_drift"
    );
  });

  it("rejects a package integration test absent from Worker behavior execution", () => {
    const input = copyInput();
    const source = `
import { it } from "vitest";
it("executes package-owned Worker health behavior", async () => {
  await apiWorker.fetch(new Request("https://api.digentra.example/healthz"));
});
`;
    (input.packageIntegrationTestSources ??= []).push({
      path: "cloudflare/api-worker/domains/service-readiness/tests/health.integration.test.ts",
      source
    });

    expect(violations(input)).toContain("integration_test_execution_drift");

    const wrongPackageInput = copyInput();
    const wrongPath =
      "cloudflare/api-worker/domains/ai-media-webhooks/tests/health.integration.test.ts";
    wrongPackageInput.packageIntegrationTestSources.push({
      path: wrongPath,
      source
    });
    const behaviorCheck = wrongPackageInput.verifierChecks.find(
      (check) => check.name === "cloudflare-api-worker-behavior-tests"
    );

    expect(behaviorCheck).toBeDefined();
    const behaviorDetails = behaviorCheck!.details as {
      testCommandPaths: string[];
    };
    expect(Array.isArray(behaviorDetails.testCommandPaths)).toBe(true);
    behaviorDetails.testCommandPaths.push(wrongPath);
    behaviorDetails.testCommandPaths.sort();
    addExecutedAssertion(
      wrongPackageInput,
      wrongPath,
      "executes package-owned Worker health behavior"
    );
    expect(violations(wrongPackageInput)).toContain(
      "integration_test_package_owner_mismatch"
    );
  });

  it("rejects a package integration request with no signed runtime trace", () => {
    const input = copyInput();
    input.executedRequestTrace = emptyExecutedRequestTraceFixture(input);
    const sourcePath =
      "cloudflare/api-worker/domains/service-readiness/tests/health.integration.test.ts";
    const title = "executes traced package-owned Worker health behavior";
    (input.packageIntegrationTestSources ??= []).push({
      path: sourcePath,
      source: `
import { it } from "vitest";
it("${title}", async () => {
  await fetch("https://api.digentra.example/healthz");
});
`
    });
    const behaviorCheck = input.verifierChecks.find(
      (check) => check.name === "cloudflare-api-worker-behavior-tests"
    );

    expect(behaviorCheck).toBeDefined();
    const behaviorDetails = behaviorCheck!.details as {
      testCommandPaths: string[];
    };
    behaviorDetails.testCommandPaths.push(sourcePath);
    behaviorDetails.testCommandPaths.sort();
    addExecutedAssertion(input, sourcePath, title);

    const beforeManifestRefresh =
      analyzeCloudflareApiWorkerDomainOwnership(input);
    expect(beforeManifestRefresh.evidence.integrationRequestTargets).toBe(
      canonicalInput.manifest.baseline.integrationRequestTargets + 1
    );
    expect(beforeManifestRefresh.violations).toContain(
      "integration_test_execution_drift"
    );
    refreshSelfAuthoredManifestEvidence(input);

    expect(violations(input)).toContain("integration_test_execution_drift");
  });

  it("rejects an effective route with no executed request after manifest refresh", () => {
    const input = copyInput();
    const source = input.runtimeSources.find(
      (entry) => entry.path === "cloudflare/api-worker/healthRoutes.ts"
    );

    expect(source).toBeDefined();
    source!.source = source!.source.replace(
      '  app.get("/health", handleWorkerHealth);',
      '  app.get("/health", handleWorkerHealth);\n  app.get("/api/enterprise/uncovered", handleWorkerHealth);'
    );
    input.manifest.workerOnlyRoutes.push({
      method: "GET",
      owner: "D27-service-readiness",
      path: "/api/enterprise/uncovered"
    });
    refreshSelfAuthoredManifestEvidence(input);

    expect(violations(input)).toContain("integration_test_execution_drift");
  });

  it("rejects OpenAPI ownership drift instead of counting routes only", () => {
    const input = copyInput();
    const firstPath = Object.values(input.openApi.paths ?? {})[0];
    const firstOperation = Object.values(firstPath ?? {}).find(
      (operation) => operation.operationId
    );

    expect(firstOperation).toBeDefined();
    delete firstOperation!.operationId;

    expect(violations(input)).toContain("openapi_ownership_drift");
  });

  it("rejects SQL declaration ownership drift", () => {
    const input = copyInput();
    input.workerSource = input.workerSource.replace(
      "const lmsReadinessRetryableRunsForUpdateSql =",
      "const lmsReadinessRetryableRunsForUpdateQuery ="
    );

    expect(violations(input)).toContain("sql_ownership_drift");
  });

  it("rejects a forged ownership digest even when raw counts still match", () => {
    const input = copyInput();
    input.manifest.expectedDigests.registrarOwnership = "0".repeat(64);

    expect(violations(input)).toContain("ownership_digest_mismatch");
  });

  it("rejects side-effect and verifier evidence that no longer matches the map baseline", () => {
    const input = copyInput();
    input.verifierChecks = input.verifierChecks.slice(1);
    input.sideEffectPolicy.groups[0].operations =
      input.sideEffectPolicy.groups[0].operations.slice(1);
    const result = violations(input);

    expect(result).toContain("verifier_ownership_drift");
    expect(result).toContain("side_effect_ownership_drift");
  });

  it("rejects a green Worker report produced from stale source or test bytes", () => {
    const input = copyInput();
    input.workerVerifierReportPrerequisiteDigest = "0".repeat(64);

    expect(violations(input)).toContain("worker_verifier_report_stale");
  });

  it("binds Worker-report freshness to package, Wrangler, server, and contract inputs", () => {
    const input = copyInput();
    const requiredPaths = [
      "package.json",
      "wrangler.api.jsonc",
      "server/api/enterpriseOverviewRoutes.ts",
      "docs/openapi/enterprise-api.openapi.json"
    ];

    for (const requiredPath of requiredPaths) {
      expect(input.workerVerifierInputRecords).toContainEqual(
        expect.objectContaining({ path: requiredPath })
      );
    }
    const packageRecord = input.workerVerifierInputRecords.find(
      (record) => record.path === "package.json"
    );

    expect(packageRecord).toBeDefined();
    packageRecord!.sha256 = "0".repeat(64);
    expect(violations(input)).toContain("worker_verifier_report_stale");
  });

  it("excludes ignored mutable server state from Worker prerequisite evidence", async () => {
    const root = await workerPrerequisiteFixtureRoot();
    const before = await cloudflareApiWorkerOwnershipPrerequisiteRecords(root);
    const generatedStateRoot = path.join(
      root,
      "server/data/enterprise-state.json.parts/releases/write_fixture/snapshot"
    );
    await mkdir(generatedStateRoot, { recursive: true });
    await writeFile(
      path.join(root, "server/data/enterprise-state.json"),
      '{"tenant":"mutable"}',
      "utf8"
    );
    await writeFile(
      path.join(generatedStateRoot, "core.json"),
      '{"release":"mutable"}',
      "utf8"
    );

    const after = await cloudflareApiWorkerOwnershipPrerequisiteRecords(root);

    expect(after).toEqual(before);
    expect(after.some((record) => record.path.startsWith("server/data/"))).toBe(false);
  });

  it("rejects symlinked Worker verifier prerequisite inputs", async () => {
    const root = await workerPrerequisiteFixtureRoot();
    await writeFile(path.join(root, "scripts", "target.mjs"), "export {};\n", "utf8");
    await symlink("target.mjs", path.join(root, "scripts", "linked.mjs"));

    await expect(
      cloudflareApiWorkerOwnershipPrerequisiteRecords(root)
    ).rejects.toThrow(/symlink/u);
  });

  it("rejects removal of the Worker verifier pre/post input stability guard", () => {
    const input = copyInput();
    const anchor = "const ownershipPrerequisiteRecordsAfter =";

    expect(input.workerVerifierSource).toContain(anchor);
    input.workerVerifierSource = input.workerVerifierSource.replace(
      anchor,
      "const removedOwnershipPrerequisiteRecordsAfter ="
    );

    expect(violations(input)).toContain("worker_verifier_stability_guard_drift");
  });

  it("rejects an internally inconsistent green Worker verifier report", () => {
    const input = copyInput();

    input.verifierChecks[0]!.status = "failed";
    input.workerVerifierSummary = {
      failed: 0,
      ok: true,
      passed: input.verifierChecks.length,
      total: input.verifierChecks.length
    };

    expect(violations(input)).toContain("worker_verifier_report_inconsistent");
  });
});
