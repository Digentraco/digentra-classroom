import { describe, expect, it } from "vitest";
import {
  analyzeCloudflareLiveEdgeEvidenceStaticContract,
  cloudflareLiveEdgeEvidenceRequired,
  validateCloudflareLiveEdgeEvidenceManifest
} from "../../scripts/verify/cloudflare-live-edge-evidence-contract.mjs";
import { buildCloudflareLiveEdgeEvidenceManifest } from "../../scripts/deploy/collect-cloudflare-live-edge-evidence.mjs";

const now = "2026-06-20T12:00:00.000Z";

function sha256(char: string) {
  return `sha256:${char.repeat(64)}`;
}

function validCloudflareLiveEdgeEvidence() {
  return {
    approvals: {
      changeTicket: "CHG-4120",
      preventSelfReview: true,
      reviewedAt: "2026-06-20T11:55:00.000Z",
      reviewedBy: "cloudflare-security-owner@digentra.example",
      reviewerCount: 2
    },
    capturedAt: "2026-06-20T11:58:00.000Z",
    dns: {
      authoritative: true,
      dnssecStatus: "enabled",
      proxied: true,
      recordSetSha256: sha256("a")
    },
    edgeResponse: {
      bodySha256: sha256("b"),
      headerSetSha256: sha256("c"),
      method: "GET",
      observedHeaders: {
        "referrer-policy": "no-referrer",
        "strict-transport-security": "present",
        "x-content-type-options": "nosniff",
        "x-digentra-edge-security-policy": "digentra-cloudflare-enterprise-security-2026-06-19",
        "x-digentra-release-channel": "production",
        "x-frame-options": "DENY"
      },
      rawResponseStored: false,
      status: 200,
      url: "https://api.digentra.example/healthz"
    },
    environment: {
      name: "cloudflare-production",
      provider: "cloudflare",
      releaseChannel: "production",
      routeHost: "api.digentra.example",
      routePattern: "https://api.digentra.example/*",
      securityPolicyId: "digentra-cloudflare-enterprise-security-2026-06-19",
      workerName: "digentra-classroom-edge",
      zoneName: "digentra.example"
    },
    schema: "digentra-cloudflare-live-edge-evidence-v1",
    sourceReports: [
      "work/enterprise-production-readiness-report.json",
      "work/cloudflare-protected-deployment-report.json",
      "work/cloudflare-edge-preview-smoke-report.json",
      "work/cloudflare-deployment-contract-report.json"
    ],
    tls: {
      certificateExpiresAt: "2026-08-20T12:00:00.000Z",
      certificateIssuer: "Cloudflare Inc ECC",
      hstsPreload: true,
      httpsOnly: true,
      minTlsVersion: "1.3"
    },
    waf: {
      apiShieldEnabled: true,
      botProtectionEnabled: true,
      lastRuleUpdateAt: "2026-06-20T11:50:00.000Z",
      managedRulesEnabled: true,
      rateLimitRulesEnabled: true,
      securityPolicyId: "digentra-cloudflare-enterprise-security-2026-06-19"
    },
    worker: {
      bundleSha256: sha256("d"),
      deploymentStatus: "active",
      rollbackVersionId: "00000000-0000-4000-8000-000000000001",
      versionId: "00000000-0000-4000-8000-000000000002"
    }
  };
}

