import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  buildCloudflareApprovalEvidenceTemplate,
  DEFAULT_CLOUDFLARE_APPROVAL_EVIDENCE_TEMPLATE_PATH
} from "../verify/cloudflare-approval-evidence-contract.mjs";

const rootDir = process.cwd();

function outputPath() {
  const configured =
    process.env.CLOUDFLARE_APPROVAL_EVIDENCE_TEMPLATE_PATH?.trim() ||
    DEFAULT_CLOUDFLARE_APPROVAL_EVIDENCE_TEMPLATE_PATH;
  const normalized = configured.replaceAll("\\", "/");

  if (
    path.isAbsolute(normalized) ||
    !normalized.startsWith("work/") ||
    normalized.includes("..") ||
    !normalized.endsWith(".json")
  ) {
    throw new Error("CLOUDFLARE_APPROVAL_EVIDENCE_TEMPLATE_PATH must be a relative work/*.json path.");
  }

  return path.resolve(rootDir, normalized);
}

function redactError(value) {
  return String(value ?? "")
    .replace(/\bCFPAT-[A-Za-z0-9_-]{8,}/gu, "CFPAT-[redacted]")
    .replace(/\b(?:ghp_[A-Za-z0-9]+|github_pat_[A-Za-z0-9_]+)\b/gu, "github_token_[redacted]")
    .replace(/-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----[\s\S]+?-----END (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/gu, "-----BEGIN PRIVATE KEY-----[redacted]-----END PRIVATE KEY-----");
}

async function main() {
  const destination = outputPath();
  const template = buildCloudflareApprovalEvidenceTemplate();

  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.writeFile(destination, `${JSON.stringify(template, null, 2)}\n`, "utf8");

  console.log(JSON.stringify({
    ok: true,
    path: path.relative(rootDir, destination).replaceAll(path.sep, "/"),
    schema: template.schema,
    sourceReportCount: template.sourceReports.length,
    templateOnly: true
  }, null, 2));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(JSON.stringify({
      error: redactError(error instanceof Error ? error.message : String(error)),
      ok: false
    }, null, 2));
    process.exitCode = 1;
  });
}
