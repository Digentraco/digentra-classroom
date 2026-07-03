import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import {
  assert,
  rootDir,
  startEnterpriseApi,
  stopEnterpriseApi
} from "../smoke/enterprise-smoke-utils.mjs";

const require = createRequire(import.meta.url);
const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
const canSignalProcessGroup = process.platform !== "win32";
const artifactDir = path.join(rootDir, "work", "e2e");
const reportPath = path.join(artifactDir, "enterprise-worker-runtime-browser-report.json");
const surfaceCases = [
  {
    name: "school",
    route: "/school",
    screenshotFileName: "enterprise-worker-runtime-school.png",
    title: "School Console",
    viewport: { width: 1366, height: 900 }
  },
  {
    name: "roster-management",
    route: "/roster",
    screenshotFileName: "enterprise-worker-runtime-roster-management.png",
    title: "Roster Management",
    viewport: { width: 1366, height: 1000 }
  },
  {
    name: "security-settings",
    route: "/security",
    screenshotFileName: "enterprise-worker-runtime-security-settings.png",
    title: "Security Settings",
    viewport: { width: 1366, height: 1000 }
  },
  {
    name: "assignment-management",
    route: "/assignments",
    screenshotFileName: "enterprise-worker-runtime-assignment-management.png",
    title: "Assignments",
    viewport: { width: 1366, height: 1000 }
  },
  {
    name: "data-governance",
    route: "/data-governance",
    screenshotFileName: "enterprise-worker-runtime-data-governance.png",
    title: "Data Governance",
    viewport: { width: 1366, height: 1000 }
  },
  {
    name: "enterprise-reports",
    route: "/reports",
    screenshotFileName: "enterprise-worker-runtime-reports.png",
    title: "Enterprise Reports",
    viewport: { width: 1366, height: 1000 }
  },
  {
    name: "billing-plan",
    route: "/billing",
    screenshotFileName: "enterprise-worker-runtime-billing.png",
    title: "Billing & Plan",
    viewport: { width: 1366, height: 1000 }
  },
  {
    name: "implementation",
    route: "/implementation",
    screenshotFileName: "enterprise-worker-runtime-implementation.png",
    title: "Implementation",
    viewport: { width: 390, height: 844 }
  },
  {
    name: "access-control",
    route: "/access-control",
    screenshotFileName: "enterprise-worker-runtime-access-control.png",
    title: "Access Control",
    viewport: { width: 1366, height: 1000 }
  },
  {
    name: "district-launch",
    route: "/district-launch",
    screenshotFileName: "enterprise-worker-runtime-district-launch.png",
    title: "District Launch Console",
    viewport: { width: 1366, height: 1000 }
  },
  {
    name: "compliance-policy",
    route: "/compliance",
    screenshotFileName: "enterprise-worker-runtime-compliance-policy.png",
    title: "Compliance Policy",
    viewport: { width: 1366, height: 1000 }
  },
  {
    name: "admin-command-center",
    route: "/admin-center",
    screenshotFileName: "enterprise-worker-runtime-admin-command-center.png",
    title: "Admin Command Center",
    viewport: { width: 1366, height: 1000 }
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

async function waitForUrl(url, child, timeoutMs = 45_000) {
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
  const logPath = path.join(artifactDir, `enterprise-worker-runtime-web-${webPort}.log`);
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
      EXPO_PUBLIC_DISABLE_CLERK_PROVIDER: "true",
      EXPO_PUBLIC_CLERK_GOOGLE_ANDROID_CLIENT_ID: "",
      EXPO_PUBLIC_CLERK_GOOGLE_IOS_CLIENT_ID: "",
      EXPO_PUBLIC_CLERK_GOOGLE_IOS_URL_SCHEME: "",
      EXPO_PUBLIC_CLERK_GOOGLE_WEB_CLIENT_ID: "",
      EXPO_PUBLIC_CLERK_IOS_CLIENT_ID: "",
      EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: "",
      EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "user_001",
      EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_northview",
      NODE_ENV: "development"
    },
    stdio: ["ignore", logFile.fd, logFile.fd]
  });

  try {
    await waitForUrl(`${origin}/school?qa=enterprise-worker-runtime-browser`, child);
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
  return new URL(responseUrl).pathname;
}

function unexpectedConsoleMessages(messages) {
  return messages.filter(
    (message) =>
      !/Failed to load resource: the server responded with a status of 503/.test(message) &&
      !/Clerk has been loaded with development keys/.test(message) &&
      !/clerk\.accounts\.dev.*blocked by CORS policy/.test(message) &&
      !/Failed to load resource: net::ERR_FAILED/.test(message)
  );
}

