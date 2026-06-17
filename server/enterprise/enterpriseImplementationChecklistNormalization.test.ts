import { describe, expect, it } from "vitest";
import type { ImplementationChecklistItem } from "../../src/features/enterprise/types";
import {
  computeImplementationSummary,
  normalizeImplementationChecklist
} from "./enterpriseImplementationChecklistNormalization";

function item(
  overrides: Partial<ImplementationChecklistItem> & Pick<ImplementationChecklistItem, "id" | "title">
): ImplementationChecklistItem {
  return {
    category: "tenant_setup",
    description: `${overrides.title} description`,
    ownerRole: "school_admin",
    required: true,
    status: "not_started",
    tenantId: undefined as unknown as string,
    ...overrides
  };
}

describe("enterprise implementation checklist normalization", () => {
  it("backfills tenant, required, status, and updated timestamp fields", () => {
    const [normalized] = normalizeImplementationChecklist({
      checklist: [
        item({
          completedAt: "2026-06-15T00:00:00.000Z",
          id: "step_unit",
          required: undefined as unknown as boolean,
          status: undefined as unknown as ImplementationChecklistItem["status"],
          title: "Configure SSO"
        })
      ],
      fallbackChecklist: [],
      tenantId: "tenant_unit"
    });

    expect(normalized).toMatchObject({
      required: true,
      status: "not_started",
      tenantId: "tenant_unit",
      updatedAt: "2026-06-15T00:00:00.000Z"
    });
  });

  it("summarizes launch implementation progress by required milestone", () => {
    const checklist = normalizeImplementationChecklist({
      checklist: [
        item({
          completedAt: "2026-06-14T00:00:00.000Z",
          id: "completed",
          status: "completed",
          title: "Tenant setup"
        }),
        item({
          dueAt: "2026-06-16T00:00:00.000Z",
          id: "next",
          status: "in_progress",
          title: "Roster import"
        }),
        item({
          dueAt: "2026-06-18T00:00:00.000Z",
          id: "blocked",
          status: "blocked",
          title: "LMS sync"
        }),
        item({
          id: "optional",
          required: false,
          status: "not_started",
          title: "Optional training"
        })
      ],
      fallbackChecklist: [],
      tenantId: "tenant_unit"
    });

    expect(computeImplementationSummary(checklist)).toEqual({
      blocked: 1,
      completed: 1,
      nextMilestone: "Roster import",
      percentComplete: 25,
      requiredRemaining: 2,
      total: 4
    });
  });
});
