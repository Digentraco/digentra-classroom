import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  analyzeEnterpriseLiveResponseRedactionEvidence,
  analyzeEnterpriseLiveResponseRedactionStaticContract,
  buildEnterpriseLiveResponseRedactionEvidenceTemplate,
  verifyEnterpriseLiveResponseRedactionEvidence
} from "../../scripts/verify/enterprise-live-response-redaction-contract.mjs";

const rootDir = process.cwd();
const evidencePath = "work/unit-live-response-redaction-evidence.json";

function sha(value: string): string {
  return `sha256:${"a".repeat(63)}${value}`;
}

function endpoint(category: string, index: number) {
  return {
    assertions: [
      "field-names-redacted",
      "values-redacted",
      "no-raw-response-stored",
      "request-id-sanitized"
    ],
    category,
    containsRawSecretCanaries: false,
    headerSha256: sha(String(index % 10)),
    method: index % 2 === 0 ? "GET" : "POST",
    name: `${category}-sample`,
    path: `/api/enterprise/${category.replaceAll("_", "-")}`,
    rawResponseStored: false,
    responseSha256: sha(String((index + 1) % 10)),
    status: index % 3 === 0 ? 403 : 200
  };
}

function validEvidence(now = new Date().toISOString()) {
  const categories = [
    "route_diagnostics",
    "api_error",
    "validation_error",
    "sso",
    "identity_access",
    "governance",
    "data_governance",
    "learning",
    "ai_provider_credentials",
    "web_mobile_client_exception"
  ];

  return {
    baseUrl: "https://api.digentra.example",
    capturedAt: now,
    endpoints: categories.map(endpoint),
    environment: "production",
    preventSelfReview: true,
    reviewTicket: "CHG-2401",
    reviewedAt: now,
    reviewedBy: "security-owner",
    reviewerCount: 2,
    schema: "digentra-live-response-redaction-evidence-v1"
  };
}

describe("enterprise live response redaction evidence contract", () => {
  it("accepts secret-free live response digest evidence", async () => {
    const evidence = validEvidence();
    const analysis = analyzeEnterpriseLiveResponseRedactionEvidence(evidence);

    expect(analysis.ok).toBe(true);

    await fs.mkdir(path.join(rootDir, "work"), { recursive: true });
    await fs.writeFile(path.join(rootDir, evidencePath), `${JSON.stringify(evidence, null, 2)}\n`);

    const verified = await verifyEnterpriseLiveResponseRedactionEvidence({
      ENTERPRISE_LIVE_RESPONSE_REDACTION_EVIDENCE_PATH: evidencePath,
      NODE_ENV: "test"
    });

    expect(verified).toMatchObject({
      endpointCount: 10,
      environment: "production",
      reviewTicket: "CHG-2401",
      schema: "digentra-live-response-redaction-evidence-v1"
    });
    expect(verified.endpointEvidenceDigest).toMatch(/^sha256:[a-f0-9]{64}$/u);
    expect(JSON.stringify(verified)).not.toContain("responseSha256");
  });

  it("rejects evidence that stores raw response headers or secret canaries", () => {
    const evidence = {
      ...validEvidence(),
      endpoints: [
        {
          ...validEvidence().endpoints[0],
          containsRawSecretCanaries: true,
          responseHeaders: {
            "set-cookie": "sessionId=raw-url-session-id"
          }
        },
        ...validEvidence().endpoints.slice(1)
      ]
    };
    const analysis = analyzeEnterpriseLiveResponseRedactionEvidence(evidence);

    expect(analysis.ok).toBe(false);
    expect(analysis.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "endpoint-evidence-shape",
          status: "failed"
        }),
        expect.objectContaining({
          name: "evidence-secret-free",
          status: "failed"
        })
      ])
    );
  });

  it("rejects incomplete endpoint-family coverage", () => {
    const evidence = {
      ...validEvidence(),
      endpoints: validEvidence().endpoints.filter(
        (item) => item.category !== "web_mobile_client_exception"
      )
    };
    const analysis = analyzeEnterpriseLiveResponseRedactionEvidence(evidence);

    expect(analysis.ok).toBe(false);
    expect(analysis.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          details: expect.objectContaining({
            missingCategories: ["web_mobile_client_exception"]
          }),
          name: "endpoint-category-coverage",
          status: "failed"
        })
      ])
    );
  });

  it("rejects weak approval evidence before live response redaction sign-off can pass", () => {
    const now = "2026-06-22T10:00:00.000Z";
    const analysis = analyzeEnterpriseLiveResponseRedactionEvidence(
      {
        ...validEvidence(now),
        preventSelfReview: false,
        reviewTicket: "approved",
        reviewedAt: "2026-06-22T10:06:00.000Z",
        reviewerCount: 1
      },
      { now }
    );

    expect(analysis.ok).toBe(false);
    expect(analysis.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "evidence-reviewer",
          status: "failed"
        })
      ])
    );

    const staleApproval = analyzeEnterpriseLiveResponseRedactionEvidence(
      {
        ...validEvidence(now),
        reviewedAt: "2026-06-20T09:59:59.000Z"
      },
      { now }
    );

    expect(staleApproval.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "evidence-reviewer",
          status: "failed"
        })
      ])
    );
  });

  it("builds a secret-free operator template that cannot satisfy live response evidence", () => {
    const template = buildEnterpriseLiveResponseRedactionEvidenceTemplate({
      capturedAt: "2026-07-01T12:00:00.000Z"
    });
    const analysis = analyzeEnterpriseLiveResponseRedactionEvidence(template, {
      now: "2026-07-01T12:00:00.000Z"
    });
    const serialized = JSON.stringify(template);

    expect(template).toMatchObject({
      schema: "digentra-live-response-redaction-evidence-v1",
      templateOnly: true
    });
    expect(template.endpoints).toHaveLength(10);
    expect(serialized).not.toContain("responseBody");
    expect(serialized).not.toContain("responseHeaders");
    expect(serialized).not.toContain("postgres://");
    expect(analysis.ok).toBe(false);
    expect(analysis.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          details: expect.objectContaining({
            issue: "live-response-redaction-template-cannot-satisfy-release-gate"
          }),
          name: "evidence-not-template",
          status: "failed"
        })
      ])
    );
    expect(
      analysis.results.find((result) => result.name === "evidence-secret-free")
    ).toMatchObject({
      status: "passed"
    });
  });

  it("keeps the static live response redaction production contract wired", async () => {
    const analysis = await analyzeEnterpriseLiveResponseRedactionStaticContract();

    expect(analysis.ok).toBe(true);
    expect(analysis.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "package-script-response:redaction-evidence:template",
          status: "passed"
        }),
        expect.objectContaining({
          name: "package-script-verify:enterprise-live-response-redaction",
          status: "passed"
        }),
        expect.objectContaining({
          name: "source-contract-docs/enterprise-security-baseline.md",
          status: "passed"
        })
      ])
    );
  });
});
