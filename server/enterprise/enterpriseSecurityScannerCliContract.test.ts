import { describe, expect, it } from "vitest";

import { isAllowedGitleaksFinding } from "../../scripts/verify/enterprise-security-scanner-cli-contract.mjs";

const ownershipMapDigestFinding = {
  File: "docs/enterprise-worker-domain-ownership-map.json",
  Fingerprint:
    "f46810c599d3623362d79701d9fcd35ebfb98938:docs/enterprise-worker-domain-ownership-map.json:generic-api-key:56",
  RuleID: "generic-api-key",
  StartLine: 56
};

const ownershipVerifierDigestFinding = {
  File: "scripts/verify/cloudflare-api-worker-domain-ownership-contract.mjs",
  Fingerprint:
    "f46810c599d3623362d79701d9fcd35ebfb98938:scripts/verify/cloudflare-api-worker-domain-ownership-contract.mjs:generic-api-key:41",
  RuleID: "generic-api-key",
  StartLine: 41
};

describe("enterprise security scanner CLI Gitleaks allowlist", () => {
  it("allows only the two exact historical SHA-256 ownership digest fingerprints", () => {
    expect(isAllowedGitleaksFinding(ownershipMapDigestFinding)).toBe(true);
    expect(isAllowedGitleaksFinding(ownershipVerifierDigestFinding)).toBe(true);

    expect(
      isAllowedGitleaksFinding({
        ...ownershipMapDigestFinding,
        Fingerprint: ownershipMapDigestFinding.Fingerprint.replace(":56", ":57"),
        StartLine: 57
      })
    ).toBe(false);
    expect(
      isAllowedGitleaksFinding({
        ...ownershipVerifierDigestFinding,
        Fingerprint: ownershipVerifierDigestFinding.Fingerprint.replace(
          "f46810c599d3",
          "000000000000"
        )
      })
    ).toBe(false);
  });
});
