import { describe, expect, it } from "vitest";
import {
  normalizeEnterpriseSarif,
  validateEnterpriseSarifDocument,
  validateSastSarifWorkflow
} from "../../scripts/verify/enterprise-sast-sarif-contract.mjs";

function validSarif() {
  return normalizeEnterpriseSarif({
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [
      {
        results: [],
        tool: {
          driver: {
            name: "ESLint",
            rules: []
          }
        }
      }
    ]
  });
}

describe("enterprise SAST SARIF contract", () => {
  it("accepts normalized ESLint SARIF 2.1.0 output with enterprise automation details", () => {
    const validation = validateEnterpriseSarifDocument(validSarif());

    expect(validation).toMatchObject({
      automationDetailsCount: 1,
      errorResultCount: 0,
      eslintRunCount: 1,
      resultCount: 0,
      secretFindings: [],
      unsafeArtifactUris: [],
      valid: true,
      violations: []
    });
  });

  it("rejects non-zero lint exit, absolute artifact URIs, and secret-like SARIF strings", () => {
    const sarif = validSarif() as Record<string, any>;
    sarif.runs[0].results = [
      {
        level: "error",
        locations: [
          {
            physicalLocation: {
              artifactLocation: {
                uri: "/Users/example/project/server/api.ts"
              }
            }
          }
        ],
        message: {
          text: "Leaked " + "sk-proj-" + "A".repeat(32)
        },
        ruleId: "no-hardcoded-secret"
      },
      {
        level: "warning",
        locations: [
          {
            physicalLocation: {
              artifactLocation: {
                uri: "server/api/generate-resource.ts"
              }
            }
          }
        ],
        message: {
          text: "Unsafe release warning."
        },
        ruleId: "enterprise-warning"
      }
    ];

    const validation = validateEnterpriseSarifDocument(sarif, {
      eslintExitCode: 1,
      stderr: "lint failed"
    });

    expect(validation.valid).toBe(false);
    expect(validation.violations).toEqual(
      expect.arrayContaining([
        "sast_eslint_must_exit_zero",
        "sast_sarif_artifact_uris_must_be_relative_source_paths",
        "sast_sarif_must_not_contain_secret_material",
        "sast_sarif_error_results_must_be_zero",
        "sast_sarif_warning_results_must_be_zero"
      ])
    );
  });

  it("requires GitHub code scanning SARIF upload wiring in CI", () => {
    const workflow = [
      "permissions:",
      "  contents: read",
      "  actions: read",
      "  security-events: write",
      "run: npm run verify:enterprise-sast-sarif",
      "uses: github/codeql-action/upload-sarif@v4",
      "sarif_file: work/enterprise-sast-eslint.sarif",
      "category: digentra-enterprise-eslint-sast",
      "work/enterprise-sast-sarif-report.json",
      "work/enterprise-sast-eslint.sarif"
    ].join("\n");

    expect(validateSastSarifWorkflow(workflow)).toEqual({
      missing: [],
      valid: true
    });
    expect(validateSastSarifWorkflow("run: npm run lint").valid).toBe(false);
  });
});
