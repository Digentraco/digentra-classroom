#!/usr/bin/env node

import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import process from "node:process";
import {
  startEnterpriseApi,
  stopEnterpriseApi
} from "../smoke/enterprise-smoke-utils.mjs";

const require = createRequire(import.meta.url);
const rootDir = process.cwd();
const argv = process.argv.slice(2);
const args = new Set(argv);
const requirePostgres = args.has("--require-postgres");
const preparePostgres = args.has("--prepare-postgres");
const artifactDir = path.join(rootDir, "work", "e2e");
const reportPath = resolveReportPath(parseCliOptionValue(argv, "--report"));
const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
const expectedSchoolEndpoints = [
  "/api/enterprise/audit-log",
  "/api/enterprise/analytics",
  "/api/enterprise/progress-analytics",
  "/api/enterprise/snapshot"
];
const expectedRosterEndpoints = [
  "/api/enterprise/audit-log",
  "/api/enterprise/snapshot"
];
const expectedSecuritySettingsEndpoints = [
  "/api/enterprise/audit-log",
  "/api/enterprise/security/idp-directory-readiness",
  "/api/enterprise/security/sso-readiness",
  "/api/enterprise/snapshot"
];
const expectedAssignmentManagementEndpoints = [
  "/api/enterprise/lms-sync-queue",
  "/api/enterprise/snapshot"
];
const expectedDataGovernanceEndpoints = [
  "/api/enterprise/audit-log",
  "/api/enterprise/data-governance/exports",
  "/api/enterprise/data-governance/retention-runs",
  "/api/enterprise/data-governance/subject-requests",
  "/api/enterprise/snapshot"
];
const expectedReportsEndpoints = [
  "/api/enterprise/audit-log",
  "/api/enterprise/reports/exports",
  "/api/enterprise/reports/renewal-evidence",
  "/api/enterprise/reports/usage",
  "/api/enterprise/snapshot"
];
const expectedBillingEndpoints = [
  "/api/enterprise/billing/plan",
  "/api/enterprise/snapshot"
];
const expectedImplementationEndpoints = [
  "/api/enterprise/audit-log",
  "/api/enterprise/implementation-readiness",
  "/api/enterprise/implementation/launch-evidence",
  "/api/enterprise/snapshot"
];
const expectedAccessControlEndpoints = [
  "/api/enterprise/audit-log",
  "/api/enterprise/snapshot"
];
const expectedDistrictLaunchEndpoints = [
  "/api/enterprise/district-launch-console",
  "/api/enterprise/snapshot"
];
const expectedComplianceEndpoints = [
  "/api/enterprise/audit-log",
  "/api/enterprise/compliance/policies/policy_ai_generation_preflight",
  "/api/enterprise/snapshot"
];
const expectedAdminCommandCenterEndpoints = [
  "/api/enterprise/accessibility",
  "/api/enterprise/audit-log",
  "/api/enterprise/continuity",
  "/api/enterprise/incidents",
  "/api/enterprise/procurement-readiness",
  "/api/enterprise/reports/exports",
  "/api/enterprise/reports/trust-evidence",
  "/api/enterprise/service-health"
];
const expectedAiOperationsEndpoints = [
  "/api/enterprise/ai/budget",
  "/api/enterprise/ai/jobs",
  "/api/enterprise/ai/media-assets",
  "/api/enterprise/ai/model-configs",
  "/api/enterprise/ai/operations-evidence",
  "/api/enterprise/ai/outbox-events",
  "/api/enterprise/ai/policy-decisions",
  "/api/enterprise/ai/provider-credentials"
];

function parseCliOptionValue(rawArgs, optionName) {
  for (let index = 0; index < rawArgs.length; index += 1) {
    const arg = rawArgs[index];

    if (arg === optionName && rawArgs[index + 1]) {
      return rawArgs[index + 1];
    }

    if (arg.startsWith(`${optionName}=`)) {
      return arg.slice(optionName.length + 1);
    }
  }

  return undefined;
}

function resolveReportPath(requestedPath) {
  const defaultReportPath = path.join(
    artifactDir,
    requirePostgres
      ? "enterprise-ui-read-model-smoke-postgres-report.json"
      : "enterprise-ui-read-model-smoke-report.json"
  );

  if (!requestedPath) {
    return defaultReportPath;
  }

  const resolvedPath = path.resolve(rootDir, requestedPath);
  const resolvedArtifactDir = path.resolve(artifactDir);

  if (resolvedPath !== defaultReportPath && !resolvedPath.startsWith(`${resolvedArtifactDir}${path.sep}`)) {
    throw new Error(`Enterprise UI smoke report path must stay under ${resolvedArtifactDir}.`);
  }

  return resolvedPath;
}

function parseSurfaceFilters(rawArgs) {
  const values = [];

  for (let index = 0; index < rawArgs.length; index += 1) {
    const arg = rawArgs[index];

    if (arg === "--surface" && rawArgs[index + 1]) {
      values.push(rawArgs[index + 1]);
      index += 1;
      continue;
    }

    if (arg.startsWith("--surface=")) {
      values.push(arg.slice("--surface=".length));
    }
  }

  return new Set(
    values
      .flatMap((value) => value.split(","))
      .map((value) => value.trim())
      .filter(Boolean)
  );
}

const surfaceFilters = parseSurfaceFilters(argv);
const disabledClerkProviderEnv = {
  EXPO_PUBLIC_CLERK_ANDROID_CLIENT_ID: "",
  EXPO_PUBLIC_CLERK_GOOGLE_ANDROID_CLIENT_ID: "",
  EXPO_PUBLIC_CLERK_GOOGLE_IOS_CLIENT_ID: "",
  EXPO_PUBLIC_CLERK_GOOGLE_IOS_URL_SCHEME: "",
  EXPO_PUBLIC_CLERK_GOOGLE_WEB_CLIENT_ID: "",
  EXPO_PUBLIC_CLERK_IOS_CLIENT_ID: "",
  EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: "",
  EXPO_PUBLIC_DISABLE_CLERK_PROVIDER: "true"
};

