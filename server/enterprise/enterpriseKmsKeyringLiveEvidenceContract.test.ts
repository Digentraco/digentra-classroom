import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildKmsKeyringLiveEvidenceTemplate,
  buildKmsKeyringLiveEvidenceGate,
  KMS_KEYRING_LIVE_EVIDENCE_SCHEMA
} from "../../scripts/lib/kmsKeyringLiveEvidence.mjs";
import {
  AWS_KMS_REDACTED_INVENTORY_SCHEMA,
  buildAwsKmsKeyringLiveEvidence
} from "../../scripts/lib/awsKmsKeyringLiveEvidence.mjs";

const now = "2026-07-01T12:00:00.000Z";

function sha256(value: string) {
  return `sha256:${createHash("sha256").update(value).digest("hex")}`;
}

function loadKeyringWithDigest() {
  const keyringPath = path.join(process.cwd(), "docs", "enterprise-kms-keyring.json");
  const contents = fs.readFileSync(keyringPath, "utf8");

  return {
    data: JSON.parse(contents),
    sha256: sha256(contents)
  };
}

function validEvidence() {
  const keyring = loadKeyringWithDigest();

  return {
    approvals: [
      {
        approvedAt: "2026-07-01T10:30:00.000Z",
        approverSha256: sha256("security-owner@example.com"),
        mfaReviewed: true,
        role: "security-owner"
      },
      {
        approvedAt: "2026-07-01T10:45:00.000Z",
        approverSha256: sha256("platform-owner@example.com"),
        mfaReviewed: true,
        role: "platform-owner"
      }
    ],
    generatedAt: "2026-07-01T11:30:00.000Z",
    isolation: {
      localDevelopmentManagedKmsKeys: false,
      noRawSecretMaterialObserved: true,
      noSharedKeysWithOtherProducts: true,
      separateFromProducts: ["digentra", "digentra-core", "digentra-main"],
      tenantDataKeyModel: "tenant and artifact DEKs are generated separately and wrapped by the purpose-scoped key"
    },
    keyringSchema: keyring.data.schema,
    keyringSha256: keyring.sha256,
    keys: keyring.data.keys.map(
      (plannedKey: {
        alias: string;
        environment: string;
        purpose: string;
        scope: string;
      }) => ({
        alias: plannedKey.alias,
        deletionProtectionEnabled: true,
        enabled: true,
        environment: plannedKey.environment,
        lastRotatedAt: "2026-06-15T00:00:00.000Z",
        nextRotationDueAt: "2026-09-01T00:00:00.000Z",
        providerClass: "aws_kms",
        providerKeyIdSha256: sha256(`${plannedKey.alias}:provider-key`),
        providerObservedAt: "2026-07-01T11:20:00.000Z",
        providerResourceSha256: sha256(`${plannedKey.alias}:resource`),
        purpose: plannedKey.purpose,
        rawProviderIdentifierStored: false,
        rotationEnabled: true,
        scope: plannedKey.scope
      })
    ),
    product: "digentra-classroom",
    provider: {
      crossRegionRecoveryReviewed: true,
      deletionProtectionRequired: true,
      managementPlaneMfaRequired: true,
      providerAccountSha256: sha256("digentra-classroom-production-kms-account"),
      providerClass: "aws_kms"
    },
    schema: KMS_KEYRING_LIVE_EVIDENCE_SCHEMA,
    source: {
      capturedBy: "security-automation",
      changeTicket: "CHG-KMS-20260701",
      evidenceArtifacts: [
        {
          label: "provider-kms-inventory",
          path: "work/provider-kms-inventory.json",
          sha256: sha256("provider-kms-inventory")
        }
      ],
      kind: "kms-api"
    }
  };
}

