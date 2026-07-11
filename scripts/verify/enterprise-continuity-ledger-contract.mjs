import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = process.cwd();
const docPath = path.join(rootDir, "docs", "enterprise-security-baseline.md");
const hardeningLedgerPath = path.join(rootDir, "docs", "enterprise-hardening-ledger.md");
const changeLogRoot = path.join(rootDir, "docs", "enterprise-change-log");
const packagePath = path.join(rootDir, "package.json");
const readinessPath = path.join(rootDir, "scripts", "verify", "enterprise-production-readiness.mjs");
const deploymentDocPath = path.join(rootDir, "docs", "enterprise-deployment.md");
const reportPath = path.join(rootDir, "work", "enterprise-continuity-ledger-report.json");
const inspectedCommitLimit = Number.parseInt(process.env.ENTERPRISE_LEDGER_COMMIT_LIMIT || "60", 10);

const resumeProtocolTokens = [
  "## Active Resume Protocol",
  "`git status --short`",
  "`git log --oneline -8`",
  "`npm run verify:enterprise-security-baseline`",
  "`npm run verify:enterprise-documentation-architecture`",
  "`npm run verify:enterprise-continuity-ledger`",
  "Next Enterprise Backlog",
  "Newest user request wins"
];

const materialPathPatterns = [
  /^\.env(\.|$)/,
  /^\.agents\//,
  /^\.codex\//,
  /^\.dockerignore$/,
  /^\.github\//,
  /^\.gitignore$/,
  /^\.gitleaksignore$/,
  /^\.npmrc$/,
  /^AGENTS\.md$/,
  /^Digentra Classroom\.md$/,
  /^app(?:\.config\.(?:[cm]?[jt]s)|\.json)$/,
  /^assets\//,
  /^babel\.config\.(?:[cm]?[jt]s)$/,
  /^docker-compose(?:\.[^/]+)?\.ya?ml$/,
  /^Dockerfile(?:\..+)?$/,
  /^eas\.json$/,
  /^eslint\.config\.(?:[cm]?[jt]s)$/,
  /^metro\.config\.(?:[cm]?[jt]s)$/,
  /^package(-lock)?\.json$/,
  /^skills-lock\.json$/,
  /^tsconfig(?:\.[^/]+)?\.json$/,
  /^vitest\.config\.(?:[cm]?[jt]s)$/,
  /^wrangler(?:\.[^/]+)?\.jsonc$/,
  /^cloudflare\//,
  /^docs\/enterprise-/,
  /^docs\/product\//,
  /^docs\/openapi\/enterprise-api\.openapi\.json$/,
  /^scripts\//,
  /^server\//,
  /^src\//,
  /^tests?\//
];

const ignoredLedgerOnlyFiles = new Set([
  "docs/enterprise-hardening-ledger.md",
  "docs/enterprise-security-baseline.md",
  "docs/enterprise-documentation-architecture.md"
]);

function runGit(args) {
  const result = spawnSync("git", args, {
    cwd: rootDir,
    encoding: "utf8",
    maxBuffer: 1024 * 1024 * 8
  });

  if (result.status !== 0) {
    throw new Error(
      `git ${args.join(" ")} failed: ${result.stderr || result.stdout || "unknown error"}`
    );
  }

  return result.stdout;
}

function pushResult(results, name, title, passed, details = {}) {
  results.push({
    details,
    name,
    status: passed ? "passed" : "failed",
    title
  });
}

export function isMaterialPath(filePath) {
  return materialPathPatterns.some((pattern) => pattern.test(filePath));
}

export function isLedgerOnlyCommit(files) {
  return files.length > 0 && files.every(
    (filePath) =>
      ignoredLedgerOnlyFiles.has(filePath) ||
      filePath === "docs/enterprise-change-log/README.md" ||
      /^docs\/enterprise-change-log\/\d{4}\/\d{2}\/\d{4}-\d{2}-\d{2}\.md$/.test(filePath)
  );
}

function isDirectRun() {
  return Boolean(process.argv[1]) && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
}

function parseRecentCommits() {
  const rawLog = runGit(["log", `-${inspectedCommitLimit}`, "--format=%H%x00%s"]);

  return rawLog
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [hash, subject = ""] = line.split("\u0000");
      const rawFiles = runGit(["show", "--pretty=format:", "--name-only", hash]);
      const files = rawFiles
        .split("\n")
        .map((filePath) => filePath.trim())
        .filter(Boolean);

      return {
        files,
        hash,
        materialFiles: files.filter(isMaterialPath),
        shortHash: hash.slice(0, 7),
        subject
      };
    });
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

