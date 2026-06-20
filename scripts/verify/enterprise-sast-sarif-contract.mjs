import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const sarifPath = path.join(rootDir, "work", "enterprise-sast-eslint.sarif");
const reportPath = path.join(rootDir, "work", "enterprise-sast-sarif-report.json");
const automationId = "digentra-enterprise-eslint-sast/";
const category = "digentra-enterprise-eslint-sast";
const eslintBin = path.join(
  rootDir,
  "node_modules",
  ".bin",
  process.platform === "win32" ? "eslint.cmd" : "eslint"
);

const secretValuePatterns = [
  /\bsk-(?:proj-)?[A-Za-z0-9_-]{24,}\b/u,
  /\b(?:ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{22,}_[A-Za-z0-9_]{40,})\b/u,
  /\bAKIA[0-9A-Z]{16}\b/u,
  /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/u,
  /\bpostgres(?:ql)?:\/\/[^:\s/@]+:[^@\s"')]+@[^\s"')]+/iu
];

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function collectStringSecretFindings(value, prefix = "$", findings = []) {
  if (Array.isArray(value)) {
    value.forEach((entry, index) => {
      collectStringSecretFindings(entry, `${prefix}[${index}]`, findings);
    });
    return findings;
  }

  if (!isRecord(value)) {
    if (typeof value === "string" && secretValuePatterns.some((pattern) => pattern.test(value))) {
      findings.push({
        path: prefix,
        reason: "secret-like-value"
      });
    }
    return findings;
  }

  for (const [key, entryValue] of Object.entries(value)) {
    collectStringSecretFindings(entryValue, `${prefix}.${key}`, findings);
  }

  return findings;
}

function collectArtifactUris(sarif) {
  const uris = [];

  function visit(value, prefix = "$") {
    if (Array.isArray(value)) {
      value.forEach((entry, index) => visit(entry, `${prefix}[${index}]`));
      return;
    }

    if (!isRecord(value)) {
      return;
    }

    if (isRecord(value.artifactLocation) && nonEmptyString(value.artifactLocation.uri)) {
      uris.push({
        path: `${prefix}.artifactLocation.uri`,
        uri: value.artifactLocation.uri
      });
    }

    for (const [key, entryValue] of Object.entries(value)) {
      visit(entryValue, `${prefix}.${key}`);
    }
  }

  visit(sarif);
  return uris;
}

function normalizeSourceArtifactUri(uri) {
  if (!nonEmptyString(uri)) {
    return uri;
  }

  if (uri.startsWith("file://")) {
    try {
      const filePath = decodeURIComponent(new URL(uri).pathname);
      const relative = path.relative(rootDir, filePath).replaceAll(path.sep, "/");

      if (relative && !relative.startsWith("..") && !path.isAbsolute(relative)) {
        return relative;
      }
    } catch {
      return uri;
    }
  }

  const normalized = uri.replaceAll("\\", "/");
  const relative = path.relative(rootDir, normalized).replaceAll(path.sep, "/");

  if (relative && !relative.startsWith("..") && !path.isAbsolute(relative)) {
    return relative;
  }

  return uri;
}

function normalizeArtifactUris(value) {
  if (Array.isArray(value)) {
    return value.map((entry) => normalizeArtifactUris(entry));
  }

  if (!isRecord(value)) {
    return value;
  }

  const next = {};

  for (const [key, entryValue] of Object.entries(value)) {
    if (key === "uri" && nonEmptyString(entryValue)) {
      next[key] = normalizeSourceArtifactUri(entryValue);
    } else {
      next[key] = normalizeArtifactUris(entryValue);
    }
  }

  return next;
}

function isUnsafeArtifactUri(uri) {
  const normalized = uri.replaceAll("\\", "/");

  return (
    path.isAbsolute(normalized) ||
    normalized.startsWith("/") ||
    /^[a-z][a-z0-9+.-]*:/iu.test(normalized) ||
    normalized.includes("../") ||
    normalized === ".." ||
    normalized.startsWith(".expo/") ||
    normalized.startsWith(".git/") ||
    normalized.startsWith("node_modules/") ||
    normalized.startsWith("work/")
  );
}

export function normalizeEnterpriseSarif(sarif) {
  if (!isRecord(sarif) || !Array.isArray(sarif.runs)) {
    return sarif;
  }

  return {
    ...sarif,
    runs: sarif.runs.map((run) => {
      if (!isRecord(run)) {
        return run;
      }

      return normalizeArtifactUris({
        ...run,
        automationDetails: {
          ...(isRecord(run.automationDetails) ? run.automationDetails : {}),
          id: automationId
        }
      });
    })
  };
}

export function validateEnterpriseSarifDocument(
  sarif,
  {
    eslintExitCode = 0,
    eslintSignal = null,
    stderr = "",
    stdout = ""
  } = {}
) {
  const violations = [];
  const secretFindings = collectStringSecretFindings(sarif);
  const unsafeArtifactUris = [];
  let resultCount = 0;
  let errorResultCount = 0;
  let warningResultCount = 0;
  let rulesCount = 0;
  let eslintRunCount = 0;
  let automationDetailsCount = 0;

  if (!isRecord(sarif)) {
    violations.push("sast_sarif_must_be_object");
  } else {
    if (sarif.version !== "2.1.0") {
      violations.push("sast_sarif_version_must_be_2_1_0");
    }

    if (
      !nonEmptyString(sarif.$schema) ||
      !String(sarif.$schema).includes("sarif-2.1.0")
    ) {
      violations.push("sast_sarif_schema_required");
    }

    if (!Array.isArray(sarif.runs) || sarif.runs.length === 0) {
      violations.push("sast_sarif_runs_required");
    } else {
      sarif.runs.forEach((run, runIndex) => {
        if (!isRecord(run)) {
          violations.push("sast_sarif_run_must_be_object");
          return;
        }

        const driver = run.tool?.driver;
        if (!isRecord(driver) || !nonEmptyString(driver.name)) {
          violations.push("sast_sarif_tool_driver_required");
        } else if (/eslint/iu.test(driver.name)) {
          eslintRunCount += 1;
        }

        if (isRecord(driver) && Array.isArray(driver.rules)) {
          rulesCount += driver.rules.length;
        }

        if (run.automationDetails?.id === automationId) {
          automationDetailsCount += 1;
        }

        if (!Array.isArray(run.results)) {
          violations.push("sast_sarif_results_array_required");
        } else {
          resultCount += run.results.length;
          for (const result of run.results) {
            if (result?.level === "error") {
              errorResultCount += 1;
            }
            if (result?.level === "warning") {
              warningResultCount += 1;
            }
          }
        }

        for (const finding of collectArtifactUris(run)) {
          if (isUnsafeArtifactUri(finding.uri)) {
            unsafeArtifactUris.push({
              ...finding,
              runIndex
            });
          }
        }
      });
    }
  }

  if (eslintExitCode !== 0 || eslintSignal) {
    violations.push("sast_eslint_must_exit_zero");
  }

  if (eslintRunCount === 0) {
    violations.push("sast_sarif_eslint_run_required");
  }

  if (automationDetailsCount === 0) {
    violations.push("sast_sarif_automation_details_required");
  }

  if (unsafeArtifactUris.length > 0) {
    violations.push("sast_sarif_artifact_uris_must_be_relative_source_paths");
  }

  if (secretFindings.length > 0) {
    violations.push("sast_sarif_must_not_contain_secret_material");
  }

  if (errorResultCount > 0) {
    violations.push("sast_sarif_error_results_must_be_zero");
  }

  if (warningResultCount > 0) {
    violations.push("sast_sarif_warning_results_must_be_zero");
  }

  return {
    automationDetailsCount,
    errorResultCount,
    eslintExitCode,
    eslintSignal,
    eslintRunCount,
    resultCount,
    rulesCount,
    secretFindings,
    stderrTail: stderr.slice(-2_000),
    stdoutTail: stdout.slice(-2_000),
    unsafeArtifactUris,
    valid: violations.length === 0,
    violations,
    warningResultCount
  };
}

export function validateSastSarifWorkflow(workflow) {
  const requiredTokens = [
    "security-events: write",
    "actions: read",
    "contents: read",
    "npm run verify:enterprise-sast-sarif",
    "github/codeql-action/upload-sarif@v4",
    "sarif_file: work/enterprise-sast-eslint.sarif",
    `category: ${category}`,
    "enterprise-sast-sarif-report.json",
    "enterprise-sast-eslint.sarif"
  ];
  const missing = requiredTokens.filter((token) => !workflow?.includes(token));

  return {
    missing,
    valid: missing.length === 0
  };
}

async function readJson(filePath) {
  const contents = await fs.readFile(filePath, "utf8");
  return JSON.parse(contents);
}

async function writeJson(filePath, value) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

async function runEslintSarif() {
  await fs.mkdir(path.dirname(sarifPath), { recursive: true });

  const result = spawnSync(
    eslintBin,
    [
      ".",
      "--ignore-pattern",
      ".expo/**",
      "--format",
      "@microsoft/eslint-formatter-sarif",
      "--output-file",
      path.relative(rootDir, sarifPath)
    ],
    {
      cwd: rootDir,
      encoding: "utf8",
      maxBuffer: 80 * 1024 * 1024
    }
  );

  return {
    exitCode: result.status,
    signal: result.signal,
    stderr: result.stderr ?? "",
    stdout: result.stdout ?? ""
  };
}

export async function generateAndValidateEnterpriseSarif() {
  const eslint = await runEslintSarif();
  let sarif;
  let parseError;

  try {
    sarif = normalizeEnterpriseSarif(await readJson(sarifPath));
    await writeJson(sarifPath, sarif);
  } catch (error) {
    parseError = error;
  }

  const validation = parseError
    ? {
        automationDetailsCount: 0,
        errorResultCount: 0,
        eslintExitCode: eslint.exitCode,
        eslintSignal: eslint.signal,
        eslintRunCount: 0,
        resultCount: 0,
        rulesCount: 0,
        secretFindings: [],
        stderrTail: eslint.stderr.slice(-2_000),
        stdoutTail: eslint.stdout.slice(-2_000),
        unsafeArtifactUris: [],
        valid: false,
        violations: [`sast_sarif_parse_failed:${parseError.message}`],
        warningResultCount: 0
      }
    : validateEnterpriseSarifDocument(sarif, {
        eslintExitCode: eslint.exitCode,
        eslintSignal: eslint.signal,
        stderr: eslint.stderr,
        stdout: eslint.stdout
      });

  const report = {
    generatedAt: new Date().toISOString(),
    ok: validation.valid,
    reportPath,
    sarifPath,
    validation
  };
  await writeJson(reportPath, report);

  return report;
}

async function main() {
  const report = await generateAndValidateEnterpriseSarif();

  console.log(
    JSON.stringify(
      {
        ok: report.ok,
        reportPath,
        sarifPath,
        validation: {
          automationDetailsCount: report.validation.automationDetailsCount,
          errorResultCount: report.validation.errorResultCount,
          eslintExitCode: report.validation.eslintExitCode,
          eslintRunCount: report.validation.eslintRunCount,
          resultCount: report.validation.resultCount,
          rulesCount: report.validation.rulesCount,
          secretFindings: report.validation.secretFindings.length,
          unsafeArtifactUris: report.validation.unsafeArtifactUris.length,
          violations: report.validation.violations,
          warningResultCount: report.validation.warningResultCount
        }
      },
      null,
      2
    )
  );

  if (!report.ok) {
    process.exitCode = 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
