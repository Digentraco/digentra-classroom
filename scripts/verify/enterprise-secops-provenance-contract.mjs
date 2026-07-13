import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { validateTabletopIncidentDrillManifest } from "./enterprise-tabletop-incident-drill-contract.mjs";
import { validateProductionRunbooksCatalog } from "./enterprise-production-runbooks-contract.mjs";
import { validateSastSarifWorkflow } from "./enterprise-sast-sarif-contract.mjs";
import { validateSignedArtifactWorkflow } from "./enterprise-signed-artifacts-contract.mjs";
import { validateCloudflareProtectedDeploymentWorkflow } from "./cloudflare-protected-deployment-contract.mjs";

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
const tabletopDrillPath = path.join(rootDir, "docs", "enterprise-tabletop-incident-drill.json");
const productionRunbooksPath = path.join(rootDir, "docs", "enterprise-production-runbooks.json");
const sastSarifVerifierPath = path.join(rootDir, "scripts", "verify", "enterprise-sast-sarif-contract.mjs");
const signedArtifactsVerifierPath = path.join(
  rootDir,
  "scripts",
  "verify",
  "enterprise-signed-artifacts-contract.mjs"
);
const cloudflareProtectedDeploymentVerifierPath = path.join(
  rootDir,
  "scripts",
  "verify",
  "cloudflare-protected-deployment-contract.mjs"
);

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
  },
  {
    name: "sensitive-env-assignment",
    pattern: /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=["']?([^"'\s#]+)["']?/g
  }
];
const allowedInstallScriptPackages = new Map([
  [
    "node_modules/browser-tabs-lock",
    {
      reason: "Clerk browser coordination helper with registry SRI-pinned install script",
      version: "1.3.0"
    }
  ],
  [
    "node_modules/bufferutil",
    {
      reason: "optional ws native performance package pinned by package-lock SRI",
      version: "4.1.0"
    }
  ],
  [
    "node_modules/core-js",
    {
      reason: "Clerk dependency polyfill package with reviewed postinstall notice and SRI",
      version: "3.47.0"
    }
  ],
  [
    "node_modules/esbuild",
    {
      reason: "platform binary installer pinned by package-lock SRI",
      version: "0.28.1"
    }
  ],
  [
    "node_modules/fsevents",
    {
      reason: "optional macOS file watcher native package pinned by package-lock SRI",
      version: "2.3.3"
    }
  ],
  [
    "node_modules/playwright/node_modules/fsevents",
    {
      reason: "Playwright optional macOS watcher native package pinned by package-lock SRI",
      version: "2.3.2"
    }
  ],
  [
    "node_modules/sharp",
    {
      reason: "native image processing binary installer pinned by package-lock SRI",
      version: "0.34.5"
    }
  ],
  [
    "node_modules/utf-8-validate",
    {
      reason: "optional ws native validation package pinned by package-lock SRI",
      version: "6.0.6"
    }
  ],
  [
    "node_modules/workerd",
    {
      reason: "Cloudflare Workers local runtime binary installer pinned by package-lock SRI",
      version: "1.20260623.1"
    }
  ],
  [
    "node_modules/unrs-resolver",
    {
      reason: "native resolver package pinned by package-lock SRI",
      version: "1.12.2"
    }
  ]
]);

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
  if (dirPath === rootDir) {
    const trackedFiles = runGit(["ls-files"]);

    if (trackedFiles) {
      const files = [];

      for (const relativePath of trackedFiles.split(/\r?\n/).filter(Boolean)) {
        const filePath = path.join(rootDir, relativePath);

        if (!isTextFile(filePath)) {
          continue;
        }

        try {
          const stats = await fs.stat(filePath);

          if (stats.isFile() && stats.size <= 1_000_000) {
            files.push(filePath);
          }
        } catch {
          // Deleted-but-still-indexed files are reported elsewhere by git status.
        }
      }

      return files;
    }
  }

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

