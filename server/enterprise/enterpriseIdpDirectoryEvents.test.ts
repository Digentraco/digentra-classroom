import { createHmac } from "crypto";
import { describe, expect, it } from "vitest";
import type {
  IdentityProviderDirectorySyncJob,
  IdpDirectoryUserRow
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  buildIdentityProviderDirectoryEvent,
  identityProviderDirectoryPayloadHash,
  identityProviderDirectoryWebhookReplayKey,
  identityProviderDirectoryWebhookPayload,
  normalizeIdentityProviderDirectoryUsers,
  verifyIdentityProviderDirectoryWebhookSignature
} from "./enterpriseIdpDirectoryEvents";

function job(overrides: Partial<IdentityProviderDirectorySyncJob> = {}): IdentityProviderDirectorySyncJob {
  return {
    adapter: "microsoft_entra",
    deprovisionMissingUsers: true,
    enabled: true,
    frequency: "manual",
    id: "idp_job_unit",
    mode: "apply",
    providerName: "Microsoft Entra",
    sampleUsers: [],
    status: "scheduled",
    tenantId: "tenant_unit",
    updatedAt: "2026-06-14T00:00:00.000Z",
    webhookEnabled: true,
    webhookSecret: "unit-secret",
    webhookSecretConfigured: true,
    webhookSecretHash: "hash",
    webhookSecretPreview: "unit...",
    ...overrides
  };
}

function users(): IdpDirectoryUserRow[] {
  return [
    {
      claims: {
        department: "Science",
        groups: ["Grade 4"],
        roles: ["Teachers", "Science Leads"]
      },
      email: " TEACHER@SCHOOL.EXAMPLE ",
      groups: ["Grade 4", "Staff"],
      name: " Ada Teacher ",
      status: "active"
    }
  ];
}

describe("enterprise IdP directory events", () => {
  it("normalizes directory users and builds queued events with payload hashes", () => {
    const normalizedUsers = normalizeIdentityProviderDirectoryUsers("microsoft_entra", users());
    const event = buildIdentityProviderDirectoryEvent({
      actor: { tenantId: "tenant_unit" },
      deprovisionMissingUsers: true,
      job: job(),
      trigger: "webhook",
      users: users()
    });

    expect(normalizedUsers[0]).toMatchObject({
      email: "teacher@school.example",
      name: "Ada Teacher",
      groups: ["Grade 4", "Staff", "Teachers", "Science Leads"],
      claims: {
        adapter: "microsoft_entra",
        department: "Science",
        groups: ["Grade 4", "Staff", "Teachers", "Science Leads"],
        roles: ["Teachers", "Science Leads"]
      }
    });
    expect(event).toMatchObject({
      adapter: "microsoft_entra",
      attempts: 0,
      deprovisionMissingUsers: true,
      jobId: "idp_job_unit",
      maxAttempts: 3,
      mode: "apply",
      providerName: "Microsoft Entra",
      status: "queued",
      tenantId: "tenant_unit",
      trigger: "webhook",
      userCount: 1
    });
    expect(event.payloadHash).toBe(
      identityProviderDirectoryPayloadHash({
        users: normalizedUsers,
        deprovisionMissingUsers: true
      })
    );
  });

  it("uses canonical payloads so equivalent key order hashes match", () => {
    const firstHash = identityProviderDirectoryPayloadHash({
      deprovisionMissingUsers: true,
      users: [
        {
          email: "a@school.example",
          status: "active",
          claims: {
            b: "2",
            a: "1"
          }
        }
      ]
    });
    const secondHash = identityProviderDirectoryPayloadHash({
      users: [
        {
          claims: {
            a: "1",
            b: "2"
          },
          email: "a@school.example",
          status: "active"
        }
      ],
      deprovisionMissingUsers: true
    });

    expect(firstHash).toBe(secondHash);
  });

  it("builds replay keys from the signed webhook envelope", () => {
    const payload = identityProviderDirectoryWebhookPayload({
      users: users(),
      deprovisionMissingUsers: true
    });
    const signature = createHmac("sha256", "unit-secret")
      .update(`2026-06-17T12:00:00.000Z.${payload}`)
      .digest("hex");
    const replayKey = identityProviderDirectoryWebhookReplayKey({
      jobId: "idp_job_unit",
      payload,
      signature: `sha256=${signature.toUpperCase()}`,
      timestamp: "2026-06-17T12:00:00.000Z"
    });

    expect(replayKey).toBe(
      identityProviderDirectoryWebhookReplayKey({
        jobId: "idp_job_unit",
        payload,
        signature,
        timestamp: "2026-06-17T12:00:00.000Z"
      })
    );
    expect(replayKey).not.toBe(
      identityProviderDirectoryWebhookReplayKey({
        jobId: "idp_job_unit",
        payload,
        signature,
        timestamp: "2026-06-17T12:01:00.000Z"
      })
    );
  });

  it("verifies webhook signatures and rejects invalid webhook requests", () => {
    const timestamp = new Date().toISOString();
    const payload = identityProviderDirectoryWebhookPayload({
      users: users(),
      deprovisionMissingUsers: true
    });
    const signature = createHmac("sha256", "unit-secret")
      .update(`${timestamp}.${payload}`)
      .digest("hex");

    expect(() =>
      verifyIdentityProviderDirectoryWebhookSignature({
        job: job(),
        payload,
        signature: `sha256=${signature}`,
        timestamp
      })
    ).not.toThrow();
    expect(() =>
      verifyIdentityProviderDirectoryWebhookSignature({
        job: job({ webhookEnabled: false }),
        payload,
        signature,
        timestamp
      })
    ).toThrow(EnterpriseRepositoryError);
    expect(() =>
      verifyIdentityProviderDirectoryWebhookSignature({
        job: job(),
        payload,
        signature: "bad-signature",
        timestamp
      })
    ).toThrow("IdP directory webhook signature is invalid.");
    expect(() =>
      verifyIdentityProviderDirectoryWebhookSignature({
        job: job(),
        payload,
        signature,
        timestamp: "not-a-date"
      })
    ).toThrow("IdP directory webhook timestamp is invalid.");
    expect(() =>
      verifyIdentityProviderDirectoryWebhookSignature({
        job: job(),
        payload,
        signature,
        timestamp: new Date(Date.now() - 11 * 60 * 1000).toISOString()
      })
    ).toThrow("IdP directory webhook timestamp is outside the replay window.");
  });
});