function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require(path.join(rootDir, "work/pw-runner/node_modules/playwright"));
  }
}

function runCommand(command, commandArgs, env = {}) {
  const result = spawnSync(command, commandArgs, {
    cwd: rootDir,
    env: {
      ...process.env,
      ...env
    },
    encoding: "utf8",
    stdio: "pipe"
  });

  if (result.status !== 0) {
    throw new Error(
      `${command} ${commandArgs.join(" ")} failed.\n${result.stdout}\n${result.stderr}`
    );
  }
}

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : undefined;
      server.close(() => {
        if (!port) {
          reject(new Error("Could not allocate an E2E web port."));
          return;
        }

        resolve(port);
      });
    });
  });
}

async function waitForUrl(url, child, timeoutMs = 90_000) {
  const startedAt = Date.now();
  let lastError;

  while (Date.now() - startedAt < timeoutMs) {
    if (child.exitCode !== null) {
      throw new Error(`Web server exited early with code ${child.exitCode}.`);
    }

    try {
      const response = await fetch(url);
      if (response.ok) {
        return;
      }

      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }

    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  throw new Error(`Web server did not become ready at ${url}: ${lastError?.message ?? "timeout"}`);
}

async function startExpoWeb({
  apiBaseUrl,
  webPort
}) {
  const logPath = path.join(artifactDir, `enterprise-ui-web-${webPort}.log`);
  const logFile = await fs.open(logPath, "a");
  const origin = `http://127.0.0.1:${webPort}`;
  const child = spawn(npmCommand, ["run", "web", "--", "--port", String(webPort)], {
    cwd: rootDir,
    env: {
      ...process.env,
      ...disabledClerkProviderEnv,
      EXPO_PUBLIC_API_BASE_URL: apiBaseUrl,
      EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "user_001",
      EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_northview",
      CI: "1",
      NODE_ENV: "development"
    },
    stdio: ["ignore", logFile.fd, logFile.fd]
  });

  try {
    await waitForUrl(`${origin}/school?qa=enterprise-ui-read-model-smoke`, child);
  } catch (error) {
    child.kill("SIGINT");
    throw new Error(`${error.message}\nWeb log: ${logPath}`);
  } finally {
    await logFile.close();
  }

  return {
    logPath,
    origin,
    process: child
  };
}

function stopProcess(child) {
  if (!child || child.exitCode !== null || child.killed) {
    return;
  }

  child.kill("SIGINT");
  setTimeout(() => {
    if (child.exitCode === null && !child.killed) {
      child.kill("SIGKILL");
    }
  }, 1500).unref();
}

async function waitForEndpointHits(responses, expectedPaths, timeoutMs = 15_000) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    const missing = expectedPaths.filter((expectedPath) =>
      !responses.some((response) => response.path === expectedPath && response.status < 400)
    );

    if (!missing.length) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  const observed = responses
    .map((response) => `${response.status} ${response.path}`)
    .slice(-20)
    .join(", ") || "none";
  const failed = responses
    .filter((response) => response.status === "failed")
    .map((response) => `${response.path} ${response.error ?? "request_failed"}`)
    .slice(-20)
    .join(", ") || "none";

  throw new Error(
    `Expected API endpoint hits were not observed: ${expectedPaths
      .filter((expectedPath) =>
        !responses.some((response) => response.path === expectedPath && response.status < 400)
      )
      .join(", ")}\nObserved API responses: ${observed}\nFailed API requests: ${failed}`
  );
}

async function waitForEnterpriseResponse(
  responses,
  expectedPath,
  { acceptRequested = false, afterIndex = 0, debugBody, method, timeoutMs = 30_000 } = {}
) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    const matched = responses.slice(afterIndex).find(
      (response) =>
        response.path === expectedPath &&
        (response.status < 400 || (acceptRequested && response.status === "requested")) &&
        (!method || response.method === method)
    );

    if (matched) {
      return matched;
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  const observed = responses
    .slice(afterIndex)
    .map((response) => `${response.method ?? "GET"} ${response.status} ${response.path}`)
    .slice(-30)
    .join(", ") || "none";
  const bodyPreview = debugBody ? `\nBody text preview:\n${(await debugBody()).slice(0, 2000)}` : "";

  throw new Error(
    `Expected API ${acceptRequested ? "request/response" : "response"} was not observed: ${method ? `${method} ` : ""}${expectedPath}\nObserved API responses: ${observed}${bodyPreview}`
  );
}

async function waitForEnterpriseResponsePathPrefix(
  responses,
  expectedPathPrefix,
  { acceptRequested = false, afterIndex = 0, debugBody, method, timeoutMs = 30_000 } = {}
) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    const matched = responses.slice(afterIndex).find(
      (response) =>
        response.path?.startsWith(expectedPathPrefix) &&
        (response.status < 400 || (acceptRequested && response.status === "requested")) &&
        (!method || response.method === method)
    );

    if (matched) {
      return matched;
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  const observed = responses
    .slice(afterIndex)
    .map((response) => `${response.method ?? "GET"} ${response.status} ${response.path}`)
    .slice(-30)
    .join(", ") || "none";
  const bodyPreview = debugBody ? `\nBody text preview:\n${(await debugBody()).slice(0, 2000)}` : "";

  throw new Error(
    `Expected API response prefix was not observed: ${method ? `${method} ` : ""}${expectedPathPrefix}\nObserved API responses: ${observed}${bodyPreview}`
  );
}

