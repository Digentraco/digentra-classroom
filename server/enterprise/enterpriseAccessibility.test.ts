import { describe, expect, it } from "vitest";
import type {
  EnterpriseAccessibilityArtifact,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import {
  accessibilityArtifactPriority,
  buildEnterpriseAccessibilitySummary,
  normalizeEnterpriseAccessibilityArtifacts,
  requiredAccessibilityArtifactCategories
} from "./enterpriseAccessibility";

function artifact(overrides: Partial<EnterpriseAccessibilityArtifact>): EnterpriseAccessibilityArtifact {
  return {
    category: "wcag_ui",
    evidence: ["Audit evidence"],
    id: "accessibility_artifact",
    ownerRole: "school_admin",
    reviewedAt: "2026-06-14T08:00:00.000Z",
    standard: "WCAG 2.2 AA",
    status: "ready",
    tenantId: "tenant_unit",
    title: "Accessibility Artifact",
    ...overrides
  };
}

function snapshot(artifacts: EnterpriseAccessibilityArtifact[]): EnterpriseSnapshot {
  return {
    accessibilityArtifacts: artifacts,
    tenant: { id: "tenant_unit" }
  } as EnterpriseSnapshot;
}

describe("enterprise accessibility", () => {
  it("normalizes defaults and derives action from the normalized status", () => {
    const [needsReview, blocked] = normalizeEnterpriseAccessibilityArtifacts(
      [
        artifact({
          action: undefined,
          evidence: undefined as unknown as string[],
          ownerRole: undefined as unknown as EnterpriseAccessibilityArtifact["ownerRole"],
          standard: "",
          status: undefined as unknown as EnterpriseAccessibilityArtifact["status"],
          tenantId: undefined as unknown as string
        }),
        artifact({
          action: undefined,
          id: "blocked_artifact",
          status: "blocked"
        })
      ],
      "tenant_normalized"
    );

    expect(needsReview).toMatchObject({
      action: "Complete accessibility review and attach evidence.",
      evidence: [],
      ownerRole: "school_admin",
      standard: "WCAG 2.2 AA",
      status: "needs_review",
      tenantId: "tenant_normalized"
    });
    expect(blocked.action).toBe("Resolve accessibility blocker before district procurement review.");
  });

  it("prioritizes blocked and review artifacts before ready artifacts", () => {
    expect(accessibilityArtifactPriority("blocked")).toBeGreaterThan(
      accessibilityArtifactPriority("needs_review")
    );
    expect(accessibilityArtifactPriority("needs_review")).toBeGreaterThan(
      accessibilityArtifactPriority("ready")
    );
  });

  it("summarizes complete accessibility evidence as ready", () => {
    const summary = buildEnterpriseAccessibilitySummary(
      snapshot(
        requiredAccessibilityArtifactCategories.map((category, index) =>
          artifact({
            category,
            id: `artifact_${category}`,
            reviewedAt: `2026-06-1${index}T08:00:00.000Z`,
            title: category
          })
        )
      )
    );

    expect(summary).toMatchObject({
      artifactsTotal: 5,
      blocked: 0,
      latestReviewAt: "2026-06-14T08:00:00.000Z",
      needsReview: 0,
      ready: 5,
      status: "ready",
      tenantId: "tenant_unit"
    });
    expect(summary.recommendedActions).toEqual([]);
  });

  it("blocks core accessibility gaps and flags non-core missing evidence as needs attention", () => {
    const missingPdf = buildEnterpriseAccessibilitySummary(
      snapshot([
        artifact({ category: "wcag_ui" }),
        artifact({ category: "keyboard_navigation" }),
        artifact({ category: "screen_reader" }),
        artifact({ category: "print_accessibility" })
      ])
    );
    const missingPrint = buildEnterpriseAccessibilitySummary(
      snapshot([
        artifact({ category: "wcag_ui" }),
        artifact({ category: "keyboard_navigation" }),
        artifact({ category: "screen_reader" }),
        artifact({ category: "pdf_accessibility" })
      ])
    );

    expect(missingPdf.status).toBe("blocked");
    expect(missingPdf.recommendedActions).toEqual([
      "Complete required accessibility evidence: pdf_accessibility."
    ]);
    expect(missingPrint.status).toBe("needs_attention");
    expect(missingPrint.recommendedActions).toEqual([
      "Complete required accessibility evidence: print_accessibility."
    ]);
  });

  it("surfaces blockers, pending reviews, and empty evidence actions", () => {
    const blocked = buildEnterpriseAccessibilitySummary(
      snapshot([
        artifact({
          category: "wcag_ui",
          id: "blocked_wcag",
          status: "blocked",
          title: "A blocked WCAG review"
        }),
        artifact({
          category: "pdf_accessibility",
          id: "needs_review_pdf",
          status: "needs_review",
          title: "B pending PDF review"
        })
      ])
    );
    const empty = buildEnterpriseAccessibilitySummary(snapshot([]));

    expect(blocked).toMatchObject({
      blocked: 1,
      needsReview: 1,
      ready: 0,
      status: "blocked"
    });
    expect(blocked.artifacts.map((item) => item.id)).toEqual(["blocked_wcag", "needs_review_pdf"]);
    expect(blocked.recommendedActions).toEqual([
      "Resolve blocked accessibility artifacts before procurement review.",
      "Complete required accessibility evidence: wcag_ui, keyboard_navigation, screen_reader, pdf_accessibility, print_accessibility.",
      "Complete pending accessibility reviews and attach evidence."
    ]);
    expect(empty).toMatchObject({
      artifactsTotal: 0,
      status: "blocked"
    });
    expect(empty.recommendedActions).toEqual([
      "Complete required accessibility evidence: wcag_ui, keyboard_navigation, screen_reader, pdf_accessibility, print_accessibility.",
      "Create accessibility evidence before district procurement review."
    ]);
  });
});
