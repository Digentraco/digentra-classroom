#!/usr/bin/env node

import { Buffer } from "node:buffer";
import { spawn } from "node:child_process";
import { createSign, generateKeyPairSync } from "node:crypto";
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
const reportPath = path.join(artifactDir, "enterprise-session-tenant-operation-report.json");
const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
const qaTag = "enterprise-session-tenant-operation-sweep";
const tenantId = "tenant_northview";
const outsideTenantId = "tenant_cross_boundary";
const actorId = "user_001";
const e2eSsoJwtAudience = "digentra-classroom-api";
const e2eSsoJwtIssuer = "https://idp.northview.edu";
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
const e2eSsoJwtKeyPair = generateKeyPairSync("rsa", { modulusLength: 2048 });
const e2eSsoJwtPublicKeyPem = e2eSsoJwtKeyPair.publicKey
  .export({ format: "pem", type: "spki" })
  .toString();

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
  const logPath = path.join(artifactDir, `enterprise-session-tenant-operation-web-${webPort}.log`);
  const logFile = await fs.open(logPath, "a");
  const origin = `http://127.0.0.1:${webPort}`;
  const child = spawn(npmCommand, ["run", "web", "--", "--port", String(webPort)], {
    cwd: rootDir,
    env: {
      ...process.env,
      ...disabledClerkProviderEnv,
      CI: "1",
      EXPO_PUBLIC_API_BASE_URL: apiBaseUrl,
      EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: actorId,
      EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL: "https://sso.northview.example/start",
      EXPO_PUBLIC_ENTERPRISE_TENANT_ID: tenantId,
      NODE_ENV: "development"
    },
    stdio: ["ignore", logFile.fd, logFile.fd]
  });

  try {
    await waitForUrl(`${origin}/school?qa=${qaTag}`, child);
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

function base64UrlJson(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function signE2eSsoJwt(overrides = {}) {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const header = {
    alg: "RS256",
    kid: "digentra-classroom-e2e",
    typ: "JWT"
  };
  const payload = {
    aud: e2eSsoJwtAudience,
    digentra_tenant_id: tenantId,
    email: "sso.callback@northview.edu",
    exp: nowSeconds + 300,
    groups: ["northview-admins"],
    iat: nowSeconds,
    iss: e2eSsoJwtIssuer,
    name: "SSO Callback Admin",
    nbf: nowSeconds - 5,
    sub: "sso-callback-subject",
    ...overrides
  };
  const signingInput = `${base64UrlJson(header)}.${base64UrlJson(payload)}`;
  const signer = createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(e2eSsoJwtKeyPair.privateKey).toString("base64url");

  return `${signingInput}.${signature}`;
}

async function createProductionSsoSession(apiBaseUrl) {
  const response = await fetch(`${apiBaseUrl}/api/enterprise/auth/sso-session`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-digentra-actor-id": actorId,
      "x-digentra-tenant-id": tenantId,
      "x-digentra-user-id": actorId,
      "x-digentra-request-id": "req_seed_sso_callback"
    },
    body: JSON.stringify({
      idToken: signE2eSsoJwt({ sub: "sso-seeded-session-spoof-source" }),
      deviceName: "Playwright SSO callback"
    })
  });
  const payload = await response.json();

  if (!response.ok || !payload.auth?.session?.id) {
    throw new Error(`Could not create production SSO session: ${JSON.stringify(payload)}`);
  }

  return payload.auth.session;
}