async function waitForBodyText(page, assertions, timeoutMs = 15_000) {
  const startedAt = Date.now();
  let bodyText = "";

  while (Date.now() - startedAt < timeoutMs) {
    bodyText = await page.locator("body").innerText().catch(() => "");

    if (assertions.every((assertion) => bodyText.includes(assertion))) {
      return bodyText;
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  const missing = assertions.filter((assertion) => !bodyText.includes(assertion));
  throw new Error(
    `Expected page text was not observed: ${missing.join(", ")}\nBody text preview:\n${bodyText.slice(0, 2000)}`
  );
}

async function clickButtonByAccessibleName(page, name) {
  const button = page.getByRole("button", { name }).first();
  await button.waitFor({ state: "visible", timeout: 10_000 });

  const startedAt = Date.now();
  let lastState = {};

  while (Date.now() - startedAt < 60_000) {
    const state = await button
      .evaluate((element) => ({
        ariaDisabled: element.getAttribute("aria-disabled"),
        disabled: element.hasAttribute("disabled"),
        text: element.textContent ?? ""
      }))
      .catch(() => undefined);

    if (state && state.ariaDisabled !== "true" && !state.disabled && !/ing\.\.\./u.test(state.text)) {
      await button.click();
      return;
    }

    lastState = state ?? {};
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  throw new Error(
    `Button did not become enabled: ${name.toString()} ${JSON.stringify(lastState)}`
  );
}

async function clickButtonByVisibleText(page, text) {
  const buttonText = page.getByText(text, { exact: true }).first();
  await buttonText.waitFor({ state: "visible", timeout: 10_000 });
  await buttonText.click();
}

async function bodyTextPreview(page) {
  return page.locator("body").innerText().catch(() => "");
}

async function visibleButtonByAccessibleName(page, name, action) {
  const button = page.getByRole("button", { name }).first();
  await button.waitFor({ state: "visible", timeout: 10_000 });

  return {
    action,
    count: await page.getByRole("button", { name }).count()
  };
}

async function validateRosterManagementImportProof(page, { responses }) {
  const runId = `e2e-${Date.now()}-${process.pid}`;
  const rosterPayload = (mode) => {
    const idempotencyKey = `sis-import-${runId}-${mode}`;
    const teacherEmail = `elena.rossi+${runId}-${mode}@northview.edu`;
    const classroomName = `Grade 6 Geography Lab ${runId} ${mode}`;

    return {
      source: "sis",
      idempotencyKey,
      teachers: [
        {
          name: `Elena Rossi ${mode}`,
          email: teacherEmail,
          roles: ["teacher"]
        }
      ],
      classrooms: [
        {
          name: classroomName,
          gradeLevel: "Grade 6",
          teacherEmail,
          subjectFocus: ["geography"]
        }
      ],
      students: [
        {
          name: `Iris M. ${mode}`,
          gradeLevel: "Grade 6",
          classroomName
        },
        {
          name: `Jonah S. ${mode}`,
          gradeLevel: "Grade 6",
          classroomName
        }
      ]
    };
  };
  const dryRunPayload = rosterPayload("dry-run");
  const applyPayload = rosterPayload("apply");
  const dryRunProofAssertions = [
    "Latest import",
    "Validated",
    dryRunPayload.idempotencyKey,
    "Idempotency key",
    "Payload hash"
  ];
  const applyProofAssertions = [
    "Latest import",
    "Applied",
    applyPayload.idempotencyKey,
    "Idempotency key",
    "Payload hash"
  ];

  await waitForBodyText(page, ["Validate Dry Run", "Apply Import"], 60_000);
  await page.getByLabel(/Roster import payload JSON/i).fill(JSON.stringify(dryRunPayload, null, 2));
  const dryRunResponseIndex = responses.length;
  await clickButtonByVisibleText(page, "Validate Dry Run");
  await waitForEnterpriseResponse(responses, "/api/enterprise/roster/imports", {
    acceptRequested: true,
    afterIndex: dryRunResponseIndex,
    debugBody: () => bodyTextPreview(page),
    method: "POST"
  });
  await waitForBodyText(page, dryRunProofAssertions, 20_000);

  await page.getByLabel(/Roster import payload JSON/i).fill(JSON.stringify(applyPayload, null, 2));
  const applyResponseIndex = responses.length;
  await clickButtonByVisibleText(page, "Apply Import");
  await waitForEnterpriseResponse(responses, "/api/enterprise/roster/imports", {
    acceptRequested: true,
    afterIndex: applyResponseIndex,
    debugBody: () => bodyTextPreview(page),
    method: "POST"
  });
  await waitForBodyText(page, applyProofAssertions, 20_000);

  return {
    actions: ["Validate roster import dry run", "Apply roster import"],
    proofAssertions: [...new Set([...dryRunProofAssertions, ...applyProofAssertions])]
  };
}

async function validateDistrictLaunchActionEvidence(page, { responses } = { responses: [] }) {
  const visibleActions = await Promise.all([
    visibleButtonByAccessibleName(page, /Previous launch work orders page/i, "Previous launch work orders page"),
    visibleButtonByAccessibleName(page, /Next launch work orders page/i, "Next launch work orders page"),
    visibleButtonByAccessibleName(page, /^Start /i, "Start visible launch work order"),
    visibleButtonByAccessibleName(page, /^Block /i, "Block visible launch work order"),
    visibleButtonByAccessibleName(page, /^Complete /i, "Complete visible launch work order")
  ]);
  const proofAssertions = [
    "Launch Work Orders",
    "Owner-tracked rollout work"
  ];

  const launchWorkOrderResponseIndex = responses.length;
  await clickButtonByAccessibleName(page, /^Start /i);
  await waitForEnterpriseResponsePathPrefix(responses, "/api/enterprise/launch-work-orders/", {
    afterIndex: launchWorkOrderResponseIndex,
    debugBody: () => bodyTextPreview(page),
    method: "PATCH"
  });
  await waitForBodyText(page, ["Launch Work Orders", "Owner-tracked rollout work"], 20_000);

  return {
    actions: [
      "Previous launch work orders page",
      "Next launch work orders page",
      "Start visible launch work order",
      "Block visible launch work order",
      "Complete visible launch work order"
    ],
    proofAssertions,
    visibleActions
  };
}

async function validateCompliancePolicyActionEvidence(page) {
  const visibleActions = await Promise.all([
    visibleButtonByAccessibleName(
      page,
      /Create policy remediation work orders for open violations/i,
      "Create policy remediation work orders for open violations"
    ),
    visibleButtonByAccessibleName(page, /Previous policy violations page/i, "Previous policy violations page"),
    visibleButtonByAccessibleName(page, /Next policy violations page/i, "Next policy violations page"),
    visibleButtonByAccessibleName(
      page,
      /Set compliance policy effect block/i,
      "Set compliance policy effect block"
    ),
    visibleButtonByAccessibleName(
      page,
      /Set compliance policy approval approved/i,
      "Set compliance policy approval approved"
    ),
    visibleButtonByAccessibleName(page, /Save Policy/i, "Save Policy")
  ]);
  const visibleFields = await Promise.all([
    visibleFieldByAccessibleLabel(page, /Policy effective date/i, "Policy effective date"),
    visibleFieldByAccessibleLabel(page, /Policy change summary/i, "Policy change summary")
  ]);
  const proofAssertions = [
    "Compliance policy was saved.",
    "Policy Remediation Queue",
    "Decision Ledger",
    "Policy Audit"
  ];

  await clickButtonByAccessibleName(page, /Set compliance policy effect block/i);
  await clickButtonByAccessibleName(page, /Set compliance policy approval approved/i);
  await page.getByLabel(/Policy effective date/i).fill("2026-06-30T12:00:00.000Z");
  await page.getByLabel(/Policy change summary/i).fill("E2E compliance policy runtime proof.");
  await clickButtonByAccessibleName(page, /Save Policy/i);
  await waitForBodyText(page, ["Compliance policy was saved."], 20_000);
  await waitForBodyText(page, ["Policy Remediation Queue", "Decision Ledger", "Policy Audit"], 20_000);

  return {
    actions: [
      "Create policy remediation work orders for open violations",
      "Previous policy violations page",
      "Next policy violations page",
      "Set compliance policy effect block",
      "Set compliance policy approval approved",
      "Save Policy"
    ],
    fieldLabels: visibleFields.map((item) => item.label),
    proofAssertions,
    visibleActions,
    visibleFields
  };
}

async function validateAdminCommandCenterActionEvidence(page, { responses } = { responses: [] }) {
  const visibleActions = await Promise.all([
    visibleButtonByAccessibleName(
      page,
      /Export trust evidence bundle from admin command center/i,
      "Export trust evidence bundle from admin command center"
    ),
    visibleButtonByAccessibleName(
      page,
      /Log enterprise incident from admin command center/i,
      "Log enterprise incident from admin command center"
    ),
    visibleButtonByAccessibleName(
      page,
      /Complete latest enterprise incident runbook step/i,
      "Complete latest enterprise incident runbook step"
    ),
    visibleButtonByAccessibleName(
      page,
      /Resolve latest enterprise incident/i,
      "Resolve latest enterprise incident"
    ),
    visibleButtonByAccessibleName(
      page,
      /Admin export format JSON/i,
      "Admin export format JSON"
    ),
    visibleButtonByAccessibleName(
      page,
      /Admin audit filter Exports/i,
      "Admin audit filter Exports"
    )
  ]);
  const visibleFields = await Promise.all([
    visibleFieldByAccessibleLabel(page, /Admin audit search/i, "Admin audit search")
  ]);
  const proofAssertions = [
    "Enterprise Trust Evidence",
    "Incident Response Center",
    "Platform Health & Observability",
    "Audit Search"
  ];

  await clickButtonByAccessibleName(page, /Admin export format JSON/i);
  await page.getByLabel(/Admin audit search/i).fill("incident");
  await clickButtonByAccessibleName(page, /Admin audit filter Exports/i);
  const trustExportResponseIndex = responses.length;
  await clickButtonByAccessibleName(page, /Export trust evidence bundle from admin command center/i);
  await waitForEnterpriseResponse(responses, "/api/enterprise/reports/exports", {
    afterIndex: trustExportResponseIndex,
    debugBody: () => bodyTextPreview(page),
    method: "POST"
  });
  await waitForBodyText(page, ["Enterprise Trust Evidence", "Audit Search"], 20_000);

  const incidentResponseIndex = responses.length;
  await clickButtonByAccessibleName(page, /Log enterprise incident from admin command center/i);
  await waitForEnterpriseResponse(responses, "/api/enterprise/incidents", {
    afterIndex: incidentResponseIndex,
    debugBody: () => bodyTextPreview(page),
    method: "POST"
  });
  await waitForBodyText(page, ["Incident Response Center"], 20_000);

  return {
    actions: [
      "Export trust evidence bundle from admin command center",
      "Log enterprise incident from admin command center",
      "Complete latest enterprise incident runbook step",
      "Resolve latest enterprise incident",
      "Admin export format JSON",
      "Admin audit filter Exports"
    ],
    fieldLabels: visibleFields.map((item) => item.label),
    proofAssertions,
    visibleActions,
    visibleFields
  };
}

async function validateAssignmentManagementActionEvidence(page) {
  const visibleActions = await Promise.all([
    visibleButtonByAccessibleName(page, /Review submission for/i, "Review submission for"),
    visibleButtonByAccessibleName(page, /Retry LMS sync for/i, "Retry LMS sync for"),
    visibleButtonByAccessibleName(page, /Attach rubric for/i, "Attach rubric for"),
    visibleButtonByAccessibleName(page, /Sync assignment .* to LMS/i, "Sync assignment"),
    visibleButtonByAccessibleName(page, /Close assignment/i, "Close assignment")
  ]);

  return {
    actions: visibleActions.map((item) => item.action),
    visibleActions
  };
}

async function visibleFieldByAccessibleLabel(page, name, label) {
  const field = page.getByLabel(name).first();
  await field.waitFor({ state: "visible", timeout: 10_000 });

  return {
    count: await page.getByLabel(name).count(),
    label
  };
}

async function validateDataGovernanceActionEvidence(page, { responses } = { responses: [] }) {
  const visibleActions = await Promise.all([
    visibleButtonByAccessibleName(page, /Record tenant data export as JSON/i, "Record tenant data export as JSON"),
    visibleButtonByAccessibleName(page, /Run data retention dry run/i, "Run data retention dry run"),
    visibleButtonByAccessibleName(page, /Create access data subject request/i, "Create access data subject request"),
    visibleButtonByAccessibleName(page, /Select data export scope tenant/i, "Select data export scope tenant"),
    visibleButtonByAccessibleName(page, /Select data export format JSON/i, "Select data export format JSON"),
    visibleButtonByAccessibleName(page, /Set .* data request status to in review/i, "Set data request status to in review")
  ]);
  const visibleFields = await Promise.all([
    visibleFieldByAccessibleLabel(page, /Data subject request requester name/i, "Data subject request requester name"),
    visibleFieldByAccessibleLabel(page, /Data subject request reason/i, "Data subject request reason")
  ]);
  const proofAssertions = [
    "POST /api/enterprise/data-governance/exports",
    "POST /api/enterprise/data-governance/retention-runs",
    "POST /api/enterprise/data-governance/subject-requests",
    "Recent Exports",
    "Retention Runs",
    "Student Data Requests",
    "Governance Audit"
  ];

  const exportResponseIndex = responses.length;
  await clickButtonByAccessibleName(page, /Record tenant data export as JSON/i);
  await waitForEnterpriseResponse(responses, "/api/enterprise/data-governance/exports", {
    afterIndex: exportResponseIndex,
    method: "POST"
  });
  await waitForBodyText(page, ["Recent Exports", "tenant export"], 20_000);

  const retentionResponseIndex = responses.length;
  await clickButtonByAccessibleName(page, /Run data retention dry run/i);
  await waitForEnterpriseResponse(responses, "/api/enterprise/data-governance/retention-runs", {
    afterIndex: retentionResponseIndex,
    method: "POST"
  });
  await waitForBodyText(page, ["Retention Runs", "dry run retention"], 20_000);

  const subjectRequestResponseIndex = responses.length;
  await clickButtonByAccessibleName(page, /Create access data subject request/i);
  await waitForEnterpriseResponse(responses, "/api/enterprise/data-governance/subject-requests", {
    afterIndex: subjectRequestResponseIndex,
    method: "POST"
  });
  await waitForBodyText(page, ["Student Data Requests", "Guardian request"], 20_000);

  return {
    actions: [
      "Record tenant data export as JSON",
      "Run data retention dry run",
      "Create access data subject request",
      "Select data export scope tenant",
      "Select data export format JSON",
      "Set data request status to in review"
    ],
    fieldLabels: visibleFields.map((item) => item.label),
    proofAssertions,
    visibleActions,
    visibleFields
  };
}

async function validateReportsActionEvidence(page, { responses } = { responses: [] }) {
  const visibleActions = await Promise.all([
    visibleButtonByAccessibleName(page, /Create renewal evidence export as JSON/i, "Create renewal evidence export as JSON"),
    visibleButtonByAccessibleName(page, /Select report type Audit/i, "Select report type Audit"),
    visibleButtonByAccessibleName(page, /Select report export format JSON/i, "Select report export format JSON")
  ]);
  const proofAssertions = [
    "Recent Report Exports",
    "Audit Activity",
    "Renewal Evidence Packet",
    "JSON -",
    "Export Report"
  ];

  await clickButtonByAccessibleName(page, /Select report type Audit/i);

  const auditExportAction = await visibleButtonByAccessibleName(
    page,
    /Create Audit Activity report export as JSON/i,
    "Create Audit Activity report export as JSON"
  );
  const auditExportResponseIndex = responses.length;
  await clickButtonByAccessibleName(page, /Create Audit Activity report export as JSON/i);
  await waitForEnterpriseResponse(responses, "/api/enterprise/reports/exports", {
    afterIndex: auditExportResponseIndex,
    debugBody: () => bodyTextPreview(page),
    method: "POST"
  });
  await waitForBodyText(page, ["Recent Report Exports", "Audit Activity", "JSON -"], 20_000);

  const renewalExportResponseIndex = responses.length;
  await clickButtonByAccessibleName(page, /Create renewal evidence export as JSON/i);
  await waitForEnterpriseResponse(responses, "/api/enterprise/reports/exports", {
    afterIndex: renewalExportResponseIndex,
    debugBody: () => bodyTextPreview(page),
    method: "POST"
  });
  await waitForBodyText(
    page,
    ["Recent Report Exports", "Renewal Evidence Packet", "JSON -"],
    20_000
  );

  return {
    actions: [
      "Create renewal evidence export as JSON",
      "Select report type Audit",
      "Select report export format JSON",
      "Create Audit Activity report export as JSON"
    ],
    proofAssertions,
    visibleActions: [...visibleActions, auditExportAction]
  };
}

async function validateBillingActionEvidence(page) {
  const visibleActions = await Promise.all([
    visibleButtonByAccessibleName(page, /Select tenant plan Enterprise/i, "Select tenant plan Enterprise"),
    visibleButtonByAccessibleName(page, /Select billing status Active/i, "Select billing status Active"),
    visibleButtonByAccessibleName(page, /Save billing plan .* status/i, "Save billing plan")
  ]);
  const visibleFields = await Promise.all([
    visibleFieldByAccessibleLabel(page, /Billing owner email/i, "Billing owner email"),
    visibleFieldByAccessibleLabel(page, /Billing renewal ISO date/i, "Billing renewal ISO date"),
    visibleFieldByAccessibleLabel(page, /Teacher seat limit/i, "Teacher seat limit"),
    visibleFieldByAccessibleLabel(page, /Student seat limit/i, "Student seat limit")
  ]);
  const proofAssertions = [
    "Plan and capacity limits were saved.",
    "Tenant Contract",
    "Capacity Usage",
    "Organization Capacity",
    "Limit Events"
  ];

  await clickButtonByAccessibleName(page, /Select tenant plan Enterprise/i);
  await clickButtonByAccessibleName(page, /Select billing status Active/i);
  await page.getByLabel(/Billing owner email/i).fill("billing.enterprise+smoke@northview.edu");
  await page.getByLabel(/Billing renewal ISO date/i).fill("2027-06-30T00:00:00.000Z");
  await page.getByLabel(/Teacher seat limit/i).fill("1000");
  await page.getByLabel(/Student seat limit/i).fill("10000");
  await clickButtonByAccessibleName(page, /Save billing plan .* status/i);
  await waitForBodyText(page, ["Plan and capacity limits were saved.", "Capacity Usage"], 20_000);

  return {
    actions: [
      "Select tenant plan Enterprise",
      "Select billing status Active",
      "Save billing plan"
    ],
    fieldLabels: visibleFields.map((item) => item.label),
    proofAssertions,
    visibleActions
  };
}

function isTransientDevServerError(message) {
  return (
    message.includes("ERR_EMPTY_RESPONSE") ||
    message.includes("ERR_CONNECTION_RESET") ||
    message.includes("ERR_CONNECTION_REFUSED")
  );
}

function isIgnoredDevServerConsoleMessage(message) {
  const isProductionEvidence =
    process.env.NODE_ENV === "production" ||
    process.env.IS_ENTERPRISE_PRODUCTION_BUILD === "true";

  return (
    message.includes("net::ERR_NETWORK_IO_SUSPENDED") ||
    message.includes("Disconnected from Metro (1006)") ||
    (!isProductionEvidence &&
      message.includes("Clerk has been loaded with development keys")) ||
    (!isProductionEvidence &&
      message.includes("clerk.accounts.dev") &&
      message.includes("blocked by CORS policy")) ||
    (!isProductionEvidence &&
      message.includes("Failed to load resource: net::ERR_FAILED"))
  );
}

async function gotoReadModelPage(
  page,
  url,
  {
    attempts = 12,
    isServerAlive = () => true
  } = {}
) {
  let lastError;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    if (!isServerAlive()) {
      throw new Error(`Web server exited before read-model route became reachable: ${url}`);
    }

    try {
      const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45_000 });

      if (response && response.status() >= 500) {
        throw new Error(`Read-model smoke route returned HTTP ${response.status()} for ${url}.`);
      }

      await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
      return;
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      const transientDevServerError = isTransientDevServerError(message);

      if (!transientDevServerError || attempt === attempts) {
        throw error;
      }

      await new Promise((resolve) => setTimeout(resolve, Math.min(attempt * 2_000, 10_000)));
    }
  }

  throw lastError;
}

