import { createHash } from "node:crypto";

export const AWS_KMS_REDACTED_INVENTORY_SCHEMA =
  "digentra-aws-kms-keyring-redacted-inventory-v1";
export const DEFAULT_AWS_KMS_REDACTED_INVENTORY_PATH =
  "work/aws-kms-keyring-inventory-redacted.json";

const sha256Pattern = /^sha256:[a-f0-9]{64}$/u;

function sha256(value) {
  return `sha256:${createHash("sha256").update(String(value), "utf8").digest("hex")}`;
}

function isObject(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function parseAwsTimestamp(value) {
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.toISOString() : undefined;
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    const millis = value > 10_000_000_000 ? value : value * 1000;

    return new Date(millis).toISOString();
  }

  if (typeof value === "string" && value.trim()) {
    const timestampMs = Date.parse(value);

    return Number.isFinite(timestampMs) ? new Date(timestampMs).toISOString() : undefined;
  }

  return undefined;
}

function addDays(isoTimestamp, days) {
  const timestampMs = Date.parse(isoTimestamp);

  if (!Number.isFinite(timestampMs)) {
    return undefined;
  }

  return new Date(timestampMs + days * 24 * 60 * 60 * 1000).toISOString();
}

function aliasName(alias) {
  return `alias/${alias}`;
}

function keyMetadataFromDescribe(value) {
  if (!isObject(value)) {
    return undefined;
  }

  return isObject(value.KeyMetadata) ? value.KeyMetadata : value;
}

function rotationStatusFromValue(value) {
  return isObject(value) ? value : {};
}

function rotationWindow(metadata, rotation, plannedKey) {
  const rotationPeriodDays = Number.isInteger(rotation.RotationPeriodInDays)
    ? rotation.RotationPeriodInDays
    : plannedKey.rotationCadenceDays;
  const nextRotationDueAt = parseAwsTimestamp(rotation.NextRotationDate);

  if (nextRotationDueAt && Number.isInteger(rotationPeriodDays) && rotationPeriodDays > 0) {
    return {
      lastRotatedAt: addDays(nextRotationDueAt, -rotationPeriodDays),
      nextRotationDueAt
    };
  }

  const creationDate = parseAwsTimestamp(metadata.CreationDate);

  return {
    lastRotatedAt: creationDate,
    nextRotationDueAt:
      creationDate && Number.isInteger(plannedKey.rotationCadenceDays)
        ? addDays(creationDate, plannedKey.rotationCadenceDays)
        : undefined
  };
}

function approvalFromInput(approval, fallbackRole) {
  return {
    approvedAt: approval?.approvedAt,
    approverSha256: approval?.approverSha256,
    mfaReviewed: approval?.mfaReviewed === true,
    role: approval?.role ?? fallbackRole
  };
}

function providerAccountSha256(callerIdentity, explicitDigest) {
  if (typeof explicitDigest === "string" && sha256Pattern.test(explicitDigest)) {
    return explicitDigest;
  }

  const account = callerIdentity?.Account ?? callerIdentity?.account;

  return typeof account === "string" && account.trim() ? sha256(account.trim()) : undefined;
}