function attachTelemetry(page) {
  const requests = [];
  const responses = [];
  const consoleMessages = [];

  page.on("request", (request) => {
    const requestUrl = request.url();

    if (requestUrl.includes("/api/enterprise")) {
      const headers = request.headers();
      requests.push({
        actorHeader: headers["x-digentra-user-id"],
        method: request.method(),
        path: enterprisePathFromUrl(requestUrl),
        sessionHeader: headers["x-digentra-session-id"],
        tenantHeader: headers["x-digentra-tenant-id"],
        url: requestUrl
      });
    }
  });

  page.on("response", (response) => {
    const responseUrl = response.url();

    if (responseUrl.includes("/api/enterprise")) {
      const headers = response.request().headers();
      responses.push({
        actorHeader: headers["x-digentra-user-id"],
        method: response.request().method(),
        path: enterprisePathFromUrl(responseUrl),
        sessionHeader: headers["x-digentra-session-id"],
        status: response.status(),
        tenantHeader: headers["x-digentra-tenant-id"],
        url: responseUrl
      });
    }
  });
  page.on("console", (message) => {
    if (message.type() === "error") {
      consoleMessages.push(`${message.type()}: ${message.text()}`);
    }
  });

  return { consoleMessages, requests, responses };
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

async function waitForResponseMatch(responses, predicate, description, timeoutMs = 15_000) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    const match = responses.find(predicate);

    if (match) {
      return match;
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  const recentResponses = responses.slice(-10);
  throw new Error(
    [
      `Expected enterprise response was not observed: ${description}`,
      `Recent enterprise responses: ${JSON.stringify(recentResponses, null, 2)}`
    ].join("\n")
  );
}

function unexpectedResponseIssues(responses, expectedIssue) {
  return responses.filter((response) => response.status >= 400 && !expectedIssue(response));
}

function tenantHeaderIssues(responses, expectedTenantId = tenantId) {
  return responses.filter((response) => response.tenantHeader !== expectedTenantId);
}

function partitionExpectedSessionConsole(messages) {
  const expectedConsoleMessages = [];
  const unexpectedConsoleMessages = [];

  for (const message of messages) {
    if (
      message.includes("status of 401") ||
      message.includes("status of 403") ||
      message.includes("Unauthorized") ||
      message.includes("Forbidden")
    ) {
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

function isTransientNavigationError(error) {
  const message = error instanceof Error ? error.message : String(error);

  return [
    "net::ERR_CONNECTION_REFUSED",
    "net::ERR_CONNECTION_RESET",
    "net::ERR_EMPTY_RESPONSE",
    "net::ERR_NETWORK_IO_SUSPENDED"
  ].some((needle) => message.includes(needle));
}

async function gotoEnterprisePage(page, url, { attempts = 4, timeout = 45_000 } = {}) {
  let lastError;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await page.goto(url, {
        waitUntil: "networkidle",
        timeout
      });
    } catch (error) {
      lastError = error;

      if (!isTransientNavigationError(error) || attempt === attempts) {
        throw error;
      }

      await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
    }
  }

  throw lastError;
}

function e2eJsonHeaders(route, headers = {}) {
  const normalizedHeaders = { ...headers };
  const requestOrigin = route.request().headers().origin ?? "http://127.0.0.1";

  delete normalizedHeaders["content-length"];
  normalizedHeaders["access-control-allow-credentials"] = "true";
  normalizedHeaders["access-control-allow-headers"] =
    "content-type,x-digentra-user-id,x-digentra-tenant-id,x-digentra-request-id,x-digentra-session-id,x-digentra-session-token";
  normalizedHeaders["access-control-allow-methods"] = "GET,POST,PATCH,PUT,DELETE,OPTIONS";
  normalizedHeaders["access-control-allow-origin"] = requestOrigin;
  normalizedHeaders["access-control-expose-headers"] = "x-digentra-request-id";
  normalizedHeaders["content-type"] = "application/json";
  normalizedHeaders.vary = "Origin";

  return normalizedHeaders;
}

function buildExpiredPolicyExceptionSnapshotPayload(payload) {
  const snapshot = payload.snapshot;
  const sourceSessions = Array.isArray(snapshot.sessions) ? snapshot.sessions : [];
  const sourceApprovals = Array.isArray(snapshot.sessionPolicyExceptionApprovals)
    ? snapshot.sessionPolicyExceptionApprovals
    : [];
  const sourceSession = sourceSessions.find((session) => session.id === "session_owner_web");
  const nowMs = Date.now();
  const relativeIso = (offsetMs) => new Date(nowMs + offsetMs).toISOString();
  const policyExceptionSession = {
    ...(sourceSession ?? {}),
    createdAt: relativeIso(-4 * 60 * 60 * 1000),
    deviceName: "Personal Chrome on iOS",
    deviceTrustLevel: "untrusted",
    expiresAt: relativeIso(20 * 60 * 60 * 1000),
    id: "session_expired_policy_exception_e2e",
    ipAddress: "192.168.1.77",
    lastSeenAt: relativeIso(-30 * 60 * 1000),
    reauthRequiredAt: relativeIso(-60 * 60 * 1000),
    roles: ["owner", "school_admin", "teacher", "reviewer"],
    status: "active",
    tenantId,
    userEmail: "aylin.demir@northview.edu",
    userId: actorId,
    userName: "Aylin Demir"
  };
  const expiredPolicyExceptionApproval = {
    createdAt: relativeIso(-4 * 60 * 60 * 1000),
    deviceName: policyExceptionSession.deviceName,
    exceptionExpiresAt: relativeIso(-30 * 60 * 1000),
    exceptionTtlHours: 8,
    id: "session_policy_exception_expired_e2e",
    ipAddress: policyExceptionSession.ipAddress,
    mobileRecoveryRequired: true,
    privilegedSession: true,
    reasonCodes: ["reauth_due", "untrusted_device", "expired_policy_exception"],
    recommendedAction:
      "Revoke or re-attest this session; the approved device exception has expired.",
    requestedById: actorId,
    requestedByName: "Aylin Demir",
    reviewDueAt: relativeIso(60 * 60 * 1000),
    reviewedAt: relativeIso(-3 * 60 * 60 * 1000),
    reviewedById: actorId,
    reviewedByName: "Aylin Demir",
    reviewerNote: "Expired mobile recovery exception for E2E.",
    riskLevel: "critical",
    riskScore: 100,
    sessionId: policyExceptionSession.id,
    status: "approved",
    tenantId,
    userId: actorId,
    userName: "Aylin Demir"
  };

  return {
    ...payload,
    snapshot: {
      ...snapshot,
      sessionPolicyExceptionApprovals: [
        expiredPolicyExceptionApproval,
        ...sourceApprovals.filter(
          (approval) =>
            approval.id !== expiredPolicyExceptionApproval.id &&
            approval.sessionId !== policyExceptionSession.id
        )
      ],
      sessions: [
        policyExceptionSession,
        ...sourceSessions.filter((session) => session.id !== policyExceptionSession.id)
      ]
    }
  };
}

async function runSessionBootstrapRecovery(browser, origin) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 1000 } });
  const telemetry = attachTelemetry(page);
  const screenshotPath = path.join(
    artifactDir,
    "enterprise-session-bootstrap-recovery-school.png"
  );

  try {
    await gotoEnterprisePage(page, `${origin}/school?qa=${qaTag}`);
    const bodyText = await waitForBodyText(page, [
      "School Console",
      "Progress & Intervention",
      "Tenant & Organizations"
    ]);

    await waitForResponseMatch(
      telemetry.responses,
      (response) => response.path === "/api/enterprise/snapshot" && response.status === 401,
      "initial session-required snapshot 401"
    );
    const bootstrap = await waitForResponseMatch(
      telemetry.responses,
      (response) => response.path === "/api/enterprise/auth/demo-session" && response.status === 201,
      "development demo-session bootstrap"
    );
    await waitForResponseMatch(
      telemetry.responses,
      (response) =>
        response.path === "/api/enterprise/snapshot" &&
        response.status === 200 &&
        Boolean(response.sessionHeader),
      "session-backed snapshot retry"
    );

    await page.screenshot({ fullPage: true, path: screenshotPath });
    const consolePartitions = partitionExpectedSessionConsole(telemetry.consoleMessages);

    return {
      bodyTextLength: bodyText.length,
      bootstrapSessionHeader: bootstrap.sessionHeader ?? null,
      consoleMessages: consolePartitions.unexpectedConsoleMessages,
      expectedConsoleMessages: consolePartitions.expectedConsoleMessages,
      expectedAuthFailures: telemetry.responses.filter((response) => response.status === 401),
      name: "session-bootstrap-recovery",
      responseIssues: unexpectedResponseIssues(
        telemetry.responses,
        (response) => response.status === 401 && response.path !== "/api/enterprise/auth/demo-session"
      ),
      responses: telemetry.responses,
      screenshotPath,
      tenantHeaderIssues: tenantHeaderIssues(telemetry.responses)
    };
  } finally {
    await page.close();
  }
}

