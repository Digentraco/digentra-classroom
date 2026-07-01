import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  buildKmsKeyringLiveEvidenceTemplate,
  DEFAULT_KMS_KEYRING_LIVE_EVIDENCE_TEMPLATE_PATH,
  resolveKmsKeyringLiveEvidencePath
} from "../lib/kmsKeyringLiveEvidence.mjs";
import {
  ENTERPRISE_KMS_KEYRING_PATH,
  validateEnterpriseKmsKeyring
} from "../verify/enterprise-kms-keyring-contract.mjs";

const rootDir = process.cwd();

function redactError(value) {
  return String(value ?? "")
    .replace(/arn:aws:kms:[^\s"']+/giu, "arn:aws:kms:[redacted]")
    .replace(/projects\/[^/\s"']+\/locations\/[^/\s"']+\/keyRings\/[^/\s"']+\/cryptoKeys\/[^\s"']+/giu, "projects/[redacted]/cryptoKeys/[redacted]")
    .replace(/\bbearer\s+[a-z0-9._~+/=-]+/giu, "Bearer [REDACTED]")
    .replace(/\bdop_v1_[a-z0-9_-]+/giu, "dop_v1_[redacted]")
    .replace(/\bsk-[a-z0-9_-]+/giu, "sk-[redacted]");
}

async function readKeyringWithDigest() {
  const keyringPath = path.join(rootDir, ENTERPRISE_KMS_KEYRING_PATH);
  const contents = await fs.readFile(keyringPath, "utf8");

  return {
    data: JSON.parse(contents),
    sha256: `sha256:${createHash("sha256").update(contents).digest("hex")}`
  };
}

async function main() {
  const outputPath =
    process.env.ENTERPRISE_KMS_KEYRING_LIVE_EVIDENCE_TEMPLATE_PATH?.trim() ||
    DEFAULT_KMS_KEYRING_LIVE_EVIDENCE_TEMPLATE_PATH;
  const resolved = resolveKmsKeyringLiveEvidencePath(outputPath, { rootDir });

  if (resolved.error) {
    throw new Error(resolved.error);
  }

  const keyring = await readKeyringWithDigest();
  const validation = validateEnterpriseKmsKeyring(keyring.data);

  if (validation.status !== "valid") {
    throw new Error(`Cannot write KMS live evidence template from invalid keyring: ${validation.issues.join(",")}`);
  }

  const template = buildKmsKeyringLiveEvidenceTemplate(keyring.data, {
    keyringSha256: keyring.sha256
  });

  await fs.mkdir(path.dirname(resolved.path), { recursive: true });
  await fs.writeFile(resolved.path, `${JSON.stringify(template, null, 2)}\n`, "utf8");

  console.log(
    JSON.stringify(
      {
        keyCount: template.keys.length,
        keyringSha256: keyring.sha256,
        ok: true,
        path: resolved.relativePath,
        templateOnly: true
      },
      null,
      2
    )
  );
}

main().catch((error) => {
  console.error(
    JSON.stringify(
      {
        error: redactError(error instanceof Error ? error.message : String(error)),
        ok: false
      },
      null,
      2
    )
  );
  process.exitCode = 1;
});
