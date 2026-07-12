import { beforeAll, describe, expect, it } from "vitest";
import {
  analyzeCloudflareApiWorkerDomainOwnership,
  loadCloudflareApiWorkerDomainOwnershipInput,
  type CloudflareApiWorkerDomainOwnershipInput
} from "../../scripts/verify/cloudflare-api-worker-domain-ownership-contract.mjs";

let canonicalInput: CloudflareApiWorkerDomainOwnershipInput;

function copyInput(): CloudflareApiWorkerDomainOwnershipInput {
  return structuredClone(canonicalInput);
}

function violations(input: CloudflareApiWorkerDomainOwnershipInput): string[] {
  return analyzeCloudflareApiWorkerDomainOwnership(input).violations;
}

beforeAll(async () => {
  canonicalInput = await loadCloudflareApiWorkerDomainOwnershipInput(process.cwd());
});

describe("Cloudflare API Worker domain ownership contract", () => {
  it("maps every Worker surface to one explicit enterprise package", () => {
    const result = analyzeCloudflareApiWorkerDomainOwnership(canonicalInput);

    expect(result.valid).toBe(true);
    expect(result.violations).toEqual([]);
    expect(result.evidence).toMatchObject({
      directModuleTests: 252,
      directRuntimeModules: 252,
      domains: 26,
      integrationTests: 990,
      openApiOperations: 138,
      registrarCalls: 113,
      runtimeSources: 257,
      sideEffectOperations: 97,
      sqlDeclarations: 85,
      topLevelStatements: 1256,
      verifierChecks: 148,
      workerLines: 24676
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

  it("rejects a runtime module without its identically named direct test", () => {
    const input = copyInput();
    input.runtimeTestPaths = input.runtimeTestPaths.filter(
      (testPath) =>
        testPath !== "cloudflare/api-worker/clerkWebhookPrimitives.test.ts"
    );

    expect(violations(input)).toContain("direct_runtime_module_test_missing");
  });

  it("rejects removing a top-level ownership range even when names still look related", () => {
    const input = copyInput();
    input.manifest.topLevelRanges = input.manifest.topLevelRanges.filter(
      (range) => range.first !== "function:buildWorkerRiskRegister"
    );

    expect(violations(input)).toContain("top_level_statement_unowned");
  });

  it("rejects hiding a registrar behind conditional control flow", () => {
    const input = copyInput();
    input.workerSource = input.workerSource.replace(
      "  registerWorkerHealthRoutes(app, {",
      "  if (false) registerWorkerHealthRoutes(app, {"
    );

    expect(violations(input)).toContain("registrar_ownership_mismatch");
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

  it("rejects a slice ledger that cannot reach the entrypoint line budget", () => {
    const input = copyInput();

    for (const slice of input.manifest.slicePlan) {
      slice.replacementLines += 2_000;
    }

    expect(violations(input)).toContain("slice_plan_line_budget_exceeded");
  });

  it("rejects integration-test inventory drift instead of silently reclassifying it", () => {
    const input = copyInput();
    input.workerTestSource = input.workerTestSource.replace("  it(", "  it.skip(");

    expect(violations(input)).toContain("integration_test_ownership_drift");
  });

  it("rejects side-effect and verifier evidence that no longer matches the map baseline", () => {
    const input = copyInput();
    input.verifierCheckNames = input.verifierCheckNames.slice(1);
    input.sideEffectPolicy.groups[0].operations =
      input.sideEffectPolicy.groups[0].operations.slice(1);
    const result = violations(input);

    expect(result).toContain("verifier_ownership_drift");
    expect(result).toContain("side_effect_ownership_drift");
  });
});
