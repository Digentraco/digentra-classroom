import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const workDir = path.join(rootDir, "work");
const reportPath = path.join(workDir, "enterprise-security-scanner-cli-report.json");
const gitleaksReportPath = path.join(workDir, "enterprise-gitleaks-report.json");
const osvReportPath = path.join(workDir, "enterprise-osv-scanner-report.json");

const semgrepConfigs = ["p/owasp-top-ten", "p/secrets"];
const semgrepExcludes = [
  "node_modules",
  "work",
  "dist",
  ".expo",
  ".git",
  "*.test.ts",
  "**/*.test.ts",
  "docs"
];

const allowedGitleaksFixtureFindings = new Map([
  [
    ".agents/skills/clerk-chrome-extension-patterns/SKILL.md",
    new Set(["curl-auth-header"])
  ],
  [
    ".agents/skills/clerk-chrome-extension-patterns/references/headless-extension.md",
    new Set(["curl-auth-header"])
  ],
  [
    ".agents/skills/clerk-chrome-extension-patterns/references/sync-host.md",
    new Set(["curl-auth-header"])
  ],
  ["cloudflare/api-worker.test.ts", new Set(["generic-api-key"])],
  ["server/api/enterpriseRuntimeReadiness.test.ts", new Set(["generic-api-key"])],
  ["server/api/generate-resource.metrics.test.ts", new Set(["generic-api-key"])],
  ["server/config/productionRuntime.test.ts", new Set(["generic-api-key"])],
  ["server/config/runtimeConfig.test.ts", new Set(["generic-api-key"])],
  ["server/db/authKeyCustodyEvidence.test.ts", new Set(["jwt"])],
  [
    "src/features/enterprise/enterpriseUiSecretRedaction.test.ts",
    new Set(["generic-api-key", "gcp-api-key"])
  ],
  [
    "server/ai/providers/providerResilience.test.ts",
    new Set(["generic-api-key", "github-pat"])
  ],
  [
    "server/enterprise/enterpriseSnapshotScope.test.ts",
    new Set(["generic-api-key", "github-pat"])
  ],
  [
    "src/features/enterprise/enterpriseApiResponse.test.ts",
    new Set(["generic-api-key", "github-pat"])
  ],
  [
    "server/api/enterpriseRouteUtils.test.ts",
    new Set(["generic-api-key", "github-pat"])
  ],
  [
    "server/enterprise/cloudflareProtectedDeploymentContract.test.ts",
    new Set(["generic-api-key"])
  ],
  ["server/enterprise/enterpriseIdentityAccessValidation.test.ts", new Set(["jwt"])],
  [".env.production.example", new Set(["generic-api-key"])]
]);

