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
const artifactDir = path.join(rootDir, "work", "e2e");
const reportPath = path.join(artifactDir, "enterprise-worker-runtime-browser-report.json");
const screenshotPath = path.join(artifactDir, "enterprise-worker-runtime-school.png");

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
  const child = spawn(npmCommand, ["run", "web", "--", "--port", String(webPort)], {
    cwd: rootDir,
    env: {
      ...process.env,
      CI: "1",
      EXPO_PUBLIC_API_BASE_URL: apiBaseUrl,
      EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "user_001",
      EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_northview",
      NODE_ENV: "development"
    },
    stdio: ["ignore", logFile.fd, logFile.fd]
  });

  try {
    await waitForUrl(`${origin}/school?qa=enterprise-worker-runtime-browser`, child);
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
  return new URL(responseUrl).pathname;
}

function unexpectedConsoleMessages(messages) {
  return messages.filter(
    (message) =>
      !/Failed to load resource: the server responded with a status of 503/.test(message)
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
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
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

    await page.addInitScript((value) => {
      globalThis.__DIGENTRA_RUNTIME_API_BASE_URL = value;
      globalThis.process = globalThis.process ?? {};
      globalThis.process.env = {
        ...(globalThis.process.env ?? {}),
        EXPO_PUBLIC_API_BASE_URL: value
      };
    }, api.baseUrl);

    const pageUrl = new URL(`${web.origin}/school`);
    pageUrl.searchParams.set("qa", "enterprise-worker-runtime-browser");
    pageUrl.searchParams.set("apiBaseUrl", api.baseUrl);
    const response = await page.goto(pageUrl.toString(), {
      waitUntil: "domcontentloaded",
      timeout: 45_000
    });

    assert(response && response.status() < 500, "Worker runtime browser route should not return 5xx.");
    await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
    const bodyText = await waitForText(page, [
      "School Console",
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
    const healthResponse = await fetch(`${api.baseUrl}/api/enterprise/health`, {
      headers: {
        origin: webOrigin,
        "x-digentra-request-id": "enterprise_worker_runtime_browser_health"
      }
    });
    const healthPayload = await healthResponse.json();

    assert(api.runtime === "worker", "E2E API harness should run in Worker mode.");
    assert(retryButtonVisible, "Worker runtime recovery action should be accessible.");
    assert(
      api.output().includes("digentra_cloudflare_api_worker_http_bridge_ready"),
      "Worker HTTP bridge should emit ready provenance."
    );
    assert(
      snapshotResponse?.status === 503,
      `Browser should observe tenant route fail-closed from Worker. Responses: ${JSON.stringify(
        responses
      )}. Console: ${consoleMessages.join("\\n")}`
    );
    assert(healthPayload.runtime === "cloudflare-workers", "Health response should prove Worker runtime.");
    assert(
      healthResponse.headers.get("Access-Control-Allow-Origin") === webOrigin,
      "Worker health response should allow the Expo web origin."
    );
    const unexpectedConsole = unexpectedConsoleMessages(consoleMessages);
    assert(
      unexpectedConsole.length === 0,
      `Unexpected browser console messages: ${unexpectedConsole.join("\n")}`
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
        bodyTextLength: bodyText.length,
        consoleMessages,
        retryButtonVisible,
        unexpectedConsole,
        responses,
        screenshotPath,
        webOrigin
      },
      checks: [
        "worker-api-harness",
        "worker-health-cors",
        "browser-recovery-banner",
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
          responses: responses.map((item) => `${item.method} ${item.status} ${item.path}`)
        },
        null,
        2
      )
    );
  } finally {
    await browser?.close?.();
    if (web) {
      stopProcess(web.process);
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
