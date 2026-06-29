import { describe, expect, it } from "vitest";
import {
  enterpriseAiWorkerBehaviorTestFiles,
  evaluateEnterpriseAiWorkerContract
} from "../../scripts/verify/enterprise-ai-worker-contract.mjs";

describe("enterprise AI worker contract", () => {
  it("binds AI worker verification to executable behavior tests", async () => {
    let receivedTestFiles: string[] | undefined;
    const report = await evaluateEnterpriseAiWorkerContract({
      runBehaviorTests: (testFiles: string[]) => {
        receivedTestFiles = testFiles;

        return {
          command: "fixture ai worker behavior tests",
          exitCode: 0,
          signal: null,
          stderr: "",
          stdout: "fixture AI worker behavior tests passed"
        };
      },
      writeReport: false
    });
    const resultNames = report.results.map((result) => result.name);

    expect(receivedTestFiles).toEqual(enterpriseAiWorkerBehaviorTestFiles);
    expect(enterpriseAiWorkerBehaviorTestFiles).toEqual([
      "server/ai/enterpriseAiWorker.test.ts",
      "server/config/runtimeConfig.test.ts"
    ]);
    expect(report.results).toContainEqual(
      expect.objectContaining({
        name: "ai-worker-behavior-test-files",
        status: "passed"
      })
    );
    expect(report.results).toContainEqual(
      expect.objectContaining({
        name: "ai-worker-focused-behavior-tests",
        status: "passed"
      })
    );
    expect(resultNames).not.toContain("ai-worker-source-contract");
  });
});