async function readDailyChangeLogs(directory) {
  const sources = [];
  const entries = await fs.readdir(directory, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      sources.push(...await readDailyChangeLogs(absolutePath));
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      sources.push(await readText(absolutePath) ?? "");
    }
  }
  return sources;
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const [doc, hardeningLedger, dailyChangeLogs, packageJsonText, readiness, deploymentDoc] = await Promise.all([
    readText(docPath),
    readText(hardeningLedgerPath),
    readDailyChangeLogs(changeLogRoot),
    readText(packagePath),
    readText(readinessPath),
    readText(deploymentDocPath)
  ]);

  const results = [];
  const packageJson = packageJsonText ? JSON.parse(packageJsonText) : undefined;
  const commits = parseRecentCommits();
  const materialCommits = commits.filter(
    (commit) => commit.materialFiles.length > 0 && !isLedgerOnlyCommit(commit.files)
  );
  const continuitySource = [doc ?? "", hardeningLedger ?? "", ...dailyChangeLogs].join("\n");
  const missingLedgerEntries = materialCommits.filter(
    (commit) => !continuitySource.includes(`\`${commit.shortHash}\``)
  );
  const missingResumeTokens = resumeProtocolTokens.filter((token) => !doc?.includes(token));

  pushResult(results, "baseline-doc-exists", "Enterprise ledger document exists", Boolean(doc), {
    path: docPath
  });

  pushResult(
    results,
    "resume-protocol-documented",
    "Enterprise ledger documents the cold-context resume protocol",
    Boolean(doc) && missingResumeTokens.length === 0,
    {
      missingResumeTokens
    }
  );

  pushResult(
    results,
    "recent-material-commits-logged",
    "Recent material enterprise commits are recorded in the delivery ledger",
    missingLedgerEntries.length === 0,
    {
      inspectedCommitLimit,
      missingLedgerEntries: missingLedgerEntries.map((commit) => ({
        files: commit.materialFiles,
        hash: commit.shortHash,
        subject: commit.subject
      }))
    }
  );

  pushResult(
    results,
    "package-script-exists",
    "package.json exposes the enterprise continuity ledger contract",
    packageJson?.scripts?.["verify:enterprise-continuity-ledger"] ===
      "node scripts/verify/enterprise-continuity-ledger-contract.mjs",
    {
      actualCommand: packageJson?.scripts?.["verify:enterprise-continuity-ledger"]
    }
  );

  const documentationArchitecture = spawnSync(
    "npm",
    ["run", "verify:enterprise-documentation-architecture"],
    {
      cwd: rootDir,
      encoding: "utf8",
      timeout: 120_000
    }
  );
  pushResult(
    results,
    "documentation-architecture-valid",
    "Daily documentation architecture passes its fail-closed contract",
    documentationArchitecture.status === 0 &&
      !documentationArchitecture.error &&
      !documentationArchitecture.signal,
    {
      exitCode: documentationArchitecture.status,
      signal: documentationArchitecture.signal,
      stderrTail: documentationArchitecture.stderr?.slice(-4000),
      stdoutTail: documentationArchitecture.stdout?.slice(-4000)
    }
  );

  pushResult(
    results,
    "production-readiness-requires-ledger",
    "Production readiness gate runs the enterprise continuity ledger contract",
    Boolean(
      readiness?.includes("verify:enterprise-continuity-ledger") &&
        readiness.includes("enterprise-continuity-ledger")
    ),
    {
      path: readinessPath
    }
  );

  pushResult(
    results,
    "deployment-doc-links-ledger",
    "Enterprise deployment runbook references the continuity ledger gate",
    Boolean(
      deploymentDoc?.includes("verify:enterprise-continuity-ledger") &&
        deploymentDoc.includes("cold-context resume") &&
        deploymentDoc.includes("protocol")
    ),
    {
      path: deploymentDocPath
    }
  );

  const failed = results.filter((result) => result.status !== "passed");
  const report = {
    generatedAt: new Date().toISOString(),
    ok: failed.length === 0,
    reportPath,
    results,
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

if (isDirectRun()) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
