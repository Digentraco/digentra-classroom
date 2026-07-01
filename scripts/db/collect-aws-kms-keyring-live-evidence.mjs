import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import {
  buildAwsKmsKeyringLiveEvidence,
  DEFAULT_AWS_KMS_REDACTED_INVENTORY_PATH
} from "../lib/awsKmsKeyringLiveEvidence.mjs";
import {
  buildKmsKeyringLiveEvidenceGate,
  DEFAULT_KMS_KEYRING_LIVE_EVIDENCE_PATH,
  resolveKmsKeyringLiveEvidencePath
} from "../lib/kmsKeyringLiveEvidence.mjs";
import {
  ENTERPRISE_KMS_KEYRING_PATH,
  validateEnterpriseKmsKeyring
} from "../verify/enterprise-kms-keyring-contract.mjs";

const execFileAsync = promisify(execFile);
const rootDir = process.cwd();
const sha256Pattern = /^sha256:[a-f0-9]{64}$/u;

function sha256(value) {
  return `sha256:${createHash("sha256").update(value).digest("hex")}`;
}

function splitList(value) {
  return String(value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function redactError(value) {
  return String(value ?? "")
    .replace(/arn:aws:kms:[^\s"']+/giu, "arn:aws:kms:[redacted]")
    .replace(/\bAKIA[0-9A-Z]{16}\b/gu, "AKIA[redacted]")
    .replace(/\bASIA[0-9A-Z]{16}\b/gu, "ASIA[redacted]")
    .replace(/\baws_secret_access_key\s*=\s*[^\s"']+/giu, "aws_secret_access_key=[redacted]")
    .replace(/\bbearer\s+[a-z0-9._~+/=-]{12,}/giu, "Bearer [REDACTED]");
}

function requireSha256Env(name) {
  const value = process.env[name]?.trim() ?? "";

  if (!sha256Pattern.test(value)) {
    throw new Error(`${name} must be a sha256:<64 hex> reviewer identity digest.`);
  }

  return value;
}

function requireStringEnv(name) {
  const value = process.env[name]?.trim() ?? "";

  if (!value || /[\r\n]/u.test(value) || value.length > 160) {
    throw new Error(`${name} must be a bounded non-empty value.`);
  }

  return value;
}

function resolveRedactedInventoryPath() {
  const configured =
    process.env.ENTERPRISE_AWS_KMS_REDACTED_INVENTORY_PATH?.trim() ||
    DEFAULT_AWS_KMS_REDACTED_INVENTORY_PATH;
  const normalized = configured.replaceAll("\\", "/");

  if (
    path.isAbsolute(normalized) ||
    normalized.includes("..") ||
    !normalized.startsWith("work/") ||
    !normalized.endsWith(".json")
  ) {
    throw new Error("ENTERPRISE_AWS_KMS_REDACTED_INVENTORY_PATH must be a relative work/*.json artifact.");
  }

  return {
    absolutePath: path.resolve(rootDir, normalized),
    relativePath: normalized
  };
}

async function awsJson(args) {
  const { stdout } = await execFileAsync("aws", [...args, "--output", "json"], {
    cwd: rootDir,
    env: process.env,
    maxBuffer: 10 * 1024 * 1024,
    timeout: 60_000
  });

  return JSON.parse(stdout);
}

async function readKeyringWithDigest() {
  const keyringPath = path.join(rootDir, ENTERPRISE_KMS_KEYRING_PATH);
  const contents = await fs.readFile(keyringPath, "utf8");

  return {
    data: JSON.parse(contents),
    sha256: sha256(contents)
  };
}

async function collectAwsInputs(keyring, region) {
  const commonArgs = region ? ["--region", region] : [];
  const awsAliases = await awsJson(["kms", "list-aliases", ...commonArgs]);
  const describeByAlias = {};
  const rotationByAlias = {};

  for (const plannedKey of keyring.keys) {
    const awsAlias = `alias/${plannedKey.alias}`;

    describeByAlias[plannedKey.alias] = await awsJson([
      "kms",
      "describe-key",
      "--key-id",
      awsAlias,
      ...commonArgs
    ]);
    rotationByAlias[plannedKey.alias] = await awsJson([
      "kms",
      "get-key-rotation-status",
      "--key-id",
      awsAlias,
      ...commonArgs
    ]);
  }

  return {
    awsAliases,
    callerIdentity: await awsJson(["sts", "get-caller-identity"]),
    describeByAlias,
    rotationByAlias
  };
}

async function main() {
  const keyring = await readKeyringWithDigest();
  const validation = validateEnterpriseKmsKeyring(keyring.data);

  if (validation.status !== "valid") {
    throw new Error(`Cannot collect AWS KMS evidence for invalid keyring: ${validation.issues.join(",")}`);
  }

  const outputPath =
    process.env.ENTERPRISE_KMS_KEYRING_LIVE_EVIDENCE_PATH?.trim() ||
    DEFAULT_KMS_KEYRING_LIVE_EVIDENCE_PATH;
  const resolvedEvidence = resolveKmsKeyringLiveEvidencePath(outputPath, { rootDir });

  if (resolvedEvidence.error) {
    throw new Error(resolvedEvidence.error);
  }

  const resolvedInventory = resolveRedactedInventoryPath();
  const region = process.env.AWS_REGION?.trim() || process.env.AWS_DEFAULT_REGION?.trim() || "";
  const generatedAt = new Date().toISOString();
  const awsInputs = await collectAwsInputs(keyring.data, region);
  const collected = buildAwsKmsKeyringLiveEvidence({
    ...awsInputs,
    approvals: [
      {
        approvedAt: requireStringEnv("ENTERPRISE_KMS_PLATFORM_APPROVED_AT"),
        approverSha256: requireSha256Env("ENTERPRISE_KMS_PLATFORM_APPROVER_SHA256"),
        mfaReviewed: true,
        role: "platform-owner"
      },
      {
        approvedAt: requireStringEnv("ENTERPRISE_KMS_SECURITY_APPROVED_AT"),
        approverSha256: requireSha256Env("ENTERPRISE_KMS_SECURITY_APPROVER_SHA256"),
        mfaReviewed: true,
        role: "security-owner"
      }
    ],
    capturedBy: requireStringEnv("ENTERPRISE_KMS_CAPTURED_BY"),
    changeTicket: requireStringEnv("ENTERPRISE_KMS_CHANGE_TICKET"),
    crossRegionRecoveryReviewed:
      process.env.ENTERPRISE_KMS_CROSS_REGION_RECOVERY_REVIEWED === "true",
    generatedAt,
    keyring: keyring.data,
    keyringSha256: keyring.sha256,
    managementPlaneMfaRequired: true,
    redactedInventoryPath: resolvedInventory.relativePath
  });

  if (collected.issues.length) {
    throw new Error(`AWS KMS evidence collection failed: ${collected.issues.join(",")}`);
  }

  const gate = buildKmsKeyringLiveEvidenceGate(collected.evidence, keyring.data, {
    expectedKeyringSha256: keyring.sha256,
    now: generatedAt
  });

  if (gate.status !== "valid") {
    throw new Error(`AWS KMS evidence failed release gate: ${gate.issues.join(",")}`);
  }

  await fs.mkdir(path.dirname(resolvedInventory.absolutePath), { recursive: true });
  await fs.writeFile(resolvedInventory.absolutePath, collected.redactedInventoryContents, "utf8");
  await fs.mkdir(path.dirname(resolvedEvidence.path), { recursive: true });
  await fs.writeFile(resolvedEvidence.path, `${JSON.stringify(collected.evidence, null, 2)}\n`, "utf8");

  console.log(JSON.stringify({
    keyCount: collected.evidence.keys.length,
    ok: true,
    outputPath: resolvedEvidence.relativePath,
    redactedInventoryPath: resolvedInventory.relativePath,
    region: region || "(aws-default)",
    schema: collected.evidence.schema,
    sha256: {
      evidence: sha256(`${JSON.stringify(collected.evidence, null, 2)}\n`),
      redactedInventory: collected.redactedInventorySha256
    },
    sourceKinds: splitList("aws-kms,aws-sts,kms-api")
  }));
}

main().catch((error) => {
  console.error(JSON.stringify({
    error: redactError(error instanceof Error ? error.message : String(error)),
    ok: false
  }));
  process.exitCode = 1;
});
