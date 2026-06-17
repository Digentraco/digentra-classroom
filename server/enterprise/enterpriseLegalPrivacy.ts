import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  EnterpriseLegalDocument,
  EnterpriseLegalPrivacySummary,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";

export const requiredLegalDocumentCategories: EnterpriseLegalDocument["category"][] = [
  "dpa",
  "privacy_notice",
  "subprocessor_list",
  "data_processing_terms",
  "security_addendum"
];

export function normalizeEnterpriseLegalDocuments(
  documents: EnterpriseLegalDocument[] | undefined,
  tenantId = enterpriseSnapshot.tenant.id
): EnterpriseLegalDocument[] {
  return (documents ?? enterpriseSnapshot.legalDocuments ?? []).map((document) => {
    const expiresAt = document.expiresAt;
    const expired =
      expiresAt && Number.isFinite(new Date(expiresAt).getTime()) && new Date(expiresAt).getTime() < Date.now();
    const status = expired ? "expired" : document.status ?? "pending";

    return {
      ...document,
      tenantId: document.tenantId ?? tenantId,
      status,
      version: document.version || "2026.1",
      ownerRole: document.ownerRole ?? "owner",
      evidence: document.evidence ?? [],
      action:
        document.action ??
        (expired
          ? "Renew or re-accept this legal document before expansion."
          : status === "pending" || status === "needs_review"
            ? "Review, accept, and attach legal evidence."
            : undefined)
    };
  });
}

export function buildEnterpriseLegalPrivacySummary(
  snapshot: EnterpriseSnapshot
): EnterpriseLegalPrivacySummary {
  const documents = normalizeEnterpriseLegalDocuments(snapshot.legalDocuments, snapshot.tenant.id).sort(
    (first, second) => {
      const statusPriority: Record<EnterpriseLegalDocument["status"], number> = {
        expired: 4,
        pending: 3,
        needs_review: 2,
        accepted: 1
      };
      const priority = statusPriority[second.status] - statusPriority[first.status];
      if (priority !== 0) {
        return priority;
      }

      return first.title.localeCompare(second.title);
    }
  );
  const accepted = documents.filter((document) => document.status === "accepted").length;
  const pending = documents.filter((document) => document.status === "pending").length;
  const needsReview = documents.filter((document) => document.status === "needs_review").length;
  const expired = documents.filter((document) => document.status === "expired").length;
  const latestAcceptedAt = documents
    .map((document) => document.acceptedAt)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1);
  const requiredCategories = new Set<EnterpriseLegalDocument["category"]>(
    requiredLegalDocumentCategories
  );
  const acceptedCategories = new Set(
    documents
      .filter((document) => document.status === "accepted")
      .map((document) => document.category)
  );
  const missingRequired = Array.from(requiredCategories).filter(
    (category) => !acceptedCategories.has(category)
  );
  const status: EnterpriseLegalPrivacySummary["status"] =
    expired > 0 || missingRequired.includes("dpa") || missingRequired.includes("privacy_notice")
      ? "blocked"
      : pending > 0 || needsReview > 0 || missingRequired.length > 0
        ? "needs_attention"
        : "ready";

  return {
    tenantId: snapshot.tenant.id,
    generatedAt: new Date().toISOString(),
    status,
    documentsTotal: documents.length,
    accepted,
    pending,
    needsReview,
    expired,
    latestAcceptedAt,
    documents,
    recommendedActions: [
      ...(expired ? ["Renew expired legal/privacy documents."] : []),
      ...(missingRequired.length
        ? [`Accept required legal document(s): ${missingRequired.join(", ")}.`]
        : []),
      ...(pending || needsReview ? ["Complete pending legal/privacy reviews."] : [])
    ].slice(0, 6)
  };
}
