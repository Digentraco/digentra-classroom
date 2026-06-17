import { describe, expect, it } from "vitest";
import {
  buildCreateTemplateVersionRequestBody,
  buildRollbackTemplateVersionRequestBody
} from "./enterpriseTemplateVersionRequest";

describe("enterprise template version request", () => {
  it("builds the route-scoped template version body without duplicating template id", () => {
    const body = buildCreateTemplateVersionRequestBody({
      id: "template_water_cycle",
      title: "Water Cycle Worksheet v2",
      governanceNote: "Aligned to Grade 4 science review.",
      tags: ["science", "grade-4"],
      reviewDueAt: "2026-07-01T00:00:00.000Z",
      changeSummary: "Added vocabulary scaffolding."
    });

    expect(body).toEqual({
      title: "Water Cycle Worksheet v2",
      governanceNote: "Aligned to Grade 4 science review.",
      tags: ["science", "grade-4"],
      reviewDueAt: "2026-07-01T00:00:00.000Z",
      changeSummary: "Added vocabulary scaffolding."
    });
    expect("id" in body).toBe(false);
  });

  it("builds the route-scoped rollback body without duplicating template id", () => {
    const body = buildRollbackTemplateVersionRequestBody({
      id: "template_water_cycle",
      versionId: "template_water_cycle_v1",
      rollbackNote: "Reverting unapproved edits."
    });

    expect(body).toEqual({
      versionId: "template_water_cycle_v1",
      rollbackNote: "Reverting unapproved edits."
    });
    expect("id" in body).toBe(false);
  });
});
