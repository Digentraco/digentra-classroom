export interface WorkerDomainDefinition {
  id: string;
  kind: "domain" | "platform";
  targetRoot: string;
  targetDependencies: string[];
  controls: string[];
}

export interface WorkerOwnershipRule {
  owner: string;
  patterns: string[];
}

export interface WorkerTopLevelOwnershipRange {
  owner: string;
  first: string;
  last: string;
}

export interface WorkerDomainOwnershipManifest {
  schemaVersion: number;
  baseline: Record<string, number> & { entrypointLineBudget: number };
  expectedDigests: Record<string, string>;
  externalImportOwners: Record<string, string>;
  workerOnlyRoutes: Array<{ method: string; path: string; owner: string }>;
  routeTargetOverrides: Array<{ method: string; path: string; owner: string }>;
  topLevelTargetSplits: Array<{
    key: string;
    memberOwners: Record<string, string>;
  }>;
  currentDependencyDebtEdges: Array<{
    from: string;
    to: string;
    count: number;
  }>;
  forwardPortPlan: Array<{
    owner: string;
    dependency: string;
    state: "planned" | "frozen";
    targetPath: string;
    exportNames: string[];
    testPath: string;
    expectedDigest?: string;
  }>;
  enterpriseControlGates: Array<{ control: string; scripts: string[] }>;
  workerControlProofs: Array<{
    control: string;
    workerChecks: string[];
    runtimeSymbols: Array<{ sourcePath: string; name: string }>;
    denialTests: string[];
  }>;
  enterpriseGateWiring: {
    packageScript: string;
    workflowJobs: string[];
  };
  domains: WorkerDomainDefinition[];
  runtimeModuleRules: WorkerOwnershipRule[];
  topLevelRanges: WorkerTopLevelOwnershipRange[];
  integrationTestFallbackOwners: Array<{
    sourcePath: string;
    title: string;
    owner: string;
  }>;
  crossRuntimeBehaviorTestOwners: Array<{
    sourcePath: string;
    owner: string;
  }>;
  aggregateVerifierChecks: string[];
  verifierChecksWithoutRuntimeDetails: string[];
  verifierCheckOwners: Array<{ name: string; owner: string }>;
  slicePlan: Array<{
    owner: string;
    replacementLines: number;
    state: "pending" | "closed";
    closedEvidence?: {
      targetSourcePaths: string[];
      contractTestPaths: string[];
      exportedSymbols: Array<{ sourcePath: string; name: string }>;
      compositionBindings: Array<{
        sourcePath: string;
        imported: string;
        local: string;
      }>;
      expectedDigest: string;
    };
  }>;
}

export interface CloudflareApiWorkerDomainOwnershipInput {
  crossRuntimeBehaviorTestSources: Array<{ path: string; source: string }>;
  discoveredRuntimeSourceRecords: Array<{
    kind: "file" | "symlink";
    path: string;
    realPath: string;
  }>;
  manifest: WorkerDomainOwnershipManifest;
  currentWorkerVerifierPrerequisiteDigest: string;
  openApi: {
    paths?: Record<string, Record<string, { operationId?: string }>>;
  };
  packageJson: { scripts?: Record<string, string> };
  packageIntegrationTestSources: Array<{ path: string; source: string }>;
  productionReadinessSource: string;
  requestTraceContractSource: string;
  requestTraceGlobalSetupSource: string;
  requestTraceTestSetupSource: string;
  vitestConfigSource: string;
  requestExecutionContract: {
    schemaVersion: number;
    executionMode: string;
    contractPath: string;
    contractSha256: string;
    harnessPath: string;
    harnessSha256: string;
    globalSetupPath: string;
    globalSetupSha256: string;
    vitestConfigPath: string;
    vitestConfigSha256: string;
    sourcePath: string;
    sourceSha256: string;
    rawCallCount: number;
    traceChannel: "hmac-sha256-v1";
    routeCoverageCount: number;
    routeCoverageDigest: string;
    denialTestCount: number;
    denialTestDigest: string;
    targetCount: number;
    targetDigest: string;
  };
  executedAssertionEvidence: {
    digest: string;
    files: Array<{ path: string; titleSha256: string[] }>;
    schema: "digentra-cloudflare-api-worker-passed-assertions-v1";
    total: number;
  };
  executedRequestTrace?: {
    executionMode: string;
    contractPath: string;
    contractSha256: string;
    harnessPath: string;
    harnessSha256: string;
    globalSetupPath: string;
    globalSetupSha256: string;
    vitestConfigPath: string;
    vitestConfigSha256: string;
    valid: boolean;
    rawCalls: number;
    sourcePath: string;
    sourceSha256: string;
    targetDigest: string;
    traceChannel: "hmac-sha256-v1";
    targets: Array<{
      sourcePath: string;
      method: string;
      requestTargetSha256: string;
      statuses: number[];
      testFullNameSha256: string;
      titleSha256: string;
    }>;
  };
  runtimeSources: Array<{ path: string; source: string }>;
  runtimeTestSources: Array<{ path: string; source: string }>;
  sideEffectPolicy: {
    groups: Array<{ operations: string[] }>;
  };
  verifierChecks: Array<{ details: unknown; name: string; status?: string }>;
  workerVerifierSource: string;
  workerVerifierSummary: {
    failed: number;
    ok: boolean;
    passed: number;
    total: number;
  };
  workerVerifierStability: {
    afterDigest: string;
    beforeDigest: string;
    stable: boolean;
  };
  workerVerifierReportPrerequisiteDigest?: string;
  workerSource: string;
  workerTestSource: string;
  workerVerifierInputRecords: Array<{ path: string; sha256: string }>;
  workflowSource: string;
}

export interface CloudflareApiWorkerDomainOwnershipResult {
  computedDigests: Record<string, string>;
  evidence: Record<string, number> & {
    projectedEntrypointLines: number;
    unowned: number;
    overlapping: number;
  };
  inventories: Record<string, Array<Record<string, unknown>>>;
  perDomain: Record<string, Record<string, unknown>>;
  valid: boolean;
  violations: string[];
}

export function analyzeCloudflareApiWorkerDomainOwnership(
  input: CloudflareApiWorkerDomainOwnershipInput
): CloudflareApiWorkerDomainOwnershipResult;

export function loadCloudflareApiWorkerDomainOwnershipInput(
  rootDir: string,
  options?: { workerVerifierReport?: unknown }
): Promise<CloudflareApiWorkerDomainOwnershipInput>;

export function loadCloudflareApiWorkerDomainOwnershipFixtureInput(
  rootDir: string
): Promise<CloudflareApiWorkerDomainOwnershipInput>;

export function workerRequestTraceCountMatches(
  contract: { rawCallCount?: number },
  trace: { rawCalls?: number }
): boolean;

export function cloudflareApiWorkerOwnershipPrerequisiteDigest(
  rootDir: string
): Promise<string>;

export function cloudflareApiWorkerOwnershipPrerequisiteRecords(
  rootDir: string
): Promise<Array<{ path: string; sha256: string }>>;

export function workerOwnershipInputSnapshotsMatch(
  before: Array<{ path: string; sha256: string }>,
  after: Array<{ path: string; sha256: string }>
): boolean;
