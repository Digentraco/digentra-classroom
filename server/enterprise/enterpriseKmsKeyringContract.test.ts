import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { validateEnterpriseKmsKeyring } from "../../scripts/verify/enterprise-kms-keyring-contract.mjs";

function loadCheckedInKeyring() {
  const keyringPath = path.join(process.cwd(), "docs", "enterprise-kms-keyring.json");
  return JSON.parse(fs.readFileSync(keyringPath, "utf8"));
}

describe("enterprise KMS keyring contract", () => {
  it("accepts the checked-in Classroom production and staging keyring plan", () => {
    const validation = validateEnterpriseKmsKeyring(loadCheckedInKeyring());

    expect(validation).toMatchObject({
      issues: [],
      keyCounts: {
        managedTotal: 16,
        production: 8,
        staging: 8
      },
      purposeIds: [
        "ai-provider-credentials",
        "auth-session",
        "data-exports",
        "db-backup",
        "media-assets",
        "release-signing",
        "sso-idp-material",
        "webhook-outbox"
      ],
      status: "valid"
    });
  });

  it("rejects missing purpose keys, shared-product scope, and secret material", () => {
    const keyring = loadCheckedInKeyring();
    const productionDataExport = keyring.keys.find(
      (key: { alias?: string }) => key.alias === "classroom-prod-data-exports"
    );
    productionDataExport.scope = "digentra-shared";
    keyring.keys = keyring.keys.filter(
      (key: { alias?: string }) => key.alias !== "classroom-staging-data-exports"
    );
    keyring.unapprovedApiKey = "sk-live-this-value-must-never-enter-keyring";

    const validation = validateEnterpriseKmsKeyring(keyring);

    expect(validation.status).toBe("invalid");
    expect(validation.issues).toEqual(
      expect.arrayContaining([
        "kms-keyring-key-count-invalid",
        "kms-key-scope-must-be-classroom-only:classroom-prod-data-exports",
        "kms-keyring-staging-key-count-invalid",
        "kms-keyring-staging-purpose-cardinality-invalid:data-exports",
        "kms-keyring-must-not-contain-secret-material"
      ])
    );
    expect(validation.secretFindings).toEqual(
      expect.arrayContaining([
        {
          path: "unapprovedApiKey",
          reason: "secret-like-value"
        }
      ])
    );
  });

  it("rejects per-tenant KMS defaults and managed local-development keys", () => {
    const keyring = loadCheckedInKeyring();
    keyring.requiredKeyCounts.localDevelopment = 1;
    keyring.isolation.defaultTenantModel = "one-kms-key-per-tenant";
    keyring.isolation.tenantDataKeyModel = "raw per-tenant secret";

    const validation = validateEnterpriseKmsKeyring(keyring);

    expect(validation.status).toBe("invalid");
    expect(validation.issues).toEqual(
      expect.arrayContaining([
        "kms-keyring-local-dev-must-not-use-managed-kms",
        "kms-keyring-must-not-default-to-per-tenant-kms-keys",
        "kms-keyring-must-use-wrapped-data-keys"
      ])
    );
  });
});
