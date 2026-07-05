import fs from "node:fs/promises";
import path from "node:path";

export function enterpriseUiReadModelSmokeReportPath(rootDir = process.cwd(), options = {}) {
  const suffixParts = [];

  if (options.surface) {
    suffixParts.push(options.surface);
  }

  if (options.postgres || options.requirePostgres) {
    suffixParts.push("postgres");
  }

  const suffix = suffixParts.length > 0 ? `-${suffixParts.join("-")}` : "";

  return path.join(rootDir, "work", "e2e", `enterprise-ui-read-model-smoke${suffix}-report.json`);
}

function violationName(evidence, suffix) {
  return `${evidence.violationPrefix}_${suffix}`;
}

async function readText(filePath) {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return undefined;
    }

    throw error;
  }
}

export async function readEnterpriseUiSmokeReport(filePath = enterpriseUiReadModelSmokeReportPath()) {
  const contents = await readText(filePath);

  if (!contents) {
    return undefined;
  }

  return JSON.parse(contents);
}

export async function nonEmptyFileExists(filePath) {
  try {
    const stat = await fs.stat(filePath);

    return stat.isFile() && stat.size > 0;
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return false;
    }

    throw error;
  }
}

export function findEnterpriseUiSmokeResult(report, evidence) {
  return report?.results?.find((result) => result?.name === evidence.name);
}

export async function buildEnterpriseUiSmokeScreenshotPathSet(
  report,
  evidence,
  {
    fileExists = nonEmptyFileExists
  } = {}
) {
  const result = findEnterpriseUiSmokeResult(report, evidence);
  const screenshotPaths = new Set();

  if (typeof result?.screenshotPath === "string" && (await fileExists(result.screenshotPath))) {
    screenshotPaths.add(path.resolve(result.screenshotPath));
  }

  return screenshotPaths;
}

export function validateEnterpriseUiSmokeBehaviorEvidence(
  report,
  evidence,
  {
    screenshotExists = () => Boolean(true)
  } = {}
) {
  const violations = [];
  const result = findEnterpriseUiSmokeResult(report, evidence);

  if (report?.ok !== true) {
    violations.push(violationName(evidence, "e2e_report_not_ok"));
  }

  if (!result) {
    violations.push(violationName(evidence, "result_missing"));
    return violations;
  }

  if (!Array.isArray(result.responseIssues)) {
    violations.push(violationName(evidence, "response_evidence_missing"));
  } else if (result.responseIssues.length > 0) {
    violations.push(violationName(evidence, "response_issues_present"));
  }

  if (!Array.isArray(result.consoleMessages)) {
    violations.push(violationName(evidence, "console_evidence_missing"));
  } else if (result.consoleMessages.length > 0) {
    violations.push(violationName(evidence, "console_issues_present"));
  }

  const missingEndpoints = evidence.expectedEndpoints.filter(
    (expectedPath) =>
      !result.responses?.some(
        (response) => response.path === expectedPath && Number(response.status) < 400
      )
  );
  if (missingEndpoints.length > 0) {
    violations.push(violationName(evidence, "expected_endpoint_missing"));
  }

  const expectedEndpointPrefixes = evidence.expectedEndpointPrefixes ?? [];
  const missingEndpointPrefixes = expectedEndpointPrefixes.filter(
    (expectedPathPrefix) =>
      !result.responses?.some(
        (response) =>
          response.path?.startsWith(expectedPathPrefix) && Number(response.status) < 400
      )
  );
  if (missingEndpointPrefixes.length > 0) {
    violations.push(violationName(evidence, "expected_endpoint_prefix_missing"));
  }

  const missingTextAssertions = evidence.textAssertions.filter(
    (assertion) => !result.textAssertions?.includes(assertion)
  );
  if (missingTextAssertions.length > 0) {
    violations.push(violationName(evidence, "text_assertion_missing"));
  }

  const expectedInteractionActions = evidence.interactionActions ?? [];
  const observedInteractionActions = result.interactionEvidence?.actions ?? [];
  const missingInteractionActions = expectedInteractionActions.filter(
    (action) => !observedInteractionActions.includes(action)
  );
  if (missingInteractionActions.length > 0) {
    violations.push(violationName(evidence, "interaction_action_missing"));
  }

  const expectedInteractionProofAssertions = evidence.interactionProofAssertions ?? [];
  const observedInteractionProofAssertions = result.interactionEvidence?.proofAssertions ?? [];
  const missingInteractionProofAssertions = expectedInteractionProofAssertions.filter(
    (assertion) => !observedInteractionProofAssertions.includes(assertion)
  );
  if (missingInteractionProofAssertions.length > 0) {
    violations.push(violationName(evidence, "interaction_proof_missing"));
  }

  const expectedInteractionFieldLabels = evidence.interactionFieldLabels ?? [];
  const observedInteractionFieldLabels = result.interactionEvidence?.fieldLabels ?? [];
  const missingInteractionFieldLabels = expectedInteractionFieldLabels.filter(
    (label) => !observedInteractionFieldLabels.includes(label)
  );
  if (missingInteractionFieldLabels.length > 0) {
    violations.push(violationName(evidence, "interaction_field_missing"));
  }

  const expectedForbiddenTextAssertions = evidence.forbiddenTextAssertions ?? [];
  const missingForbiddenTextAssertions = expectedForbiddenTextAssertions.filter(
    (assertion) => !result.forbiddenTextAssertions?.includes(assertion)
  );
  if (missingForbiddenTextAssertions.length > 0) {
    violations.push(violationName(evidence, "forbidden_text_assertion_missing"));
  }

  if (result.forbiddenTextViolations?.length > 0) {
    violations.push(violationName(evidence, "forbidden_text_visible"));
  }

  if ((result.textLength ?? 0) < evidence.minTextLength) {
    violations.push(violationName(evidence, "text_too_short"));
  }

  if (
    result.viewport?.width !== evidence.viewport.width ||
    result.viewport?.height !== evidence.viewport.height
  ) {
    violations.push(violationName(evidence, "viewport_mismatch"));
  }

  if (
    typeof result.screenshotPath !== "string" ||
    !result.screenshotPath.endsWith(evidence.screenshotFileName)
  ) {
    violations.push(violationName(evidence, "screenshot_path_mismatch"));
  } else if (!screenshotExists(result.screenshotPath)) {
    violations.push(violationName(evidence, "screenshot_missing"));
  }

  return violations;
}

export function assertEnterpriseUiSmokeBehaviorEvidence(report, evidence, options = {}) {
  const violations = validateEnterpriseUiSmokeBehaviorEvidence(report, evidence, options);

  if (violations.length > 0) {
    throw new Error(`${evidence.title} behavior failed: ${violations.join(", ")}`);
  }
}

export function observedEnterpriseUiSmokeResult(result) {
  return result
    ? {
        consoleMessages: result.consoleMessages,
        expectedEndpoints: result.expectedEndpoints,
        forbiddenTextAssertions: result.forbiddenTextAssertions,
        forbiddenTextViolations: result.forbiddenTextViolations,
        interactionEvidence: result.interactionEvidence,
        name: result.name,
        responseIssues: result.responseIssues,
        responses: result.responses,
        screenshotPath: result.screenshotPath,
        textAssertions: result.textAssertions,
        textLength: result.textLength,
        viewport: result.viewport
      }
    : undefined;
}
