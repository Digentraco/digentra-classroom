import { describe, expect, it } from "vitest";
import {
  evaluateObjectAuthorizationContract,
  objectAuthorizationBehaviorTestFiles
} from "../../scripts/verify/enterprise-object-authorization-contract.mjs";

describe("enterprise object authorization contract", () => {
  it("runs executable cross-tenant object authorization behavior coverage", async () => {
    let receivedTestFiles: string[] | undefined;
    const report = await evaluateObjectAuthorizationContract(process.cwd(), {
      runBehaviorTests: (testFiles: string[]) => {
        receivedTestFiles = testFiles;

        return {
          command: "vitest object authorization behavior fixture",
          durationMs: 1,
          exitCode: 0,
          outputTail: "fixture-pass",
          signal: null,
          testFiles
        };
      }
    });

    expect(receivedTestFiles).toEqual(objectAuthorizationBehaviorTestFiles);
    expect(objectAuthorizationBehaviorTestFiles).toEqual(
      expect.arrayContaining([
        "server/enterprise/enterpriseAssignmentDelivery.test.ts",
        "server/enterprise/enterpriseDataExportWorkflow.test.ts",
        "server/enterprise/enterpriseInvitationAcceptance.test.ts",
        "server/enterprise/enterpriseSsoSessionPipeline.test.ts",
        "server/enterprise/enterpriseOrganizationUnitMutation.test.ts"
      ])
    );
    expect(report.results).toContainEqual(
      expect.objectContaining({
        name: "object-authorization-behavior-tests",
        status: "passed"
      })
    );
  });
});