async function runProductionSsoHandoffScreen(browser, origin) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 1000 } });
  const telemetry = attachTelemetry(page);
  const screenshotPath = path.join(
    artifactDir,
    "enterprise-production-sso-handoff.png"
  );

  await page.route("**/api/enterprise/**", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({
        status: 204,
        headers: e2eJsonHeaders(route)
      });
      return;
    }

    await route.fulfill({
      status: 401,
      headers: e2eJsonHeaders(route, {
        "x-digentra-request-id": "req_sso_handoff"
      }),
      body: JSON.stringify({
        success: false,
        error: "Staff SSO provider requires sign-in before continuing.",
        requestId: "req_sso_handoff",
        errorInfo: {
          code: "unauthorized",
          message: "Staff SSO provider requires sign-in before continuing.",
          requestId: "req_sso_handoff",
          status: 401
        }
      })
    });
  });

  try {
    await gotoEnterprisePage(page, `${origin}/school?qa=${qaTag}&auth=sso-handoff`);
    const bodyText = await waitForBodyText(page, [
      "Production SSO Handoff Required",
      "Production SSO provider handoff",
      "Open SSO Handoff",
      "Google Workspace",
      "req_sso_handoff"
    ]);
    await waitForResponseMatch(
      telemetry.responses,
      (response) => response.status === 401 && response.path === "/api/enterprise/snapshot",
      "production SSO provider handoff snapshot 401"
    );

    await page.screenshot({ fullPage: true, path: screenshotPath });
    const consolePartitions = partitionExpectedSessionConsole(telemetry.consoleMessages);
    const apiResponses = telemetry.responses.filter((response) => response.method !== "OPTIONS");

    return {
      bodyTextLength: bodyText.length,
      consoleMessages: consolePartitions.unexpectedConsoleMessages,
      expectedConsoleMessages: consolePartitions.expectedConsoleMessages,
      expectedAuthFailures: telemetry.responses.filter((response) => response.status === 401),
      name: "production-sso-handoff-screen",
      responseIssues: unexpectedResponseIssues(
        telemetry.responses,
        (response) => response.status === 401
      ),
      responses: telemetry.responses,
      screenshotPath,
      tenantHeaderIssues: tenantHeaderIssues(apiResponses)
    };
  } finally {
    await page.unroute("**/api/enterprise/**").catch(() => undefined);
    await page.close();
  }
}

async function runMobileExpiredSessionRecoveryHandoff(browser, origin) {
  const page = await browser.newPage({
    isMobile: true,
    viewport: { width: 390, height: 844 }
  });
  const telemetry = attachTelemetry(page);
  const screenshotPath = path.join(
    artifactDir,
    "enterprise-mobile-expired-session-recovery-handoff.png"
  );

  await page.route("**/api/enterprise/**", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({
        status: 204,
        headers: e2eJsonHeaders(route)
      });
      return;
    }

    await route.fulfill({
      status: 401,
      headers: e2eJsonHeaders(route, {
        "x-digentra-request-id": "req_mobile_expired_session"
      }),
      body: JSON.stringify({
        success: false,
        error: "Enterprise session is not active.",
        requestId: "req_mobile_expired_session",
        errorInfo: {
          code: "unauthorized",
          details: {
            providerToken: "raw_mobile_token_should_not_render"
          },
          message: "Enterprise session is not active.",
          requestId: "req_mobile_expired_session",
          status: 401
        }
      })
    });
  });

  try {
    await gotoEnterprisePage(
      page,
      `${origin}/workspace?qa=${qaTag}&auth=mobile-expired-session`
    );
    const bodyText = await waitForBodyText(page, [
      "Production SSO Handoff Required",
      "Enterprise session expired or is missing. Sign in again through SSO before retrying this workspace action. Request ID: req_mobile_expired_session.",
      "Mobile auth recovery handoff",
      "This device must complete Google Workspace again before Northview Learning Group can resume tenant data sync.",
      "Open SSO Handoff"
    ]);

    if (bodyText.includes("raw_mobile_token_should_not_render")) {
      throw new Error("Raw mobile provider token rendered in the expired-session handoff UI.");
    }

    await waitForResponseMatch(
      telemetry.responses,
      (response) =>
        response.status === 401 &&
        response.path === "/api/enterprise/snapshot" &&
        response.tenantHeader === tenantId,
      "mobile expired-session snapshot 401"
    );
    await waitForResponseMatch(
      telemetry.responses,
      (response) =>
        response.status === 401 &&
        response.path === "/api/enterprise/auth/demo-session" &&
        response.tenantHeader === tenantId,
      "mobile expired-session demo bootstrap denied"
    );

    await page.screenshot({ fullPage: true, path: screenshotPath });
    const consolePartitions = partitionExpectedSessionConsole(telemetry.consoleMessages);
    const apiResponses = telemetry.responses.filter((response) => response.method !== "OPTIONS");

    return {
      bodyTextLength: bodyText.length,
      consoleMessages: consolePartitions.unexpectedConsoleMessages,
      expectedConsoleMessages: consolePartitions.expectedConsoleMessages,
      expectedAuthFailures: telemetry.responses.filter((response) => response.status === 401),
      name: "mobile-expired-session-recovery-handoff",
      responseIssues: unexpectedResponseIssues(
        telemetry.responses,
        (response) => response.status === 401
      ),
      responses: telemetry.responses,
      screenshotPath,
      tenantHeaderIssues: tenantHeaderIssues(apiResponses),
      viewport: "390x844"
    };
  } finally {
    await page.unroute("**/api/enterprise/**").catch(() => undefined);
    await page.close();
  }
}

