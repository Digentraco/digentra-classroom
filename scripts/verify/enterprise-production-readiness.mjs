import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
const reportPath = path.join(rootDir, "work", "enterprise-production-readiness-report.json");
const includeAudit = process.argv.includes("--include-audit");

const baseChecks = [
  {
    command: ["run", "typecheck"],
    name: "typecheck",
    required: true,
    title: "TypeScript type safety"
  },
  {
    command: ["run", "lint"],
    name: "lint",
    required: true,
    title: "ESLint code quality"
  },
  {
    command: ["run", "verify:enterprise-api-contract"],
    name: "enterprise-api-contract",
    required: true,
    title: "Enterprise API contract coverage"
  },
  {
    command: ["run", "verify:enterprise-route-auth"],
    name: "enterprise-route-auth",
    required: true,
    title: "Enterprise API authorization coverage"
  },
  {
    command: ["run", "verify:enterprise-db"],
    name: "enterprise-db",
    required: true,
    title: "Enterprise database readiness"
  },
  {
    command: ["run", "smoke:enterprise"],
    name: "enterprise-smoke",
    required: true,
    title: "Enterprise smoke gates"
  }
];

const auditCheck = {
  command: ["run", "audit"],
  name: "npm-audit",
  required: true,
  title: "Dependency vulnerability audit"
};

function excerpt(value, limit = 4_000) {
  if (!value) {
    return "";
  }

  return value.length > limit ? value.slice(-limit) : value;
}

function extractLastJsonObject(output) {
  const starts = [];

  for (let index = output.indexOf("{"); index !== -1; index = output.indexOf("{", index + 1)) {
    starts.push(index);
  }

  for (const start of starts.reverse()) {
    try {
      return JSON.parse(output.slice(start).trim());
    } catch {
      // Keep scanning backward; npm banners and command output may contain braces.
    }
  }

  return undefined;
}

function runCheck(check) {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const child = spawn(npmCommand, check.command, {
      cwd: rootDir,
      env: {
        ...process.env,
        FORCE_COLOR: "0"
      },
      stdio: ["ignore", "pipe", "pipe"]
    });

    let stdout = "";
    let stderr = "";
    let spawnError;

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("error", (error) => {
      spawnError = error;
    });

    child.on("close", (code, signal) => {
      const passed = code === 0 && !spawnError;

      resolve({
        command: [npmCommand, ...check.command].join(" "),
        durationMs: Date.now() - startedAt,
        exitCode: code,
        name: check.name,
        parsedResult: extractLastJsonObject(stdout),
        required: check.required,
        signal,
        status: passed ? "passed" : "failed",
        stderrExcerpt: excerpt(stderr),
        stdoutExcerpt: excerpt(stdout),
        title: check.title,
        ...(spawnError ? { error: spawnError.message } : {})
      });
    });
  });
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const checks = includeAudit ? [...baseChecks, auditCheck] : baseChecks;
  const results = [];

  for (const check of checks) {
    results.push(await runCheck(check));
  }

  if (!includeAudit) {
    results.push({
      command: `${npmCommand} run audit`,
      durationMs: 0,
      name: auditCheck.name,
      reason: "Run npm run verify:enterprise:audit when registry access is available.",
      required: false,
      status: "skipped",
      title: auditCheck.title
    });
  }

  const failedRequired = results.filter(
    (result) => result.required && result.status !== "passed"
  );
  const report = {
    generatedAt: new Date().toISOString(),
    includeAudit,
    ok: failedRequired.length === 0,
    reportPath,
    results,
    summary: {
      failedRequired: failedRequired.length,
      passed: results.filter((result) => result.status === "passed").length,
      skipped: results.filter((result) => result.status === "skipped").length,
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
          durationMs: result.durationMs,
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
