import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { buildReleaseProvenance } from "../lib/releaseProvenance.mjs";

export const PRODUCTION_RUNBOOKS_SCHEMA =
  "digentra-enterprise-production-runbooks-v1";
export const DEFAULT_PRODUCTION_RUNBOOKS_PATH =
  "docs/enterprise-production-runbooks.json";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-production-runbooks-report.json");

const requiredRunbooks = new Map([
  [
    "production-deploy",
    [
      "npm run verify:enterprise:production-release",
      "npm run deploy:cloudflare-api:dry-run",
      "npm run cloudflare:live-edge:evidence:collect",
      "npm run verify:cloudflare-protected-deployment"
    ]
  ],
  [
    "production-rollback",
    [
      "wrangler versions deploy --config wrangler.api.jsonc --env production",
      "npm run verify:cloudflare-live-edge-evidence:env",
      "npm run verify:enterprise-runtime-e2e-evidence:env"
    ]
  ],
  [
    "database-restore",
    [
      "npm run verify:enterprise-database-provider-recovery-evidence",
      "npm run verify:enterprise-backup-key-custody:env",
      "npm run db:restore-drill -- --require-encrypted-backup",
      "npm run db:archive-ops-evidence"
    ]
  ],
  [
    "incident-response",
    [
      "npm run verify:enterprise-tabletop-incident-drill",
      "npm run smoke:enterprise-incident",
      "npm run smoke:enterprise-audit",
      "npm run verify:enterprise-secops-provenance"
    ]
  ],
  [
    "secret-rotation",
    [
      "npm run verify:enterprise-production-config:env",
      "npm run verify:enterprise-provider-credential-rotation",
      "npm run verify:enterprise-backup-key-custody:env"
    ]
  ],
  [
    "ai-provider-outage",
    [
      "npm run verify:enterprise-ai-provider-resilience",
      "npm run verify:enterprise-ai-worker",
      "npm run verify:enterprise-ai-eval-failover",
      "npm run db:archive-ai-ops-evidence"
    ]
  ],
  [
    "tenant-isolation-response",
    [
      "npm run verify:enterprise-object-auth",
      "npm run verify:enterprise-route-auth",
      "npm run verify:enterprise-session-authority-live-evidence:env",
      "npm run verify:enterprise-database-credential-isolation-live-evidence:env"
    ]
  ]
]);

const allowedSeverity = new Set(["sev1", "sev2", "sev3"]);
const allowedOwnerRoles = new Set([
  "ai-operations-owner",
  "database-owner",
  "engineering-owner",
  "operations-owner",
  "security-owner"
]);
const requiredTopLevelApproverRoles = new Set([
  "engineering-owner",
  "operations-owner",
  "security-owner"
]);

const secretKeyPattern =
  /(?:authorization|bearer|connection[_-]?string|database[_-]?url|dsn|endpoint|host(?:name)?|password|private[_-]?key|raw[_-]?key|plaintext|plain[_-]?text|secret|token|uri|url)$/iu;
