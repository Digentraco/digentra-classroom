import { describe, expect, it } from "vitest";
import { resolveEnterpriseStateBackend } from "./enterpriseRuntimeBackend";

describe("resolveEnterpriseStateBackend", () => {
  it("defaults to file-backed enterprise state", () => {
    expect(resolveEnterpriseStateBackend(undefined)).toBe("file");
    expect(resolveEnterpriseStateBackend("")).toBe("file");
  });

  it("accepts file and postgres backends", () => {
    expect(resolveEnterpriseStateBackend("file")).toBe("file");
    expect(resolveEnterpriseStateBackend(" postgres ")).toBe("postgres");
  });

  it("rejects unknown backends", () => {
    expect(() => resolveEnterpriseStateBackend("sqlite")).toThrow(
      "ENTERPRISE_STATE_BACKEND"
    );
  });
});
