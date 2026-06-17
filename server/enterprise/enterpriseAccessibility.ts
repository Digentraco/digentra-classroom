import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  EnterpriseAccessibilityArtifact,
  EnterpriseAccessibilitySummary,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";

export const requiredAccessibilityArtifactCategories: EnterpriseAccessibilityArtifact["category"][] = [
  "wcag_ui",
  "keyboard_navigation",
  "screen_reader",
  "pdf_accessibility",
  "print_accessibility"
];

export function accessibilityArtifactPriority(status: EnterpriseAccessibilityArtifact["status"]): number {
  if (status === "blocked") {
    return 3;
  }

  if (status === "needs_review") {
    return 2;
  }

  return 1;
}

export function normalizeEnterpriseAccessibilityArtifacts(
  artifacts: EnterpriseAccessibilityArtifact[] | undefined,
  tenantId = enterpriseSnapshot.tenant.id
): EnterpriseAccessibilityArtifact[] {
  return (artifacts ?? enterpriseSnapshot.accessibilityArtifacts ?? []).map((artifact) => {
    const status = artifact.status ?? "needs_review";

    return {
      ...artifact,
      tenantId: artifact.tenantId ?? tenantId,
      status,
      ownerRole: artifact.ownerRole ?? "school_admin",
      standard: artifact.standard || "WCAG 2.2 AA",
      evidence: artifact.evidence ?? [],
      action:
        artifact.action ??
        (status === "blocked"
          ? "Resolve accessibility blocker before district procurement review."
          : status === "needs_review"
            ? "Complete accessibility review and attach evidence."
            : undefined)
    };
  });
}

export function buildEnterpriseAccessibilitySummary(
  snapshot: EnterpriseSnapshot
): EnterpriseAccessibilitySummary {
  const artifacts = normalizeEnterpriseAccessibilityArtifacts(
    snapshot.accessibilityArtifacts,
    snapshot.tenant.id
  ).sort((first, second) => {
    const priority = accessibilityArtifactPriority(second.status) - accessibilityArtifactPriority(first.status);
    if (priority !== 0) {
      return priority;
    }

    return first.title.localeCompare(second.title);
  });
  const ready = artifacts.filter((artifact) => artifact.status === "ready").length;
  const needsReview = artifacts.filter((artifact) => artifact.status === "needs_review").length;
  const blocked = artifacts.filter((artifact) => artifact.status === "blocked").length;
  const latestReviewAt = artifacts
    .map((artifact) => artifact.reviewedAt)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1);
  const requiredCategories = new Set<EnterpriseAccessibilityArtifact["category"]>(
    requiredAccessibilityArtifactCategories
  );
  const readyCategories = new Set(
    artifacts.filter((artifact) => artifact.status === "ready").map((artifact) => artifact.category)
  );
  const missingRequired = Array.from(requiredCategories).filter((category) => !readyCategories.has(category));
  const status: EnterpriseAccessibilitySummary["status"] =
    blocked > 0 || missingRequired.includes("wcag_ui") || missingRequired.includes("pdf_accessibility")
      ? "blocked"
      : needsReview > 0 || missingRequired.length > 0 || artifacts.length === 0
        ? "needs_attention"
        : "ready";

  return {
    tenantId: snapshot.tenant.id,
    generatedAt: new Date().toISOString(),
    status,
    artifactsTotal: artifacts.length,
    ready,
    needsReview,
    blocked,
    latestReviewAt,
    artifacts,
    recommendedActions: [
      ...(blocked ? ["Resolve blocked accessibility artifacts before procurement review."] : []),
      ...(missingRequired.length
        ? [`Complete required accessibility evidence: ${missingRequired.join(", ")}.`]
        : []),
      ...(needsReview ? ["Complete pending accessibility reviews and attach evidence."] : []),
      ...(!artifacts.length ? ["Create accessibility evidence before district procurement review."] : [])
    ].slice(0, 6)
  };
}