describe("enterprise KMS keyring live evidence contract", () => {
  it("accepts fresh provider evidence for all planned production AWS keys", () => {
    const keyring = loadKeyringWithDigest();
    const gate = buildKmsKeyringLiveEvidenceGate(validEvidence(), keyring.data, {
      expectedKeyringSha256: keyring.sha256,
      now
    });

    expect(gate).toMatchObject({
      issues: [],
      keyCounts: {
        planned: 8,
        production: 8,
        proven: 8,
        staging: 0
      },
      status: "valid"
    });
  });

  it("rejects missing keys and raw provider identifiers", () => {
    const keyring = loadKeyringWithDigest();
    const evidence = validEvidence();
    evidence.keys[0].rawProviderIdentifierStored = true;
    evidence.keys[0].providerKeyId = "arn:aws:kms:us-east-1:123456789012:key/raw-id";
    evidence.keys = evidence.keys.filter(
      (key: { alias: string }) => key.alias !== "classroom-prod-data-exports"
    );

    const gate = buildKmsKeyringLiveEvidenceGate(evidence, keyring.data, {
      expectedKeyringSha256: keyring.sha256,
      now
    });

    expect(gate.status).toBe("invalid");
    expect(gate.issues).toEqual(
      expect.arrayContaining([
        "kms-live-key-count-mismatch",
        "kms-live-key-raw-provider-id-not-denied:classroom-prod-db-backup",
        "missing-kms-live-key:classroom-prod-data-exports",
        "secret-like-key:keys.0.providerKeyId",
        "secret-like-value:keys.0.providerKeyId"
      ])
    );
  });

  it("rejects keyring digest drift and shared-product isolation", () => {
    const keyring = loadKeyringWithDigest();
    const evidence = validEvidence();
    evidence.keyringSha256 = sha256("old-keyring");
    evidence.isolation.noSharedKeysWithOtherProducts = false;
    evidence.isolation.localDevelopmentManagedKmsKeys = true;

    const gate = buildKmsKeyringLiveEvidenceGate(evidence, keyring.data, {
      expectedKeyringSha256: keyring.sha256,
      now
    });

    expect(gate.status).toBe("invalid");
    expect(gate.issues).toEqual(
      expect.arrayContaining([
        "kms-live-keyring-sha256-mismatch",
        "shared-kms-keys-with-other-products-not-denied",
        "local-development-managed-kms-keys-not-denied"
      ])
    );
  });

  it("builds a complete non-authoritative operator template for all planned keys", () => {
    const keyring = loadKeyringWithDigest();
    const template = buildKmsKeyringLiveEvidenceTemplate(keyring.data, {
      generatedAt: "2026-07-01T11:30:00.000Z",
      keyringSha256: keyring.sha256
    });
    const gate = buildKmsKeyringLiveEvidenceGate(template, keyring.data, {
      expectedKeyringSha256: keyring.sha256,
      now
    });

    expect(template).toMatchObject({
      keyringSha256: keyring.sha256,
      schema: KMS_KEYRING_LIVE_EVIDENCE_SCHEMA,
      templateOnly: true
    });
    expect(template.keys.map((key: { alias: string }) => key.alias).sort()).toEqual(
      keyring.data.keys.map((key: { alias: string }) => key.alias).sort()
    );
    expect(gate.status).toBe("invalid");
    expect(gate.issues).toEqual(
      expect.arrayContaining([
        "kms-live-evidence-template-cannot-satisfy-release-gate",
        "invalid-kms-live-key-provider-id-sha256:classroom-prod-db-backup",
        "invalid-kms-live-key-provider-resource-sha256:classroom-prod-db-backup"
      ])
    );
  });

  it("builds valid AWS KMS live evidence from redacted provider observations", () => {
    const keyring = loadKeyringWithDigest();
    const generatedAt = "2026-07-01T11:30:00.000Z";
    const awsAliases = {
      Aliases: keyring.data.keys.map((plannedKey: { alias: string }) => ({
        AliasName: `alias/${plannedKey.alias}`,
        TargetKeyId: `key-${plannedKey.alias}`
      }))
    };
    const describeByAlias = Object.fromEntries(
      keyring.data.keys.map((plannedKey: { alias: string }) => [
        plannedKey.alias,
        {
          KeyMetadata: {
            Arn: `arn:aws:kms:us-east-1:123456789012:key/${plannedKey.alias}`,
            Enabled: true,
            KeyId: `key-${plannedKey.alias}`,
            KeyState: "Enabled",
            KeyUsage: "ENCRYPT_DECRYPT",
            MultiRegion: false
          }
        }
      ])
    );
    const rotationByAlias = Object.fromEntries(
      keyring.data.keys.map((plannedKey: { alias: string }) => [
        plannedKey.alias,
        {
          KeyRotationEnabled: true,
          NextRotationDate: "2026-08-30T11:30:00.000Z",
          RotationPeriodInDays: 90
        }
      ])
    );
    const collected = buildAwsKmsKeyringLiveEvidence({
      approvals: [
        {
          approvedAt: "2026-07-01T10:30:00.000Z",
          approverSha256: sha256("platform-owner@example.com"),
          mfaReviewed: true,
          role: "platform-owner"
        },
        {
          approvedAt: "2026-07-01T10:45:00.000Z",
          approverSha256: sha256("security-owner@example.com"),
          mfaReviewed: true,
          role: "security-owner"
        }
      ],
      awsAliases,
      callerIdentity: {
        Account: "123456789012"
      },
      capturedBy: "aws-kms-readonly-collector",
      changeTicket: "CHG-KMS-20260701",
      crossRegionRecoveryReviewed: true,
      describeByAlias,
      generatedAt,
      keyring: keyring.data,
      keyringSha256: keyring.sha256,
      rotationByAlias
    });
    const gate = buildKmsKeyringLiveEvidenceGate(collected.evidence, keyring.data, {
      expectedKeyringSha256: keyring.sha256,
      now
    });
    const serializedEvidence = JSON.stringify(collected.evidence);
    const serializedInventory = JSON.stringify(collected.redactedInventory);

    expect(collected.issues).toEqual([]);
    expect(collected.redactedInventory).toMatchObject({
      rawProviderIdentifiersStored: false,
      schema: AWS_KMS_REDACTED_INVENTORY_SCHEMA
    });
    expect(serializedEvidence).not.toContain("arn:aws:kms");
    expect(serializedEvidence).not.toContain("key-classroom-prod");
    expect(serializedInventory).not.toContain("arn:aws:kms");
    expect(gate.status).toBe("valid");
  });
});
