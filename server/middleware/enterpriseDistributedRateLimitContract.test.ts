import { describe, expect, it } from "vitest";
import {
  distributedRateLimitBehaviorTestFiles,
  evaluateDistributedRateLimitContract
} from "../../scripts/verify/enterprise-distributed-rate-limit-contract.mjs";

describe("enterprise distributed rate-limit contract", () => {
  it("binds distributed rate-limit verification to executable behavior tests", async () => {
    let receivedTestFiles: string[] | undefined;
    const report = await evaluateDistributedRateLimitContract({
      runBehaviorTests: (testFiles: string[]) => {
        receivedTestFiles = testFiles;

        return {
          error: undefined,
          signal: null,
          status: 0,
          stderr: "",
          stdout: "fixture distributed rate-limit behavior tests passed"
        };
      },
      writeReport: false
    });
    const resultNames = report.results.map((result) => result.name);

    expect(receivedTestFiles).toEqual(distributedRateLimitBehaviorTestFiles);
    expect(distributedRateLimitBehaviorTestFiles).toEqual([
      "server/middleware/rateLimit.test.ts",
      "server/config/runtimeConfig.test.ts",
      "server/enterprise/enterpriseSessionTokens.test.ts"
    ]);
    expect(report.results).toContainEqual(
      expect.objectContaining({
        name: "distributed-rate-limit-behavior-test-files",
        status: "passed"
      })
    );
    expect(report.results).toContainEqual(
      expect.objectContaining({
        name: "distributed-rate-limit-behavior-tests",
        status: "passed"
      })
    );
    expect(resultNames).not.toContain("rate-limit-behavior-tests-source-contract");
    expect(resultNames).not.toContain("runtime-config-rate-limit-store-tests-source-contract");
  });
});
