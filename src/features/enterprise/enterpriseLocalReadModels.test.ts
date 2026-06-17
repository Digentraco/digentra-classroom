import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  buildLocalAiSafetyEvaluationSummary,
  buildLocalEnterpriseAccessibilitySummary,
  buildLocalEnterpriseContinuitySummary,
  buildLocalEnterpriseLegalPrivacySummary,
  buildLocalEnterpriseServiceHealthSummary,
  buildLocalEnterpriseSupportSlaSummary,
  buildLocalLmsSyncQueueSummary
} from "./enterpriseLocalReadModels";

describe("enterprise local read models", () => {
  it("builds operational dashboard summaries from the local enterprise snapshot", () => {
    const serviceHealth = buildLocalEnterpriseServiceHealthSummary(enterpriseSnapshot);
    const continuity = buildLocalEnterpriseContinuitySummary(enterpriseSnapshot);
    const legalPrivacy = buildLocalEnterpriseLegalPrivacySummary(enterpriseSnapshot);
    const supportSla = buildLocalEnterpriseSupportSlaSummary(enterpriseSnapshot);
    const accessibility = buildLocalEnterpriseAccessibilitySummary(enterpriseSnapshot);
    const lmsSync = buildLocalLmsSyncQueueSummary(enterpriseSnapshot);
    const aiSafety = buildLocalAiSafetyEvaluationSummary(enterpriseSnapshot);

    expect(serviceHealth).toMatchObject({
      degraded: 0,
      down: 0,
      operational: 8,
      servicesTotal: 8,
      status: "operational"
    });
    expect(serviceHealth.averageUptimePercent).toBeGreaterThan(99);
    expect(continuity).toMatchObject({
      completedBackups: 3,
      failedBackups: 0,
      restoreDrills: expect.arrayContaining([
        expect.objectContaining({ status: "passed" })
      ]),
      status: "ready"
    });
    expect(legalPrivacy).toMatchObject({
      accepted: 5,
      documentsTotal: 5,
      status: "ready"
    });
    expect(supportSla).toMatchObject({
      breached: 0,
      casesTotal: 3,
      status: "ready"
    });
    expect(accessibility).toMatchObject({
      artifactsTotal: 6,
      blocked: 0,
      status: "ready"
    });
    expect(lmsSync).toMatchObject({
      failed: 1,
      retryable: 1
    });
    expect(aiSafety).toMatchObject({
      highRisk: 0,
      needsReview: 1,
      total: 2
    });
  });
});
