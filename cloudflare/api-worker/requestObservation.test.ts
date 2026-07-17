import { describe, expect, it, vi } from "vitest";

import { scheduleRequestObservation } from "./requestObservation";

describe("Worker request observation", () => {
  it("records method, trusted identity context, status, path, and latency", async () => {
    const waitUntil = vi.fn();
    const consoleInfo = vi.spyOn(console, "info").mockImplementation(() => {});

    scheduleRequestObservation({
      config: { releaseChannel: "production" },
      context: { waitUntil },
      method: "post",
      routeTemplate: "/api/enterprise/ai/jobs",
      requestId: "api_observation_001",
      serviceName: "digentra-classroom-api",
      startedAt: Date.now() - 10,
      status: 202
    });

    await waitUntil.mock.calls[0]?.[0];
    const entry = JSON.parse(String(consoleInfo.mock.calls[0]?.[0]));

    expect(entry).toMatchObject({
      identityContext: "enterprise_audit_log",
      level: "info",
      method: "POST",
      path: "/api/enterprise/ai/jobs",
      releaseChannel: "production",
      requestId: "api_observation_001",
      service: "digentra-classroom-api",
      status: 202
    });
    expect(entry.durationMs).toBeGreaterThanOrEqual(0);
    expect(entry.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("maps attacker-controlled, secret-shaped, PII, and oversized paths to a fixed class", async () => {
    const consoleInfo = vi.spyOn(console, "info").mockImplementation(() => {});
    consoleInfo.mockClear();

    for (const routeTemplate of [
      `/traceghp_${"a".repeat(36)}`,
      "/users/alice@example.com",
      `/${"a".repeat(241)}`,
      "*",
      undefined
    ]) {
      const waitUntil = vi.fn();

      scheduleRequestObservation({
        config: { releaseChannel: "production" },
        context: { waitUntil },
        method: "GET",
        requestId: "api_observation_safe_path",
        routeTemplate,
        serviceName: "digentra-classroom-api",
        startedAt: Date.now(),
        status: 404
      });

      await waitUntil.mock.calls[0]?.[0];
    }

    const entries = consoleInfo.mock.calls.map((call) => JSON.parse(String(call[0])));
    expect(entries.map((entry) => entry.path)).toEqual(
      Array.from({ length: 5 }, () => "/[unmatched]")
    );
    expect(JSON.stringify(entries)).not.toContain("ghp_");
    expect(JSON.stringify(entries)).not.toContain("alice@example.com");
  });
});
