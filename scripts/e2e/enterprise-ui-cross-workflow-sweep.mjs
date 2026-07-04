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
const reportPath = path.join(artifactDir, "enterprise-ui-cross-workflow-report.json");
const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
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
  const logPath = path.join(artifactDir, `enterprise-ui-cross-workflow-web-${webPort}.log`);
  const logFile = await fs.open(logPath, "a");
  const origin = `http://127.0.0.1:${webPort}`;
  const child = spawn(npmCommand, ["run", "web", "--", "--port", String(webPort)], {
    cwd: rootDir,
    env: {
      ...process.env,
      ...disabledClerkProviderEnv,
      CI: "1",
      EXPO_PUBLIC_API_BASE_URL: apiBaseUrl,
      EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "user_001",
      EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_northview",
      NODE_ENV: "development"
    },
    stdio: ["ignore", logFile.fd, logFile.fd]
  });

  try {
    await waitForUrl(`${origin}/school?qa=enterprise-ui-cross-workflow-sweep`, child);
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

function enterprisePathFromUrl(responseUrl) {
  const parsed = new URL(responseUrl);
  return parsed.pathname;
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

async function visibleButton(page, name, description) {
  const button = page.getByRole("button", { name }).first();
  await button.waitFor({ state: "visible", timeout: 15_000 });
  return {
    count: await page.getByRole("button", { name }).count(),
    description
  };
}

async function keyboardActivate(page, locator) {
  await locator.scrollIntoViewIfNeeded();
  await locator.focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(250);
}

function failureBody(message) {
  return JSON.stringify({
    error: {
      code: "E2E_INJECTED_NETWORK_FAILURE",
      message,
      requestId: "e2e-cross-workflow",
      status: 503
    },
    success: false
  });
}

function partitionInjectedFailureConsole(messages) {
  const expectedConsoleMessages = [];
  const unexpectedConsoleMessages = [];

  for (const message of messages) {
    if (message.includes("status of 503") || message.includes("Service Unavailable")) {
      expectedConsoleMessages.push(message);
    } else {
      unexpectedConsoleMessages.push(message);
    }
  }

  return {
    expectedConsoleMessages,
    unexpectedConsoleMessages
  };
}

async function runResponsiveAssignments(browser, origin) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
  const telemetry = attachTelemetry(page);
  const screenshotPath = path.join(
    artifactDir,
    "enterprise-ui-cross-workflow-assignments-desktop.png"
  );

  try {
    await page.goto(`${origin}/assignments?qa=enterprise-ui-cross-workflow-sweep`, {
      waitUntil: "networkidle",
      timeout: 45_000
    });
    const bodyText = await waitForBodyText(page, [
      "Assignments",
      "Submission Review Queue",
      "LMS Sync Operations",
      "Assignment Queue"
    ]);
    const controls = [
      await visibleButton(page, /Review submission for/i, "submission review action"),
      await visibleButton(page, /Attach rubric for/i, "rubric attachment action"),
      await visibleButton(page, /Close assignment/i, "assignment closure action")
    ];
    await page.screenshot({ fullPage: true, path: screenshotPath });

    return {
      bodyTextLength: bodyText.length,
      consoleMessages: telemetry.consoleMessages,
      controls,
      name: "desktop-assignments-responsive",
      responseIssues: telemetry.responses.filter((response) => response.status >= 400),
      responses: telemetry.responses,
      screenshotPath
    };
  } finally {
    await page.close();
  }
}

async function runResponsiveDataGovernance(browser, origin) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const telemetry = attachTelemetry(page);
  const screenshotPath = path.join(
    artifactDir,
    "enterprise-ui-cross-workflow-data-governance-mobile.png"
  );

  try {
    await page.goto(`${origin}/data-governance?qa=enterprise-ui-cross-workflow-sweep`, {
      waitUntil: "networkidle",
      timeout: 45_000
    });
    const bodyText = await waitForBodyText(page, [
      "Data Governance",
      "Data Export",
      "Retention Policy",
      "Student Data Request"
    ]);
    const controls = [
      await visibleButton(page, /Record tenant data export as JSON/i, "data export action"),
      await visibleButton(page, /Run data retention dry run/i, "retention dry-run action"),
      await visibleButton(page, /Create access data subject request/i, "DSR creation action")
    ];
    await page.screenshot({ fullPage: true, path: screenshotPath });

    return {
      bodyTextLength: bodyText.length,
      consoleMessages: telemetry.consoleMessages,
      controls,
      name: "mobile-data-governance-responsive",
      responseIssues: telemetry.responses.filter((response) => response.status >= 400),
      responses: telemetry.responses,
      screenshotPath
    };
  } finally {
    await page.close();
  }
}