async function runProductionSsoCallbackAndTenantPersistence(browser, origin, apiBaseUrl) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 1000 } });
  const telemetry = attachTelemetry(page);
  const screenshotPath = path.join(
    artifactDir,
    "enterprise-production-sso-callback-account-picker.png"
  );
  const session = await createProductionSsoSession(apiBaseUrl);
  const callbackActorId = "callback_actor_spoof";
  const callbackIdToken = signE2eSsoJwt({
    email: "sso.callback@northview.edu",
    groups: ["northview-admins", "security-team"],
    name: "SSO Callback Admin",
    sub: "sso-callback-real-exchange-subject"
  });

  try {
    await gotoEnterprisePage(
      page,
      `${origin}/sso-callback?request_id=req_sso_callback&tenant_id=${tenantId}&actor_id=${callbackActorId}&session_id=${session.id}&id_token=${encodeURIComponent(callbackIdToken)}`,
    );
    let callbackBodyText;

    try {
      callbackBodyText = await waitForBodyText(page, [
        "Production SSO Callback Complete",
        "Backend session exchange completed",
        "req_sso_callback",
        "Exchange complete",
        "Backend session active",
        "Opaque session id is never displayed."
      ]);
    } catch (error) {
      const callbackRequests = telemetry.requests.filter((request) =>
        request.path === "/api/enterprise/auth/sso-session"
      );
      const callbackResponses = telemetry.responses.filter((response) =>
        response.path === "/api/enterprise/auth/sso-session"
      );

      throw new Error(
        `${error instanceof Error ? error.message : String(error)}\n` +
          `SSO callback requests: ${JSON.stringify(callbackRequests)}\n` +
          `SSO callback responses: ${JSON.stringify(callbackResponses)}`
      );
    }

    if (callbackBodyText.includes(callbackIdToken)) {
      throw new Error("SSO callback JWT was rendered in the callback UI.");
    }

    const callbackExchangeResponse = telemetry.responses.find(
      (response) =>
        response.path === "/api/enterprise/auth/sso-session" &&
        response.method === "POST" &&
        response.status === 201
    );

    if (!callbackExchangeResponse) {
      throw new Error("SSO callback did not complete backend session exchange.");
    }

    const continueButton = page.getByRole("button", {
      name: /Return to enterprise workspace|Continue to Workspace/i
    }).first();
    await continueButton.waitFor({ state: "visible", timeout: 15_000 });
    await continueButton.click();
    await page.waitForURL(/\/workspace/u, { timeout: 15_000 });
    await gotoEnterprisePage(page, `${origin}/workspace?qa=${qaTag}&account=picker`);
    const bodyText = await waitForBodyText(page, [
      "Multi-tenant account picker",
      "Persisted account",
      "Active API tenant header",
      "tenant_northview",
      "Tenant switch audit trail"
    ]);
    const clientMintedSessionResponse = telemetry.responses.find(
      (response) =>
        response.path === "/api/enterprise/snapshot" &&
        response.method === "GET" &&
        response.sessionHeader === session.id
    );

    if (clientMintedSessionResponse) {
      throw new Error("SSO callback URL session id was reused as runtime session authority.");
    }

    const clientMintedActorResponse = telemetry.responses.find(
      (response) => response.actorHeader === callbackActorId
    );

    if (clientMintedActorResponse) {
      throw new Error("SSO callback URL actor id was reused as runtime actor authority.");
    }

    await page.screenshot({ fullPage: true, path: screenshotPath });
    const consolePartitions = partitionExpectedSessionConsole(telemetry.consoleMessages);

    return {
      bodyTextLength: bodyText.length,
      consoleMessages: consolePartitions.unexpectedConsoleMessages,
      expectedConsoleMessages: consolePartitions.expectedConsoleMessages,
      name: "production-sso-callback-account-picker-persistence",
      responseIssues: unexpectedResponseIssues(
        telemetry.responses,
        (response) =>
          response.status === 401 &&
          (response.path === "/api/enterprise/auth/demo-session" ||
            response.path === "/api/enterprise/audit-log" ||
            response.path === "/api/enterprise/snapshot")
      ),
      responses: telemetry.responses,
      screenshotPath,
      tenantHeaderIssues: tenantHeaderIssues(telemetry.responses)
    };
  } finally {
    await page.close();
  }
}

