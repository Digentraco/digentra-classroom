import { describe, expect, it } from "vitest";
import {
  isLedgerOnlyCommit,
  isMaterialPath
} from "../../scripts/verify/enterprise-continuity-ledger-contract.mjs";

describe("enterprise continuity ledger contract", () => {
  it("treats hardening-ledger plus security-baseline updates as ledger-only commits", () => {
    expect(
      isLedgerOnlyCommit([
        "docs/enterprise-hardening-ledger.md",
        "docs/enterprise-security-baseline.md"
      ])
    ).toBe(true);
  });

  it("does not ignore material code when it is committed with ledger updates", () => {
    expect(
      isLedgerOnlyCommit([
        "docs/enterprise-hardening-ledger.md",
        "docs/enterprise-security-baseline.md",
        "server/enterprise/enterprisePostgresReadModels.ts"
      ])
    ).toBe(false);
  });

  it("treats daily change-log and documentation index updates as ledger-only", () => {
    expect(
      isLedgerOnlyCommit([
        "docs/enterprise-change-log/README.md",
        "docs/enterprise-change-log/2026/07/2026-07-11.md",
        "docs/enterprise-documentation-architecture.md"
      ])
    ).toBe(true);
  });

  it("does not classify an active execution plan as ledger-only", () => {
    expect(
      isLedgerOnlyCommit([
        "docs/enterprise-change-log/2026/07/2026-07-11.md",
        "docs/enterprise-worker-monolith-split-plan.md"
      ])
    ).toBe(false);
  });

  it("tracks the product charter, agent protocol, and documentation tooling as material", () => {
    expect(isMaterialPath("Digentra Classroom.md")).toBe(true);
    expect(isMaterialPath("AGENTS.md")).toBe(true);
    expect(isMaterialPath("scripts/docs/sync-enterprise-change-log-index.mjs")).toBe(true);
  });

  it("tracks production configuration, application, storage, and test infrastructure", () => {
    const materialPaths = [
      "wrangler.api.jsonc",
      "app.config.js",
      "src/config/appConfig.ts",
      "src/config/appConfig.test.ts",
      "src/app/_layout.tsx",
      "src/storage/settingsStorage.ts",
      "vitest.config.ts",
      "tsconfig.json",
      "docker-compose.yml",
      ".dockerignore",
      ".gitignore",
      ".gitleaksignore",
      "skills-lock.json"
    ];

    for (const filePath of materialPaths) {
      expect(isMaterialPath(filePath), filePath).toBe(true);
    }
  });
});
