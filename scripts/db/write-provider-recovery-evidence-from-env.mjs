import fs from "node:fs/promises";
import path from "node:path";
import {
  DEFAULT_DATABASE_PROVIDER_RECOVERY_EVIDENCE_PATH,
  resolveDatabaseProviderRecoveryEvidencePath
} from "../lib/databaseProviderRecoveryEvidence.mjs";
import { buildReleaseProvenance } from "../lib/releaseProvenance.mjs";

const rootDir = process.cwd();

function redactedError(error) {
  return String(error ?? "")
    .replace(/postgres(?:ql)?:\/\/[^\s"']+/giu, "postgres://[redacted]")
    .replace(/\bdop_v1_[a-z0-9_-]+/giu, "dop_v1_[redacted]")
    .replace(/\bbearer\s+[a-z0-9._~+/=-]+/giu, "Bearer [REDACTED]");
}

async function main() {
  const evidenceJson = process.env.ENTERPRISE_DATABASE_PROVIDER_RECOVERY_EVIDENCE_JSON;

  if (!evidenceJson?.trim()) {
    throw new Error("ENTERPRISE_DATABASE_PROVIDER_RECOVERY_EVIDENCE_JSON is required.");
  }

  const resolved = resolveDatabaseProviderRecoveryEvidencePath(
    process.env.ENTERPRISE_DATABASE_PROVIDER_RECOVERY_EVIDENCE_PATH ||
      DEFAULT_DATABASE_PROVIDER_RECOVERY_EVIDENCE_PATH,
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
      tool: "scripts/db/write-provider-recovery-evidence-from-env.mjs"
    })
  };
  const contents = `${JSON.stringify(evidence, null, 2)}\n`;

  await fs.mkdir(path.dirname(resolved.path), { recursive: true });
  await fs.writeFile(resolved.path, contents, { encoding: "utf8", flag: "w" });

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
