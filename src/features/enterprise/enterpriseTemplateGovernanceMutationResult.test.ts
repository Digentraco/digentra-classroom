import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  hydrateEnterpriseTemplateGovernanceMutationResult,
  hydrateEnterpriseTemplateMutationResult
} from "./enterpriseTemplateGovernanceMutationResult";
import type { EnterpriseSnapshot } from "./types";

function cloneSnapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

describe("hydrate enterprise template governance mutation result", () => {
  it("keeps full mutation snapshots authoritative when the API returns one", () => {
    const previousSnapshot = cloneSnapshot();
    const template = {
      ...previousSnapshot.templates[0],
      governanceStatus: "needs_review" as const
    };
    const snapshot = {
      ...cloneSnapshot(),
      templates: [template]
    };

    expect(
      hydrateEnterpriseTemplateGovernanceMutationResult(previousSnapshot, {
        snapshot,
        template
      })
    ).toBe(snapshot);
  });

  it("hydrates snapshot-less Worker template governance mutation results", () => {
    const previousSnapshot = cloneSnapshot();
    const existingTemplate = previousSnapshot.templates[0];
    const template = {
      ...existingTemplate,
      governanceNote: "District review completed.",
      governanceStatus: "school_safe" as const,
      tags: ["science", "district"],
      version: existingTemplate.version + 1
    };

    const hydrated = hydrateEnterpriseTemplateGovernanceMutationResult(previousSnapshot, {
      template
    });

    expect(hydrated.templates.find((candidate) => candidate.id === template.id)).toEqual(template);
    expect(hydrated.templates.length).toBe(previousSnapshot.templates.length);
    expect(hydrated.tenant).toBe(previousSnapshot.tenant);
    expect(hydrated.user).toBe(previousSnapshot.user);
  });

  it("hydrates snapshot-less Worker template use mutation results", () => {
    const previousSnapshot = cloneSnapshot();
    const existingTemplate = previousSnapshot.templates[0];
    const template = {
      ...existingTemplate,
      lastUsedAt: "2026-06-28T04:00:00.000Z",
      lastUsedByName: "Northview Teacher",
      usageCount: existingTemplate.usageCount + 1
    };

    const hydrated = hydrateEnterpriseTemplateMutationResult(previousSnapshot, {
      template
    });

    expect(hydrated.templates.find((candidate) => candidate.id === template.id)).toEqual(template);
    expect(hydrated.templates.length).toBe(previousSnapshot.templates.length);
    expect(hydrated.tenant).toBe(previousSnapshot.tenant);
    expect(hydrated.user).toBe(previousSnapshot.user);
  });

  it("rejects malformed or secret-bearing Worker template governance payloads", () => {
    const previousSnapshot = cloneSnapshot();
    const existingTemplate = previousSnapshot.templates[0];

    expect(() =>
      hydrateEnterpriseTemplateGovernanceMutationResult(previousSnapshot, {
        template: {
          ...existingTemplate,
          connectionString: "postgres://secret"
        } as never
      })
    ).toThrow("Invalid enterprise template governance mutation result.");

    expect(() =>
      hydrateEnterpriseTemplateGovernanceMutationResult(previousSnapshot, {
        template: {
          ...existingTemplate,
          resource: {
            id: "resource_secret",
            sessionToken: "dst1.secret"
          }
        } as never
      })
    ).toThrow("Invalid enterprise template governance mutation result.");
  });
});
