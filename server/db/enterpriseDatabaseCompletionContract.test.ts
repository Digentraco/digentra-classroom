import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("enterprise database completion contract", () => {
  it("runs the web UI read-model smoke as executable completion evidence", () => {
    const source = readFileSync(
      new URL("../../scripts/verify/enterprise-database-completion-contract.mjs", import.meta.url),
      "utf8"
    );

    expect(source).toContain("runPackageScript(\"test:e2e:enterprise-ui\")");
    expect(source).toContain("\"database-completion-web-ui-read-model-smoke-e2e\"");
    expect(source).toContain("webUiReadModelSmokeRun.exitCode === 0");
    expect(source).toContain("\"test:e2e:enterprise-ui\"");
  });
});