describe("Cloudflare live edge evidence contract", () => {
  it("accepts secret-free DNS, TLS, WAF, header, Worker, and approval evidence", () => {
    const validation = validateCloudflareLiveEdgeEvidenceManifest(
      validCloudflareLiveEdgeEvidence(),
      { now }
    );

    expect(validation).toMatchObject({
      missingHeaders: [],
      secretFindings: [],
      valid: true,
      violations: []
    });
  });

  it("requires live edge evidence for Cloudflare production release surfaces", () => {
    expect(
      cloudflareLiveEdgeEvidenceRequired({
        APP_ENV: "production",
        CLOUDFLARE_ENV: "production",
        DEPLOYMENT_TARGET: "cloudflare",
        NODE_ENV: "test"
      } as NodeJS.ProcessEnv)
    ).toBe(true);
    expect(
      cloudflareLiveEdgeEvidenceRequired({
        DEPLOYMENT_TARGET: "cloudflare-production",
        NODE_ENV: "test"
      } as NodeJS.ProcessEnv)
    ).toBe(true);
    expect(
      cloudflareLiveEdgeEvidenceRequired({
        NODE_ENV: "test",
        REQUIRE_CLOUDFLARE_LIVE_EDGE_EVIDENCE: "true"
      } as NodeJS.ProcessEnv)
    ).toBe(true);
    expect(
      cloudflareLiveEdgeEvidenceRequired({
        DEPLOYMENT_TARGET: "cloudflare",
        NODE_ENV: "test"
      } as NodeJS.ProcessEnv)
    ).toBe(false);
  });

  it("rejects stale, weak, raw, or secret-bearing live edge evidence", () => {
    const invalid = JSON.parse(JSON.stringify(validCloudflareLiveEdgeEvidence()));
    invalid.capturedAt = "2026-06-18T11:58:00.000Z";
    invalid.tls.certificateExpiresAt = "2026-06-21T12:00:00.000Z";
    invalid.waf.rateLimitRulesEnabled = false;
    invalid.edgeResponse.rawResponseStored = true;
    invalid.edgeResponse.observedHeaders["x-digentra-edge-security-policy"] = "other-policy";
    invalid.edgeResponse.responseHeaders = {
      "set-cookie": "session=raw-secret-cookie"
    };
    invalid.approvals.reviewerCount = 0;
    invalid.metadata = {
      cloudflareApiToken: "fixture-redacted-value"
    };

    const validation = validateCloudflareLiveEdgeEvidenceManifest(invalid, { now });

    expect(validation.valid).toBe(false);
    expect(validation.violations).toEqual(
      expect.arrayContaining([
        "cloudflare_live_edge_captured_at_invalid",
        "cloudflare_live_edge_tls_evidence_invalid",
        "cloudflare_live_edge_waf_evidence_invalid",
        "cloudflare_live_edge_response_evidence_invalid",
        "cloudflare_live_edge_approval_required",
        "cloudflare_live_edge_evidence_must_not_contain_secret_material"
      ])
    );
  });

  it("rejects live edge observations that are not bound to the production route host", () => {
    const invalid = JSON.parse(JSON.stringify(validCloudflareLiveEdgeEvidence()));
    invalid.environment.routePattern = "https://shadow.example/*";
    invalid.edgeResponse.url = "https://shadow.example/healthz";

    const validation = validateCloudflareLiveEdgeEvidenceManifest(invalid, { now });

    expect(validation.valid).toBe(false);
    expect(validation.violations).toEqual(
      expect.arrayContaining([
        "cloudflare_live_edge_route_binding_required",
        "cloudflare_live_edge_response_target_mismatch"
      ])
    );
  });

  it("rejects live edge observations outside the declared production route pattern", () => {
    const invalid = JSON.parse(JSON.stringify(validCloudflareLiveEdgeEvidence()));
    invalid.environment.routePattern = "https://api.digentra.example/enterprise/*";
    invalid.edgeResponse.url = "https://api.digentra.example/healthz";

    const validation = validateCloudflareLiveEdgeEvidenceManifest(invalid, { now });

    expect(validation.valid).toBe(false);
    expect(validation.violations).toContain(
      "cloudflare_live_edge_response_route_pattern_mismatch"
    );
  });

  it("keeps the static live edge production contract wired", async () => {
    const analysis = await analyzeCloudflareLiveEdgeEvidenceStaticContract();

    expect(analysis.ok).toBe(true);
    expect(analysis.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "package-script-verify:cloudflare-live-edge-evidence",
          status: "passed"
        }),
        expect.objectContaining({
          name: "source-contract-docs/enterprise-cloudflare-production.md",
          status: "passed"
        })
      ])
    );
  });

  it("builds live edge evidence from Cloudflare and HTTPS observations without storing raw response material", async () => {
    const manifest = await buildCloudflareLiveEdgeEvidenceManifest(
      {
        env: {
          CLOUDFLARE_API_TOKEN: "test-token",
          CLOUDFLARE_CHANGE_TICKET: "CHG-4120",
          CLOUDFLARE_REVIEWED_BY: "cloudflare-security-owner@digentra.example",
          CLOUDFLARE_REVIEWER_COUNT: "2",
          CLOUDFLARE_ROUTE_HOST: "api.digentra.example",
          CLOUDFLARE_ROUTE_PATTERN: "https://api.digentra.example/*",
          CLOUDFLARE_WORKER_NAME: "digentra-classroom-edge",
          CLOUDFLARE_ZONE_ID: "zone_123",
          CLOUDFLARE_ZONE_NAME: "digentra.example"
        },
        protectedDeploymentEvidence: {
          rollback: {
            previousVersionId: "00000000-0000-4000-8000-000000000001"
          },
          workerVersion: {
            bundleSha256: sha256("d"),
            versionId: "00000000-0000-4000-8000-000000000002"
          }
        },
        now: "2026-06-20T11:58:00.000Z"
      },
      {
        fetchImpl: (async () =>
          new Response(JSON.stringify({ ok: true }), {
            headers: {
              "Referrer-Policy": "no-referrer",
              "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
              "X-Content-Type-Options": "nosniff",
              "X-Digentra-Edge-Security-Policy":
                "digentra-cloudflare-enterprise-security-2026-06-19",
              "X-Digentra-Release-Channel": "production",
              "X-Frame-Options": "DENY"
            },
            status: 200
          })) as typeof fetch,
        requestCloudflare: async (endpoint: string) => {
          if (endpoint === "/zones/zone_123") {
            return {
              name: "digentra.example",
              status: "active"
            };
          }

          if (endpoint.startsWith("/zones/zone_123/dns_records")) {
            return [
              {
                content: "edge-target.example",
                name: "api.digentra.example",
                proxied: true,
                ttl: 1,
                type: "CNAME"
              }
            ];
          }

          if (endpoint === "/zones/zone_123/dnssec") {
            return {
              status: "active"
            };
          }

          if (endpoint === "/zones/zone_123/settings/always_use_https") {
            return {
              value: "on"
            };
          }

          if (endpoint === "/zones/zone_123/settings/min_tls_version") {
            return {
              value: "1.3"
            };
          }

          if (endpoint === "/zones/zone_123/settings/security_header") {
            return {
              value: {
                strict_transport_security: {
                  enabled: true,
                  preload: true
                }
              }
            };
          }

          if (endpoint === "/zones/zone_123/rulesets") {
            return [
              {
                enabled: true,
                modified_on: "2026-06-20T11:50:00.000Z",
                phase: "http_request_firewall_managed"
              },
              {
                enabled: true,
                modified_on: "2026-06-20T11:51:00.000Z",
                phase: "http_ratelimit"
              }
            ];
          }

          if (endpoint === "/zones/zone_123/settings/bot_fight_mode") {
            return {
              value: "on"
            };
          }

          if (endpoint === "/zones/zone_123/settings/super_bot_fight_mode") {
            return {
              value: "off"
            };
          }

          if (endpoint === "/zones/zone_123/api_gateway/settings") {
            return {
              enabled: true
            };
          }

          throw new Error(`Unexpected Cloudflare endpoint ${endpoint}`);
        },
        tlsConnectImpl: ((_options: unknown, callback: () => void) => {
          const socket = {
            end: () => undefined,
            getPeerCertificate: () => ({
              issuer: {
                O: "Cloudflare Inc ECC"
              },
              valid_to: "Aug 20 12:00:00 2026 GMT"
            }),
            getProtocol: () => "TLSv1.3",
            once: () => socket
          };
          queueMicrotask(callback);
          return socket;
        }) as never
      }
    );

    const validation = validateCloudflareLiveEdgeEvidenceManifest(manifest, {
      now
    });

    expect(validation.valid).toBe(true);
    expect(manifest.edgeResponse.rawResponseStored).toBe(false);
    expect(manifest.edgeResponse).not.toHaveProperty("headers");
    expect(manifest.edgeResponse).not.toHaveProperty("body");
    expect(manifest.dns.recordSetSha256).toMatch(/^sha256:[a-f0-9]{64}$/u);
    expect(manifest.worker.versionId).toBe("00000000-0000-4000-8000-000000000002");
  });

  it("refuses to build live edge evidence when Cloudflare DNS is not proxied", async () => {
    await expect(
      buildCloudflareLiveEdgeEvidenceManifest(
        {
          env: {
            CLOUDFLARE_API_TOKEN: "test-token",
            CLOUDFLARE_CHANGE_TICKET: "CHG-4120",
            CLOUDFLARE_REVIEWED_BY: "cloudflare-security-owner@digentra.example",
            CLOUDFLARE_REVIEWER_COUNT: "2",
            CLOUDFLARE_ROUTE_HOST: "api.digentra.example",
            CLOUDFLARE_ROUTE_PATTERN: "https://api.digentra.example/*",
            CLOUDFLARE_WORKER_NAME: "digentra-classroom-edge",
            CLOUDFLARE_ZONE_ID: "zone_123",
            CLOUDFLARE_ZONE_NAME: "digentra.example"
          },
          protectedDeploymentEvidence: {
            rollback: {
              previousVersionId: "00000000-0000-4000-8000-000000000001"
            },
            workerVersion: {
              bundleSha256: sha256("d"),
              versionId: "00000000-0000-4000-8000-000000000002"
            }
          },
          now: "2026-06-20T11:58:00.000Z"
        },
        {
          fetchImpl: (async () => new Response("ok")) as typeof fetch,
          requestCloudflare: async (endpoint: string) => {
            if (endpoint === "/zones/zone_123") {
              return {
                name: "digentra.example",
                status: "active"
              };
            }

            if (endpoint.startsWith("/zones/zone_123/dns_records")) {
              return [
                {
                  content: "unproxied-origin.example",
                  name: "api.digentra.example",
                  proxied: false,
                  ttl: 1,
                  type: "CNAME"
                }
              ];
            }

            if (endpoint === "/zones/zone_123/dnssec") {
              return {
                status: "active"
              };
            }

            return {};
          },
          tlsConnectImpl: ((_options: unknown, callback: () => void) => {
            const socket = {
              end: () => undefined,
              getPeerCertificate: () => ({
                issuer: {
                  O: "Cloudflare Inc ECC"
                },
                valid_to: "Aug 20 12:00:00 2026 GMT"
              }),
              getProtocol: () => "TLSv1.3",
              once: () => socket
            };
            queueMicrotask(callback);
            return socket;
          }) as never
        }
      )
    ).rejects.toThrow(/proxied A\/AAAA\/CNAME/u);
  });
});