async function runProductionSsoStepUpAndAccessReviewHandoff(browser, origin) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 1100 } });
  const telemetry = attachTelemetry(page);
  const accessReviewEvidenceReportType = "access_review_evidence";
  const screenshotPath = path.join(
    artifactDir,
    "enterprise-production-sso-step-up-access-review.png"
  );

  try {
    await gotoEnterprisePage(
      page,
      `${origin}/sso-callback?error=mfa_required&error_description=raw_otp_token_should_not_render&request_id=req_mfa_recovery&tenant_id=${tenantId}&actor_id=${actorId}`,
    );
    const stepUpBodyText = await waitForBodyText(page, [
      "Production SSO Step-up Required",
      "MFA recovery",
      "Retry SSO Handoff",
      "Raw provider details are redacted",
      "req_mfa_recovery"
    ]);

    if (stepUpBodyText.includes("raw_otp_token_should_not_render")) {
      throw new Error("Raw IdP MFA error description rendered in the SSO callback UI.");
    }

    await gotoEnterprisePage(
      page,
      `${origin}/sso-callback?error=access_review_required&error_description=raw_group_claim_should_not_render&request_id=req_access_review&tenant_id=${tenantId}&actor_id=${actorId}`,
    );
    const accessReviewCallbackText = await waitForBodyText(page, [
      "Production SSO Access Review Required",
      "Account access review handoff",
      "Open Access Review",
      "req_access_review"
    ]);

    if (accessReviewCallbackText.includes("raw_group_claim_should_not_render")) {
      throw new Error("Raw IdP access review error description rendered in the SSO callback UI.");
    }

    const openReviewButton = page.getByRole("button", {
      name: /Open Access Review|Open SSO account access review/i
    }).first();
    await openReviewButton.waitFor({ state: "visible", timeout: 15_000 });
    await openReviewButton.click();

    const bodyText = await waitForBodyText(page, [
      "Access Control",
      "SSO account access review handoff",
      "IdP gated",
      "Request req_access_review",
      "Device Trust & Re-auth Policy",
      "Session Risk & Device Revocation Queue",
      "IdP policy exception review",
      "Policy exception approval workflow creates review tasks",
      "Export Access Review Evidence",
      "Access Review",
      "Create Review",
      "Review Completion"
    ]);
    await waitForResponseMatch(
      telemetry.responses,
      (response) =>
        response.path === "/api/enterprise/snapshot" &&
        response.method === "GET" &&
        response.status === 200 &&
        response.tenantHeader === tenantId &&
        Boolean(response.sessionHeader),
      "access review handoff session-backed snapshot"
    );

    const exportButton = page.getByRole("button", { name: /Export Access Review Evidence/i }).first();
    await exportButton.waitFor({ state: "visible", timeout: 15_000 });
    await exportButton.scrollIntoViewIfNeeded();
    const exportResponsePromise = page.waitForResponse(
      (response) =>
        response.url().includes("/api/enterprise/reports/exports") &&
        response.request().method() === "POST" &&
        response.request().postData()?.includes(accessReviewEvidenceReportType) &&
        response.status() === 201,
      { timeout: 20_000 }
    );
    await exportButton.click();
    await exportResponsePromise;
    await waitForBodyText(page, [
      "Access review evidence export was created with session risk, device trust, and re-auth policy evidence."
    ]);
    await waitForResponseMatch(
      telemetry.responses,
      (response) =>
        response.path === "/api/enterprise/reports/exports" &&
        response.method === "POST" &&
        response.status === 201 &&
        response.tenantHeader === tenantId &&
        Boolean(response.sessionHeader),
      "access review evidence export handoff"
    );

    await page.screenshot({ fullPage: true, path: screenshotPath });
    const consolePartitions = partitionExpectedSessionConsole(telemetry.consoleMessages);

    return {
      accessReviewCallbackTextLength: accessReviewCallbackText.length,
      bodyTextLength: bodyText.length,
      consoleMessages: consolePartitions.unexpectedConsoleMessages,
      expectedConsoleMessages: consolePartitions.expectedConsoleMessages,
      name: "production-sso-step-up-access-review-handoff",
      responseIssues: unexpectedResponseIssues(
        telemetry.responses,
        (response) => response.status === 401 && response.path !== "/api/enterprise/auth/demo-session"
      ),
      responses: telemetry.responses,
      screenshotPath,
      stepUpBodyTextLength: stepUpBodyText.length,
      tenantHeaderIssues: tenantHeaderIssues(telemetry.responses)
    };
  } finally {
    await page.close();
  }
}