async function waitForText(page, expectedText, timeoutMs = 30_000) {
  const startedAt = Date.now();
  let lastBodyText = "";

  while (Date.now() - startedAt < timeoutMs) {
    const bodyText = await page.locator("body").innerText().catch(() => "");
    lastBodyText = bodyText;

    if (expectedText.every((text) => bodyText.includes(text))) {
      return bodyText;
    }

    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  throw new Error(
    `Expected browser text was not observed: ${expectedText.join(", ")}. Body preview: ${lastBodyText.slice(
      0,
      1200
    )}`
  );
}

async function main() {
  await fs.mkdir(artifactDir, { recursive: true });

  const webPort = Number(process.env.E2E_WEB_PORT ?? await getFreePort());
  const webOrigin = `http://127.0.0.1:${webPort}`;
  const api = await startEnterpriseApi({
    env: {
      CORS_ALLOWED_ORIGINS: webOrigin,
      ENTERPRISE_E2E_API_RUNTIME: "worker"
    },
    label: "enterprise-worker-runtime-browser"
  });
  let web;
  let browser;

  try {
    web = await startExpoWeb({
      apiBaseUrl: api.baseUrl,
      webPort
    });

    const { chromium } = loadPlaywright();
    browser = await chromium.launch({ headless: true });
    const results = [];

    for (const surface of surfaceCases) {
      const page = await browser.newPage({ viewport: surface.viewport });
      const responses = [];
      const consoleMessages = [];
      const screenshotPath = path.join(artifactDir, surface.screenshotFileName);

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

          if (!/Download the React DevTools|Warning: componentWillReceiveProps/.test(text)) {
            consoleMessages.push(text);
          }
        }
      });

      try {
        await page.addInitScript((value) => {
          globalThis.__DIGENTRA_DISABLE_CLERK_PROVIDER = true;
          globalThis.__DIGENTRA_RUNTIME_API_BASE_URL = value;
          globalThis.process = globalThis.process ?? {};
          globalThis.process.env = {
            ...(globalThis.process.env ?? {}),
            EXPO_PUBLIC_API_BASE_URL: value,
            EXPO_PUBLIC_DISABLE_CLERK_PROVIDER: "true"
          };
        }, api.baseUrl);

        const pageUrl = new URL(`${web.origin}${surface.route}`);
        pageUrl.searchParams.set("qa", "enterprise-worker-runtime-browser");
        pageUrl.searchParams.set("apiBaseUrl", api.baseUrl);
        const response = await page.goto(pageUrl.toString(), {
          waitUntil: "domcontentloaded",
          timeout: 45_000
        });

        assert(
          response && response.status() < 500,
          `Worker runtime browser route should not return 5xx for ${surface.name}.`
        );
        await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
        const bodyText = await waitForText(page, [
          surface.title,
          "Enterprise Sync Issue"
        ]);
        const retryButtonVisible = await page
          .getByRole("button", { name: /Retry enterprise workspace sync/i })
          .isVisible()
          .catch(async () =>
            page.locator('[aria-label="Retry enterprise workspace sync"]').isVisible().catch(() => false)
          );
        await page.screenshot({ fullPage: true, path: screenshotPath });

        const snapshotResponse = responses.find((item) => item.path === "/api/enterprise/snapshot");
        const unexpectedConsole = unexpectedConsoleMessages(consoleMessages);

        assert(retryButtonVisible, `Worker runtime recovery action should be accessible for ${surface.name}.`);
        assert(
          snapshotResponse?.status === 503,
          `Browser should observe tenant route fail-closed from Worker for ${surface.name}. Responses: ${JSON.stringify(
            responses
          )}. Console: ${consoleMessages.join("\\n")}`
        );
        assert(
          unexpectedConsole.length === 0,
          `Unexpected browser console messages for ${surface.name}: ${unexpectedConsole.join("\n")}`
        );

        results.push({
          bodyTextLength: bodyText.length,
          consoleMessages,
          name: surface.name,
          responses,
          retryButtonVisible,
          route: surface.route,
          screenshotPath,
          title: surface.title,
          unexpectedConsole,
          viewport: surface.viewport
        });
      } finally {
        await page.close();
      }
    }

    const healthResponse = await fetch(`${api.baseUrl}/api/enterprise/health`, {
      headers: {
        origin: webOrigin,
        "x-digentra-request-id": "enterprise_worker_runtime_browser_health"
      }
    });
    const healthPayload = await healthResponse.json();

    assert(api.runtime === "worker", "E2E API harness should run in Worker mode.");
    assert(
      api.output().includes("digentra_cloudflare_api_worker_http_bridge_ready"),
      "Worker HTTP bridge should emit ready provenance."
    );
    assert(healthPayload.runtime === "cloudflare-workers", "Health response should prove Worker runtime.");
    assert(
      healthResponse.headers.get("Access-Control-Allow-Origin") === webOrigin,
      "Worker health response should allow the Expo web origin."
    );

    const report = {
      generatedAt: new Date().toISOString(),
      ok: true,
      reportPath,
      runtime: "cloudflare-api-worker-browser",
      api: {
        baseUrl: api.baseUrl,
        runtime: api.runtime
      },
      browser: {
        results,
        surfaceCount: results.length,
        tenantRouteFailClosedCount: results.reduce(
          (count, result) =>
            count + result.responses.filter((item) => item.status === 503).length,
          0
        ),
        webOrigin
      },
      checks: [
        "worker-api-harness",
        "worker-health-cors",
        "browser-recovery-banner-all-surfaces",
        "tenant-route-fail-closed",
        "no-browser-console-errors"
      ]
    };

    await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
    console.log(
      JSON.stringify(
        {
          ok: true,
          reportPath,
          responses: results.flatMap((result) =>
            result.responses.map((item) => `${result.name} ${item.method} ${item.status} ${item.path}`)
          ),
          surfaceCount: results.length
        },
        null,
        2
      )
    );
  } finally {
    await browser?.close?.();
    if (web) {
      await stopProcess(web.process);
    }
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch(async (error) => {
  await fs.mkdir(artifactDir, { recursive: true });
  await fs.writeFile(
    reportPath,
    `${JSON.stringify(
      {
        error: error instanceof Error ? error.message : String(error),
        generatedAt: new Date().toISOString(),
        ok: false,
        reportPath,
        runtime: "cloudflare-api-worker-browser"
      },
      null,
      2
    )}\n`,
    "utf8"
  );
  console.error(error);
  process.exitCode = 1;
});