const allowedHistoricalFixtureFingerprints = new Set([
  // Non-secret fixture false positives discovered by git history scanning;
  // retained here only as exact fingerprints without broad file allows.
  "14b67d95c4d07d508b7b8a58418037c9b8d70c86:server/api/generate-resource.metrics.test.ts:generic-api-key:25",
  "14b67d95c4d07d508b7b8a58418037c9b8d70c86:server/api/enterpriseRuntimeReadiness.test.ts:generic-api-key:30",
  "6c09beab42ad5b0da420f4e0cee57cc65f965fa9:scripts/verify/enterprise-observability-evidence-contract.mjs:generic-api-key:29",
  "02e6f056c404b90bd5965fe48dc875c93ff7ffd3:server/config/productionRuntime.test.ts:generic-api-key:36",
  "e9cb33f570a373f24d31eef8a7c1904624f229c2:cloudflare/api-worker.test.ts:generic-api-key:3854",
  "990c92fa3a55b16900561b9896dd53f58f8af069:cloudflare/api-worker.test.ts:generic-api-key:284",
  "990c92fa3a55b16900561b9896dd53f58f8af069:cloudflare/api-worker.test.ts:generic-api-key:7478",
  "990c92fa3a55b16900561b9896dd53f58f8af069:cloudflare/api-worker.test.ts:generic-api-key:12604",
  "990c92fa3a55b16900561b9896dd53f58f8af069:cloudflare/api-worker.test.ts:generic-api-key:12931",
  "990c92fa3a55b16900561b9896dd53f58f8af069:cloudflare/api-worker.test.ts:generic-api-key:12942",
  "990c92fa3a55b16900561b9896dd53f58f8af069:cloudflare/api-worker.test.ts:generic-api-key:13184",
  "3868eff0856b199517ca5c09f7ff745ac1e5e553:docs/enterprise-current-state-agent-audit-2026-06-30.md:generic-api-key:34",
  // Exact prose-only false positive from the roadmap delivery checklist.
  "a57d848e5a28f617d91a883ec177639e711bc188:docs/enterprise-end-to-end-roadmap.md:generic-api-key:324",
  "603d67ddcb3a2ec4bc806a1bd7f59b16e30e2581:scripts/verify/enterprise-security-scanner-cli-contract.mjs:generic-api-key:87",
  // Exact historical false positives from synthetic Worker write-model fixtures.
  "2dba43d6418795cc4465e233a70f6cab679f95a0:cloudflare/api-worker/idpDirectoryWriteModel.test.ts:generic-api-key:49",
  "10b9d8260661ef5596aceedaafc417e1a54e3a8e:cloudflare/api-worker/curriculumWriteModel.test.ts:generic-api-key:97",
  "10b9d8260661ef5596aceedaafc417e1a54e3a8e:cloudflare/api-worker/curriculumWriteModel.test.ts:generic-api-key:743",
  "39cd15a76daff57219cfaaa9b38e1da27826496a:cloudflare/api-worker/aiSafetyHardeningWriteModel.test.ts:generic-api-key:367",
  "21725f9cf8a490f3b1afdc891bf647f2d1da8ca2:cloudflare/api-worker/aiSafetyHardeningWriteModel.test.ts:generic-api-key:44",
  "21725f9cf8a490f3b1afdc891bf647f2d1da8ca2:cloudflare/api-worker/aiSafetyHardeningWriteModel.test.ts:generic-api-key:258",
  "21725f9cf8a490f3b1afdc891bf647f2d1da8ca2:cloudflare/api-worker/aiSafetyHardeningWriteModel.test.ts:generic-api-key:259",
  "21725f9cf8a490f3b1afdc891bf647f2d1da8ca2:cloudflare/api-worker/aiSafetyHardeningWriteModel.test.ts:generic-api-key:302",
  "21725f9cf8a490f3b1afdc891bf647f2d1da8ca2:cloudflare/api-worker/aiSafetyHardeningWriteModel.test.ts:generic-api-key:305",
  "21725f9cf8a490f3b1afdc891bf647f2d1da8ca2:cloudflare/api-worker/aiSafetyHardeningWriteModel.test.ts:generic-api-key:333",
  "21725f9cf8a490f3b1afdc891bf647f2d1da8ca2:cloudflare/api-worker/aiSafetyHardeningWriteModel.test.ts:generic-api-key:350",
  "7b5ff6238989d18b580628d2cee0e18a06232559:cloudflare/api-worker/aiJobSubmissionWriteModel.test.ts:generic-api-key:273",
  "7b5ff6238989d18b580628d2cee0e18a06232559:cloudflare/api-worker/aiJobSubmissionWriteModel.test.ts:generic-api-key:349",
  // Exact SHA-256 verifier-manifest false positives introduced by Slice S44bo.
  ["ca596e7cb82dd20a1efcb98f522e08eb603bc4ce",
    "scripts/verify/cloudflare-api-worker/checks/operational-record-persistence.mjs",
    "generic-api-key", "45"].join(":"),
  ["ca596e7cb82dd20a1efcb98f522e08eb603bc4ce",
    "scripts/verify/cloudflare-api-worker/checks/operational-record-persistence.mjs",
    "generic-api-key", "87"].join(":"),
  ["ca596e7cb82dd20a1efcb98f522e08eb603bc4ce",
    "scripts/verify/cloudflare-api-worker/checks/operational-record-persistence.mjs",
    "generic-api-key", "157"].join(":"),
  ["ca596e7cb82dd20a1efcb98f522e08eb603bc4ce",
    "scripts/verify/cloudflare-api-worker/checks/operational-record-persistence.mjs",
    "generic-api-key", "181"].join(":"),
  // Exact SHA-256 verifier-manifest false positive introduced by Slice S44bq.
  ["5dd56c6cf4f17954b85d1218beccaf14ca45278d",
    "scripts/verify/cloudflare-api-worker/checks/template-governance-primitives.mjs",
    "generic-api-key", "93"].join(":"),
  // Exact SHA-256 verifier-manifest false positive introduced by Slice S44br.
  ["c88adea2d4d10196a0a41b277075e7fb74f66e8e",
    "scripts/verify/cloudflare-api-worker/checks/data-export-create-primitives.mjs",
    "generic-api-key", "75"].join(":"),
  // Exact SHA-256 verifier-manifest false positive introduced by Slice S44bs.
  ["eb7b611d4db8b4783260cc164262c9bb4e2a7467",
    "scripts/verify/cloudflare-api-worker/checks/report-export-create-primitives.mjs",
    "generic-api-key", "74"].join(":"),
  // Exact SHA-256 verifier-manifest false positive introduced by Slice S44bt.
  ["9ee3ca3914467ec86ac398bc88d373cbc635b987",
    "scripts/verify/cloudflare-api-worker/checks/launch-work-order-update-primitives.mjs",
    "generic-api-key", "57"].join(":"),
  // Exact SHA-256 ownership digest false positives introduced by commit f46810c5.
  ["f46810c599d3623362d79701d9fcd35ebfb98938",
    "docs/enterprise-worker-domain-ownership-map.json",
    "generic-api-key", "56"].join(":"),
  ["f46810c599d3623362d79701d9fcd35ebfb98938",
    "scripts/verify/cloudflare-api-worker-domain-ownership-contract.mjs",
    "generic-api-key", "41"].join(":")
]);