async function runPolicyExceptionExpiryReviewHandoff(browser, origin) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 1100 } });
  const telemetry = attachTelemetry(page);
  const screenshotPath = path.join(
    artifactDir,
    "enterprise-policy-exception-expiry-review.png"
  );
  let policyExceptionSnapshotInjected = false;

  await page.route("**/api/enterprise/snapshot", async (route) => {
    if (route.request().method() !== "GET") {
      await route.continue();
      return;
    }

    const upstream = await route.fetch();
    const status = upstream.status();
    const headers = e2eJsonHeaders(route, upstream.headers());
    const body = await upstream.text();

    if (status < 200 || status >= 300) {
      await route.fulfill({ body, headers, status });
      return;
    }

    const payload = JSON.parse(body);
    const snapshotPayload = buildExpiredPolicyExceptionSnapshotPayload(payload);
    policyExceptionSnapshotInjected = true;

    await route.fulfill({
      body: JSON.stringify(snapshotPayload),
      headers,
      status
    });
  });

  try {
    await gotoEnterprisePage(
      page,
      `${origin}/sso-callback?error=access_review_required&error_description=raw_exception_payload_should_not_render&request_id=req_policy_exception_expiry&tenant_id=${tenantId}&actor_id=${actorId}`,
    );
    const accessReviewCallbackText = await waitForBodyText(page, [
      "Production SSO Access Review Required",
      "Account access review handoff",
      "Open Access Review",
      "req_policy_exception_expiry"
    ]);

    if (accessReviewCallbackText.includes("raw_exception_payload_should_not_render")) {
      throw new Error("Raw IdP policy exception payload rendered in the SSO callback UI.");
    }

    const openReviewButton = page.getByRole("button", {
      name: /Open Access Review|Open SSO account access review/i
    }).first();
    await openReviewButton.waitFor({ state: "visible", timeout: 15_000 });
    await openReviewButton.click();

    const bodyText = await waitForBodyText(page, [
      "Access Control",
      "SSO account access review handoff",
      "Request req_policy_exception_expiry",
      "Session Risk & Device Revocation Queue",
      "expired exception(s)",
      "exception expired",
      "Policy exception approval - Aylin Demir",
      "Privileged anomaly - mobile recovery required",
      "TTL 8h",
      "approved device exception has expired"
    ]);
    await waitForResponseMatch(
      telemetry.responses,
      (response) =>
        response.path === "/api/enterprise/snapshot" &&
        response.method === "GET" &&
        response.status === 200 &&
        response.tenantHeader === tenantId &&
        Boolean(response.sessionHeader),
      "policy exception expiry review session-backed snapshot"
    );

    await page.screenshot({ fullPage: true, path: screenshotPath });
    const consolePartitions = partitionExpectedSessionConsole(telemetry.consoleMessages);

    return {
      accessReviewCallbackTextLength: accessReviewCallbackText.length,
      bodyTextLength: bodyText.length,
      consoleMessages: consolePartitions.unexpectedConsoleMessages,
      expectedConsoleMessages: consolePartitions.expectedConsoleMessages,
      name: "policy-exception-expiry-review-handoff",
      policyExceptionSnapshotInjected,
      responseIssues: unexpectedResponseIssues(
        telemetry.responses,
        (response) => response.status === 401 && response.path !== "/api/enterprise/auth/demo-session"
      ),
      responses: telemetry.responses,
      screenshotPath,
      tenantHeaderIssues: tenantHeaderIssues(telemetry.responses)
    };
  } finally {
    await page.unroute("**/api/enterprise/snapshot").catch(() => undefined);
    await page.close();
  }
}

async function runCrossTenantDenialUx(browser, origin) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 1000 } });
  const telemetry = attachTelemetry(page);
  const screenshotPath = path.join(
    artifactDir,
    "enterprise-cross-tenant-denial-ux.png"
  );

  await page.route("**/api/enterprise/**", async (route) => {
    await route.continue({
      headers: {
        ...route.request().headers(),
        "x-digentra-tenant-id": outsideTenantId
      }
    });
  });

  try {
    await gotoEnterprisePage(page, `${origin}/school?qa=${qaTag}&tenant=denied`);
    const bodyText = await waitForBodyText(page, [
      "Enterprise Sync Issue",
      "Access denied for this tenant workspace",
      "Switch to the authorized tenant"
    ]);
    await waitForResponseMatch(
      telemetry.responses,
      (response) =>
        response.status === 403 &&
        response.tenantHeader === outsideTenantId &&
        response.path === "/api/enterprise/snapshot",
      "cross-tenant snapshot denial"
    );

    await page.screenshot({ fullPage: true, path: screenshotPath });
    const consolePartitions = partitionExpectedSessionConsole(telemetry.consoleMessages);

    return {
      bodyTextLength: bodyText.length,
      consoleMessages: consolePartitions.unexpectedConsoleMessages,
      expectedConsoleMessages: consolePartitions.expectedConsoleMessages,
      expectedDenials: telemetry.responses.filter((response) => response.status === 403),
      name: "cross-tenant-denial-ux",
      responseIssues: unexpectedResponseIssues(
        telemetry.responses,
        (response) => response.status === 403
      ),
      responses: telemetry.responses,
      screenshotPath,
      tenantHeaderIssues: tenantHeaderIssues(telemetry.responses, outsideTenantId)
    };
  } finally {
    await page.unroute("**/api/enterprise/**").catch(() => undefined);
    await page.close();
  }
}

async function runTenantScopedWorkspaceSwitch(browser, origin) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 1000 } });
  const telemetry = attachTelemetry(page);
  const screenshotPath = path.join(
    artifactDir,
    "enterprise-tenant-scoped-workspace-switch.png"
  );

  try {
    await gotoEnterprisePage(page, `${origin}/workspace?qa=${qaTag}`);
    await waitForBodyText(page, [
      "Enterprise Workspace",
      "Teacher Mode",
      "School / Enterprise",
      "Creator Mode",
      "Tenant switch audit trail"
    ]);

    const schoolButton = page.getByRole("button", { name: /School \/ Enterprise/i }).first();
    await schoolButton.waitFor({ state: "visible", timeout: 15_000 });
    await schoolButton.click();
    await waitForBodyText(page, ["School Console", "Tenant & Organizations"]);
    await waitForResponseMatch(
      telemetry.responses,
      (response) =>
        response.path === "/api/enterprise/workspace-mode" &&
        response.method === "POST" &&
        response.status === 200 &&
        response.tenantHeader === tenantId &&
        Boolean(response.sessionHeader),
      "tenant-scoped school workspace switch"
    );

    await gotoEnterprisePage(page, `${origin}/workspace?qa=${qaTag}&return=teacher`);
    const teacherButton = page.getByRole("button", { name: /Teacher Mode/i }).first();
    await teacherButton.waitFor({ state: "visible", timeout: 15_000 });
    await teacherButton.click();
    await waitForBodyText(page, ["Teacher Mode", "Output Type", "Topic / Instruction"]);
    await waitForResponseMatch(
      telemetry.responses,
      (response) =>
        response.path === "/api/enterprise/workspace-mode" &&
        response.method === "POST" &&
        response.status === 200 &&
        response.tenantHeader === tenantId &&
        Boolean(response.sessionHeader),
      "tenant-scoped teacher workspace switch"
    );

    await gotoEnterprisePage(page, `${origin}/workspace?qa=${qaTag}&audit=after-switch`);
    const bodyText = await waitForBodyText(page, [
      "Tenant switch audit trail",
      "Last switch",
      "Request",
      "Audited"
    ]);

    await waitForResponseMatch(
      telemetry.responses,
      (response) =>
        response.path === "/api/enterprise/audit-log" &&
        response.method === "GET" &&
        response.status === 200 &&
        response.tenantHeader === tenantId &&
        Boolean(response.sessionHeader),
      "tenant switch audit trail reload"
    );

    await page.screenshot({ fullPage: true, path: screenshotPath });
    const consolePartitions = partitionExpectedSessionConsole(telemetry.consoleMessages);

    return {
      bodyTextLength: bodyText.length,
      consoleMessages: consolePartitions.unexpectedConsoleMessages,
      expectedConsoleMessages: consolePartitions.expectedConsoleMessages,
      name: "tenant-scoped-workspace-switch",
      responseIssues: unexpectedResponseIssues(
        telemetry.responses,
        (response) => response.status === 401 && response.path !== "/api/enterprise/auth/demo-session"
      ),
      responses: telemetry.responses,
      screenshotPath,
      tenantHeaderIssues: tenantHeaderIssues(telemetry.responses),
      workspaceModeResponses: telemetry.responses.filter(
        (response) => response.path === "/api/enterprise/workspace-mode"
      )
    };
  } finally {
    await page.close();
  }
}

