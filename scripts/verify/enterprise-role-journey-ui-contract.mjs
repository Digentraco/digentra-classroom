import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-role-journey-ui-report.json");
const roleJourneyEvidencePath = path.join(
  rootDir,
  "work",
  "e2e",
  "enterprise-role-journey-report.json"
);

const roleJourneyBehaviorEvidence = {
  personas: [
    {
      bodyTextMinLength: 1000,
      expectedEndpoints: [
        "/api/enterprise/audit-log",
        "/api/enterprise/district-launch-console",
        "/api/enterprise/implementation-readiness",
        "/api/enterprise/implementation/launch-evidence",
        "/api/enterprise/snapshot"
      ],
      name: "launch-owner-journey",
      screenshotFileName: "enterprise-role-journey-launch-owner.png",
      steps: [
        {
          route: "/implementation",
          textAssertions: [
            "Implementation",
            "Launch Readiness",
            "Launch Evidence & Handoff",
            "Implementation Audit"
          ]
        },
        {
          route: "/district-launch",
          textAssertions: [
            "District Launch Console",
            "Launch Work Orders",
            "Owner-tracked rollout work",
            "School & Unit Readiness"
          ]
        }
      ]
    },
    {
      bodyTextMinLength: 1200,
      expectedEndpoints: [
        "/api/enterprise/lms-sync-queue",
        "/api/enterprise/snapshot"
      ],
      name: "teacher-journey",
      screenshotFileName: "enterprise-role-journey-teacher.png",
      steps: [
        {
          route: "/create",
          textAssertions: ["Teacher Mode", "Output Type", "Topic / Instruction"]
        },
        {
          route: "/templates",
          textAssertions: [
            "Template Library",
            "Governed Resource Library",
            "Version Governance & Assignment Lineage"
          ]
        },
        {
          route: "/assignments",
          textAssertions: [
            "Assignments",
            "Submission Review Queue",
            "LMS Sync Operations",
            "Assignment Queue"
          ]
        }
      ]
    },
    {
      bodyTextMinLength: 1200,
      expectedEndpoints: [
        "/api/enterprise/analytics",
        "/api/enterprise/audit-log",
        "/api/enterprise/progress-analytics",
        "/api/enterprise/snapshot"
      ],
      name: "school-admin-journey",
      screenshotFileName: "enterprise-role-journey-school-admin.png",
      steps: [
        {
          route: "/school",
          textAssertions: [
            "School Console",
            "Progress & Intervention",
            "Tenant & Organizations"
          ]
        },
        {
          route: "/roster",
          textAssertions: [
            "Roster Management",
            "Bulk Roster Import",
            "Scheduled SIS Sync",
            "Deprovision Access"
          ]
        },
        {
          route: "/billing",
          textAssertions: [
            "Billing & Plan",
            "Tenant Contract",
            "Capacity Usage",
            "Limit Events"
          ]
        }
      ]
    },
    {
      bodyTextMinLength: 1800,
      expectedEndpoints: [
        "/api/enterprise/accessibility",
        "/api/enterprise/audit-log",
        "/api/enterprise/continuity",
        "/api/enterprise/incidents",
        "/api/enterprise/procurement-readiness",
        "/api/enterprise/reports/trust-evidence",
        "/api/enterprise/security/idp-directory-readiness",
        "/api/enterprise/security/sso-readiness",
        "/api/enterprise/service-health",
        "/api/enterprise/snapshot"
      ],
      name: "district-admin-journey",
      screenshotFileName: "enterprise-role-journey-district-admin.png",
      steps: [
        {
          route: "/admin-center",
          textAssertions: [
            "Admin Command Center",
            "Enterprise Trust Evidence",
            "Incident Response Center",
            "Platform Health & Observability"
          ]
        },
        {
          route: "/security",
          textAssertions: [
            "Security Settings",
            "Security Enforcement Readiness",
            "Single Sign-On",
            "SSO Claim Mapping",
            "Tenant Security Policy"
          ]
        },
        {
          route: "/compliance",
          textAssertions: [
            "Compliance Policy",
            "Policy Remediation Queue",
            "Decision Ledger",
            "Policy Audit"
          ]
        }
      ]
    }
  ],
  title: "Role Journey UI",
  violationPrefix: "role_journey_ui"
};