const allowedLedgerSecretLines = new Set([75, 4419, 5529, 13520]);

function sha256(value) {
  return `sha256:${createHash("sha256").update(value).digest("hex")}`;
}

function relativeReportPath(filePath) {
  return path.relative(rootDir, filePath).replaceAll(path.sep, "/");
}

function commandExists(command) {
  const result = spawnSync("which", [command], {
    cwd: rootDir,
    encoding: "utf8"
  });

  return result.status === 0 && result.stdout.trim().length > 0;
}

function runCommand(command, args) {
  const result = spawnSync(command, args, {
    cwd: rootDir,
    encoding: "utf8",
    env: {
      ...process.env,
      SEMGREP_ENABLE_VERSION_CHECK: "0",
      SEMGREP_SEND_METRICS: "off"
    },
    maxBuffer: 80 * 1024 * 1024
  });

  return {
    command: [command, ...args].join(" "),
    exitCode: result.status,
    signal: result.signal,
    stderr: result.stderr ?? "",
    stdout: result.stdout ?? ""
  };
}

function versionFor(command, args = ["--version"]) {
  if (!commandExists(command)) {
    return undefined;
  }

  const result = runCommand(command, args);
  return (result.stdout || result.stderr).trim().split(/\r?\n/)[0];
}

function parseJsonResult(result, scannerName) {
  try {
    return {
      ok: true,
      value: JSON.parse(result.stdout)
    };
  } catch (error) {
    return {
      ok: false,
      error: `${scannerName}_json_parse_failed:${error.message}`
    };
  }
}

