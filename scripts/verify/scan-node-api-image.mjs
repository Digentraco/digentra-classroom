import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const evidenceDir = path.join(rootDir, "work", "deployment-artifacts");
const outputPath = path.join(evidenceDir, "api_server.vulnerability-scan.json");
const rawOutputPath = path.join(evidenceDir, "api_server.vulnerability-scan.raw.json");
const defaultImageRef = "digentra-classroom-api:local";
const severity = "HIGH,CRITICAL";

function envFlagEnabled(value) {
  return ["1", "true", "yes", "enabled", "require", "required"].includes(
    value?.trim().toLowerCase() ?? ""
  );
}

function commandExists(command) {
  const result = spawnSync("which", [command], {
    cwd: rootDir,
    encoding: "utf8"
  });

  return result.status === 0 && result.stdout.trim().length > 0;
}

function sha256(value) {
  return `sha256:${createHash("sha256").update(value).digest("hex")}`;
}

function runScanner(command, args) {
  const result = spawnSync(command, args, {
    cwd: rootDir,
    encoding: "utf8",
    env: process.env,
    maxBuffer: 1024 * 1024 * 30
  });

  return {
    command: [command, ...args].join(" "),
    exitCode: result.status,
    signal: result.signal,
    stderr: result.stderr,
    stdout: result.stdout
  };
}

function normalizeTrivyPayload(payload) {
  const results = Array.isArray(payload?.Results) ? payload.Results : [];
  const vulnerabilities = results.flatMap((result) =>
    Array.isArray(result?.Vulnerabilities) ? result.Vulnerabilities : []
  );

  return {
    critical: vulnerabilities.filter((finding) => finding?.Severity === "CRITICAL").length,
    high: vulnerabilities.filter((finding) => finding?.Severity === "HIGH").length,
    scanner: "trivy",
    total: vulnerabilities.length
  };
}

function normalizeGrypePayload(payload) {
  const matches = Array.isArray(payload?.matches) ? payload.matches : [];

  return {
    critical: matches.filter((match) => match?.vulnerability?.severity === "Critical").length,
    high: matches.filter((match) => match?.vulnerability?.severity === "High").length,
    scanner: "grype",
    total: matches.length
  };
}

async function readJsonIfPresent(filePath) {
  try {
    return JSON.parse(await fs.readFile(filePath, "utf8"));
  } catch {
    return undefined;
  }
}

async function main() {
  await fs.mkdir(evidenceDir, { recursive: true });

  const imageRef = process.env.API_IMAGE_REF?.trim() || defaultImageRef;
  const required = envFlagEnabled(process.env.REQUIRE_API_IMAGE_VULNERABILITY_SCAN);
  const generatedAt = new Date().toISOString();
  let scannerResult;
  let scannerPayload;
  let normalized;

  if (commandExists("trivy")) {
    scannerResult = runScanner("trivy", [
      "image",
      "--format",
      "json",
      "--output",
      rawOutputPath,
      "--severity",
      severity,
      "--ignore-unfixed",
      "--exit-code",
      "1",
      imageRef
    ]);
    scannerPayload = await readJsonIfPresent(rawOutputPath);
    normalized = scannerPayload ? normalizeTrivyPayload(scannerPayload) : undefined;
  } else if (commandExists("grype")) {
    scannerResult = runScanner("grype", [
      imageRef,
      "-o",
      "json",
      "--fail-on",
      "high"
    ]);
    if (scannerResult.stdout.trim()) {
      await fs.writeFile(rawOutputPath, scannerResult.stdout, "utf8");
    }
    scannerPayload = await readJsonIfPresent(rawOutputPath);
    normalized = scannerPayload ? normalizeGrypePayload(scannerPayload) : undefined;
  } else {
    scannerResult = {
      command: "trivy|grype",
      exitCode: required ? 127 : 0,
      signal: null,
      stderr: "No supported image vulnerability scanner CLI found on PATH.",
      stdout: ""
    };
    scannerPayload = {
      generatedAt,
      imageRef,
      required,
      schema: "digentra-node-api-vulnerability-scan-v1",
      status: required ? "failed" : "skipped",
      summary: {
        critical: undefined,
        high: undefined,
        scanner: "none",
        total: undefined
      }
    };
    await fs.writeFile(rawOutputPath, `${JSON.stringify(scannerPayload, null, 2)}\n`, "utf8");
    normalized = scannerPayload.summary;
  }

  const rawPayload = await fs.readFile(rawOutputPath, "utf8");
  const report = {
    generatedAt,
    imageRef,
    ok: scannerResult.exitCode === 0 && !scannerResult.signal,
    outputPath: path.relative(rootDir, outputPath),
    rawOutputPath: path.relative(rootDir, rawOutputPath),
    outputSha256: sha256(rawPayload),
    required,
    scanner: normalized?.scanner ?? "unknown",
    schema: "digentra-node-api-vulnerability-scan-v1",
    summary: normalized ?? {
      critical: undefined,
      high: undefined,
      scanner: "unknown",
      total: undefined
    },
    tool: {
      command: scannerResult.command,
      exitCode: scannerResult.exitCode,
      signal: scannerResult.signal
    }
  };

  await fs.writeFile(outputPath, `${JSON.stringify({
    ...report,
    rawScannerPayloadSha256: sha256(rawPayload)
  }, null, 2)}\n`, "utf8");

  console.log(JSON.stringify(report, null, 2));

  if (!report.ok) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