async function runTimeoutPolicyTuning(browser, origin) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1200 } });
  const telemetry = attachTelemetry(page);
  const screenshotPath = path.join(
    artifactDir,
    "enterprise-timeout-policy-tuning.png"
  );

  try {
    await gotoEnterprisePage(page, `${origin}/admin-center?qa=${qaTag}&policy=timeout`);
    await waitForBodyText(page, [
      "Admin Command Center",
      "Launch Work Order Queue",
      "SLA policy",
      "6h Timeout Policy"
    ]);

    const timeoutPolicyButton = page.getByRole("button", { name: /6h Timeout Policy/i }).first();
    await timeoutPolicyButton.waitFor({ state: "visible", timeout: 15_000 });
    await timeoutPolicyButton.scrollIntoViewIfNeeded();

    await timeoutPolicyButton.click();
    await waitForResponseMatch(
      telemetry.responses,
      (response) =>
        response.path === "/api/enterprise/launch-operations-policy" &&
        response.method === "PATCH" &&
        response.status === 200,
      "tenant-scoped launch timeout policy tuning"
    );
    const bodyText = await waitForBodyText(page, [
      "Launch timeout policy was tightened to 6 hours with notifications.",
      "Due soon",
      "6h",
      "Escalate after"
    ]);
    await waitForResponseMatch(
      telemetry.responses,
      (response) =>
        response.path === "/api/enterprise/launch-operations-policy" &&
        response.method === "PATCH" &&
        response.status === 200 &&
        response.tenantHeader === tenantId &&
        Boolean(response.sessionHeader),
      "tenant-scoped launch timeout policy tuning"
    );

    await page.screenshot({ fullPage: true, path: screenshotPath });
    const consolePartitions = partitionExpectedSessionConsole(telemetry.consoleMessages);

    return {
      bodyTextLength: bodyText.length,
      consoleMessages: consolePartitions.unexpectedConsoleMessages,
      expectedConsoleMessages: consolePartitions.expectedConsoleMessages,
      name: "timeout-policy-tuning",
      responseIssues: unexpectedResponseIssues(
        telemetry.responses,
        (response) => response.status === 401 && response.path !== "/api/enterprise/auth/demo-session"
      ),
      responses: telemetry.responses,
      screenshotPath,
      tenantHeaderIssues: tenantHeaderIssues(telemetry.responses)
    };
  } finally {
    await page.close();
  }
}

async function runLongOperationCancellation(browser, origin) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1200 } });
  const telemetry = attachTelemetry(page);
  const screenshotPath = path.join(
    artifactDir,
    "enterprise-long-operation-cancellation.png"
  );
  let interceptedMonitor = false;

  await page.route("**/api/enterprise/launch-work-orders/sla-monitor", async (route) => {
    interceptedMonitor = true;
    await new Promise((resolve) => setTimeout(resolve, 4000));
    await route.continue().catch(() => undefined);
  });

  try {
    await gotoEnterprisePage(page, `${origin}/admin-center?qa=${qaTag}&operation=cancel`);
    await waitForBodyText(page, [
      "Admin Command Center",
      "Enterprise Trust Evidence",
      "Incident Response Center"
    ]);

    const monitorButton = page.getByRole("button", { name: /Run SLA Monitor/i }).first();
    await monitorButton.waitFor({ state: "visible", timeout: 15_000 });
    await monitorButton.scrollIntoViewIfNeeded();
    await monitorButton.click();
    await waitForBodyText(page, [
      "Syncing Workspace",
      "Monitoring...",
      "Long-running operation",
      "Cancel SLA Monitor Wait"
    ], 8_000);
    await page.getByRole("button", { name: /Cancel SLA Monitor Wait/i }).click();
    const bodyText = await waitForBodyText(page, [
      "SLA monitor wait was cancelled.",
      "Retry Last Admin Action",
      "Refresh Admin Center"
    ], 8_000);

    await page.screenshot({ fullPage: true, path: screenshotPath });
    const consolePartitions = partitionExpectedSessionConsole(telemetry.consoleMessages);

    return {
      bodyTextLength: bodyText.length,
      consoleMessages: consolePartitions.unexpectedConsoleMessages,
      expectedConsoleMessages: consolePartitions.expectedConsoleMessages,
      interceptedMonitor,
      name: "long-running-operation-cancellation",
      responseIssues: unexpectedResponseIssues(
        telemetry.responses,
        (response) => response.status === 401 && response.path !== "/api/enterprise/auth/demo-session"
      ),
      responses: telemetry.responses,
      screenshotPath,
      tenantHeaderIssues: tenantHeaderIssues(telemetry.responses)
    };
  } finally {
    await page.unroute("**/api/enterprise/launch-work-orders/sla-monitor").catch(() => undefined);
    await page.close();
  }
}

