import { describe, expect, it } from "vitest";
import {
  assertEnterpriseIntegrationUrlAllowed,
  enterpriseIntegrationAllowedHosts
} from "./enterpriseIntegrationAllowlist";

describe("enterprise integration allowlist", () => {
  it("parses documented outbound host allowlists", () => {
    expect(
      enterpriseIntegrationAllowedHosts({
        ENTERPRISE_INTEGRATION_ALLOWED_HOSTS: "webhooks.digentra.example, *.trusted-district.example "
      })
    ).toEqual(["webhooks.digentra.example", "*.trusted-district.example"]);
  });

  it("allows exact HTTPS hosts and canonicalizes URLs", () => {
    expect(
      assertEnterpriseIntegrationUrlAllowed({
        env: {
          ENTERPRISE_INTEGRATION_ALLOWED_HOSTS: "webhooks.digentra.example",
          NODE_ENV: "production"
        },
        purpose: "ai_outbox_webhook",
        url: "https://webhooks.digentra.example/ai-outbox"
      })
    ).toBe("https://webhooks.digentra.example/ai-outbox");
  });

  it("allows wildcard subdomains without allowing the parent domain", () => {
    const env = {
      ENTERPRISE_INTEGRATION_ALLOWED_HOSTS: "*.trusted-district.example",
      NODE_ENV: "production"
    };

    expect(
      assertEnterpriseIntegrationUrlAllowed({
        env,
        purpose: "ai_job_webhook",
        url: "https://hooks.trusted-district.example/fal"
      })
    ).toBe("https://hooks.trusted-district.example/fal");
    expect(() =>
      assertEnterpriseIntegrationUrlAllowed({
        env,
        purpose: "ai_job_webhook",
        url: "https://trusted-district.example/fal"
      })
    ).toThrow("Outbound integration destination is not allowlisted.");
  });

  it("requires explicit ports for non-default HTTPS destinations", () => {
    expect(() =>
      assertEnterpriseIntegrationUrlAllowed({
        env: {
          ENTERPRISE_INTEGRATION_ALLOWED_HOSTS: "webhooks.digentra.example",
          NODE_ENV: "production"
        },
        purpose: "ai_outbox_webhook",
        url: "https://webhooks.digentra.example:8443/ai-outbox"
      })
    ).toThrow("Outbound integration destination is not allowlisted.");
    expect(
      assertEnterpriseIntegrationUrlAllowed({
        env: {
          ENTERPRISE_INTEGRATION_ALLOWED_HOSTS: "webhooks.digentra.example:8443",
          NODE_ENV: "production"
        },
        purpose: "ai_outbox_webhook",
        url: "https://webhooks.digentra.example:8443/ai-outbox"
      })
    ).toBe("https://webhooks.digentra.example:8443/ai-outbox");
  });

  it("blocks local, IP literal, credentialed, and non-HTTPS production targets", () => {
    const env = {
      ENTERPRISE_INTEGRATION_ALLOWED_HOSTS: "127.0.0.1,metadata.google.internal,webhooks.digentra.example",
      NODE_ENV: "production"
    };
    const blockedUrls = [
      "http://webhooks.digentra.example/ai-outbox",
      "https://user:pass@webhooks.digentra.example/ai-outbox",
      "https://127.0.0.1/ai-outbox",
      "https://169.254.169.254/latest/meta-data",
      "https://unlisted.example/ai-outbox"
    ];

    for (const url of blockedUrls) {
      expect(() =>
        assertEnterpriseIntegrationUrlAllowed({
          env,
          purpose: "ai_outbox_webhook",
          url
        })
      ).toThrow("Outbound integration destination is not allowlisted.");
    }
  });

  it("permits localhost receivers only for explicit local development flows", () => {
    expect(
      assertEnterpriseIntegrationUrlAllowed({
        allowLocalDevelopment: true,
        env: {
          NODE_ENV: "test"
        },
        purpose: "ai_outbox_webhook",
        url: "http://127.0.0.1:53111/ai-outbox"
      })
    ).toBe("http://127.0.0.1:53111/ai-outbox");
  });
});
