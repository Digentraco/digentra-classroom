import fs from "node:fs/promises";
import path from "node:path";
import {
  buildEnterpriseLiveResponseRedactionEvidenceTemplate,
  defaultEnterpriseLiveResponseRedactionEvidenceTemplatePath,
  enterpriseLiveResponseRedactionEvidenceSchema
} from "../verify/enterprise-live-response-redaction-contract.mjs";

const rootDir = process.cwd();

function resolveTemplatePath() {
  const configured =
    process.env.ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE_TEMPLATE_PATH?.trim() ||
    defaultEnterpriseLiveResponseRedactionEvidenceTemplatePath;
  const normalized = configured.replaceAll("\\", "/");

  if (
    path.isAbsolute(normalized) ||
    normalized.includes("..") ||
    !normalized.startsWith("work/") ||
    !normalized.endsWith(".json") ||
    /^[a-z][a-z0-9+.-]*:\/\//iu.test(normalized)
  ) {
    throw new Error(
      "ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE_TEMPLATE_PATH must be a relative work/*.json artifact."
    );
  }

  return {
    absolutePath: path.resolve(rootDir, normalized),
    relativePath: normalized
  };
}

function redactError(error) {
  return String(error ?? "")
    .replace(/\beyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/gu, "jwt.[redacted]")
    .replace(/-----BEGIN [A-Z ]+PRIVATE KEY-----[\s\S]*?-----END [A-Z ]+PRIVATE KEY-----/gu, "[redacted-private-key]")
    .replace(/postgres(?:ql)?:\/\/[^\s"']+/giu, "postgres://[redacted]")
    .replace(/\b(?:DATABASE|DB|CLERK|OPENAI|GEMINI|FAL)_[A-Z0-9_]*=[^\s"']+/gu, "ENV_[redacted]")
    .replace(/\bbearer\s+[a-z0-9._~+/=-]{12,}/giu, "Bearer [REDACTED]");
}

async function main() {
  const resolved = resolveTemplatePath();
  const template = buildEnterpriseLiveResponseRedactionEvidenceTemplate();

  await fs.mkdir(path.dirname(resolved.absolutePath), { recursive: true });
  await fs.writeFile(resolved.absolutePath, `${JSON.stringify(template, null, 2)}\n`, "utf8");

  console.log(
    JSON.stringify({
      ok: true,
      path: resolved.relativePath,
      schema: enterpriseLiveResponseRedactionEvidenceSchema,
      templateOnly: true
    })
  );
}

main().catch((error) => {
  console.error(
    JSON.stringify({
      ok: false,
      error: redactError(error instanceof Error ? error.message : String(error))
    })
  );
  process.exitCode = 1;
});
