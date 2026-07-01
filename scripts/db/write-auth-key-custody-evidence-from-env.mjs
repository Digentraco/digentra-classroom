import fs from "node:fs/promises";
import path from "node:path";
import {
  DEFAULT_AUTH_KEY_CUSTODY_EVIDENCE_PATH,
  resolveAuthKeyCustodyEvidencePath
} from "../lib/authKeyCustodyEvidence.mjs";
import { buildReleaseProvenance } from "../lib/releaseProvenance.mjs";

const rootDir = process.cwd();

function redactedError(error) {
  return String(error ?? "")
    .replace(/postgres(?:ql)?:\/\/[^\s"']+/giu, "postgres://[redacted]")
    .replace(/\bsk_(?:live|test)_[a-z0-9_-]+/giu, "sk_[redacted]")
    .replace(/\bwhsec_[a-z0-9_-]+/giu, "whsec_[redacted]")
    .replace(/\bsk-[a-z0-9_-]+/giu, "sk-[redacted]")
    .replace(/\bbearer\s+[a-z0-9._~+/=-]+/giu, "Bearer [REDACTED]")
    .replace(/\beyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/gu, "jwt.[redacted]");
}

async function main() {
  const evidenceJson = process.env.ENTERPRISE_AUTH_KEY_CUSTODY_EVIDENCE_JSON;

  if (!evidenceJson?.trim()) {
    throw new Error("ENTERPRISE_AUTH_KEY_CUSTODY_EVIDENCE_JSON is required.");
  }

  const resolved = resolveAuthKeyCustodyEvidencePath(
    process.env.ENTERPRISE_AUTH_KEY_CUSTODY_EVIDENCE_PATH ||
      DEFAULT_AUTH_KEY_CUSTODY_EVIDENCE_PATH,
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
      tool: "scripts/db/write-auth-key-custody-evidence-from-env.mjs"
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