const secretValuePatterns = [
  /postgres(?:ql)?:\/\/[^\s"']+/iu,
  /\bbearer\s+[a-z0-9._~+/=-]+/iu,
  /\bdop_v1_[a-z0-9_-]+/iu,
  /\bsk-[a-z0-9_-]+/iu,
  /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/u,
  /(?:127\.0\.0\.1|localhost)/iu,
  /DATABASE_BACKUP_ENCRYPTION_KEY\s*=/u,
  /OPENAI_API_KEY\s*=/u,
  /GEMINI_API_KEY\s*=/u,
  /FAL_KEY\s*=/u
];
const placeholderPattern = /\b(?:TODO|TBD|FIXME|CHANGEME|placeholder)\b/iu;

function isObject(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function parseTimestamp(value) {
  if (typeof value !== "string" || !value.trim()) {
    return undefined;
  }

  const timestampMs = Date.parse(value);

  if (!Number.isFinite(timestampMs)) {
    return undefined;
  }

  return {
    iso: new Date(timestampMs).toISOString(),
    timestampMs
  };
}

function positiveInteger(value) {
  const parsed = Number(value);

  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function daysBetween(later, earlier) {
  return (later.timestampMs - earlier.timestampMs) / (24 * 60 * 60 * 1000);
}

function collectStrings(value, strings = []) {
  if (Array.isArray(value)) {
    value.forEach((item) => collectStrings(item, strings));
    return strings;
  }

  if (!isObject(value)) {
    if (typeof value === "string") {
      strings.push(value);
    }

    return strings;
  }

  Object.values(value).forEach((child) => collectStrings(child, strings));
  return strings;
}

function collectSecretIssues(value, issues, segments = []) {
  if (Array.isArray(value)) {
    value.forEach((item, index) => collectSecretIssues(item, issues, [...segments, String(index)]));
    return issues;
  }

  if (!isObject(value)) {
    if (
      typeof value === "string" &&
      secretValuePatterns.some((pattern) => pattern.test(value))
    ) {
      issues.push(`secret-like-value:${segments.join(".") || "$"}`);
    }

    if (typeof value === "string" && placeholderPattern.test(value)) {
      issues.push(`placeholder-value:${segments.join(".") || "$"}`);
    }

    return issues;
  }

  for (const [key, child] of Object.entries(value)) {
    const childSegments = [...segments, key];

    if (secretKeyPattern.test(key)) {
      issues.push(`secret-like-key:${childSegments.join(".")}`);
    }

    collectSecretIssues(child, issues, childSegments);
  }

  return issues;
}

function isWorkOrDocsJsonPath(value) {
  if (typeof value !== "string" || !value.trim()) {
    return false;
  }

  const normalized = value.trim().replace(/\\/gu, "/");

  return (
    !path.isAbsolute(normalized) &&
    !normalized.split("/").includes("..") &&
    normalized.endsWith(".json") &&
    (normalized.startsWith("work/") || normalized.startsWith("docs/"))
  );
}

function commandStrings(runbook) {
  return [
    ...asArray(runbook.preflightChecks).map((step) => step?.command),
    ...asArray(runbook.steps).map((step) => step?.command),
    ...asArray(runbook.rollbackSteps).map((step) => step?.command)
  ].filter((value) => typeof value === "string" && value.trim());
}

function validateReviewedDates(prefix, value, issues, options = {}) {
  const now = parseTimestamp(options.now ?? new Date().toISOString());
  const reviewCadenceDays = positiveInteger(value.reviewCadenceDays);
  const lastReviewedAt = parseTimestamp(value.lastReviewedAt);
  const nextReviewDueAt = parseTimestamp(value.nextReviewDueAt);

  if (!reviewCadenceDays || reviewCadenceDays > 90) {
    issues.push(`${prefix}:invalid-review-cadence`);
  }

  if (!lastReviewedAt) {
    issues.push(`${prefix}:invalid-last-reviewed-at`);
  }

  if (!nextReviewDueAt) {
    issues.push(`${prefix}:invalid-next-review-due-at`);
  }

  if (now && lastReviewedAt) {
    const futureSkewDays = daysBetween(lastReviewedAt, now);
    const ageDays = daysBetween(now, lastReviewedAt);

    if (futureSkewDays > 1) {
      issues.push(`${prefix}:last-reviewed-at-in-future`);
    }

    if (reviewCadenceDays && ageDays > reviewCadenceDays) {
      issues.push(`${prefix}:review-overdue`);
    }
  }

  if (now && nextReviewDueAt && nextReviewDueAt.timestampMs <= now.timestampMs) {
    issues.push(`${prefix}:next-review-overdue`);
  }

  if (
    lastReviewedAt &&
    nextReviewDueAt &&
    reviewCadenceDays &&
    daysBetween(nextReviewDueAt, lastReviewedAt) > reviewCadenceDays + 7
  ) {
    issues.push(`${prefix}:next-review-too-far`);
  }
}

function validateRunbook(runbook, options = {}) {
  const issues = [];
  const prefix = `runbook:${runbook?.id ?? "unknown"}`;

  if (!isObject(runbook)) {
    return ["runbook:not-object"];
  }

  if (!requiredRunbooks.has(runbook.id)) {
    issues.push(`${prefix}:unexpected-id`);
  }

  if (typeof runbook.title !== "string" || !runbook.title.trim()) {
    issues.push(`${prefix}:missing-title`);
  }

  if (!allowedOwnerRoles.has(runbook.ownerRole)) {
    issues.push(`${prefix}:invalid-owner-role`);
  }

  if (!allowedOwnerRoles.has(runbook.backupOwnerRole)) {
    issues.push(`${prefix}:invalid-backup-owner-role`);
  }

  if (runbook.ownerRole && runbook.ownerRole === runbook.backupOwnerRole) {
    issues.push(`${prefix}:owner-and-backup-not-separated`);
  }

  if (!allowedSeverity.has(runbook.severity)) {
    issues.push(`${prefix}:invalid-severity`);
  }

  validateReviewedDates(prefix, runbook, issues, options);

  for (const [field, minimum] of [
    ["triggers", 2],
    ["preflightChecks", 3],
    ["steps", 3],
    ["rollbackSteps", 1],
    ["stopConditions", 2],
    ["evidenceArtifacts", 2],
    ["owaspMappings", 1]
  ]) {
    if (asArray(runbook[field]).length < minimum) {
      issues.push(`${prefix}:insufficient-${field}`);
    }
  }

  asArray(runbook.evidenceArtifacts).forEach((artifact, index) => {
    if (!isWorkOrDocsJsonPath(artifact)) {
      issues.push(`${prefix}:invalid-evidence-artifact:${index}`);
    }
  });

  for (const command of requiredRunbooks.get(runbook.id) ?? []) {
    if (!commandStrings(runbook).some((candidate) => candidate.includes(command))) {
      issues.push(`${prefix}:missing-required-command:${command}`);
    }
  }

  const communicationPlan = runbook.communicationPlan;

  if (!isObject(communicationPlan)) {
    issues.push(`${prefix}:missing-communication-plan`);
  } else {
    if (typeof communicationPlan.internalChannel !== "string" || !communicationPlan.internalChannel.trim()) {
      issues.push(`${prefix}:missing-internal-channel`);
    }

    if (typeof communicationPlan.customerStatusPage !== "boolean") {
      issues.push(`${prefix}:invalid-customer-status-page-flag`);
    }

    if (typeof communicationPlan.executiveUpdateRequired !== "boolean") {
      issues.push(`${prefix}:invalid-executive-update-flag`);
    }
  }

  issues.push(...collectSecretIssues(runbook, []));

  return issues;
}

export function validateProductionRunbooksCatalog(catalog, options = {}) {
  const issues = [];

  if (!isObject(catalog)) {
    return {
      issues: ["catalog:not-object"],
      status: "invalid"
    };
  }

  if (catalog.schema !== PRODUCTION_RUNBOOKS_SCHEMA) {
    issues.push("catalog:invalid-schema");
  }

  validateReviewedDates("catalog", {
    lastReviewedAt: catalog.lastReviewedAt,
    nextReviewDueAt: catalog.nextReviewDueAt,
    reviewCadenceDays: 90
  }, issues, options);

  const changeControl = catalog.changeControl;

  if (!isObject(changeControl)) {
    issues.push("catalog:missing-change-control");
  } else {
    if (changeControl.approvalRequired !== true) {
      issues.push("catalog:approval-not-required");
    }

    const approverRoles = new Set(asArray(changeControl.minimumApproverRoles));

    for (const role of requiredTopLevelApproverRoles) {
      if (!approverRoles.has(role)) {
        issues.push(`catalog:missing-approver-role:${role}`);
      }
    }

    if (typeof changeControl.ticketPrefix !== "string" || !changeControl.ticketPrefix.trim()) {
      issues.push("catalog:missing-ticket-prefix");
    }
  }

  const runbooks = asArray(catalog.runbooks);
  const runbookIds = new Set(runbooks.map((runbook) => runbook?.id));

  for (const id of requiredRunbooks.keys()) {
    if (!runbookIds.has(id)) {
      issues.push(`catalog:missing-runbook:${id}`);
    }
  }

  if (runbookIds.size !== runbooks.length) {
    issues.push("catalog:duplicate-runbook-id");
  }

  runbooks.forEach((runbook) => {
    issues.push(...validateRunbook(runbook, options));
  });

  issues.push(...collectSecretIssues(catalog, []));

  return {
    issues: Array.from(new Set(issues)).sort(),
    requiredRunbookCount: requiredRunbooks.size,
    runbookCount: runbooks.length,
    status: issues.length ? "invalid" : "valid"
  };
}

async function readJson(filePath) {
  const contents = await fs.readFile(filePath, "utf8");

  return JSON.parse(contents);
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const catalogPath = path.join(rootDir, DEFAULT_PRODUCTION_RUNBOOKS_PATH);
  let catalog;
  let readError;

  try {
    catalog = await readJson(catalogPath);
  } catch (error) {
    readError = error instanceof Error ? error.message : String(error);
  }

  const gate = validateProductionRunbooksCatalog(catalog);
  const catalogStrings = collectStrings(catalog ?? {});
  const results = [
    {
      details: {
        error: readError,
        path: DEFAULT_PRODUCTION_RUNBOOKS_PATH
      },
      name: "production-runbooks-catalog-exists",
      status: catalog && !readError ? "passed" : "failed",
      title: "Production runbook catalog exists and parses"
    },
    {
      details: gate,
      name: "production-runbooks-catalog-valid",
      status: gate.status === "valid" ? "passed" : "failed",
      title: "Production runbooks cover deploy, rollback, restore, incident, secrets, AI outage, and tenant isolation"
    },
    {
      details: {
        commands: Array.from(requiredRunbooks.values()).flat().filter((command) =>
          catalogStrings.some((value) => value.includes(command))
        ).length,
        requiredCommands: Array.from(requiredRunbooks.values()).flat().length
      },
      name: "production-runbooks-required-command-coverage",
      status: gate.issues?.some((issue) => issue.includes("missing-required-command:"))
        ? "failed"
        : "passed",
      title: "Production runbooks carry required executable command evidence"
    }
  ];
  const failed = results.filter((result) => result.status !== "passed");
  const report = {
    generatedAt: new Date().toISOString(),
    ok: failed.length === 0,
    releaseProvenance: buildReleaseProvenance({
      rootDir,
      tool: "scripts/verify/enterprise-production-runbooks-contract.mjs"
    }),
    reportPath,
    results,
    summary: {
      failed: failed.length,
      passed: results.length - failed.length,
      total: results.length
    }
  };

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(JSON.stringify(report, null, 2));

  if (failed.length) {
    process.exitCode = 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch(async (error) => {
    await fs.mkdir(path.dirname(reportPath), { recursive: true });
    const report = {
      generatedAt: new Date().toISOString(),
      ok: false,
      releaseProvenance: buildReleaseProvenance({
        rootDir,
        tool: "scripts/verify/enterprise-production-runbooks-contract.mjs"
      }),
      reportPath,
      results: [
        {
          details: {
            error: error instanceof Error ? error.message : String(error)
          },
          name: "production-runbooks-contract-exception",
          status: "failed",
          title: "Production runbooks verifier did not complete"
        }
      ],
      summary: {
        failed: 1,
        passed: 0,
        total: 1
      }
    };

    await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
    console.error(JSON.stringify(report, null, 2));
    process.exitCode = 1;
  });
}
