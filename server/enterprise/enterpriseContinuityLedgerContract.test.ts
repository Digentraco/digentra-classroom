import { describe, expect, it } from "vitest";
import { isLedgerOnlyCommit } from "../../scripts/verify/enterprise-continuity-ledger-contract.mjs";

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
});