const wiringContracts = [
  {
    file: "scripts/verify/enterprise-production-readiness.mjs",
    title: "Production readiness runs role journey UI contract",
    checks: [
      {
        name: "production-readiness-role-journey-ui",
        tokens: [
          "verify:enterprise-role-journey-ui",
          "enterprise-role-journey-ui",
          "Role-based enterprise journey E2E coverage"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-security-baseline.md",
    title: "Security baseline records role journey UI coverage",
    checks: [
      {
        name: "baseline-role-journey-ui",
        tokens: [
          "npm run verify:enterprise-role-journey-ui",
          "npm run test:e2e:enterprise-role-journey",
          "Web role journey coverage",
          "launch owner, teacher, school admin, and district admin"
        ]
      }
    ]
  }
];

const packageScripts = new Map([
  [
    "verify:enterprise-role-journey-ui",
    "node scripts/verify/enterprise-role-journey-ui-contract.mjs"
  ],
  [
    "test:e2e:enterprise-role-journey",
    "node scripts/e2e/enterprise-role-journey-sweep.mjs"
  ]
]);

function missingTokens(contents, tokens) {
  return tokens.filter((token) => !contents.includes(token));
}

async function nonEmptyFileExists(filePath) {
  try {
    const stat = await fs.stat(filePath);

    return stat.isFile() && stat.size > 0;
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return false;
    }

    throw error;
  }
}

function violationName(suffix) {
  return `${roleJourneyBehaviorEvidence.violationPrefix}_${suffix}`;
}

function findPersona(report, persona) {
  return report?.results?.find((result) => result?.name === persona.name);
}

function findVisitedStep(result, step) {
  return result?.visitedSteps?.find((visitedStep) => visitedStep?.route === step.route);
}

export function validateRoleJourneyUiBehaviorEvidence(
  report,
  {
    screenshotExists = () => Boolean(true)
  } = {}
) {
  const violations = [];

  if (report?.ok !== true) {
    violations.push(violationName("e2e_report_not_ok"));
  }

  for (const persona of roleJourneyBehaviorEvidence.personas) {
    const result = findPersona(report, persona);

    if (!result) {
      violations.push(violationName(`${persona.name}_missing`));
      continue;
    }

    if (!Array.isArray(result.responseIssues)) {
      violations.push(violationName(`${persona.name}_response_evidence_missing`));
    } else if (result.responseIssues.length > 0) {
      violations.push(violationName(`${persona.name}_response_issues_present`));
    }

    if (!Array.isArray(result.consoleMessages)) {
      violations.push(violationName(`${persona.name}_console_evidence_missing`));
    } else if (result.consoleMessages.length > 0) {
      violations.push(violationName(`${persona.name}_console_issues_present`));
    }

    const missingEndpoints = persona.expectedEndpoints.filter(
      (expectedPath) =>
        !result.responses?.some(
          (response) => response.path === expectedPath && Number(response.status) < 400
        )
    );
    if (missingEndpoints.length > 0) {
      violations.push(violationName(`${persona.name}_expected_endpoint_missing`));
    }

    if ((result.bodyTextLength ?? 0) < persona.bodyTextMinLength) {
      violations.push(violationName(`${persona.name}_body_text_too_short`));
    }

    if (
      typeof result.screenshotPath !== "string" ||
      !result.screenshotPath.endsWith(persona.screenshotFileName)
    ) {
      violations.push(violationName(`${persona.name}_screenshot_path_mismatch`));
    } else if (!screenshotExists(result.screenshotPath)) {
      violations.push(violationName(`${persona.name}_screenshot_missing`));
    }

    if (!Array.isArray(result.visitedSteps)) {
      violations.push(violationName(`${persona.name}_visited_steps_missing`));
      continue;
    }

    for (const step of persona.steps) {
      const visitedStep = findVisitedStep(result, step);

      if (!visitedStep) {
        violations.push(violationName(`${persona.name}_${step.route}_route_missing`));
        continue;
      }

      if (typeof visitedStep.url !== "string" || !visitedStep.url.includes("qa=enterprise-role-journey-sweep")) {
        violations.push(violationName(`${persona.name}_${step.route}_qa_url_missing`));
      }

      const missingTextAssertions = step.textAssertions.filter(
        (assertion) => !visitedStep.textAssertions?.includes(assertion)
      );
      if (missingTextAssertions.length > 0) {
        violations.push(violationName(`${persona.name}_${step.route}_text_assertion_missing`));
      }
    }
  }

  return violations;
}

export function assertRoleJourneyUiBehaviorEvidence(report, options = {}) {
  const violations = validateRoleJourneyUiBehaviorEvidence(report, options);

  if (violations.length > 0) {
    throw new Error(`Role Journey UI behavior failed: ${violations.join(", ")}`);
  }
}

function pushResult(results, name, title, passed, details = {}) {
  results.push({
    details,
    name,
    status: passed ? "passed" : "failed",
    title
  });
}

function outputTail(output, maxLines = 80) {
  return output
    .trim()
    .split(/\r?\n/u)
    .slice(-maxLines)
    .join("\n");
}

function redactProcessOutput(output) {
  return output
    .replace(/sk-(?:proj-)?[a-z0-9_-]{8,}/giu, "[redacted]")
    .replace(/\bBearer\s+[a-z0-9._~+/-]+=*/giu, "Bearer [redacted]")
    .replace(/\bBasic\s+[a-z0-9._~+/-]+=*/giu, "Basic [redacted]")
    .replace(/(api[_-]?key|token|secret|password)=([^&\s]+)/giu, "$1=[redacted]");
}

function runPackageScript(scriptName) {
  const command = process.platform === "win32" ? "npm.cmd" : "npm";
  const args = ["run", scriptName];
  const startedAt = Date.now();
  const result = spawnSync(command, args, {
    cwd: rootDir,
    encoding: "utf8",
    env: {
      ...process.env,
      CI: "true"
    },
    maxBuffer: 1024 * 1024 * 10,
    timeout: Number(process.env.ENTERPRISE_ROLE_JOURNEY_UI_TIMEOUT_MS ?? 8 * 60 * 1000)
  });
  const output = redactProcessOutput([result.stdout, result.stderr].filter(Boolean).join("\n"));

  return {
    command: [command, ...args].join(" "),
    durationMs: Date.now() - startedAt,
    error: result.error?.message,
    exitCode: result.status,
    outputTail: outputTail(output),
    signal: result.signal
  };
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

async function readJson(filePath) {
  const contents = await readText(filePath);

  if (!contents) {
    return undefined;
  }

  return JSON.parse(contents);
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const results = [];
  const roleJourneyUiSweepRun = runPackageScript("test:e2e:enterprise-role-journey");
  const roleJourneyEvidence = await readJson(roleJourneyEvidencePath);
  const behaviorViolations = validateRoleJourneyUiBehaviorEvidence(roleJourneyEvidence, {
    screenshotExists: nonEmptyFileExists
  });

  pushResult(
    results,
    "role-journey-ui-runtime-behavior-evidence",
    "Role Journey UI verifier validates runtime browser evidence for launch-owner, teacher, school-admin, and district-admin journeys",
    roleJourneyUiSweepRun.exitCode === 0 &&
      !roleJourneyUiSweepRun.signal &&
      !roleJourneyUiSweepRun.error &&
      behaviorViolations.length === 0,
    {
      ...roleJourneyUiSweepRun,
      behaviorEvidence: roleJourneyBehaviorEvidence,
      behaviorReportPath: roleJourneyEvidencePath,
      behaviorViolations,
      observedPersonaNames: roleJourneyEvidence?.results?.map((result) => result.name) ?? [],
      requiredScript: "test:e2e:enterprise-role-journey"
    }
  );

  for (const contract of wiringContracts) {
    const absolutePath = path.join(rootDir, contract.file);
    const contents = await readText(absolutePath);

    pushResult(results, `${contract.file}:exists`, `${contract.title} file exists`, Boolean(contents), {
      path: absolutePath
    });

    if (!contents) {
      continue;
    }

    for (const check of contract.checks) {
      const missing = missingTokens(contents, check.tokens);

      pushResult(results, check.name, `${contract.title}: ${check.name}`, missing.length === 0, {
        file: contract.file,
        missing,
        requiredTokens: check.tokens
      });
    }
  }

  pushResult(
    results,
    "role-journey-ui-sweep-e2e",
    "Role Journey UI verifier executes the launch-owner, teacher, school-admin, and district-admin browser sweep",
    roleJourneyUiSweepRun.exitCode === 0 &&
      !roleJourneyUiSweepRun.signal &&
      !roleJourneyUiSweepRun.error,
    {
      ...roleJourneyUiSweepRun,
      requiredScript: "test:e2e:enterprise-role-journey"
    }
  );

  const packageJson = JSON.parse(await fs.readFile(path.join(rootDir, "package.json"), "utf8"));

  for (const [scriptName, expectedCommand] of packageScripts) {
    const actualCommand = packageJson.scripts?.[scriptName];

    pushResult(
      results,
      `package-script-${scriptName}`,
      `package.json exposes ${scriptName}`,
      actualCommand === expectedCommand,
      {
        actualCommand,
        expectedCommand
      }
    );
  }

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
        checks: results.map((result) => ({
          name: result.name,
          status: result.status
        })),
        ok: report.ok,
        reportPath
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
    console.error(error.stack ?? error.message);
    process.exit(1);
  });
}
