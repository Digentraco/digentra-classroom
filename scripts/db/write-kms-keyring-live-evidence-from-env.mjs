import fs from "node:fs/promises";
import path from "node:path";
import {
  DEFAULT_KMS_KEYRING_LIVE_EVIDENCE_PATH,
  resolveKmsKeyringLiveEvidencePath
} from "../lib/kmsKeyringLiveEvidence.mjs";
import { buildReleaseProvenance } from "../lib/releaseProvenance.mjs";

const rootDir = process.cwd();

function redactedError(error) {
  return String(error ?? "")
    .replace(/arn:aws:kms:[^\s"']+/giu, "arn:aws:kms:[redacted]")
    .replace(/projects\/[^/\s"']+\/locations\/[^/\s"']+\/keyRings\/[^/\s"']+\/cryptoKeys\/[^\s"']+/giu, "projects/[redacted]/cryptoKeys/[redacted]")
    .replace(/\bbearer\s+[a-z0-9._~+/=-]+/giu, "Bearer [REDACTED]")
    .replace(/\bdop_v1_[a-z0-9_-]+/giu, "dop_v1_[redacted]")
    .replace(/\bsk-[a-z0-9_-]+/giu, "sk-[redacted]");
}

async function main() {
  const evidenceJson = process.env.ENTERPRISE_KMS_KEYRING_LIVE_EVIDENCE_JSON;

  if (!evidenceJson?.trim()) {
    throw new Error("ENTERPRISE_KMS_KEYRING_LIVE_EVIDENCE_JSON is required.");
  }

  const resolved = resolveKmsKeyringLiveEvidencePath(
    process.env.ENTERPRISE_KMS_KEYRING_LIVE_EVIDENCE_PATH ||
      DEFAULT_KMS_KEYRING_LIVE_EVIDENCE_PATH,
    { rootDir }
  );

  if (resolved.error) {
    throw new Error(resolved.error);
  }

  const parsed = JSON.parse(evidenceJson);
  const evidence = {
    ...parsed,
    releaseProvenance: buildReleaseProvenance({
      rootDir,
      tool: "scripts/db/write-kms-keyring-live-evidence-from-env.mjs"
    })
  };

  await fs.mkdir(path.dirname(resolved.path), { recursive: true });
  await fs.writeFile(resolved.path, `${JSON.stringify(evidence, null, 2)}\n`, {
    encoding: "utf8",
    flag: "w"
  });

  console.log(JSON.stringify({
    ok: true,
    path: resolved.relativePath
  }));
}

main().catch((error) => {
  console.error(JSON.stringify({
    ok: false,
    error: redactedError(error instanceof Error ? error.message : String(error))
  }));
  process.exitCode = 1;
});