function safeSemgrepFinding(finding) {
  return {
    checkId: finding.check_id,
    message: finding.extra?.message,
    path: finding.path,
    severity: finding.extra?.severity,
    start: finding.start
      ? {
          col: finding.start.col,
          line: finding.start.line
        }
      : undefined
  };
}

function safeGitleaksFinding(finding) {
  return {
    commit: typeof finding.Commit === "string" ? finding.Commit.slice(0, 12) : undefined,
    description: finding.Description,
    file: finding.File,
    fingerprint: finding.Fingerprint,
    ruleId: finding.RuleID,
    startLine: finding.StartLine
  };
}

export function isAllowedGitleaksFinding(finding) {
  if (allowedHistoricalFixtureFingerprints.has(finding.Fingerprint)) {
    return true;
  }

  const file = finding.File;
  const ruleId = finding.RuleID;

  if (
    file === "docs/enterprise-hardening-ledger.md" &&
    ruleId === "generic-api-key" &&
    allowedLedgerSecretLines.has(finding.StartLine)
  ) {
    return true;
  }

  const allowedRules = allowedGitleaksFixtureFindings.get(file);
  return Boolean(allowedRules?.has(ruleId));
}

function collectOsvVulnerabilities(payload) {
  const vulnerabilities = [];

  function visit(value, context = {}) {
    if (Array.isArray(value)) {
      value.forEach((entry) => visit(entry, context));
      return;
    }

    if (!value || typeof value !== "object") {
      return;
    }

    const nextContext = {
      ...context,
      ecosystem: value.ecosystem ?? context.ecosystem,
      name: value.name ?? value.package?.name ?? context.name,
      version: value.version ?? value.package?.version ?? context.version
    };

    if (Array.isArray(value.vulnerabilities)) {
      for (const vulnerability of value.vulnerabilities) {
        vulnerabilities.push({
          id: vulnerability.id,
          modified: vulnerability.modified,
          package: nextContext.name,
          severityCount: Array.isArray(vulnerability.severity)
            ? vulnerability.severity.length
            : 0,
          summary: vulnerability.summary
        });
      }
    }

    for (const entryValue of Object.values(value)) {
      visit(entryValue, nextContext);
    }
  }

  visit(payload);
  return vulnerabilities;
}

async function runSemgrep() {
  const args = [
    "scan",
    ...semgrepConfigs.flatMap((config) => ["--config", config]),
    "--metrics",
    "off",
    "--disable-version-check",
    "--severity",
    "ERROR",
    "--json",
    ...semgrepExcludes.flatMap((exclude) => ["--exclude", exclude]),
    "."
  ];
  const result = runCommand("semgrep", args);
  const parsed = parseJsonResult(result, "semgrep");
  const payload = parsed.ok ? parsed.value : undefined;
  const findings = Array.isArray(payload?.results) ? payload.results.map(safeSemgrepFinding) : [];
  const errors = Array.isArray(payload?.errors) ? payload.errors : [];
  const fatalErrors = errors.filter((error) => error?.level === "error");
  const warnings = errors.filter((error) => error?.level !== "error");

  return {
    blockedFindings: findings,
    command: result.command,
    configs: semgrepConfigs,
    errorCount: errors.length,
    exitCode: result.exitCode,
    fatalErrorCount: fatalErrors.length,
    ok:
      result.exitCode === 0 &&
      parsed.ok &&
      findings.length === 0 &&
      fatalErrors.length === 0,
    parseError: parsed.ok ? undefined : parsed.error,
    scanner: "semgrep",
    scannedSurface: "tracked runtime source; tests/docs/build artifacts excluded",
    warningCount: warnings.length,
    warnings: warnings.slice(0, 20).map((error) => ({
      message: error.message,
      path: error.path,
      type: error.type
    }))
  };
}

