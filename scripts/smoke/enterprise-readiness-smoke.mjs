import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rootDir } from "./enterprise-smoke-utils.mjs";

const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
const reportPath = path.join(rootDir, "work", "enterprise-readiness-report.json");

const gates = [
  {
    category: "runtime",
    name: "state-lock",
    script: "smoke:enterprise-state-lock",
    title: "Concurrent enterprise state file locking"
  },
  {
    category: "runtime",
    name: "state-recovery",
    script: "smoke:enterprise-state-recovery",
    title: "Enterprise state backup recovery"
  },
  {
    category: "runtime",
    name: "runtime-config",
    script: "smoke:enterprise-config",
    title: "Production runtime configuration guard"
  },
  {
    category: "security",
    name: "audit-integrity",
    script: "smoke:enterprise-audit",
    title: "Tamper-evident audit chain"
  },
  {
    category: "security",
    name: "rate-limit",
    script: "smoke:enterprise-rate-limit",
    title: "API rate limiting"
  },
  {
    category: "security",
    name: "rbac",
    script: "smoke:enterprise-rbac",
    title: "RBAC and tenant isolation"
  },
  {
    category: "security",
    name: "access-review",
    script: "smoke:enterprise-access-review",
    title: "Access review recertification"
  },
  {
    category: "security",
    name: "access-review-readiness",
    script: "smoke:enterprise-access-review-readiness",
    title: "Access review procurement hardening"
  },
  {
    category: "security",
    name: "ai-safety-readiness",
    script: "smoke:enterprise-ai-safety-readiness",
    title: "AI safety procurement hardening"
  },
  {
    category: "identity",
    name: "sso-mapping",
    script: "smoke:enterprise-sso-mapping",
    title: "SSO claim mapping and session exchange"
  },
  {
    category: "identity",
    name: "sso-readiness",
    script: "smoke:enterprise-sso-readiness",
    title: "Staff SSO readiness hardening"
  },
  {
    category: "identity",
    name: "idp-directory",
    script: "smoke:enterprise-idp-directory",
    title: "IdP directory sync and deprovision reconciliation"
  },
  {
    category: "identity",
    name: "idp-automation",
    script: "smoke:enterprise-idp-automation",
    title: "Signed IdP webhook and scheduled directory sync"
  },
  {
    category: "identity",
    name: "idp-readiness",
    script: "smoke:enterprise-idp-readiness",
    title: "IdP directory reconciliation readiness"
  },
  {
    category: "security",
    name: "trust-evidence",
    script: "smoke:enterprise-trust-evidence",
    title: "Enterprise trust evidence bundle"
  },
  {
    category: "compliance",
    name: "legal-privacy",
    script: "smoke:enterprise-legal-privacy",
    title: "Legal and privacy procurement readiness"
  },
  {
    category: "compliance",
    name: "accessibility",
    script: "smoke:enterprise-accessibility",
    title: "Accessibility and inclusion procurement readiness"
  },
  {
    category: "compliance",
    name: "procurement",
    script: "smoke:enterprise-procurement",
    title: "District procurement readiness packet"
  },
  {
    category: "operations",
    name: "support-sla",
    script: "smoke:enterprise-support-sla",
    title: "Support SLA and response evidence"
  },
  {
    category: "operations",
    name: "service-health",
    script: "smoke:enterprise-service-health",
    title: "Platform service health and observability"
  },
  {
    category: "operations",
    name: "launch-readiness",
    script: "smoke:enterprise-launch-readiness",
    title: "Launch readiness procurement hardening"
  },
  {
    category: "operations",
    name: "launch-approval",
    script: "smoke:enterprise-launch-approval",
    title: "Tenant activation and launch approval sign-off"
  },
  {
    category: "operations",
    name: "adoption-readiness",
    script: "smoke:enterprise-adoption-readiness",
    title: "Customer success adoption readiness"
  },
  {
    category: "operations",
    name: "renewal-readiness",
    script: "smoke:enterprise-renewal-readiness",
    title: "Renewal evidence readiness and exports"
  },
  {
    category: "compliance",
    name: "evidence-bundle",
    script: "smoke:enterprise-evidence-bundle",
    title: "Enterprise evidence bundle export"
  },
  {
    category: "operations",
    name: "continuity",
    script: "smoke:enterprise-continuity",
    title: "Backup and restore continuity evidence"
  },
  {
    category: "operations",
    name: "incident-response",
    script: "smoke:enterprise-incident",
    title: "Incident response and runbook evidence"
  },
  {
    category: "identity",
    name: "session",
    script: "smoke:enterprise-session",
    title: "Enterprise session enforcement"
  },
  {
    category: "identity",
    name: "deprovisioning",
    script: "smoke:enterprise-deprovisioning",
    title: "User deprovisioning controls"
  },
  {
    category: "compliance",
    name: "policy",
    script: "smoke:enterprise-policy",
    title: "Policy remediation lifecycle"
  },
  {
    category: "compliance",
    name: "policy-readiness",
    script: "smoke:enterprise-policy-readiness",
    title: "Policy remediation procurement hardening"
  },
  {
    category: "governance",
    name: "roster",
    script: "smoke:enterprise-roster",
    title: "Roster provisioning idempotency"
  },
  {
    category: "governance",
    name: "data",
    script: "smoke:enterprise-data",
    title: "Data governance and subject requests"
  },
  {
    category: "governance",
    name: "data-governance-readiness",
    script: "smoke:enterprise-data-governance-readiness",
    title: "Data governance procurement hardening"
  },
  {
    category: "delivery",
    name: "lms-readiness",
    script: "smoke:enterprise-lms-readiness",
    title: "LMS sync readiness hardening"
  },
  {
    category: "delivery",
    name: "assignment",
    script: "smoke:enterprise-assignment",
    title: "Assignment delivery controls"
  },
  {
    category: "delivery",
    name: "learning-lifecycle",
    script: "smoke:enterprise-learning-lifecycle",
    title: "Assignment, student submission, and review lifecycle"
  },
  {
    category: "delivery",
    name: "template-assignment-lineage",
    script: "smoke:enterprise-template-assignment-lineage",
    title: "Template assignment lineage and LMS sync"
  },
  {
    category: "ai-governance",
    name: "ai-ledger",
    script: "smoke:enterprise-ai-ledger",
    title: "AI provider model registry and generation ledger"
  },
  {
    category: "ai-governance",
    name: "ai-policy-preflight",
    script: "smoke:enterprise-ai-policy-preflight",
    title: "AI generation policy preflight and policy decision ledger"
  },
  {
    category: "ai-governance",
    name: "ai-provider-governance",
    script: "smoke:enterprise-ai-provider-governance",
    title: "AI provider credentials, model approval, and budget guardrails"
  },
  {
    category: "ai-governance",
    name: "ai-media-webhook",
    script: "smoke:enterprise-ai-media-webhook",
    title: "AI media webhook, asset ledger, and outbox"
  },
  {
    category: "ai-governance",
    name: "ai-media-storage",
    script: "smoke:enterprise-ai-media-storage",
    title: "AI media signed storage access and lifecycle controls"
  },
  {
    category: "ai-governance",
    name: "ai-outbox-dispatcher",
    script: "smoke:enterprise-ai-outbox-dispatcher",
    title: "AI outbox dispatcher retry and dead-letter controls"
  },
  {
    category: "ai-governance",
    name: "ai-operations-console",
    script: "smoke:enterprise-ai-operations-console",
    title: "AI operations console routes and outbox actions"
  }
];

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
      // Keep scanning backward; npm banners and stack traces may contain braces.
    }
  }

  return undefined;
}

