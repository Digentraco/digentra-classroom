import { describe, expect, it } from "vitest";
import { booleanValue } from "./booleanValue";

describe("booleanValue", () => {
  it("preserves explicit booleans and otherwise returns the caller-supplied fallback", () => {
    expect(booleanValue(true, false)).toBe(true);
    expect(booleanValue(false, true)).toBe(false);
    expect(booleanValue(undefined, false)).toBe(false);
    expect(booleanValue(null, true)).toBe(true);
  });

  it("does not coerce truthy or falsy non-boolean values", () => {
    expect(booleanValue("true", false)).toBe(false);
    expect(booleanValue("", true)).toBe(true);
    expect(booleanValue(1, false)).toBe(false);
    expect(booleanValue(0, true)).toBe(true);
    expect(booleanValue(new Boolean(true), false)).toBe(false);
  });
});
