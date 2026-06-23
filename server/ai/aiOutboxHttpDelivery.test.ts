import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EnterpriseOutboxEvent } from "../../src/features/enterprise/enterpriseAiJobs";
import { dispatchAiOutboxEventToWebhook } from "./aiOutboxHttpDelivery";

const event: EnterpriseOutboxEvent = {
  aggregateType: "ai_generation_job",
  attempts: 1,
  availableAt: "2026-06-18T00:00:00.000Z",
  createdAt: "2026-06-18T00:00:00.000Z",
  eventType: "ai.job.completed",
  id: "outbox_001",
  payload: { status: "succeeded" },
  status: "processing",
  tenantId: "tenant_prod"
};

describe("enterprise AI outbox HTTP delivery", () => {
  const originalEnv = {
    allowedHosts: process.env.ENTERPRISE_INTEGRATION_ALLOWED_HOSTS,
    nodeEnv: process.env.NODE_ENV,
    secret: process.env.ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET,
    url: process.env.ENTERPRISE_AI_OUTBOX_WEBHOOK_URL
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env.NODE_ENV = "production";
    process.env.ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET = "unit-outbox-secret";
    process.env.ENTERPRISE_AI_OUTBOX_WEBHOOK_URL = "https://webhooks.digentra.example/ai-outbox";
    process.env.ENTERPRISE_INTEGRATION_ALLOWED_HOSTS = "webhooks.digentra.example";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env.NODE_ENV = originalEnv.nodeEnv;

    if (originalEnv.url === undefined) {
      delete process.env.ENTERPRISE_AI_OUTBOX_WEBHOOK_URL;
    } else {
      process.env.ENTERPRISE_AI_OUTBOX_WEBHOOK_URL = originalEnv.url;
    }

    if (originalEnv.secret === undefined) {
      delete process.env.ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET;
    } else {
      process.env.ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET = originalEnv.secret;
    }

    if (originalEnv.allowedHosts === undefined) {
      delete process.env.ENTERPRISE_INTEGRATION_ALLOWED_HOSTS;
    } else {
      process.env.ENTERPRISE_INTEGRATION_ALLOWED_HOSTS = originalEnv.allowedHosts;
    }
  });

  it("delivers signed outbox events only to allowlisted HTTPS destinations", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 204
    });
    vi.stubGlobal("fetch", fetchMock);

    await dispatchAiOutboxEventToWebhook(event);

    expect(fetchMock).toHaveBeenCalledWith(
      "https://webhooks.digentra.example/ai-outbox",
      expect.objectContaining({
        headers: expect.objectContaining({
          "x-digentra-outbox-event-id": "outbox_001",
          "x-digentra-outbox-signature": expect.stringMatching(/^sha256=/)
        }),
        method: "POST"
      })
    );
  });

  it("blocks non-allowlisted webhook destinations before fetch", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    process.env.ENTERPRISE_AI_OUTBOX_WEBHOOK_URL = "https://169.254.169.254/latest/meta-data";

    await expect(dispatchAiOutboxEventToWebhook(event)).rejects.toThrow(
      "Outbound integration destination is not allowlisted."
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fails closed before fetch when a destination has no signing secret", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    delete process.env.ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET;

    await expect(dispatchAiOutboxEventToWebhook(event)).rejects.toThrow(
      "Enterprise AI outbox webhook signing secret is not configured."
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
