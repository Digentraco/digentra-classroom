import { describe, expect, it } from "vitest";
import {
  apiLifecycleBehaviorTestFiles,
  evaluateApiLifecycleContract
} from "../../scripts/verify/enterprise-api-lifecycle-contract.mjs";

describe("enterprise API lifecycle contract", () => {
  it("binds API lifecycle verification to executable behavior tests", async () => {
    let receivedTestFiles: string[] | undefined;
    const report = await evaluateApiLifecycleContract({
      runBehaviorTests: (testFiles: string[]) => {
        receivedTestFiles = testFiles;

        return {
          error: undefined,
          signal: null,
          status: 0,
          stderr: "",
          stdout: "fixture API lifecycle behavior tests passed"
        };
      },
      writeReport: false
    });
    const resultNames = report.results.map((result) => result.name);

    expect(receivedTestFiles).toEqual(apiLifecycleBehaviorTestFiles);
    expect(apiLifecycleBehaviorTestFiles).toEqual([
      "server/api/apiServerLifecycle.test.ts",
      "server/api/generate-resource.lifecycle.test.ts"
    ]);
    expect(report.results).toContainEqual(
      expect.objectContaining({
        name: "api-lifecycle-behavior-test-files",
        status: "passed"
      })
    );
    expect(report.results).toContainEqual(
      expect.objectContaining({
        name: "api-lifecycle-behavior-tests",
        status: "passed"
      })
    );
    expect(resultNames).not.toContain("api-lifecycle-behavior-tests-source-contract");
    expect(resultNames).not.toContain("api-readiness-drain-behavior-tests-source-contract");
  });
});
