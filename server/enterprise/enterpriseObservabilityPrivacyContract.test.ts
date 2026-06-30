import { describe, expect, it } from "vitest";
import {
  assertObservabilityPrivacyBehavior,
  validateObservabilityPrivacySources
} from "../../scripts/verify/enterprise-observability-privacy-contract.mjs";

const validHttpMetricsSource = [
  "export interface HttpRequestLogEntry",
  'identityContext: "enterprise_audit_log"',
  "export function buildHttpRequestLogEntry",
  'message: "HTTP request completed"',
  "requestId: input.requestId"
].join("\n");

const validTestSource = [
  "does not place spoofable identity headers into structured request logs",
  'identityContext: "enterprise_audit_log"',
  'expect(entry).not.toHaveProperty("tenantId")',
  'expect(entry).not.toHaveProperty("userId")'
].join("\n");

const validApiSource = [
  "authorizeMetricsRequest",
  "timingSafeEqual",
  "WWW-Authenticate",
  "runtimeConfig.metricsAccessToken",
  "buildEnterpriseRuntimeReadinessChecks"
].join("\n");

const validMetricsTestSource = [
  "blocks production metrics before database readiness when the token is missing",
  "blocks production metrics with an invalid bearer token",
  "Metrics access token is required."
].join("\n");

const validRuntimeReadinessSource = [
  "auth-session-authority",
  "sso-jwt-authority",
  "ai-provider-runtime",
  "ai-outbox-runtime",
  "ai-worker-runtime",
  "metrics-access",
  "accessTokenConfigured"
].join("\n");

const validRuntimeReadinessTestSource = [
  "requires production auth, SSO, AI, outbox, worker, and metrics dependencies",
  "fails closed for missing production metrics, worker, and outbox dependencies",
  "redacts secret values from readiness details"
].join("\n");

const validPackageJson = {
  scripts: {
    "verify:enterprise-observability-privacy":
      "node scripts/verify/enterprise-observability-privacy-contract.mjs"
  }
};

const validReadinessSource = [
  "verify:enterprise-observability-privacy",
  "enterprise-observability-privacy",
  "Enterprise observability privacy and spoofed identity log hygiene"
].join("\n");

const validBaselineSource = [
  "Backend observability privacy",
  "verify:enterprise-observability-privacy",
  "spoofable identity headers",
  "ENTERPRISE_METRICS_ACCESS_TOKEN"
].join("\n");

const validDeploymentSource = [
  "verify:enterprise-observability-privacy",
  "work/enterprise-observability-privacy-report.json",
  "enterprise audit log",
  "ENTERPRISE_METRICS_ACCESS_TOKEN",
  "auth/session, SSO, AI providers, outbox, worker, and metrics"
].join("\n");

describe("enterprise observability privacy contract", () => {
  it("accepts request log telemetry that avoids spoofable identity headers", () => {
    const validation = validateObservabilityPrivacySources({
      apiSource: validApiSource,
      deploymentDocSource: validDeploymentSource,
      httpMetricsSource: validHttpMetricsSource,
      metricsTestSource: validMetricsTestSource,
      packageJson: validPackageJson,
      productionReadinessSource: validReadinessSource,
      runtimeReadinessSource: validRuntimeReadinessSource,
      runtimeReadinessTestSource: validRuntimeReadinessTestSource,
      securityBaselineSource: validBaselineSource,
      testSource: validTestSource
    });

    expect(validation).toMatchObject({
      forbiddenRuntimeTokens: [],
      missingRuntimeTokens: [],
      missingTestTokens: [],
      valid: true,
      violations: []
    });
  });

  it("rejects request log telemetry that reads spoofable tenant or user headers", () => {
    const validation = validateObservabilityPrivacySources({
      apiSource: validApiSource,
      deploymentDocSource: validDeploymentSource,
      httpMetricsSource: [
        validHttpMetricsSource,
        'tenantId: request.header("x-digentra-tenant-id")?.trim(),',
        'userId: request.header("x-digentra-user-id")?.trim()'
      ].join("\n"),
      metricsTestSource: validMetricsTestSource,
      packageJson: validPackageJson,
      productionReadinessSource: validReadinessSource,
      runtimeReadinessSource: validRuntimeReadinessSource,
      runtimeReadinessTestSource: validRuntimeReadinessTestSource,
      securityBaselineSource: validBaselineSource,
      testSource: validTestSource
    });

    expect(validation.valid).toBe(false);
    expect(validation.violations).toContain(
      "observability_must_not_log_spoofable_identity_headers"
    );
  });

  it("rejects missing release gate wiring and documentation", () => {
    const validation = validateObservabilityPrivacySources({
      apiSource: "",
      deploymentDocSource: "",
      httpMetricsSource: validHttpMetricsSource,
      metricsTestSource: "",
      packageJson: { scripts: {} },
      productionReadinessSource: "",
      runtimeReadinessSource: "",
      runtimeReadinessTestSource: "",
      securityBaselineSource: "",
      testSource: ""
    });

    expect(validation.valid).toBe(false);
    expect(validation.violations).toEqual(
      expect.arrayContaining([
        "observability_privacy_unit_coverage_missing",
        "metrics_access_guard_missing",
        "runtime_readiness_dependency_coverage_missing",
        "metrics_readiness_unit_coverage_missing",
        "package_script_missing",
        "production_readiness_gate_missing",
        "security_baseline_doc_missing",
        "deployment_doc_missing"
      ])
    );
  });

  it("requires executable observability privacy behavior evidence", () => {
    expect(() =>
      assertObservabilityPrivacyBehavior({
        exitCode: 0,
        signal: null,
        summary: {
          testFilesPassed: 3,
          testFilesTotal: 3,
          testsPassed: 11,
          testsTotal: 11
        }
      })
    ).not.toThrow();
  });

  it("rejects incomplete observability privacy behavior evidence", () => {
    expect(() =>
      assertObservabilityPrivacyBehavior({
        exitCode: 0,
        signal: null,
        summary: {
          testFilesPassed: 2,
          testFilesTotal: 3,
          testsPassed: 10,
          testsTotal: 11
        }
      })
    ).toThrow("observability_privacy_behavior_test_files_missing");
  });
});