async function runReportsNetworkRecovery(browser, origin) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 1000 } });
  const telemetry = attachTelemetry(page);
  const screenshotPath = path.join(
    artifactDir,
    "enterprise-ui-cross-workflow-reports-network.png"
  );
  let injectedFailureCount = 0;

  await page.route("**/api/enterprise/reports/exports", async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }

    injectedFailureCount += 1;
    await route.fulfill({
      body: failureBody("Injected report export outage."),
      contentType: "application/json",
      status: 503
    });
  });

  try {
    await page.goto(`${origin}/reports?qa=enterprise-ui-cross-workflow-sweep`, {
      waitUntil: "networkidle",
      timeout: 45_000
    });
    await waitForBodyText(page, ["Enterprise Reports", "Export Report", "Recent Report Exports"]);

    const auditTypeButton = page.getByRole("button", { name: /Select report type Audit/i }).first();
    await auditTypeButton.waitFor({ state: "visible", timeout: 15_000 });
    await keyboardActivate(page, auditTypeButton);

    const exportButton = page
      .getByRole("button", { name: /Create Audit Activity report export as JSON/i })
      .first();
    await exportButton.waitFor({ state: "visible", timeout: 15_000 });
    await exportButton.click();

    const bodyText = await waitForBodyText(page, [
      "Reports action needs attention",
      "Injected report export outage.",
      "Retry Last Reports Action",
      "Refresh Enterprise Reports Data"
    ]);
    await page.screenshot({ fullPage: true, path: screenshotPath });
    const consolePartitions = partitionInjectedFailureConsole(telemetry.consoleMessages);

    return {
      bodyTextLength: bodyText.length,
      consoleMessages: consolePartitions.unexpectedConsoleMessages,
      expectedConsoleMessages: consolePartitions.expectedConsoleMessages,
      injectedFailureCount,
      keyboardAssertions: ["Select report type Audit", "Create Audit Activity report export as JSON"],
      name: "network-reports-export-recovery",
      responseIssues: telemetry.responses.filter(
        (response) => response.status >= 400 && response.path !== "/api/enterprise/reports/exports"
      ),
      responses: telemetry.responses,
      screenshotPath
    };
  } finally {
    await page.close();
  }
}

async function runBillingNetworkRecovery(browser, origin) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 1000 } });
  const telemetry = attachTelemetry(page);
  const screenshotPath = path.join(
    artifactDir,
    "enterprise-ui-cross-workflow-billing-network.png"
  );
  let injectedFailureCount = 0;

  await page.route("**/api/enterprise/billing/plan", async (route) => {
    if (route.request().method() !== "PATCH") {
      await route.continue();
      return;
    }

    injectedFailureCount += 1;
    await route.fulfill({
      body: failureBody("Injected billing plan outage."),
      contentType: "application/json",
      status: 503
    });
  });

  try {
    await page.goto(`${origin}/billing?qa=enterprise-ui-cross-workflow-sweep`, {
      waitUntil: "networkidle",
      timeout: 45_000
    });
    await waitForBodyText(page, ["Billing & Plan", "Tenant Contract", "Limit Events"]);

    const enterprisePlanButton = page
      .getByRole("button", { name: /Select tenant plan Enterprise/i })
      .first();
    await enterprisePlanButton.waitFor({ state: "visible", timeout: 15_000 });
    await keyboardActivate(page, enterprisePlanButton);

    const saveButton = page.getByRole("button", { name: /Save billing plan .* status/i }).first();
    await saveButton.waitFor({ state: "visible", timeout: 15_000 });
    await saveButton.click();

    const bodyText = await waitForBodyText(page, [
      "Billing action needs attention",
      "Injected billing plan outage.",
      "Retry Last Billing Action",
      "Refresh Billing Data"
    ]);
    await page.screenshot({ fullPage: true, path: screenshotPath });
    const consolePartitions = partitionInjectedFailureConsole(telemetry.consoleMessages);

    return {
      bodyTextLength: bodyText.length,
      consoleMessages: consolePartitions.unexpectedConsoleMessages,
      expectedConsoleMessages: consolePartitions.expectedConsoleMessages,
      injectedFailureCount,
      keyboardAssertions: ["Select tenant plan Enterprise", "Save billing plan"],
      name: "network-billing-plan-recovery",
      responseIssues: telemetry.responses.filter(
        (response) => response.status >= 400 && response.path !== "/api/enterprise/billing/plan"
      ),
      responses: telemetry.responses,
      screenshotPath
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
    label: "enterprise-ui-cross-workflow"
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
      results.push(await runResponsiveAssignments(browser, web.origin));
      results.push(await runResponsiveDataGovernance(browser, web.origin));
      results.push(await runReportsNetworkRecovery(browser, web.origin));
      results.push(await runBillingNetworkRecovery(browser, web.origin));
    } finally {
      await browser.close();
    }

    const result = {
      generatedAt: new Date().toISOString(),
      ok: results.every(
        (item) =>
          !item.responseIssues.length &&
          !item.consoleMessages.length &&
          (item.injectedFailureCount === undefined || item.injectedFailureCount > 0)
      ),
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
    stopProcess(web?.process);
    stopEnterpriseApi(apiWithCors.serverProcess);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