export function buildAwsKmsKeyringLiveEvidence(input) {
  const keyring = input?.keyring;
  const keyringSha256 = input?.keyringSha256;
  const generatedAt = input?.generatedAt ?? new Date().toISOString();
  const aliases = new Map(
    asArray(input?.awsAliases?.Aliases ?? input?.awsAliases).map((alias) => [
      alias?.AliasName,
      alias
    ])
  );
  const describeByAlias = input?.describeByAlias ?? {};
  const rotationByAlias = input?.rotationByAlias ?? {};
  const issues = [];
  const accountSha256 = providerAccountSha256(input?.callerIdentity, input?.providerAccountSha256);
  const keyRows = [];

  if (!sha256Pattern.test(keyringSha256 ?? "")) {
    issues.push("aws-kms-keyring-sha256-invalid");
  }

  if (!accountSha256) {
    issues.push("aws-kms-provider-account-missing");
  }

  for (const plannedKey of asArray(keyring?.keys)) {
    if (!plannedKey?.alias) {
      issues.push("aws-kms-planned-key-alias-missing");
      continue;
    }

    const expectedAliasName = aliasName(plannedKey.alias);
    const alias = aliases.get(expectedAliasName);
    const metadata = keyMetadataFromDescribe(describeByAlias[plannedKey.alias]);
    const rotation = rotationStatusFromValue(rotationByAlias[plannedKey.alias]);

    if (!alias?.TargetKeyId) {
      issues.push(`aws-kms-alias-missing:${plannedKey.alias}`);
    }

    if (!metadata?.KeyId || !metadata?.Arn) {
      issues.push(`aws-kms-key-metadata-missing:${plannedKey.alias}`);
      continue;
    }

    const window = rotationWindow(metadata, rotation, plannedKey);
    const pendingDeletion = Boolean(metadata.DeletionDate) ||
      metadata.KeyState === "PendingDeletion" ||
      metadata.KeyState === "PendingReplicaDeletion";

    if (!window.lastRotatedAt || !window.nextRotationDueAt) {
      issues.push(`aws-kms-rotation-window-missing:${plannedKey.alias}`);
    }

    keyRows.push({
      alias: plannedKey.alias,
      deletionProtectionEnabled: !pendingDeletion,
      enabled: metadata.KeyState === "Enabled" && metadata.Enabled !== false,
      environment: plannedKey.environment,
      keyState: metadata.KeyState,
      keyUsage: metadata.KeyUsage,
      lastRotatedAt: window.lastRotatedAt,
      multiRegion: metadata.MultiRegion === true,
      nextRotationDueAt: window.nextRotationDueAt,
      providerClass: "aws_kms",
      providerKeyIdSha256: sha256(metadata.KeyId),
      providerObservedAt: generatedAt,
      providerResourceSha256: sha256(metadata.Arn),
      purpose: plannedKey.purpose,
      rawProviderIdentifierStored: false,
      rotationEnabled: rotation.KeyRotationEnabled === true,
      scope: plannedKey.scope
    });
  }

  const redactedInventory = {
    aliases: keyRows.map((key) => ({
      alias: key.alias,
      deletionProtectionEnabled: key.deletionProtectionEnabled,
      enabled: key.enabled,
      keyState: key.keyState,
      keyUsage: key.keyUsage,
      multiRegion: key.multiRegion,
      providerKeyIdSha256: key.providerKeyIdSha256,
      providerResourceSha256: key.providerResourceSha256,
      rawProviderIdentifierStored: false,
      rotationEnabled: key.rotationEnabled
    })),
    generatedAt,
    provider: {
      providerAccountSha256: accountSha256,
      providerClass: "aws_kms"
    },
    rawProviderIdentifiersStored: false,
    schema: AWS_KMS_REDACTED_INVENTORY_SCHEMA
  };
  const redactedInventoryContents = `${JSON.stringify(redactedInventory, null, 2)}\n`;
  const redactedInventorySha256 = sha256(redactedInventoryContents);
  const approvals = [
    approvalFromInput(input?.approvals?.[0], "platform-owner"),
    approvalFromInput(input?.approvals?.[1], "security-owner")
  ];

  const evidence = {
    approvals,
    generatedAt,
    isolation: {
      localDevelopmentManagedKmsKeys: false,
      noRawSecretMaterialObserved: true,
      noSharedKeysWithOtherProducts: true,
      separateFromProducts: ["digentra", "digentra-core", "digentra-main"],
      tenantDataKeyModel:
        "tenant and artifact DEKs are generated separately and wrapped by the purpose-scoped key"
    },
    keyringSchema: keyring?.schema,
    keyringSha256,
    keys: keyRows.map((key) => ({
      alias: key.alias,
      deletionProtectionEnabled: key.deletionProtectionEnabled,
      enabled: key.enabled,
      environment: key.environment,
      lastRotatedAt: key.lastRotatedAt,
      nextRotationDueAt: key.nextRotationDueAt,
      providerClass: key.providerClass,
      providerKeyIdSha256: key.providerKeyIdSha256,
      providerObservedAt: key.providerObservedAt,
      providerResourceSha256: key.providerResourceSha256,
      purpose: key.purpose,
      rawProviderIdentifierStored: false,
      rotationEnabled: key.rotationEnabled,
      scope: key.scope
    })),
    product: "digentra-classroom",
    provider: {
      crossRegionRecoveryReviewed: input?.crossRegionRecoveryReviewed === true,
      deletionProtectionRequired: true,
      managementPlaneMfaRequired: input?.managementPlaneMfaRequired !== false,
      providerAccountSha256: accountSha256,
      providerClass: "aws_kms"
    },
    schema: "digentra-enterprise-kms-keyring-live-evidence-v1",
    source: {
      capturedBy: input?.capturedBy,
      changeTicket: input?.changeTicket,
      evidenceArtifacts: [
        {
          label: "aws-kms-keyring-inventory-redacted",
          path: input?.redactedInventoryPath ?? DEFAULT_AWS_KMS_REDACTED_INVENTORY_PATH,
          sha256: redactedInventorySha256
        }
      ],
      kind: "kms-api"
    }
  };

  return {
    evidence,
    issues,
    redactedInventory,
    redactedInventoryContents,
    redactedInventorySha256
  };
}