function runGate(gate) {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const child = spawn(npmCommand, ["run", gate.script], {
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
      const parsedResult = extractLastJsonObject(stdout);
      const durationMs = Date.now() - startedAt;
      const passed = code === 0 && !spawnError;

      resolve({
        category: gate.category,
        durationMs,
        exitCode: code,
        name: gate.name,
        parsedResult,
        script: gate.script,
        signal,
        status: passed ? "passed" : "failed",
        stderrExcerpt: excerpt(stderr),
        stdoutExcerpt: excerpt(stdout),
        title: gate.title,
        ...(spawnError ? { error: spawnError.message } : {})
      });
    });
  });
}

export async function runEnterpriseSmokeReadiness({ print = true } = {}) {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const results = [];

  for (const gate of gates) {
    results.push(await runGate(gate));
  }

  const failed = results.filter((result) => result.status !== "passed");
  const report = {
    generatedAt: new Date().toISOString(),
    gates: results,
    ok: failed.length === 0,
    reportPath,
    summary: {
      failed: failed.length,
      passed: results.length - failed.length,
      total: results.length
    }
  };

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

  if (print) {
    console.log(
      JSON.stringify(
        {
          ok: report.ok,
          reportPath,
          checks: results.map((result) => ({
            durationMs: result.durationMs,
            name: result.name,
            script: result.script,
            status: result.status
          }))
        },
        null,
        2
      )
    );
  }

  return report;
}

async function main() {
  const report = await runEnterpriseSmokeReadiness();

  if (!report.ok) {
    process.exitCode = 1;
  }
}

const cliPath = process.argv[1] ? path.resolve(process.argv[1]) : "";

if (cliPath && fileURLToPath(import.meta.url) === cliPath) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
