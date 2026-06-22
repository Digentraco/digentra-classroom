import { describe, expect, it } from "vitest";
import {
  isEnterpriseProductionRuntime,
  resolveEnterpriseStateBackend
} from "./enterpriseRuntimeBackend";

describe("resolveEnterpriseStateBackend", () => {
  it("defaults to file-backed enterprise state", () => {
    expect(resolveEnterpriseStateBackend(undefined, {})).toBe("file");
    expect(resolveEnterpriseStateBackend("", {})).toBe("file");
  });

  it("accepts file and postgres backends", () => {
    expect(resolveEnterpriseStateBackend("file", {})).toBe("file");
    expect(resolveEnterpriseStateBackend(" postgres ", {})).toBe("postgres");
  });

  it("rejects unknown backends", () => {
    expect(() => resolveEnterpriseStateBackend("sqlite", {})).toThrow(
      "ENTERPRISE_STATE_BACKEND"
    );
  });

  it("requires PostgreSQL authority in enterprise production runtime", () => {
    expect(() =>
      resolveEnterpriseStateBackend("file", { NODE_ENV: "production" })
    ).toThrow("ENTERPRISE_STATE_BACKEND must be \"postgres\"");
    expect(() =>
      resolveEnterpriseStateBackend("file", { APP_ENV: "production" })
    ).toThrow("ENTERPRISE_STATE_BACKEND must be \"postgres\"");
    expect(() =>
      resolveEnterpriseStateBackend(undefined, { CLOUDFLARE_ENV: "production" })
    ).toThrow("ENTERPRISE_STATE_BACKEND must be \"postgres\"");
    expect(() =>
      resolveEnterpriseStateBackend("file", {
        DEPLOYMENT_TARGET: "cloudflare",
        NODE_ENV: "production"
      })
    ).toThrow("ENTERPRISE_STATE_BACKEND must be \"postgres\"");

    expect(
      resolveEnterpriseStateBackend("postgres", { APP_ENV: "production" })
    ).toBe("postgres");
  });
});

describe("isEnterpriseProductionRuntime", () => {
  it("detects explicit app and Cloudflare production profiles", () => {
    expect(isEnterpriseProductionRuntime({ APP_ENV: "production" })).toBe(true);
    expect(isEnterpriseProductionRuntime({ CLOUDFLARE_ENV: "production" })).toBe(
      true
    );
    expect(isEnterpriseProductionRuntime({ NODE_ENV: "production" })).toBe(true);
    expect(
      isEnterpriseProductionRuntime({
        DEPLOYMENT_TARGET: "cloudflare",
        NODE_ENV: "production"
      })
    ).toBe(true);
  });
});
