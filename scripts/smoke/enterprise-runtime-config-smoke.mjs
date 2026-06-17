import { spawn } from "node:child_process";
import {
  assert,
  printSmokeResult,
  rootDir,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
const allowedOrigin = "https://school.example";
const blockedOrigin = "https://untrusted.example";

function runProductionBootFailure() {
  return new Promise((resolve, reject) => {
    const child = spawn(npmCommand, ["run", "server:once"], {
      cwd: rootDir,
      env: {
        ...process.env,
        ALLOW_DEMO_GENERATION: "true",
        ALLOW_ROLE_OVERRIDE: "true",
        CORS_ALLOWED_ORIGINS: "*",
        NODE_ENV: "production",
        OPENAI_API_KEY: "",
        PORT: "8787"
      },
      stdio: ["ignore", "pipe", "pipe"]
    });

    let output = "";
    const timeout = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("Production server did not fail fast for invalid config."));
    }, 5_000);

    child.stdout.on("data", (chunk) => {
      output += chunk.toString();
    });

    child.stderr.on("data", (chunk) => {
      output += chunk.toString();
    });

    child.on("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });

    child.on("close", (code) => {
      clearTimeout(timeout);
      resolve({ code, output });
    });
  });
}

async function main() {
  const failure = await runProductionBootFailure();

  assert(failure.code !== 0, "Invalid production config should fail at boot.");
  assert(
    failure.output.includes("OPENAI_API_KEY is required in production."),
    "Production config should require OPENAI_API_KEY."
  );
  assert(
    failure.output.includes("ALLOW_DEMO_GENERATION must be false in production."),
    "Production config should disable demo generation."
  );
  assert(
    failure.output.includes("ALLOW_ROLE_OVERRIDE must be false in production."),
    "Production config should disable role override."
  );
  assert(
    failure.output.includes("CORS_ALLOWED_ORIGINS cannot include * in production."),
    "Production config should reject wildcard CORS."
  );

  const api = await startEnterpriseApi({
    env: {
      ALLOW_DEMO_GENERATION: "false",
      ALLOW_ROLE_OVERRIDE: "false",
      CORS_ALLOWED_ORIGINS: allowedOrigin,
      NODE_ENV: "production",
      OPENAI_API_KEY: "smoke_openai_key"
    },
    label: "enterprise-runtime-config"
  });

  try {
    const allowed = await fetch(`${api.baseUrl}/health`, {
      headers: {
        origin: allowedOrigin
      }
    });
    const blocked = await fetch(`${api.baseUrl}/health`, {
      headers: {
        origin: blockedOrigin
      }
    });
    const ready = await fetch(`${api.baseUrl}/ready`, {
      headers: {
        origin: allowedOrigin
      }
    });
    const readyPayload = await ready.json();

    assert(allowed.ok, "Allowed-origin health request should succeed.");
    assert(blocked.ok, "Blocked-origin health request should still reach health.");
    assert(ready.status === 200, `Readiness endpoint expected 200, got ${ready.status}.`);
    assert(readyPayload.ok === true, "Readiness endpoint should report ok.");
    assert(
      ["runtime-config", "rate-limit", "enterprise-state"].every((name) =>
        readyPayload.checks?.some((check) => check.name === name && check.status === "pass")
      ),
      "Readiness endpoint should report runtime, rate-limit, and state checks."
    );
    assert(
      allowed.headers.get("access-control-allow-origin") === allowedOrigin,
      "Allowed origin should receive CORS allow-origin header."
    );
    assert(
      !blocked.headers.get("access-control-allow-origin"),
      "Blocked origin should not receive CORS allow-origin header."
    );
    assert(
      allowed.headers.get("strict-transport-security") === "max-age=31536000; includeSubDomains",
      "Production responses should include HSTS."
    );
    assert(
      allowed.headers.get("x-frame-options") === "DENY",
      "Responses should deny framing."
    );
    assert(
      allowed.headers.get("x-content-type-options") === "nosniff",
      "Responses should disable content sniffing."
    );
    assert(
      allowed.headers.get("content-security-policy")?.includes("frame-ancestors 'none'"),
      "Responses should include API-safe CSP."
    );
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }

  printSmokeResult([
    {
      bootFailure: failure.code,
      name: "productionConfigGuard",
      status: "passed"
    },
    {
      allowedOrigin,
      blockedOrigin,
      hsts: "enabled",
      name: "productionCorsAllowlist",
      readiness: "ok",
      status: "passed"
    }
  ]);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
