#!/usr/bin/env node

import { spawn } from "node:child_process";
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
const artifactDir = path.join(rootDir, "work", "e2e");
const reportPath = path.join(artifactDir, "enterprise-role-journey-report.json");
const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
const qaTag = "enterprise-role-journey-sweep";
const canSignalProcessGroup = process.platform !== "win32";

const roleJourneys = [
  {
    expectedEndpoints: [
      "/api/enterprise/audit-log",
      "/api/enterprise/district-launch-console",
      "/api/enterprise/implementation-readiness",
      "/api/enterprise/implementation/launch-evidence",
      "/api/enterprise/snapshot"
    ],
    name: "launch-owner-journey",
    screenshotFile: "enterprise-role-journey-launch-owner.png",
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
    ],
    viewport: { width: 1366, height: 1000 }
  },
  {
    expectedEndpoints: [
      "/api/enterprise/lms-sync-queue",
      "/api/enterprise/snapshot"
    ],
    name: "teacher-journey",
    screenshotFile: "enterprise-role-journey-teacher.png",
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
    ],
    viewport: { width: 1366, height: 1000 }
  },
  {
    expectedEndpoints: [
      "/api/enterprise/analytics",
      "/api/enterprise/audit-log",
      "/api/enterprise/progress-analytics",
      "/api/enterprise/snapshot"
    ],
    name: "school-admin-journey",
    screenshotFile: "enterprise-role-journey-school-admin.png",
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
    ],
    viewport: { width: 1440, height: 1100 }
  },
  {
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
    screenshotFile: "enterprise-role-journey-district-admin.png",
    steps: [
      {
        route: "/admin-center",
        expectedEndpoints: [
          "/api/enterprise/accessibility",
          "/api/enterprise/continuity",
          "/api/enterprise/incidents",
          "/api/enterprise/procurement-readiness",
          "/api/enterprise/reports/trust-evidence",
          "/api/enterprise/service-health"
        ],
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
    ],
    viewport: { width: 1440, height: 1200 }
  }
];

function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require(path.join(rootDir, "work/pw-runner/node_modules/playwright"));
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

async function startExpoWeb({ apiBaseUrl, webPort }) {
  const logPath = path.join(artifactDir, `enterprise-role-journey-web-${webPort}.log`);
  const logFile = await fs.open(logPath, "a");
  const origin = `http://127.0.0.1:${webPort}`;
  const child = spawn(npmCommand, ["run", "web", "--", "--clear", "--port", String(webPort)], {
    cwd: rootDir,
    detached: canSignalProcessGroup,
    env: {
      ...process.env,
      CI: "1",
      EXPO_NO_DOTENV: "1",
      EXPO_PUBLIC_API_BASE_URL: apiBaseUrl,
      EXPO_PUBLIC_CLERK_ANDROID_CLIENT_ID: "",
      EXPO_PUBLIC_CLERK_GOOGLE_ANDROID_CLIENT_ID: "",
      EXPO_PUBLIC_CLERK_GOOGLE_IOS_CLIENT_ID: "",
      EXPO_PUBLIC_CLERK_GOOGLE_IOS_URL_SCHEME: "",
      EXPO_PUBLIC_CLERK_GOOGLE_WEB_CLIENT_ID: "",
      EXPO_PUBLIC_CLERK_IOS_CLIENT_ID: "",
      EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: "",
      EXPO_PUBLIC_DISABLE_CLERK_PROVIDER: "true",
      EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "user_001",
      EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_northview",
      NODE_ENV: "development"
    },
    stdio: ["ignore", logFile.fd, logFile.fd]
  });

  try {
    await waitForUrl(`${origin}/implementation?qa=${qaTag}`, child);
  } catch (error) {
    await stopProcess(child);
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

function signalChild(child, signal) {
  if (canSignalProcessGroup && child.pid) {
    try {
      process.kill(-child.pid, signal);
      return;
    } catch (error) {
      if (error?.code !== "ESRCH") {
        throw error;
      }
    }
  }

  child.kill(signal);
}

async function stopProcess(child, { graceMs = 1500 } = {}) {
  if (!child || child.exitCode !== null) {
    return;
  }

  await new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(killTimer);
      child.off("exit", finish);
      resolve();
    };
    const killTimer = setTimeout(() => {
      if (child.exitCode === null) {
        signalChild(child, "SIGKILL");
      }

      finish();
    }, graceMs);

    child.once("exit", finish);
    signalChild(child, "SIGINT");
  });
}

