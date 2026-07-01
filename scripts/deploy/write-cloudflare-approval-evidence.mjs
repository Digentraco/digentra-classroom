import { Buffer } from "node:buffer";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const defaultOutputPath = "work/cloudflare-production-approval-evidence.json";
const approvalEvidenceSchema = "digentra-cloudflare-production-approval-v1";
const maxApprovalEvidenceBytes = 256 * 1024;
const secretValuePatterns = [
  /\bsk-(?:proj-)?[A-Za-z0-9_-]{24,}\b/u,
  /\b(?:ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{22,}_[A-Za-z0-9_]{40,})\b/u,
  /\bAKIA[0-9A-Z]{16}\b/u,
  /\bASIA[0-9A-Z]{16}\b/u,
  /\bCFPAT-[A-Za-z0-9_-]{20,}\b/u,
  /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/u,
  /\bpostgres(?:ql)?:\/\/[^:\s/@]+:[^@\s"')]+@[^\s"')]+/iu,
  /\bbearer\s+[A-Za-z0-9._~+/=-]{20,}/iu
];
const forbiddenKeyPattern =
  /(?:api[_-]?key|authorization|bearer|client[_-]?secret|credential|database[_-]?url|password|private[_-]?key|secret|session[_-]?token|token|webhook[_-]?secret)/iu;

function outputPath() {
  const configured = process.env.CLOUDFLARE_APPROVAL_EVIDENCE_PATH?.trim() || defaultOutputPath;
  const normalized = configured.replaceAll("\\", "/");

  if (
    path.isAbsolute(normalized) ||
    !normalized.startsWith("work/") ||
    normalized.includes("..") ||
    !normalized.endsWith(".json")
  ) {
    throw new Error("CLOUDFLARE_APPROVAL_EVIDENCE_PATH must be a relative work/*.json path.");
  }

  return path.resolve(rootDir, normalized);
}

function isRecord(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function collectSecretFindings(value, keyPath = "$", findings = []) {
  if (typeof value === "string") {
    if (secretValuePatterns.some((pattern) => pattern.test(value))) {
      findings.push({
        path: keyPath,
        type: "secret-like-value"
      });
    }

    return findings;
  }

  if (Array.isArray(value)) {
    value.forEach((entry, index) => {
      collectSecretFindings(entry, `${keyPath}.${index}`, findings);
    });

    return findings;
  }

  if (isRecord(value)) {
    for (const [key, entry] of Object.entries(value)) {
      const childPath = `${keyPath}.${key}`;

      if (forbiddenKeyPattern.test(key)) {
        findings.push({
          path: childPath,
          type: "secret-like-key"
        });
      }

      collectSecretFindings(entry, childPath, findings);
    }
  }

  return findings;
}

export function validateCloudflareApprovalEvidenceForWrite(evidence, rawEvidence = "") {
  const byteLength = Buffer.byteLength(String(rawEvidence), "utf8");
  const violations = [];
  const secretFindings = collectSecretFindings(evidence);

  if (byteLength > maxApprovalEvidenceBytes) {
    violations.push("cloudflare_approval_writer_payload_too_large");
  }

  if (!isRecord(evidence)) {
    violations.push("cloudflare_approval_writer_evidence_must_be_object");
  }

  if (evidence?.schema !== approvalEvidenceSchema) {
    violations.push("cloudflare_approval_writer_schema_invalid");
  }

  if (evidence?.approvalModel !== "external_signed_approval") {
    violations.push("cloudflare_approval_writer_model_invalid");
  }

  if (evidence?.templateOnly === true) {
    violations.push("cloudflare_approval_writer_template_not_allowed");
  }

  if (secretFindings.length) {
    violations.push("cloudflare_approval_writer_secret_material_detected");
  }

  return {
    byteLength,
    schema: evidence?.schema,
    secretFindings,
    templateOnly: evidence?.templateOnly === true,
    valid: violations.length === 0,
    violations
  };
}

function redactError(value) {
  return String(value ?? "")
    .replace(/\bCFPAT-[A-Za-z0-9_-]{8,}/gu, "CFPAT-[redacted]")
    .replace(/\b(?:ghp_[A-Za-z0-9]+|github_pat_[A-Za-z0-9_]+)\b/gu, "github_token_[redacted]")
    .replace(/\bsk-(?:proj-)?[A-Za-z0-9_-]{8,}\b/gu, "sk-[redacted]")
    .replace(/\bAKIA[0-9A-Z]{8,}\b/gu, "AKIA[redacted]")
    .replace(/\bASIA[0-9A-Z]{8,}\b/gu, "ASIA[redacted]")
    .replace(/-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----[\s\S]+?-----END (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/gu, "-----BEGIN PRIVATE KEY-----[redacted]-----END PRIVATE KEY-----")
    .replace(/\bpostgres(?:ql)?:\/\/[^:\s/@]+:[^@\s"')]+@[^\s"')]+/giu, "postgres://[redacted]")
    .replace(/\bbearer\s+[A-Za-z0-9._~+/=-]{8,}/giu, "Bearer [REDACTED]");
}

async function main() {
  const rawEvidence = process.env.CLOUDFLARE_APPROVAL_EVIDENCE_JSON?.trim();
  if (!rawEvidence) {
    throw new Error("CLOUDFLARE_APPROVAL_EVIDENCE_JSON is required.");
  }

  const evidence = JSON.parse(rawEvidence);
  const validation = validateCloudflareApprovalEvidenceForWrite(evidence, rawEvidence);

  if (!validation.valid) {
    throw new Error(
      `Cloudflare approval evidence is unsafe to write: ${validation.violations.join(",")}`
    );
  }

  const destination = outputPath();

  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.writeFile(destination, `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
  console.log(JSON.stringify({
    byteLength: validation.byteLength,
    ok: true,
    path: path.relative(rootDir, destination).replaceAll(path.sep, "/"),
    schema: evidence?.schema,
    secretFindingCount: validation.secretFindings.length
  }));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(redactError(error instanceof Error ? error.message : String(error)));
    process.exitCode = 1;
  });
}