function enterprisePathFromUrl(responseUrl) {
  const parsed = new URL(responseUrl);
  return parsed.pathname;
}

function withRuntimeApiBaseUrl(pageUrl, apiBaseUrl) {
  const parsed = new URL(pageUrl);
  parsed.searchParams.set("apiBaseUrl", apiBaseUrl);
  return parsed.toString();
}

async function validatePage({
  browser,
  expectedEndpoints,
  forbiddenTextAssertions = [],
  interactions,
  name,
  screenshotPath,
  textAssertions,
  url,
  webProcess,
  viewport
}) {
  const page = await browser.newPage({ viewport });
  const responses = [];
  const consoleMessages = [];

  page.on("response", (response) => {
    const responseUrl = response.url();

    if (responseUrl.includes("/api/enterprise")) {
      responses.push({
        method: response.request().method(),
        path: enterprisePathFromUrl(responseUrl),
        status: response.status(),
        url: responseUrl
      });
    }
  });
  page.on("request", (request) => {
    const requestUrl = request.url();

    if (requestUrl.includes("/api/enterprise")) {
      responses.push({
        method: request.method(),
        path: enterprisePathFromUrl(requestUrl),
        status: "requested",
        url: requestUrl
      });
    }
  });
  page.on("requestfailed", (request) => {
    const requestUrl = request.url();

    if (requestUrl.includes("/api/enterprise")) {
      responses.push({
        error: request.failure()?.errorText,
        method: request.method(),
        path: enterprisePathFromUrl(requestUrl),
        status: "failed",
        url: requestUrl
      });
    }
  });
  page.on("console", (message) => {
    if (["error", "warning"].includes(message.type())) {
      const text = `${message.type()}: ${message.text()}`;

      if (!isIgnoredDevServerConsoleMessage(text)) {
        consoleMessages.push(text);
      }
    }
  });

  try {
    const runtimeApiBaseUrl = new URL(url).searchParams.get("apiBaseUrl");

    if (runtimeApiBaseUrl) {
      await page.addInitScript((value) => {
        globalThis.__DIGENTRA_RUNTIME_API_BASE_URL = value;
        globalThis.process = globalThis.process ?? {};
        globalThis.process.env = {
          ...(globalThis.process.env ?? {}),
          EXPO_PUBLIC_API_BASE_URL: value
        };
      }, runtimeApiBaseUrl);
    }

    await gotoReadModelPage(page, url, {
      isServerAlive: () => webProcess?.exitCode === null
    });
    await waitForBodyText(page, textAssertions);
    const interactionEvidence = interactions ? await interactions(page, { responses }) : undefined;
    const bodyText = await waitForBodyText(page, textAssertions);
    const forbiddenTextViolations = forbiddenTextAssertions.filter((assertion) =>
      bodyText.includes(assertion)
    );

    await waitForEndpointHits(responses, expectedEndpoints);
    await page.screenshot({ fullPage: true, path: screenshotPath });

    return {
      consoleMessages,
      expectedEndpoints,
      forbiddenTextAssertions,
      forbiddenTextViolations,
      interactionEvidence,
      name,
      responseIssues: responses.filter((response) => response.status >= 400),
      responses,
      screenshotPath,
      textAssertions,
      textLength: bodyText.length,
      viewport
    };
  } finally {
    await page.close();
  }
}