async function runLongOperationState(browser, origin) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1200 } });
  const telemetry = attachTelemetry(page);
  const screenshotPath = path.join(
    artifactDir,
    "enterprise-long-operation-sla-monitor.png"
  );
  let interceptedMonitor = false;

  await page.route("**/api/enterprise/launch-work-orders/sla-monitor", async (route) => {
    interceptedMonitor = true;
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.continue();
  });

  try {
    await gotoEnterprisePage(page, `${origin}/admin-center?qa=${qaTag}`);
    await waitForBodyText(page, [
      "Admin Command Center",
      "Enterprise Trust Evidence",
      "Incident Response Center"
    ]);

    const monitorButton = page.getByRole("button", { name: /Run SLA Monitor/i }).first();
    await monitorButton.waitFor({ state: "visible", timeout: 15_000 });
    await monitorButton.scrollIntoViewIfNeeded();

    const responsePromise = page.waitForResponse(
      (response) =>
        response.url().includes("/api/enterprise/launch-work-orders/sla-monitor") &&
        response.status() === 200,
      { timeout: 20_000 }
    );
    await monitorButton.click();
    await waitForBodyText(page, ["Syncing Workspace", "Monitoring..."], 5_000);
    await responsePromise;
    const bodyText = await waitForBodyText(page, [
      "Admin command completed",
      "Launch SLA monitor digest was created."
    ]);
    await waitForResponseMatch(
      telemetry.responses,
      (response) =>
        response.path === "/api/enterprise/launch-work-orders/sla-monitor" &&
        response.method === "POST" &&
        response.status === 200 &&
        response.tenantHeader === tenantId &&
        Boolean(response.sessionHeader),
      "tenant-scoped long-running launch SLA monitor"
    );

    await page.screenshot({ fullPage: true, path: screenshotPath });
    const consolePartitions = partitionExpectedSessionConsole(telemetry.consoleMessages);

    return {
      bodyTextLength: bodyText.length,
      consoleMessages: consolePartitions.unexpectedConsoleMessages,
      expectedConsoleMessages: consolePartitions.expectedConsoleMessages,
      interceptedMonitor,
      name: "long-running-operation-state",
      responseIssues: unexpectedResponseIssues(
        telemetry.responses,
        (response) => response.status === 401 && response.path !== "/api/enterprise/auth/demo-session"
      ),
      responses: telemetry.responses,
      screenshotPath,
      tenantHeaderIssues: tenantHeaderIssues(telemetry.responses)
    };
  } finally {
    await page.unroute("**/api/enterprise/launch-work-orders/sla-monitor").catch(() => undefined);
    await page.close();
  }
}

async function main() {
  await fs.mkdir(artifactDir, { recursive: true });

  const webPort = Number(process.env.E2E_WEB_PORT ?? await getFreePort());
  const webOrigin = `http://127.0.0.1:${webPort}`;
  const apiWithCors = await startEnterpriseApi({
    env: {
      CORS_ALLOWED_ORIGINS: webOrigin,
      RATE_LIMIT_MAX: "1000",
      ENTERPRISE_SSO_JWT_ALLOWED_ALGORITHMS: "RS256",
      ENTERPRISE_SSO_JWT_AUDIENCE: e2eSsoJwtAudience,
      ENTERPRISE_SSO_JWT_ISSUER: e2eSsoJwtIssuer,
      ENTERPRISE_SSO_JWT_PUBLIC_KEY: e2eSsoJwtPublicKeyPem,
      ENTERPRISE_SSO_JWT_PUBLIC_KEY_ID: "digentra-classroom-e2e",
      ENTERPRISE_SSO_JWT_TENANT_CLAIM: "digentra_tenant_id",
      REQUIRE_ENTERPRISE_SESSION: "true",
      REQUIRE_ENTERPRISE_SSO_JWT: "true",
      REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM: "true"
    },
    label: "enterprise-session-tenant-operation"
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
      results.push(await runSessionBootstrapRecovery(browser, web.origin));
      results.push(await runProductionSsoHandoffScreen(browser, web.origin));
      results.push(await runMobileExpiredSessionRecoveryHandoff(browser, web.origin));
      results.push(await runProductionSsoCallbackAndTenantPersistence(
        browser,
        web.origin,
        apiWithCors.baseUrl
      ));
      results.push(await runProductionSsoStepUpAndAccessReviewHandoff(browser, web.origin));
      results.push(await runPolicyExceptionExpiryReviewHandoff(browser, web.origin));
      results.push(await runCrossTenantDenialUx(browser, web.origin));
      results.push(await runTenantScopedWorkspaceSwitch(browser, web.origin));
      results.push(await runTimeoutPolicyTuning(browser, web.origin));
      results.push(await runLongOperationState(browser, web.origin));
      results.push(await runLongOperationCancellation(browser, web.origin));
    } finally {
      await browser.close();
    }

    const result = {
      generatedAt: new Date().toISOString(),
      ok: results.every(
        (item) =>
          !item.responseIssues.length &&
          !item.consoleMessages.length &&
          !item.tenantHeaderIssues.length &&
          (item.interceptedMonitor === undefined || item.interceptedMonitor) &&
          (item.policyExceptionSnapshotInjected === undefined ||
            item.policyExceptionSnapshotInjected)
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
