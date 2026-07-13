import { describe, expect, it } from "vitest";
import {
  validateLockedWranglerInstallation
} from "../../scripts/deploy/attest-locked-wrangler.mjs";

function validInput() {
  return {
    binaryVersionOutput: "4.104.0\n",
    installedPackage: { version: "4.104.0" },
    packageJson: { devDependencies: { wrangler: "4.104.0" } },
    packageLock: {
      packages: {
        "": { devDependencies: { wrangler: "4.104.0" } },
        "node_modules/wrangler": { version: "4.104.0" }
      }
    }
  };
}

describe("Cloudflare Wrangler supply-chain contract", () => {
  it("accepts only one exact lockfile-installed Wrangler version", () => {
    expect(validateLockedWranglerInstallation(validInput())).toEqual({
      binaryPath: "./node_modules/.bin/wrangler",
      valid: true,
      version: "4.104.0",
      violations: []
    });
  });

  it("rejects floating dependency specifications before production credentials are exposed", () => {
    const input = validInput();
    input.packageJson.devDependencies.wrangler = "^4.104.0";
    input.packageLock.packages[""].devDependencies.wrangler = "^4.104.0";

    expect(validateLockedWranglerInstallation(input)).toMatchObject({
      valid: false,
      violations: expect.arrayContaining([
        "wrangler_dependency_specifier_must_be_exact",
        "wrangler_lock_root_specifier_mismatch"
      ])
    });
  });

  it("rejects lockfile, installation, or executable version drift", () => {
    const input = validInput();
    input.packageLock.packages["node_modules/wrangler"].version = "4.103.0";
    input.installedPackage.version = "4.102.0";
    input.binaryVersionOutput = "4.101.0\n";

    expect(validateLockedWranglerInstallation(input)).toMatchObject({
      valid: false,
      violations: expect.arrayContaining([
        "wrangler_binary_version_mismatch",
        "wrangler_installed_version_mismatch",
        "wrangler_lock_package_version_mismatch"
      ])
    });
  });
});