function isSensitiveEnvName(name) {
  const normalized = String(name ?? "").trim().toUpperCase();

  if (!normalized || normalized.endsWith("_PUBLIC_KEY")) {
    return false;
  }

  const parts = normalized.split(/[_-]/u).filter(Boolean);

  return (
    normalized === "DATABASE_URL" ||
    normalized === "DATABASE_MIGRATION_URL" ||
    normalized === "DATABASE_BACKUP_URL" ||
    normalized === "DATABASE_RESTORE_URL" ||
    normalized === "FAL_KEY" ||
    normalized.endsWith("_API_KEY") ||
    normalized.endsWith("_ACCESS_KEY") ||
    normalized.endsWith("_PRIVATE_KEY") ||
    normalized.endsWith("_ENCRYPTION_KEY") ||
    parts.includes("PASSWORD") ||
    parts.includes("SECRET") ||
    parts.includes("TOKEN") ||
    parts.includes("CREDENTIAL")
  );
}

export function isAllowedSecretFinding({ file, line, patternName }) {
  const normalizedFile = file.split(path.sep).join("/");
  const normalizedLine = line.trim();

  if (
    normalizedLine.includes("[redacted]") ||
    normalizedLine.includes("<secret>") ||
    normalizedLine.includes("=...") ||
    normalizedLine.includes("sk_...") ||
    normalizedLine.includes("whsec_...")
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
    [".env.example", ".env.production.example"].includes(normalizedFile) &&
    (
      normalizedLine.endsWith('=""') ||
      normalizedLine.includes("127.0.0.1") ||
      normalizedLine.includes("localhost") ||
      /^[A-Z0-9_]+(?:AUDIENCE|EVIDENCE_PATH)=/u.test(normalizedLine) ||
      /^REQUIRE_[A-Z0-9_]+="(?:true|false)"$/u.test(normalizedLine)
    )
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
    patternName === "sensitive-env-assignment" &&
    normalizedLine.includes("${CI_DB_") &&
    (
      normalizedLine.includes("postgres://") ||
      normalizedLine.includes("postgresql://")
    )
  ) {
    return true;
  }

  if (
    normalizedFile.endsWith(".test.ts") &&
    (
      /\b(secret|supersecret|redact|fixture|mock|local-|example)\b|\$\{/i.test(normalizedLine) ||
      normalizedLine.includes("1234567890")
    )
  ) {
    return true;
  }

  if (
    normalizedFile.startsWith("scripts/verify/") &&
    /\b(?:fake|fixture|mock|secret|redact)\b/i.test(normalizedLine)
  ) {
    return true;
  }

  if (
    normalizedFile === "server/db/verifyEnterpriseDatabase.ts" &&
    /\b(?:fake|fixture|mock|secret|redact)\b/i.test(normalizedLine)
  ) {
    return true;
  }

  return false;
}

export function findSecretFindingsInText(contents, relativePath) {
  const findings = [];
  const ignoredFindings = [];
  const lines = contents.split(/\r?\n/);

  lines.forEach((line, lineIndex) => {
    for (const { name, pattern } of secretPatterns) {
      pattern.lastIndex = 0;

      for (const match of line.matchAll(pattern)) {
        if (
          name === "sensitive-env-assignment" &&
          !isSensitiveEnvName(match[1])
        ) {
          continue;
        }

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

  return {
    findings,
    ignoredFindings
  };
}

async function scanForSecrets() {
  const files = await listScannableFiles();
  const findings = [];
  const ignoredFindings = [];

  for (const filePath of files) {
    const relativePath = path.relative(rootDir, filePath);
    const contents = await fs.readFile(filePath, "utf8");
    const fileFindings = findSecretFindingsInText(contents, relativePath);

    findings.push(...fileFindings.findings);
    ignoredFindings.push(...fileFindings.ignoredFindings);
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

function lockfilePolicyEvidence(packageJson, packageLock) {
  const packageEntries = Object.entries(packageLock.packages ?? {}).filter(([name]) => name);
  const missingIntegrity = [];
  const missingResolved = [];
  const nonRegistryResolved = [];
  const unexpectedInstallScripts = [];
  const allowedInstallScripts = [];
  const bundledPackages = [];
  const externalDirectSpecs = [];
  const allowedRegistryPrefix = "https://registry.npmjs.org/";
  const directSpecs = {
    ...packageJson.dependencies,
    ...packageJson.devDependencies
  };

  for (const [name, spec] of Object.entries(directSpecs)) {
    if (/^(?:file:|link:|git\+|github:|https?:)/i.test(String(spec))) {
      externalDirectSpecs.push(`${name}@${spec}`);
    }
  }

  for (const [packagePathKey, details] of packageEntries) {
    if (!details.integrity && !details.link) {
      missingIntegrity.push(packagePathKey);
    }

    if (!details.resolved && !details.link) {
      missingResolved.push(packagePathKey);
    }

    if (
      details.resolved &&
      !String(details.resolved).startsWith(allowedRegistryPrefix)
    ) {
      nonRegistryResolved.push(`${packagePathKey}:${details.resolved}`);
    }

    if (details.inBundle) {
      bundledPackages.push(packagePathKey);
    }

    if (details.hasInstallScript) {
      const allowed = allowedInstallScriptPackages.get(packagePathKey);

      if (!allowed || allowed.version !== details.version) {
        unexpectedInstallScripts.push(`${packagePathKey}@${details.version ?? "unknown"}`);
      } else {
        allowedInstallScripts.push({
          package: packagePathKey,
          reason: allowed.reason,
          version: details.version
        });
      }
    }
  }

  return {
    allowedInstallScripts,
    blocked: {
      bundledPackages,
      externalDirectSpecs,
      missingIntegrity,
      missingResolved,
      nonRegistryResolved,
      unexpectedInstallScripts
    },
    packageCount: packageEntries.length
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
    secopsDoc,
    tabletopDrill,
    productionRunbooks
  ] = await Promise.all([
    readText(packagePath),
    readText(packageLockPath),
    readText(workflowPath),
    readText(readinessPath),
    readText(baselinePath),
    readText(deploymentPath),
    readText(secopsDocPath),
    readText(tabletopDrillPath),
    readText(productionRunbooksPath)
  ]);
  const results = [];

  const requiredFiles = [
    ["package.json", packageContents],
    ["package-lock.json", packageLockContents],
    [".github/workflows/enterprise-readiness.yml", workflow],
    ["scripts/verify/enterprise-production-readiness.mjs", readiness],
    ["docs/enterprise-security-baseline.md", baseline],
    ["docs/enterprise-deployment.md", deployment],
    ["docs/enterprise-secops-provenance.md", secopsDoc],
    ["docs/enterprise-tabletop-incident-drill.json", tabletopDrill],
    ["docs/enterprise-production-runbooks.json", productionRunbooks],
    ["scripts/verify/enterprise-sast-sarif-contract.mjs", await readText(sastSarifVerifierPath)],
    ["scripts/verify/enterprise-signed-artifacts-contract.mjs", await readText(signedArtifactsVerifierPath)],
    [
      "scripts/verify/cloudflare-protected-deployment-contract.mjs",
      await readText(cloudflareProtectedDeploymentVerifierPath)
    ]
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

  const lockfilePolicy = packageJson && packageLock
    ? lockfilePolicyEvidence(packageJson, packageLock)
    : undefined;
  const lockfileBlocked = lockfilePolicy?.blocked;

  pushResult(
    results,
    "dependency-lockfile-integrity-policy",
    "Package lockfile uses registry tarballs with SRI integrity and reviewed install scripts",
    Boolean(
      lockfilePolicy &&
        lockfileBlocked?.missingIntegrity.length === 0 &&
        lockfileBlocked?.missingResolved.length === 0 &&
        lockfileBlocked?.nonRegistryResolved.length === 0 &&
        lockfileBlocked?.externalDirectSpecs.length === 0 &&
        lockfileBlocked?.bundledPackages.length === 0 &&
        lockfileBlocked?.unexpectedInstallScripts.length === 0
    ),
    {
      allowedInstallScripts: lockfilePolicy?.allowedInstallScripts ?? [],
      blocked: lockfileBlocked,
      packageCount: lockfilePolicy?.packageCount ?? 0
    }
  );

  pushResult(
    results,
    "sast-sarif-package-wiring",
    "Package scripts and dev dependencies generate enterprise SAST SARIF",
    Boolean(
      packageJson?.scripts?.["verify:enterprise-sast-sarif"] ===
        "node scripts/verify/enterprise-sast-sarif-contract.mjs" &&
        packageJson?.devDependencies?.["@microsoft/eslint-formatter-sarif"]
    ),
    {
      formatterVersion: packageJson?.devDependencies?.["@microsoft/eslint-formatter-sarif"],
      script: packageJson?.scripts?.["verify:enterprise-sast-sarif"]
    }
  );

  pushResult(
    results,
    "security-scanner-cli-package-wiring",
    "Package scripts run Semgrep, Gitleaks, and OSV scanner CLI evidence",
    Boolean(
      packageJson?.scripts?.["scan:security"] ===
        "node scripts/verify/enterprise-security-scanner-cli-contract.mjs" &&
        packageJson?.scripts?.["verify:enterprise-security-scanner-cli"] ===
          "node scripts/verify/enterprise-security-scanner-cli-contract.mjs"
    ),
    {
      scanScript: packageJson?.scripts?.["scan:security"],
      verifyScript: packageJson?.scripts?.["verify:enterprise-security-scanner-cli"]
    }
  );

  pushResult(
    results,
    "signed-artifact-package-wiring",
    "Package scripts expose enterprise signed deployment artifact enforcement",
    packageJson?.scripts?.["verify:enterprise-signed-artifacts"] ===
      "node scripts/verify/enterprise-signed-artifacts-contract.mjs",
    {
      script: packageJson?.scripts?.["verify:enterprise-signed-artifacts"]
    }
  );

  pushResult(
    results,
    "cloudflare-protected-deployment-package-wiring",
    "Package scripts expose protected Cloudflare deployment evidence enforcement",
    packageJson?.scripts?.["verify:cloudflare-protected-deployment"] ===
      "node scripts/verify/cloudflare-protected-deployment-contract.mjs",
    {
      script: packageJson?.scripts?.["verify:cloudflare-protected-deployment"]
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
    "npm run verify:enterprise-sast-sarif",
    "npm run scan:security",
    "scripts/ci/install-security-scanners.sh",
    "npm run verify:cloudflare-protected-deployment",
    "npm run verify:enterprise-tabletop-incident-drill",
    "npm run audit",
    "Run enterprise unit regression suite",
    "Run enterprise smoke evidence",
    "Run production PostgreSQL readiness gate",
    "node scripts/verify/enterprise-production-readiness.mjs --include-postgres",
    "actions/upload-artifact@v4",
    "github/codeql-action/upload-sarif@v4",
    "actions/attest@v4",
    "security-events: write",
    "id-token: write",
    "attestations: write",
    "sarif_file: work/enterprise-sast-eslint.sarif",
    "category: digentra-enterprise-eslint-sast",
    "subject-path: work/enterprise-signed-artifacts-report.json",
    "environment: cloudflare-production",
    "npm run verify:cloudflare-deployment",
    "npm run verify:cloudflare-api-worker",
    "npm run verify:cloudflare-hyperdrive-live",
    "./node_modules/.bin/wrangler versions upload cloudflare/edge-router.ts --env production --name \"$CLOUDFLARE_WORKER_NAME\" --dry-run --outdir work/cloudflare-worker-dry-run",
    "./node_modules/.bin/wrangler deployments status --env production --name \"$CLOUDFLARE_WORKER_NAME\" --json",
    "enterprise-sast-sarif-reports",
    "enterprise-security-scanner-cli-reports",
    "work/enterprise-security-scanner-cli-report.json",
    "work/enterprise-gitleaks-report.json",
    "work/enterprise-osv-scanner-report.json",
    "enterprise-signed-artifact-reports",
    "cloudflare-protected-deployment-evidence",
    "enterprise-readiness-reports",
    "work/enterprise-signed-artifacts-report.json",
    "work/cloudflare-protected-deployment-report.json",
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

  const sastSarifWorkflow = validateSastSarifWorkflow(workflow);

  pushResult(
    results,
    "sast-sarif-code-scanning-upload",
    "CI uploads enterprise SAST SARIF to GitHub code scanning with scoped permissions",
    sastSarifWorkflow.valid,
    {
      missing: sastSarifWorkflow.missing,
      path: path.relative(rootDir, workflowPath)
    }
  );

  const signedArtifactWorkflow = validateSignedArtifactWorkflow(workflow);

  pushResult(
    results,
    "signed-artifact-attestation-wiring",
    "CI signs enterprise deployment artifact evidence with GitHub artifact attestations",
    signedArtifactWorkflow.valid,
    {
      missing: signedArtifactWorkflow.missing,
      path: path.relative(rootDir, workflowPath)
    }
  );

  const cloudflareProtectedDeploymentWorkflow =
    validateCloudflareProtectedDeploymentWorkflow(workflow);

  pushResult(
    results,
    "cloudflare-protected-deployment-wiring",
    "CI exposes protected Cloudflare production deployment evidence workflow",
    cloudflareProtectedDeploymentWorkflow.valid,
    {
      missing: cloudflareProtectedDeploymentWorkflow.missing,
      path: path.relative(rootDir, workflowPath)
    }
  );

  const readinessMissing = missingTokens(readiness, [
    "verify:enterprise-sast-sarif",
    "enterprise-sast-sarif",
    "scan:security",
    "enterprise-security-scanner-cli",
    "verify:enterprise-signed-artifacts",
    "enterprise-signed-artifacts",
    "verify:enterprise-secops-provenance",
    "enterprise-secops-provenance",
    "verify:cloudflare-protected-deployment",
    "cloudflare-protected-deployment",
    "verify:enterprise-tabletop-incident-drill",
    "enterprise-tabletop-incident-drill",
    "Enterprise SAST SARIF generation and code scanning upload evidence",
    "Enterprise security scanner CLI gate for Semgrep, Gitleaks, and OSV",
    "Enterprise signed deployment artifact evidence and attestation policy",
    "Cloudflare protected production deployment evidence",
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

  let tabletopDrillValidation = {
    secretFindings: [],
    valid: false,
    violations: ["tabletop_incident_drill_manifest_unreadable"]
  };
  if (tabletopDrill) {
    try {
      tabletopDrillValidation = validateTabletopIncidentDrillManifest(
        JSON.parse(tabletopDrill)
      );
    } catch (error) {
      tabletopDrillValidation = {
        secretFindings: [],
        valid: false,
        violations: [`tabletop_incident_drill_manifest_parse_failed:${error.message}`]
      };
    }
  }

  pushResult(
    results,
    "tabletop-incident-drill-operational-evidence",
    "Quarterly tabletop incident drill is current and tied to operational evidence",
    tabletopDrillValidation.valid,
    {
      cadenceDays: tabletopDrillValidation.cadenceDays,
      conductedAt: tabletopDrillValidation.conductedAt,
      evidencePath: path.relative(rootDir, tabletopDrillPath),
      nextDueAt: tabletopDrillValidation.nextDueAt,
      secretFindings: tabletopDrillValidation.secretFindings,
      violations: tabletopDrillValidation.violations
    }
  );

  let productionRunbooksValidation = {
    issues: ["production_runbooks_catalog_unreadable"],
    status: "invalid"
  };
  if (productionRunbooks) {
    try {
      productionRunbooksValidation = validateProductionRunbooksCatalog(
        JSON.parse(productionRunbooks)
      );
    } catch (error) {
      productionRunbooksValidation = {
        issues: [`production_runbooks_catalog_parse_failed:${error.message}`],
        status: "invalid"
      };
    }
  }

  pushResult(
    results,
    "production-runbooks-operational-evidence",
    "Production runbooks cover deploy, rollback, restore, incident, secrets, AI outage, and tenant isolation",
    productionRunbooksValidation.status === "valid",
    {
      evidencePath: path.relative(rootDir, productionRunbooksPath),
      issues: productionRunbooksValidation.issues,
      requiredRunbookCount: productionRunbooksValidation.requiredRunbookCount,
      runbookCount: productionRunbooksValidation.runbookCount
    }
  );

  const baselineMissing = missingTokens(baseline, [
    "npm run verify:enterprise-secops-provenance",
    "npm run verify:enterprise-sast-sarif",
    "npm run scan:security",
    "npm run verify:enterprise-signed-artifacts",
    "npm run verify:cloudflare-protected-deployment",
    "npm run verify:enterprise-production-runbooks",
    "CI/CD SecOps provenance",
    "SAST/SARIF code scanning",
    "security scanner CLI",
    "signed deployment artifact enforcement",
    "Cloudflare protected production deployment evidence",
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
    "npm run verify:enterprise-sast-sarif",
    "npm run scan:security",
    "npm run verify:enterprise-signed-artifacts",
    "npm run verify:cloudflare-protected-deployment",
    "npm run verify:enterprise-tabletop-incident-drill",
    "npm run verify:enterprise-production-runbooks",
    "npm run verify:enterprise-production-runbooks",
    "enterprise-secops-provenance-report.json",
    "enterprise-sast-sarif-report.json",
    "enterprise-sast-eslint.sarif",
    "enterprise-security-scanner-cli-report.json",
    "enterprise-gitleaks-report.json",
    "enterprise-osv-scanner-report.json",
    "enterprise-signed-artifacts-report.json",
    "cloudflare-protected-deployment-report.json",
    "CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE_PATH",
    "ENTERPRISE_SIGNED_ARTIFACT_EVIDENCE_PATH",
    "enterprise-secops-sbom.json",
    "enterprise-tabletop-incident-drill-report.json",
    "enterprise-production-runbooks-report.json",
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
    "Lockfile Integrity Policy",
    "Artifact Provenance",
    "SAST/SARIF Code Scanning",
    "Security Scanner CLI",
    "Signed Deployment Artifact Enforcement",
    "Cloudflare Protected Deployment Evidence",
    "Security Review Checklist",
    "Incident Drill Checklist",
    "npm run verify:enterprise-secops-provenance",
    "npm run verify:enterprise-sast-sarif",
    "npm run scan:security",
    "npm run verify:enterprise-signed-artifacts",
    "npm run verify:cloudflare-protected-deployment",
    "npm run verify:enterprise-tabletop-incident-drill",
    "github/codeql-action/upload-sarif@v4",
    "actions/attest@v4",
    "ENTERPRISE_SIGNED_ARTIFACT_EVIDENCE_PATH",
    "CLOUDFLARE_PROTECTED_DEPLOYMENT_EVIDENCE_PATH",
    "work/enterprise-sast-eslint.sarif",
    "work/enterprise-sast-sarif-report.json",
    "work/enterprise-security-scanner-cli-report.json",
    "work/enterprise-gitleaks-report.json",
    "work/enterprise-osv-scanner-report.json",
    "work/enterprise-signed-artifacts-report.json",
    "work/cloudflare-protected-deployment-report.json",
    "docs/enterprise-tabletop-incident-drill.json",
    "docs/enterprise-production-runbooks.json",
    "work/enterprise-production-runbooks-report.json",
    "enterprise_incident",
    "database promotion evidence packet",
    "backup key custody evidence",
    "lockfile integrity policy has no blocked findings",
    "work/enterprise-database-promotion-evidence-report.json",
    "work/enterprise-backup-key-custody-evidence.json",
    "work/enterprise-backup-key-custody-report.json",
    "work/enterprise-auth-key-custody-evidence.json",
    "work/enterprise-auth-key-custody-report.json"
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
    tabletopIncidentDrill: {
      cadenceDays: tabletopDrillValidation.cadenceDays,
      conductedAt: tabletopDrillValidation.conductedAt,
      nextDueAt: tabletopDrillValidation.nextDueAt,
      valid: tabletopDrillValidation.valid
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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
