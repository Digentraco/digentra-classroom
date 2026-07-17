import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  canonicalNodeRuntimeVersion,
  evaluateEnterpriseNodeRuntimeContract
} from "../../scripts/verify/enterprise-node-runtime-contract.mjs";

function currentContractInput() {
  return {
    lockfile: JSON.parse(readFileSync("package-lock.json", "utf8")),
    miseConfig: readFileSync("mise.toml", "utf8"),
    nodeVersionFile: readFileSync(".node-version", "utf8"),
    packageJson: JSON.parse(readFileSync("package.json", "utf8")),
    runtimeVersion: "v22.23.1",
    workflowSource: readFileSync(".github/workflows/enterprise-readiness.yml", "utf8")
  };
}

describe("enterprise Node runtime contract", () => {
  it("binds local npm, the lockfile, and every enterprise CI job to Node 22", () => {
    const evidence = evaluateEnterpriseNodeRuntimeContract(currentContractInput());

    expect(canonicalNodeRuntimeVersion).toBe("22.23.1");
    expect(evidence).toMatchObject({
      expectedNodeMajor: 22,
      expectedNodeVersion: "22.23.1",
      issues: [],
      miseNodeVersion: "22.23.1",
      nodeVersionFile: "22.23.1",
      ok: true,
      runtimeMajor: 22
    });
    expect(evidence.workflowNodeVersions.length).toBeGreaterThan(0);
    expect(new Set(evidence.workflowNodeVersions)).toEqual(new Set(["22.23.1"]));
  });

  it("fails closed on runtime, package, lockfile, or CI version drift", () => {
    const baseline = currentContractInput();
    const cases = [
      {
        code: "runtime-version-mismatch",
        input: { ...baseline, runtimeVersion: "v24.15.0" }
      },
      {
        code: "package-engine-mismatch",
        input: {
          ...baseline,
          packageJson: { ...baseline.packageJson, engines: { node: "24.x" } }
        }
      },
      {
        code: "package-dev-engine-missing",
        input: { ...baseline, packageJson: { ...baseline.packageJson, devEngines: undefined } }
      },
      {
        code: "lockfile-engine-mismatch",
        input: {
          ...baseline,
          lockfile: {
            ...baseline.lockfile,
            packages: {
              ...baseline.lockfile.packages,
              "": {
                ...baseline.lockfile.packages[""],
                engines: { node: "24.x" }
              }
            }
          }
        }
      },
      {
        code: "node-version-file-mismatch",
        input: { ...baseline, nodeVersionFile: "24\n" }
      },
      {
        code: "mise-node-version-mismatch",
        input: { ...baseline, miseConfig: '[tools]\nnode = "24.15.0"\n' }
      },
      {
        code: "workflow-node-version-mismatch",
        input: {
          ...baseline,
          workflowSource: baseline.workflowSource.replace(
            'node-version: "22.23.1"',
            'node-version: "24.15.0"'
          )
        }
      }
    ];

    for (const fixture of cases) {
      const evidence = evaluateEnterpriseNodeRuntimeContract(fixture.input);

      expect(evidence.ok, fixture.code).toBe(false);
      expect(evidence.issues.map((issue) => issue.code), fixture.code).toContain(fixture.code);
    }
  });
});
