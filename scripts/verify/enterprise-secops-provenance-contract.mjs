import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-secops-provenance-report.json");
const sbomPath = path.join(rootDir, "work", "enterprise-secops-sbom.json");
const packagePath = path.join(rootDir, "package.json");
const packageLockPath = path.join(rootDir, "package-lock.json");
const workflowPath = path.join(rootDir, ".github", "workflows", "enterprise-readiness.yml");
const readinessPath = path.join(rootDir, "scripts", "verify", "enterprise-production-readiness.mjs");
const baselinePath = path.join(rootDir, "docs", "enterprise-security-baseline.md");
const deploymentPath = path.join(rootDir, "docs", "enterprise-deployment.md");
const secopsDocPath = path.join(rootDir, "docs", "enterprise-secops-provenance.md");

const ignoredDirs = new Set([
  ".expo",
  ".git",
  ".next",
  "build",
  "coverage",
  "dist",
  "node_modules",
  "outputs",
  "test-results",
  "work"
]);
const ignoredFiles = new Set(["package-lock.json"]);
const textExtensions = new Set([
  ".cjs",
  ".css",
  ".env",
  ".example",
  ".html",
  ".js",
  ".json",
  ".jsonc",
  ".jsx",
  ".mjs",
  ".md",
  ".sql",
  ".toml",
  ".ts",
  ".tsx",
  ".txt",
  ".yml",
  ".yaml"
]);
const secretPatterns = [
  {
    name: "openai-api-key",
    pattern: /\bsk-(?:proj-)?[A-Za-z0-9_-]{24,}\b/g
  },
  {
    name: "github-token",
    pattern: /\b(?:ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{22,}_[A-Za-z0-9_]{40,})\b/g
  },
  {
    name: "aws-access-key",
    pattern: /\bAKIA[0-9A-Z]{16}\b/g
  },
  {
    name: "private-key",
    pattern: /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/g
  },
  {
    name: "postgres-credential-url",
    pattern: /\bpostgres(?:ql)?:\/\/([^:\s/@]+):([^@\s"')]+)@([^\s"')]+)/g
  },
  {
    name: "secret-assignment",
    pattern:
      /\b(?:OPENAI_API_KEY|FAL_KEY|ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET|DATABASE_BACKUP_ENCRYPTION_KEY|PGPASSWORD)=["']?([^"'\s]+)["']?/g
  }
];

function sha256(contents) {
  return createHash("sha256").update(contents).digest("hex");
}

async function readText(filePath) {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return undefined;
    }

    throw error;
  }
}

function runGit(args) {
  const result = spawnSync("git", args, {
    cwd: rootDir,
    encoding: "utf8"
  });

  if (result.status !== 0) {
    return undefined;
  }

  return result.stdout.trim();
}

function pushResult(results, name, title, passed, details = {}) {
  results.push({
    details,
    name,
    status: passed ? "passed" : "failed",
    title
  });
}

function missingTokens(contents, tokens) {
  return tokens.filter((token) => !contents?.includes(token));
}

function isTextFile(filePath) {
  const baseName = path.basename(filePath);

  if (ignoredFiles.has(baseName)) {
    return false;
  }

  if (baseName.startsWith(".env")) {
    return true;
  }

  return textExtensions.has(path.extname(filePath));
}

async function listScannableFiles(dirPath = rootDir) {
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const entryPath = path.join(dirPath, entry.name);

    if (entry.isDirectory()) {
      if (!ignoredDirs.has(entry.name)) {
        files.push(...await listScannableFiles(entryPath));
      }
      continue;
    }

    if (!entry.isFile() || !isTextFile(entryPath)) {
      continue;
    }

    const stats = await fs.stat(entryPath);

    if (stats.size <= 1_000_000) {
      files.push(entryPath);
    }
  }

  return files;
}

function isAllowedSecretFinding({ file, line, patternName }) {
  const normalizedFile = file.split(path.sep).join("/");
  const normalizedLine = line.trim();

  if (
    normalizedLine.includes("[redacted]") ||
    normalizedLine.includes("<secret>") ||
    normalizedLine.includes("=...")
  ) {
    return true;
  }

  if (
    normalizedFile === ".env.production.example" &&
    normalizedLine.includes("<set-in-secret-manager>")
  ) {
    return true;
  }

  if (
    normalizedFile === ".env.example" &&
    (normalizedLine.endsWith('=""') ||
      normalizedLine.includes("127.0.0.1") ||
      normalizedLine.includes("localhost"))
  ) {
    return true;
  }

  if (
    patternName === "postgres-credential-url" &&
    (normalizedLine.includes("postgres://digentra:digentra@127.0.0.1") ||
      normalizedLine.includes("postgres://digentra:digentra@localhost") ||
      normalizedLine.includes("${CI_DB_"))
  ) {
    return true;
  }

  if (
    normalizedFile.endsWith(".test.ts") &&
    /\b(secret|supersecret|redact|fixture|mock)\b/i.test(normalizedLine)
  ) {
    return true;
  }

  return false;
}