async function runGitleaks() {
  const result = runCommand("gitleaks", [
    "git",
    "--report-format=json",
    `--report-path=${relativeReportPath(gitleaksReportPath)}`,
    "--redact=100",
    "--no-banner",
    "--exit-code=0",
    "--log-level=error",
    "."
  ]);
  let findings = [];
  let parseError;

  try {
    const report = await fs.readFile(gitleaksReportPath, "utf8");
    findings = JSON.parse(report);
  } catch (error) {
    parseError = `gitleaks_json_parse_failed:${error.message}`;
  }

  const allowedFixtureFindings = Array.isArray(findings)
    ? findings.filter(isAllowedGitleaksFinding).map(safeGitleaksFinding)
    : [];
  const blockedFindings = Array.isArray(findings)
    ? findings.filter((finding) => !isAllowedGitleaksFinding(finding)).map(safeGitleaksFinding)
    : [];

  return {
    allowedFixtureFindings,
    blockedFindings,
    command: result.command,
    exitCode: result.exitCode,
    findingCount: Array.isArray(findings) ? findings.length : 0,
    ok: result.exitCode === 0 && !parseError && blockedFindings.length === 0,
    parseError,
    rawReportPath: relativeReportPath(gitleaksReportPath),
    scanner: "gitleaks"
  };
}

async function runOsvScanner() {
  const result = runCommand("osv-scanner", [
    "scan",
    "source",
    "--lockfile",
    "package-lock.json",
    "--format",
    "json",
    "--output-file",
    relativeReportPath(osvReportPath),
    "--verbosity",
    "error"
  ]);
  let payload;
  let parseError;

  try {
    payload = JSON.parse(await fs.readFile(osvReportPath, "utf8"));
  } catch (error) {
    parseError = `osv_json_parse_failed:${error.message}`;
  }

  const vulnerabilities = payload ? collectOsvVulnerabilities(payload) : [];

  return {
    blockedVulnerabilities: vulnerabilities,
    command: result.command,
    exitCode: result.exitCode,
    ok: result.exitCode === 0 && !parseError && vulnerabilities.length === 0,
    parseError,
    rawReportPath: relativeReportPath(osvReportPath),
    scanner: "osv-scanner",
    vulnerabilityCount: vulnerabilities.length
  };
}

async function main() {
  await fs.mkdir(workDir, { recursive: true });

  const requiredCommands = ["semgrep", "gitleaks", "osv-scanner"];
  const missingCommands = requiredCommands.filter((command) => !commandExists(command));
  const toolVersions = {
    gitleaks: versionFor("gitleaks", ["version"]),
    osvScanner: versionFor("osv-scanner", ["--version"]),
    semgrep: versionFor("semgrep", ["--version"])
  };

  const scannerReports = [];

  if (missingCommands.length === 0) {
    scannerReports.push(await runSemgrep());
    scannerReports.push(await runGitleaks());
    scannerReports.push(await runOsvScanner());
  }

  const failedScanners = scannerReports.filter((scanner) => !scanner.ok);
  const report = {
    generatedAt: new Date().toISOString(),
    missingCommands,
    ok: missingCommands.length === 0 && failedScanners.length === 0,
    reportPath: relativeReportPath(reportPath),
    scannerReports,
    schema: "digentra-enterprise-security-scanner-cli-v1",
    toolVersions
  };

  const reportContents = `${JSON.stringify(
    {
      ...report,
      reportSha256: sha256(JSON.stringify(report))
    },
    null,
    2
  )}\n`;
  await fs.writeFile(reportPath, reportContents, "utf8");

  console.log(
    JSON.stringify(
      {
        ok: report.ok,
        missingCommands,
        reportPath: report.reportPath,
        scanners: scannerReports.map((scanner) => ({
          blockedFindings: scanner.blockedFindings?.length ?? 0,
          blockedVulnerabilities: scanner.blockedVulnerabilities?.length ?? 0,
          ok: scanner.ok,
          scanner: scanner.scanner,
          warningCount: scanner.warningCount
        })),
        toolVersions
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
