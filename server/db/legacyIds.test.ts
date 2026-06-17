import { describe, expect, it } from "vitest";
import { legacyIdToUuid } from "./legacyIds";

describe("legacyIdToUuid", () => {
  it("creates stable UUIDs from legacy ids", () => {
    const first = legacyIdToUuid("tenant", "tenant_northview");
    const second = legacyIdToUuid("tenant", "tenant_northview");

    expect(first).toBe(second);
    expect(first).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    );
  });

  it("keeps scopes isolated", () => {
    expect(legacyIdToUuid("tenant", "same")).not.toBe(legacyIdToUuid("user", "same"));
  });
});