async function scanForSecrets() {
  const files = await listScannableFiles();
  const findings = [];
  const ignoredFindings = [];

  for (const filePath of files) {
    const relativePath = path.relative(rootDir, filePath);
    const contents = await fs.readFile(filePath, "utf8");
    const lines = contents.split(/\r?\n/);

    lines.forEach((line, lineIndex) => {
      for (const { name, pattern } of secretPatterns) {
        pattern.lastIndex = 0;

        for (const match of line.matchAll(pattern)) {
          const finding = {
            file: relativePath,
            line: lineIndex + 1,
            match: match[0].slice(0, 96),
            pattern: name
          };

          if (isAllowedSecretFinding({ file: relativePath, line, patternName: name })) {
            ignoredFindings.push({
              ...finding,
              reason: "documented-example-or-test-fixture"
            });
          } else {
            findings.push(finding);
          }
        }
      }
    });
  }

  return {
    findings,
    ignoredFindings,
    scannedFiles: files.map((filePath) => path.relative(rootDir, filePath)).sort()
  };
}

function dependencyInventory(packageJson, packageLock) {
  const rootPackage = packageLock.packages?.[""] ?? {};
  const packageEntries = Object.entries(packageLock.packages ?? {}).filter(([name]) => name);
  const components = packageEntries.map(([packagePathKey, details]) => ({
    name: packagePathKey.replace(/^node_modules\//, ""),
    version: details.version ?? "unknown",
    license: details.license ?? "unknown",
    development: Boolean(details.dev)
  }));

  return {
    components,
    devDependencyCount: Object.keys(packageJson.devDependencies ?? {}).length,
    directDependencyCount: Object.keys(packageJson.dependencies ?? {}).length,
    lockfileVersion: packageLock.lockfileVersion,
    packageName: rootPackage.name ?? packageJson.name,
    packageVersion: rootPackage.version ?? packageJson.version,
    transitiveComponentCount: components.length
  };
}

async function writeSbom(inventory, packageLockSha) {
  const sbom = {
    generatedAt: new Date().toISOString(),
    lockfile: {
      path: "package-lock.json",
      sha256: packageLockSha
    },
    metadata: {
      packageName: inventory.packageName,
      packageVersion: inventory.packageVersion,
      tool: "scripts/verify/enterprise-secops-provenance-contract.mjs"
    },
    sbomFormat: "npm-lockfile-v3-evidence",
    components: inventory.components
  };

  await fs.mkdir(path.dirname(sbomPath), { recursive: true });
  await fs.writeFile(sbomPath, `${JSON.stringify(sbom, null, 2)}\n`, "utf8");

  return sbom;
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const [
    packageContents,
    packageLockContents,
    workflow,
    readiness,
    baseline,
    deployment,
    secopsDoc
  ] = await Promise.all([
    readText(packagePath),
    readText(packageLockPath),
    readText(workflowPath),
    readText(readinessPath),
    readText(baselinePath),
    readText(deploymentPath),
    readText(secopsDocPath)
  ]);
  const results = [];

  const requiredFiles = [
    ["package.json", packageContents],
    ["package-lock.json", packageLockContents],
    [".github/workflows/enterprise-readiness.yml", workflow],
    ["scripts/verify/enterprise-production-readiness.mjs", readiness],
    ["docs/enterprise-security-baseline.md", baseline],
    ["docs/enterprise-deployment.md", deployment],
    ["docs/enterprise-secops-provenance.md", secopsDoc]
  ];

  for (const [file, contents] of requiredFiles) {
    pushResult(results, `${file}:exists`, `${file} exists`, Boolean(contents), { file });
  }

  let packageJson;
  let packageLock;
  let packageLockSha;
  let inventory;
  let sbom;

  if (packageContents && packageLockContents) {
    packageJson = JSON.parse(packageContents);
    packageLock = JSON.parse(packageLockContents);
    packageLockSha = sha256(packageLockContents);
    inventory = dependencyInventory(packageJson, packageLock);
    sbom = await writeSbom(inventory, packageLockSha);
  }

  pushResult(
    results,
    "dependency-sbom-evidence",
    "Dependency bill of materials evidence is generated from package-lock.json",
    Boolean(
      packageJson &&
        packageLock &&
        packageLock.lockfileVersion === 3 &&
        packageLock.packages?.[""]?.name === packageJson.name &&
        inventory?.transitiveComponentCount > 0 &&
        sbom?.components?.length === inventory?.transitiveComponentCount
    ),
    {
      directDependencyCount: inventory?.directDependencyCount ?? 0,
      devDependencyCount: inventory?.devDependencyCount ?? 0,
      lockfileSha256: packageLockSha ? `sha256:${packageLockSha}` : undefined,
      sbomPath: path.relative(rootDir, sbomPath),
      transitiveComponentCount: inventory?.transitiveComponentCount ?? 0
    }
  );

  const secretScan = await scanForSecrets();

  pushResult(
    results,
    "high-confidence-secret-scan",
    "Source tree has no unapproved high-confidence secret findings",
    secretScan.findings.length === 0,
    {
      blockedFindings: secretScan.findings,
      ignoredFixtureFindings: secretScan.ignoredFindings.length,
      scannedFileCount: secretScan.scannedFiles.length
    }
  );

  const gitHead = runGit(["rev-parse", "HEAD"]);
  const gitBranch = runGit(["branch", "--show-current"]);
  const gitStatus = runGit(["status", "--short"]) ?? "";

  pushResult(
    results,
    "artifact-provenance-evidence",
    "Release evidence records source revision, lockfile digest, and artifact paths",
    Boolean(gitHead && packageLockSha && workflow?.includes("actions/upload-artifact@v4")),
    {
      dirtyWorktree: Boolean(gitStatus.trim()),
      gitBranch,
      gitHead,
      packageLockSha256: packageLockSha ? `sha256:${packageLockSha}` : undefined,
      reportPath: path.relative(rootDir, reportPath),
      sbomPath: path.relative(rootDir, sbomPath)
    }
  );

  const workflowMissing = missingTokens(workflow, [
    "npm run verify:enterprise-secops-provenance",
    "npm run audit",
    "npm run verify:enterprise:postgres",
    "actions/upload-artifact@v4",
    "enterprise-readiness-reports",
    "work/*.json"
  ]);

  pushResult(
    results,
    "ci-secops-provenance-wiring",
    "CI runs SecOps provenance, dependency audit, and uploads release evidence",
    workflowMissing.length === 0,
    {
      missing: workflowMissing,
      path: path.relative(rootDir, workflowPath)
    }
  );

  const readinessMissing = missingTokens(readiness, [
    "verify:enterprise-secops-provenance",
    "enterprise-secops-provenance",
    "Enterprise SecOps provenance, secret hygiene, SBOM, and release artifact evidence"
  ]);

  pushResult(
    results,
    "production-readiness-secops-provenance",
    "Production readiness gate requires SecOps provenance",
    readinessMissing.length === 0,
    {
      missing: readinessMissing,
      path: path.relative(rootDir, readinessPath)
    }
  );

  const baselineMissing = missingTokens(baseline, [
    "npm run verify:enterprise-secops-provenance",
    "CI/CD SecOps provenance",
    "SBOM/dependency evidence",
    "secret scan",
    "artifact provenance"
  ]);

  pushResult(
    results,
    "baseline-documents-secops-provenance",
    "Security baseline documents the SecOps provenance gate",
    baselineMissing.length === 0,
    {
      missing: baselineMissing,
      path: path.relative(rootDir, baselinePath)
    }
  );

  const deploymentMissing = missingTokens(deployment, [
    "npm run verify:enterprise-secops-provenance",
    "enterprise-secops-provenance-report.json",
    "enterprise-secops-sbom.json",
    "artifact provenance"
  ]);

  pushResult(
    results,
    "deployment-documents-secops-provenance",
    "Deployment runbook documents SecOps provenance evidence",
    deploymentMissing.length === 0,
    {
      missing: deploymentMissing,
      path: path.relative(rootDir, deploymentPath)
    }
  );

  const secopsDocMissing = missingTokens(secopsDoc, [
    "Enterprise SecOps Provenance",
    "Secret Hygiene",
    "Dependency Evidence",
    "Artifact Provenance",
    "Security Review Checklist",
    "Incident Drill Checklist",
    "npm run verify:enterprise-secops-provenance",
    "database promotion evidence packet",
    "work/enterprise-database-promotion-evidence-report.json"
  ]);

  pushResult(
    results,
    "secops-runbook-checklist",
    "SecOps runbook includes review and incident drill checklists",
    secopsDocMissing.length === 0,
    {
      missing: secopsDocMissing,
      path: path.relative(rootDir, secopsDocPath)
    }
  );

  const failed = results.filter((result) => result.status !== "passed");
  const report = {
    generatedAt: new Date().toISOString(),
    ok: failed.length === 0,
    provenance: {
      dirtyWorktree: Boolean(gitStatus.trim()),
      gitBranch,
      gitHead,
      packageLockSha256: packageLockSha ? `sha256:${packageLockSha}` : undefined,
      reportPath: path.relative(rootDir, reportPath),
      sbomPath: path.relative(rootDir, sbomPath)
    },
    reportPath,
    results,
    secretScan: {
      blockedFindings: secretScan.findings,
      ignoredFixtureFindings: secretScan.ignoredFindings.length,
      scannedFileCount: secretScan.scannedFiles.length
    },
    summary: {
      failed: failed.length,
      passed: results.length - failed.length,
      total: results.length
    }
  };

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

  console.log(
    JSON.stringify(
      {
        ok: report.ok,
        reportPath,
        sbomPath,
        checks: results.map((result) => ({
          name: result.name,
          status: result.status
        }))
      },
      null,
      2
    )
  );

  if (!report.ok) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
