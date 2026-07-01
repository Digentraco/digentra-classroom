import fs from "node:fs/promises";
import path from "node:path";
import {
  buildEnterpriseSessionAuthorityLiveEvidenceTemplate,
  defaultSessionAuthorityEvidenceTemplatePath,
  sessionAuthorityEvidenceSchema
} from "../verify/enterprise-session-authority-live-evidence-contract.mjs";

const rootDir = process.cwd();

function resolveTemplatePath() {
  const configured =
    process.env.ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_TEMPLATE_PATH?.trim() ||
    defaultSessionAuthorityEvidenceTemplatePath;
  const normalized = configured.replaceAll("\\", "/");

  if (
    path.isAbsolute(normalized) ||
    normalized.includes("..") ||
    !normalized.startsWith("work/") ||
    !normalized.endsWith(".json") ||
    /^[a-z][a-z0-9+.-]*:\/\//iu.test(normalized)
  ) {
    throw new Error(
      "ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_TEMPLATE_PATH must be a relative work/*.json artifact."
    );
  }

  return {
    absolutePath: path.resolve(rootDir, normalized),
    relativePath: normalized
  };
}

function redactError(error) {
  return String(error ?? "")
    .replace(/postgres(?:ql)?:\/\/[^\s"']+/giu, "postgres://[redacted]")
    .replace(/\bbearer\s+[a-z0-9._~+/=-]+/giu, "Bearer [REDACTED]")
    .replace(/\beyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/gu, "jwt.[redacted]")
    .replace(/\bsession_[A-Za-z0-9_-]+/gu, "session_[redacted]");
}

async function main() {
  const resolved = resolveTemplatePath();
  const template = buildEnterpriseSessionAuthorityLiveEvidenceTemplate();

  await fs.mkdir(path.dirname(resolved.absolutePath), { recursive: true });
  await fs.writeFile(resolved.absolutePath, `${JSON.stringify(template, null, 2)}\n`, "utf8");

  console.log(JSON.stringify({
    ok: true,
    path: resolved.relativePath,
    schema: sessionAuthorityEvidenceSchema,
    templateOnly: true
  }));
}

main().catch((error) => {
  console.error(JSON.stringify({
    ok: false,
    error: redactError(error instanceof Error ? error.message : String(error))
  }));
  process.exitCode = 1;
});
