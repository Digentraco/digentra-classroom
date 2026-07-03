import {
  assert,
  printSmokeResult,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

const resourceInput = {
  resourceType: "worksheet",
  subject: "science",
  gradeLevel: "Grade 4",
  difficulty: "easy",
  detailLevel: "standard",
  questionCount: 10,
  includeAnswerKey: true,
  visualStyle: "clean",
  colorMode: "black_white",
  topic: "The water cycle"
};

async function generateResource(baseUrl, headers = {}) {
  const response = await fetch(`${baseUrl}/api/generate-resource`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "Idempotency-Key": `rate-limit-smoke:${Date.now()}:${Math.random().toString(16).slice(2)}`,
      "x-digentra-tenant-id": "tenant_northview",
      "x-digentra-user-id": "user_001",
      "x-digentra-request-id": `rate_limit_smoke_${Date.now()}`,
      ...headers
    },
    body: JSON.stringify(resourceInput)
  });
  const payload = await response.json().catch(() => ({}));
  return { payload, response };
}

async function main() {
  const api = await startEnterpriseApi({
    env: {
      RATE_LIMIT_MAX: "2",
      RATE_LIMIT_WINDOW_MS: "60000"
    },
    label: "enterprise-rate-limit-smoke"
  });

  try {
    const first = await generateResource(api.baseUrl);
    const second = await generateResource(api.baseUrl);
    const third = await generateResource(api.baseUrl, {
      "x-digentra-tenant-id": "tenant_spoofed",
      "x-digentra-user-id": "user_spoofed",
      "x-forwarded-for": "192.0.2.99",
      "x-digentra-request-id": `rate_limit_spoof_${Date.now()}`
    });

    assert(first.response.status === 200, `First request expected 200, got ${first.response.status}.`);
    assert(second.response.status === 200, `Second request expected 200, got ${second.response.status}.`);
    assert(third.response.status === 429, `Third request expected 429, got ${third.response.status}.`);
    assert(
      third.response.headers.get("x-ratelimit-limit") === "2",
      "Rate limit response should include X-RateLimit-Limit."
    );
    assert(
      third.response.headers.get("x-ratelimit-remaining") === "0",
      "Rate limit response should include zero remaining requests."
    );
    assert(
      Number(third.response.headers.get("retry-after")) >= 1,
      "Rate limit response should include Retry-After."
    );
    assert(
      /rate limit exceeded/i.test(third.payload.error ?? ""),
      "Rate limit response should include a clear error message."
    );
    assert(
      third.payload.requestId?.startsWith("rate_limit_spoof_"),
      "Rate limit response should echo the request id."
    );
    assert(
      third.payload.errorInfo?.code === "rate_limit_exceeded",
      "Rate limit response should use the enterprise error envelope."
    );

    printSmokeResult({
      errorCode: third.payload.errorInfo?.code,
      first: first.response.status,
      limit: third.response.headers.get("x-ratelimit-limit"),
      requestId: third.payload.requestId,
      remaining: third.response.headers.get("x-ratelimit-remaining"),
      retryAfter: third.response.headers.get("retry-after"),
      second: second.response.status,
      third: third.response.status
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
