import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  EnterpriseLegalDocument,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import {
  buildEnterpriseLegalPrivacySummary,
  normalizeEnterpriseLegalDocuments,
  requiredLegalDocumentCategories
} from "./enterpriseLegalPrivacy";

const now = new Date("2026-06-14T12:00:00.000Z");

function documentFixture(overrides: Partial<EnterpriseLegalDocument>): EnterpriseLegalDocument {
  return {
    category: "dpa",
    evidence: ["Signed PDF"],
    id: "legal_document",
    ownerRole: "owner",
    status: "accepted",
    tenantId: "tenant_unit",
    title: "Legal Document",
    version: "2026.1",
    ...overrides
  };
}

function snapshot(documents: EnterpriseLegalDocument[]): EnterpriseSnapshot {
  return {
    legalDocuments: documents,
    tenant: { id: "tenant_unit" }
  } as EnterpriseSnapshot;
}

describe("enterprise legal privacy", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("normalizes legal documents with expiration override and default evidence", () => {
    const [expired, pending] = normalizeEnterpriseLegalDocuments(
      [
        documentFixture({
          action: undefined,
          evidence: undefined as unknown as string[],
          expiresAt: "2026-06-13T12:00:00.000Z",
          status: "accepted",
          tenantId: undefined as unknown as string,
          version: ""
        }),
        documentFixture({
          category: "privacy_notice",
          evidence: undefined as unknown as string[],
          status: undefined as unknown as EnterpriseLegalDocument["status"]
        })
      ],
      "tenant_normalized"
    );

    expect(requiredLegalDocumentCategories).toEqual([
      "dpa",
      "privacy_notice",
      "subprocessor_list",
      "data_processing_terms",
      "security_addendum"
    ]);
    expect(expired).toMatchObject({
      action: "Renew or re-accept this legal document before expansion.",
      evidence: [],
      status: "expired",
      tenantId: "tenant_normalized",
      version: "2026.1"
    });
    expect(pending).toMatchObject({
      action: "Review, accept, and attach legal evidence.",
      evidence: [],
      status: "pending"
    });
  });

  it("blocks procurement readiness when DPA or privacy notice is missing or expired", () => {
    const summary = buildEnterpriseLegalPrivacySummary(
      snapshot([
        documentFixture({
          acceptedAt: "2026-06-10T00:00:00.000Z",
          category: "dpa",
          expiresAt: "2026-06-13T12:00:00.000Z",
          title: "Data Processing Addendum"
        }),
        documentFixture({
          acceptedAt: "2026-06-11T00:00:00.000Z",
          category: "subprocessor_list",
          title: "Subprocessors"
        })
      ])
    );

    expect(summary).toMatchObject({
      accepted: 1,
      documentsTotal: 2,
      expired: 1,
      latestAcceptedAt: "2026-06-11T00:00:00.000Z",
      status: "blocked",
      tenantId: "tenant_unit"
    });
    expect(summary.documents.map((document) => document.category)).toEqual(["dpa", "subprocessor_list"]);
    expect(summary.recommendedActions).toEqual([
      "Renew expired legal/privacy documents.",
      "Accept required legal document(s): dpa, privacy_notice, data_processing_terms, security_addendum."
    ]);
  });

  it("marks missing non-core required documents as needs attention and complete evidence as ready", () => {
    const coreOnly = buildEnterpriseLegalPrivacySummary(
      snapshot([
        documentFixture({ category: "dpa" }),
        documentFixture({ category: "privacy_notice" }),
        documentFixture({ category: "subprocessor_list" }),
        documentFixture({ category: "data_processing_terms" })
      ])
    );
    const complete = buildEnterpriseLegalPrivacySummary(
      snapshot(requiredLegalDocumentCategories.map((category) => documentFixture({ category })))
    );

    expect(coreOnly).toMatchObject({
      accepted: 4,
      expired: 0,
      status: "needs_attention"
    });
    expect(coreOnly.recommendedActions).toEqual([
      "Accept required legal document(s): security_addendum."
    ]);
    expect(complete).toMatchObject({
      accepted: 5,
      documentsTotal: 5,
      status: "ready"
    });
    expect(complete.recommendedActions).toEqual([]);
  });
});