function enterprisePathFromUrl(responseUrl) {
  const parsed = new URL(responseUrl);
  return parsed.pathname;
}

function attachTelemetry(page) {
  const responses = [];
  const consoleMessages = [];

  page.on("response", (response) => {
    const responseUrl = response.url();

    if (responseUrl.includes("/api/enterprise")) {
      responses.push({
        path: enterprisePathFromUrl(responseUrl),
        status: response.status(),
        url: responseUrl
      });
    }
  });
  page.on("console", (message) => {
    if (message.type() === "error") {
      consoleMessages.push(`${message.type()}: ${message.text()}`);
    }
  });

  return { consoleMessages, responses };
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

async function waitForEndpointHits(responses, expectedPaths, timeoutMs = 30_000) {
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

  const missing = expectedPaths.filter((expectedPath) =>
    !responses.some((response) => response.path === expectedPath && response.status < 400)
  );
  const observed = responses
    .map((response) => `${response.status} ${response.path}`)
    .join(", ");
  throw new Error(
    `Expected role journey API endpoint hits were not observed: ${missing.join(", ")}\nObserved enterprise responses: ${observed || "none"}`
  );
}

async function gotoRoleJourneyStep(page, url, attempts = 3) {
  let lastError;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45_000 });

      if (response && response.status() >= 500) {
        throw new Error(`Role journey route returned HTTP ${response.status()} for ${url}.`);
      }

      await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
      return;
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      const transientDevServerError =
        message.includes("ERR_EMPTY_RESPONSE") ||
        message.includes("ERR_CONNECTION_RESET") ||
        message.includes("ERR_CONNECTION_REFUSED");

      if (!transientDevServerError || attempt === attempts) {
        throw error;
      }

      await new Promise((resolve) => setTimeout(resolve, attempt * 750));
    }
  }

  throw lastError;
}

async function runRoleJourney(browser, origin, journey) {
  const page = await browser.newPage({ viewport: journey.viewport });
  const telemetry = attachTelemetry(page);
  const screenshotPath = path.join(artifactDir, journey.screenshotFile);
  const visitedSteps = [];
  let bodyTextLength = 0;

  try {
    for (const step of journey.steps) {
      const url = `${origin}${step.route}?qa=${qaTag}`;

      await gotoRoleJourneyStep(page, url);
      const bodyText = await waitForBodyText(page, step.textAssertions);
      if (step.expectedEndpoints?.length) {
        await waitForEndpointHits(telemetry.responses, step.expectedEndpoints);
      }

      bodyTextLength += bodyText.length;
      visitedSteps.push({
        route: step.route,
        textAssertions: step.textAssertions,
        url
      });
    }

    await waitForEndpointHits(telemetry.responses, journey.expectedEndpoints);
    await page.screenshot({ fullPage: true, path: screenshotPath });

    return {
      bodyTextLength,
      consoleMessages: telemetry.consoleMessages,
      expectedEndpoints: journey.expectedEndpoints,
      name: journey.name,
      responseIssues: telemetry.responses.filter((response) => response.status >= 400),
      responses: telemetry.responses,
      screenshotPath,
      visitedSteps
    };
  } finally {
    await page.close();
  }
}

async function main() {
  await fs.mkdir(artifactDir, { recursive: true });

  const webPort = Number(process.env.E2E_WEB_PORT ?? await getFreePort());
  const webOrigin = `http://127.0.0.1:${webPort}`;
  const apiWithCors = await startEnterpriseApi({
    env: {
      CORS_ALLOWED_ORIGINS: webOrigin
    },
    label: "enterprise-role-journey"
  });
  let web;

  try {
    web = await startExpoWeb({
      apiBaseUrl: apiWithCors.baseUrl,
      webPort
    });

    const { chromium } = loadPlaywright();
    const browser = await chromium.launch({ headless: true });
    const results = [];

    try {
      for (const journey of roleJourneys) {
        results.push(await runRoleJourney(browser, web.origin, journey));
      }
    } finally {
      await browser.close();
    }

    const result = {
      generatedAt: new Date().toISOString(),
      ok: results.every((item) => !item.responseIssues.length && !item.consoleMessages.length),
      reportPath,
      results,
      webOrigin
    };

    await fs.writeFile(reportPath, `${JSON.stringify(result, null, 2)}\n`, "utf8");
    console.log(JSON.stringify(result, null, 2));

    if (!result.ok) {
      process.exitCode = 1;
    }
  } finally {
    await stopProcess(web?.process);
    stopEnterpriseApi(apiWithCors.serverProcess);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