async function preparePostgresDatabase() {
  if (!requirePostgres) {
    return;
  }

  if (!process.env.DATABASE_URL?.trim()) {
    throw new Error("DATABASE_URL is required for --require-postgres.");
  }

  if (!preparePostgres) {
    return;
  }

  runCommand(npmCommand, ["run", "db:migrate"], {
    ENTERPRISE_STATE_BACKEND: "postgres"
  });
  runCommand(npmCommand, ["run", "db:import-state"], {
    ENTERPRISE_STATE_BACKEND: "postgres"
  });
}

async function main() {
  await fs.mkdir(artifactDir, { recursive: true });
  await preparePostgresDatabase();

  const apiEnv = {
    CORS_ALLOWED_ORIGINS: "",
    ...(requirePostgres ? { ENTERPRISE_STATE_BACKEND: "postgres" } : {})
  };
  const webPort = Number(process.env.E2E_WEB_PORT ?? await getFreePort());
  const webOrigin = `http://127.0.0.1:${webPort}`;
  const apiWithCors = await startEnterpriseApi({
    env: {
      ...apiEnv,
      CORS_ALLOWED_ORIGINS: webOrigin
    },
    label: requirePostgres ? "enterprise-ui-e2e-postgres" : "enterprise-ui-e2e"
  });
  let web;

  try {
    web = await startExpoWeb({
      apiBaseUrl: apiWithCors.baseUrl,
      webPort
    });
    const { chromium } = loadPlaywright();
    const browser = await chromium.launch({ headless: true });
    const cases = [
      {
        expectedEndpoints: expectedSchoolEndpoints,
        name: "desktop-school",
        screenshotPath: path.join(artifactDir, "enterprise-ui-read-model-school-desktop.png"),
        textAssertions: ["School Console", "Resources this month", "Progress & Intervention"],
        url: `${web.origin}/school?qa=enterprise-ui-read-model-smoke`,
        viewport: { width: 1440, height: 1000 }
      },
      {
        expectedEndpoints: expectedRosterEndpoints,
        interactions: validateRosterManagementImportProof,
        name: "desktop-roster-management",
        screenshotPath: path.join(artifactDir, "enterprise-ui-read-model-roster-management-desktop.png"),
        textAssertions: [
          "Roster Management",
          "Bulk Roster Import",
          "Scheduled SIS Sync",
          "Import Issue Queue",
          "Deprovision Access"
        ],
        url: `${web.origin}/roster?qa=enterprise-ui-read-model-smoke`,
        viewport: { width: 1440, height: 1200 }
      },
      {
        expectedEndpoints: expectedSecuritySettingsEndpoints,
        forbiddenTextAssertions: [
          "latestDirectoryJob.webhookSecretPreview",
          "raw-...cret",
          "exis...cret",
          "super-secret-2026"
        ],
        name: "desktop-security-settings",
        screenshotPath: path.join(artifactDir, "enterprise-ui-read-model-security-settings-desktop.png"),
        textAssertions: [
          "Security Settings",
          "Security Enforcement Readiness",
          "Single Sign-On",
          "SSO Claim Mapping",
          "IdP Directory Sync",
          "Tenant Security Policy"
        ],
        url: `${web.origin}/security?qa=enterprise-ui-read-model-smoke`,
        viewport: { width: 1440, height: 1300 }
      },
      {
        expectedEndpoints: expectedAssignmentManagementEndpoints,
        interactions: validateAssignmentManagementActionEvidence,
        name: "desktop-assignment-management",
        screenshotPath: path.join(artifactDir, "enterprise-ui-read-model-assignment-management-desktop.png"),
        textAssertions: [
          "Assignments",
          "Submission Review Queue",
          "LMS Sync Operations",
          "Assignment Queue",
          "Rubric & Standards"
        ],
        url: `${web.origin}/assignments?qa=enterprise-ui-read-model-smoke`,
        viewport: { width: 1440, height: 1300 }
      },
      {
        expectedEndpoints: expectedDataGovernanceEndpoints,
        interactions: validateDataGovernanceActionEvidence,
        name: "desktop-data-governance",
        screenshotPath: path.join(artifactDir, "enterprise-ui-read-model-data-governance-desktop.png"),
        textAssertions: [
          "Data Governance",
          "Data Export",
          "Retention Policy",
          "Student Data Request",
          "Governance Audit"
        ],
        url: `${web.origin}/data-governance?qa=enterprise-ui-read-model-smoke`,
        viewport: { width: 1440, height: 1300 }
      },
      {
        expectedEndpoints: expectedReportsEndpoints,
        interactions: validateReportsActionEvidence,
        name: "desktop-enterprise-reports",
        screenshotPath: path.join(artifactDir, "enterprise-ui-read-model-reports-desktop.png"),
        textAssertions: [
          "Enterprise Reports",
          "Renewal Evidence Packet",
          "Export Report",
          "Executive Summary",
          "Recent Report Exports"
        ],
        url: `${web.origin}/reports?qa=enterprise-ui-read-model-smoke`,
        viewport: { width: 1440, height: 1300 }
      },
      {
        expectedEndpoints: expectedBillingEndpoints,
        interactions: validateBillingActionEvidence,
        name: "desktop-billing-plan",
        screenshotPath: path.join(artifactDir, "enterprise-ui-read-model-billing-desktop.png"),
        textAssertions: [
          "Billing & Plan",
          "Tenant Contract",
          "Capacity Usage",
          "Organization Capacity",
          "Limit Events"
        ],
        url: `${web.origin}/billing?qa=enterprise-ui-read-model-smoke`,
        viewport: { width: 1440, height: 1200 }
      },
      {
        expectedEndpoints: expectedImplementationEndpoints,
        name: "mobile-implementation",
        screenshotPath: path.join(artifactDir, "enterprise-ui-read-model-implementation-mobile.png"),
        textAssertions: ["Implementation", "Launch gate", "Implementation Audit"],
        url: `${web.origin}/implementation?qa=enterprise-ui-read-model-smoke`,
        viewport: { width: 390, height: 844 }
      },
      {
        expectedEndpoints: expectedAccessControlEndpoints,
        name: "desktop-access-control",
        screenshotPath: path.join(artifactDir, "enterprise-ui-read-model-access-control-desktop.png"),
        textAssertions: [
          "Access Control",
          "Security Action Review",
          "Role Permission Matrix",
          "Access Review",
          "Active Sessions"
        ],
        url: `${web.origin}/access-control?qa=enterprise-ui-read-model-smoke`,
        viewport: { width: 1440, height: 1100 }
      },
      {
        expectedEndpoints: expectedDistrictLaunchEndpoints,
        interactions: validateDistrictLaunchActionEvidence,
        name: "desktop-district-launch",
        screenshotPath: path.join(artifactDir, "enterprise-ui-read-model-district-launch-desktop.png"),
        textAssertions: [
          "District Launch Console",
          "Launch Work Orders",
          "Owner-tracked rollout work",
          "Active",
          "Previous",
          "Next"
        ],
        url: `${web.origin}/district-launch?qa=enterprise-ui-read-model-smoke`,
        viewport: { width: 1440, height: 1100 }
      },
      {
        expectedEndpoints: expectedComplianceEndpoints,
        interactions: validateCompliancePolicyActionEvidence,
        name: "desktop-compliance-policy",
        screenshotPath: path.join(artifactDir, "enterprise-ui-read-model-compliance-policy-desktop.png"),
        textAssertions: [
          "Compliance Policy",
          "Policy Remediation Queue",
          "Owner-tracked policy remediation work",
          "Decision Ledger",
          "Previous",
          "Next"
        ],
        url: `${web.origin}/compliance?qa=enterprise-ui-read-model-smoke`,
        viewport: { width: 1440, height: 1100 }
      },
      {
        expectedEndpoints: expectedAdminCommandCenterEndpoints,
        interactions: validateAdminCommandCenterActionEvidence,
        name: "desktop-admin-command-center",
        screenshotPath: path.join(artifactDir, "enterprise-ui-read-model-admin-command-center-desktop.png"),
        textAssertions: [
          "Admin Command Center",
          "Enterprise Trust Evidence",
          "Incident Response Center",
          "Platform Health & Observability",
          "Audit Search"
        ],
        url: `${web.origin}/admin-center?qa=enterprise-ui-read-model-smoke`,
        viewport: { width: 1440, height: 1200 }
      }
    ];

    if (requirePostgres) {
      cases.push({
        expectedEndpoints: expectedAiOperationsEndpoints,
        name: "desktop-ai-operations",
        screenshotPath: path.join(artifactDir, "enterprise-ui-read-model-ai-operations-desktop.png"),
        textAssertions: [
          "AI Operations",
          "Archived Evidence Exports",
          "AI budget",
          "Outbox Events",
          "Policy Guard",
          "Model Governance",
          "Provider Credentials"
        ],
        url: `${web.origin}/ai-operations?qa=enterprise-ui-read-model-smoke`,
        viewport: { width: 1440, height: 1100 }
      });
    }
    const results = [];

    try {
      const selectedCases = surfaceFilters.size
        ? cases.filter((item) => surfaceFilters.has(item.name))
        : cases;

      if (surfaceFilters.size && selectedCases.length !== surfaceFilters.size) {
        const available = cases.map((item) => item.name).sort().join(", ");
        const selected = [...surfaceFilters].sort().join(", ");

        throw new Error(
          `Unknown enterprise UI smoke surface filter: ${selected}. Available surfaces: ${available}`
        );
      }

      for (const item of selectedCases) {
        results.push(await validatePage({
          browser,
          ...item,
          url: withRuntimeApiBaseUrl(item.url, apiWithCors.baseUrl),
          webProcess: web.process
        }));
      }
    } finally {
      await browser.close();
    }

    const result = {
      backend: requirePostgres ? "postgres" : "file",
      expectedEndpointCount: results.reduce(
        (count, item) => count + item.expectedEndpoints.length,
        0
      ),
      generatedAt: new Date().toISOString(),
      observedEndpointCount: results.reduce((count, item) => count + item.responses.length, 0),
      ok: results.every(
        (item) =>
          !item.responseIssues.length &&
          !item.consoleMessages.length &&
          !item.forbiddenTextViolations.length
      ),
      postgres: {
        databaseUrlConfigured: Boolean(process.env.DATABASE_URL?.trim()),
        prepared: preparePostgres,
        required: requirePostgres
      },
      reportPath,
      results,
      surfaceFilter: [...surfaceFilters],
      surfaceCount: results.length,
      webOrigin
    };

    await fs.writeFile(reportPath, `${JSON.stringify(result, null, 2)}\n`, "utf8");
    console.log(JSON.stringify(result, null, 2));

    if (!result.ok) {
      process.exitCode = 1;
    }
  } finally {
    stopProcess(web?.process);
    stopEnterpriseApi(apiWithCors.serverProcess);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
