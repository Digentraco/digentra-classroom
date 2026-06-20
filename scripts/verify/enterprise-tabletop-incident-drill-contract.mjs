import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const rootDir = process.cwd();
const evidencePath = path.join(rootDir, "docs", "enterprise-tabletop-incident-drill.json");
const reportPath = path.join(rootDir, "work", "enterprise-tabletop-incident-drill-report.json");
const evidenceSchema = "digentra-tabletop-incident-drill-v1";
const maxDrillCadenceDays = 95;
const maxFutureSkewMinutes = 5;

const enterpriseRoles = new Set([
  "owner",
  "school_admin",
  "teacher",
  "student",
  "curriculum_lead",
  "family_observer"
]);
const incidentCategories = new Set([
  "availability",
  "security",
  "identity",
  "data_governance",
  "ai_safety",
  "content_delivery",
  "lms_sync",
  "policy",
  "billing"
]);
const incidentSeverities = new Set(["sev1", "sev2", "sev3", "sev4"]);
const incidentStatuses = new Set([
  "open",
  "triaging",
  "mitigating",
  "resolved",
  "postmortem_required"
]);
const runbookStageIds = [
  "detect",
  "triage",
  "contain",
  "communicate",
  "restore",
  "postmortem"
];
const requiredTeams = [
  "security",
  "backend",
  "database",
  "frontend",
  "mobile",
  "cloudflare"
];
const requiredAuditActions = [
  "incident.created",
  "incident.runbook_step.updated",
  "incident.updated"
];
const requiredSourceReports = [
  "work/enterprise-secops-provenance-report.json",
  "work/enterprise-production-readiness-report.json",
  "work/enterprise-continuity-ledger-report.json"
];
const forbiddenKeyPattern =
  /(?:api[_-]?key|authorization|bearer|client[_-]?secret|credential|database[_-]?url|password|private[_-]?key|secret|session[_-]?token|token|webhook[_-]?secret)/iu;
const secretValuePatterns = [
  /\bsk-(?:proj-)?[A-Za-z0-9_-]{24,}\b/u,
  /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/u,
  /\bpostgres(?:ql)?:\/\/[^:\s/@]+:[^@\s"')]+@[^\s"')]+/iu
];

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function parseTimestamp(value) {
  if (!nonEmptyString(value)) {
    return undefined;
  }

  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function isTimestamp(value) {
  return parseTimestamp(value) !== undefined;
}

function isNotFutureTimestamp(value, now, skewMinutes = maxFutureSkewMinutes) {
  const parsed = parseTimestamp(value);
  const nowMs = parseTimestamp(now);

  return (
    parsed !== undefined &&
    nowMs !== undefined &&
    parsed - nowMs <= skewMinutes * 60_000
  );
}

function evidencePathAllowed(value) {
  if (!nonEmptyString(value)) {
    return false;
  }

  const normalized = value.replaceAll("\\", "/");

  return (
    !path.isAbsolute(normalized) &&
    !normalized.includes("..") &&
    !/^https?:\/\//iu.test(normalized) &&
    (normalized.startsWith("work/") || normalized.startsWith("docs/")) &&
    (normalized.endsWith(".json") || normalized.endsWith(".md") || normalized.endsWith(".png"))
  );
}

function collectSecretFindings(value, prefix = "$", findings = []) {
  if (Array.isArray(value)) {
    value.forEach((entry, index) => {
      collectSecretFindings(entry, `${prefix}[${index}]`, findings);
    });
    return findings;
  }

  if (!isRecord(value)) {
    if (typeof value === "string" && secretValuePatterns.some((pattern) => pattern.test(value))) {
      findings.push({
        path: prefix,
        reason: "secret-like-value"
      });
    }
    return findings;
  }

  for (const [key, entryValue] of Object.entries(value)) {
    const nextPath = `${prefix}.${key}`;

    if (forbiddenKeyPattern.test(key)) {
      findings.push({
        path: nextPath,
        reason: "secret-like-key"
      });
      continue;
    }

    collectSecretFindings(entryValue, nextPath, findings);
  }

  return findings;
}

function validateRunbookStages(stages, violations) {
  if (!Array.isArray(stages) || stages.length < runbookStageIds.length) {
    violations.push("tabletop_incident_drill_runbook_stages_required");
    return;
  }

  const seenStageIds = new Set();

  for (const stage of stages) {
    if (!isRecord(stage)) {
      violations.push("tabletop_incident_drill_stage_must_be_object");
      continue;
    }

    if (!nonEmptyString(stage.id)) {
      violations.push("tabletop_incident_drill_stage_id_required");
    } else if (seenStageIds.has(stage.id)) {
      violations.push("tabletop_incident_drill_stage_id_duplicate");
    } else {
      seenStageIds.add(stage.id);
    }

    if (!nonEmptyString(stage.title)) {
      violations.push("tabletop_incident_drill_stage_title_required");
    }

    if (!enterpriseRoles.has(stage.ownerRole)) {
      violations.push("tabletop_incident_drill_stage_owner_role_invalid");
    }

    if (stage.status !== "completed") {
      violations.push("tabletop_incident_drill_stage_must_be_completed");
    }

    if (!isTimestamp(stage.completedAt)) {
      violations.push("tabletop_incident_drill_stage_completed_at_required");
    }

    if (
      !Array.isArray(stage.evidence) ||
      !stage.evidence.length ||
      !stage.evidence.every((entry) => nonEmptyString(entry))
    ) {
      violations.push("tabletop_incident_drill_stage_evidence_required");
    }
  }

  const missingStages = runbookStageIds.filter((stageId) => !seenStageIds.has(stageId));
  if (missingStages.length) {
    violations.push("tabletop_incident_drill_required_stages_missing");
  }
}

function validateOperationalEvidence(manifest, violations) {
  const evidence = manifest.operationalEvidence;

  if (!isRecord(evidence)) {
    violations.push("tabletop_incident_drill_operational_evidence_required");
    return;
  }

  if (evidence.recordType !== "enterprise_incident") {
    violations.push("tabletop_incident_drill_operational_record_type_invalid");
  }

  if (evidence.sourceAction !== "tabletop_incident_drill") {
    violations.push("tabletop_incident_drill_source_action_required");
  }

  if (!/^incident_tabletop_[a-z0-9_]+$/u.test(String(evidence.externalKey ?? ""))) {
    violations.push("tabletop_incident_drill_operational_external_key_invalid");
  }

  if (
    !Array.isArray(evidence.auditActions) ||
    requiredAuditActions.some((action) => !evidence.auditActions.includes(action))
  ) {
    violations.push("tabletop_incident_drill_audit_actions_required");
  }

  if (
    !Array.isArray(evidence.sourceReports) ||
    requiredSourceReports.some((report) => !evidence.sourceReports.includes(report)) ||
    !evidence.sourceReports.every(evidencePathAllowed)
  ) {
    violations.push("tabletop_incident_drill_source_reports_required");
  }

  const payload = evidence.operationalRecordPayload;
  if (!isRecord(payload)) {
    violations.push("tabletop_incident_drill_operational_payload_required");
    return;
  }

  if (payload.id !== evidence.externalKey) {
    violations.push("tabletop_incident_drill_payload_id_must_match_external_key");
  }

  if (payload.tenantId !== manifest.tenantId) {
    violations.push("tabletop_incident_drill_payload_tenant_mismatch");
  }

  if (payload.category !== manifest.scenario?.category) {
    violations.push("tabletop_incident_drill_payload_category_mismatch");
  }

  if (payload.severity !== manifest.scenario?.severity) {
    violations.push("tabletop_incident_drill_payload_severity_mismatch");
  }

  if (!incidentStatuses.has(payload.status)) {
    violations.push("tabletop_incident_drill_payload_status_invalid");
  }

  if (!Array.isArray(payload.runbookSteps) || payload.runbookSteps.length < runbookStageIds.length) {
    violations.push("tabletop_incident_drill_payload_runbook_steps_required");
  }

  if (!Array.isArray(payload.timeline) || payload.timeline.length < 3) {
    violations.push("tabletop_incident_drill_payload_timeline_required");
  }

  for (const key of ["createdAt", "updatedAt", "resolvedAt", "dueAt"]) {
    if (!isTimestamp(payload[key])) {
      violations.push(`tabletop_incident_drill_payload_${key}_timestamp_required`);
    }
  }
}

export function validateTabletopIncidentDrillManifest(manifest, options = {}) {
  const now = options.now ?? new Date().toISOString();
  const violations = [];

  if (!isRecord(manifest)) {
    return {
      secretFindings: [],
      valid: false,
      violations: ["tabletop_incident_drill_manifest_must_be_object"]
    };
  }

  if (manifest.schema !== evidenceSchema) {
    violations.push("tabletop_incident_drill_schema_invalid");
  }

  if (!/^tabletop_drill_\d{4}_q[1-4]_[a-z0-9_]+$/u.test(String(manifest.drillId ?? ""))) {
    violations.push("tabletop_incident_drill_id_invalid");
  }

  if (!/^tenant_[a-z0-9_]+$/u.test(String(manifest.tenantId ?? ""))) {
    violations.push("tabletop_incident_drill_tenant_id_invalid");
  }

  if (!isNotFutureTimestamp(manifest.conductedAt, now)) {
    violations.push("tabletop_incident_drill_conducted_at_invalid");
  }

  const conductedAt = parseTimestamp(manifest.conductedAt);
  const nextDueAt = parseTimestamp(manifest.nextDueAt);
  const nowMs = parseTimestamp(now);
  const maxCadenceMs = maxDrillCadenceDays * 24 * 60 * 60 * 1000;

  if (!nextDueAt || !conductedAt || nextDueAt <= conductedAt || nextDueAt - conductedAt > maxCadenceMs) {
    violations.push("tabletop_incident_drill_next_due_at_invalid");
  }

  if (nextDueAt && nowMs && nowMs > nextDueAt) {
    violations.push("tabletop_incident_drill_overdue");
  }

  if (!isRecord(manifest.facilitator) || !nonEmptyString(manifest.facilitator.name)) {
    violations.push("tabletop_incident_drill_facilitator_required");
  } else if (!enterpriseRoles.has(manifest.facilitator.role)) {
    violations.push("tabletop_incident_drill_facilitator_role_invalid");
  }

  if (!Array.isArray(manifest.participants) || manifest.participants.length < requiredTeams.length) {
    violations.push("tabletop_incident_drill_participants_required");
  } else {
    const participantTeams = new Set(
      manifest.participants
        .map((participant) => participant?.team)
        .filter((team) => typeof team === "string")
        .map((team) => team.toLowerCase())
    );

    for (const team of requiredTeams) {
      if (!participantTeams.has(team)) {
        violations.push("tabletop_incident_drill_required_participant_team_missing");
        break;
      }
    }
  }

  if (!isRecord(manifest.scenario)) {
    violations.push("tabletop_incident_drill_scenario_required");
  } else {
    if (!nonEmptyString(manifest.scenario.title)) {
      violations.push("tabletop_incident_drill_scenario_title_required");
    }

    if (!incidentCategories.has(manifest.scenario.category)) {
      violations.push("tabletop_incident_drill_scenario_category_invalid");
    }

    if (!incidentSeverities.has(manifest.scenario.severity)) {
      violations.push("tabletop_incident_drill_scenario_severity_invalid");
    }

    if (
      !Array.isArray(manifest.scenario.owaspMappings) ||
      !["A09:2025", "API5:2023", "CICD-SEC-10"].every((mapping) =>
        manifest.scenario.owaspMappings.includes(mapping)
      )
    ) {
      violations.push("tabletop_incident_drill_owasp_mapping_required");
    }
  }

  validateRunbookStages(manifest.runbookStages, violations);
  validateOperationalEvidence(manifest, violations);

  if (!Array.isArray(manifest.followUps) || manifest.followUps.length < 2) {
    violations.push("tabletop_incident_drill_followups_required");
  }

  const secretFindings = collectSecretFindings(manifest);
  if (secretFindings.length) {
    violations.push("tabletop_incident_drill_must_not_contain_secret_material");
  }

  return {
    cadenceDays: conductedAt && nextDueAt
      ? Math.round((nextDueAt - conductedAt) / (24 * 60 * 60 * 1000))
      : undefined,
    conductedAt: manifest.conductedAt,
    nextDueAt: manifest.nextDueAt,
    secretFindings,
    valid: violations.length === 0,
    violations: Array.from(new Set(violations))
  };
}

function passed(name, details = {}) {
  return {
    details,
    name,
    required: true,
    status: "passed"
  };
}

function failed(name, details = {}) {
  return {
    details,
    name,
    required: true,
    status: "failed"
  };
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  let manifest;
  let readError;
  try {
    manifest = JSON.parse(await fs.readFile(evidencePath, "utf8"));
  } catch (error) {
    readError = error;
  }

  const validation = readError
    ? {
        secretFindings: [],
        valid: false,
        violations: ["tabletop_incident_drill_manifest_unreadable"]
      }
    : validateTabletopIncidentDrillManifest(manifest);

  const checks = [
    readError
      ? failed("tabletop-incident-drill-manifest-readable", {
          error: readError.message,
          path: path.relative(rootDir, evidencePath)
        })
      : passed("tabletop-incident-drill-manifest-readable", {
          path: path.relative(rootDir, evidencePath)
        }),
    validation.valid
      ? passed("tabletop-incident-drill-evidence-valid", {
          cadenceDays: validation.cadenceDays,
          conductedAt: validation.conductedAt,
          nextDueAt: validation.nextDueAt
        })
      : failed("tabletop-incident-drill-evidence-valid", {
          cadenceDays: validation.cadenceDays,
          secretFindings: validation.secretFindings,
          violations: validation.violations
        })
  ];
  const failedChecks = checks.filter((check) => check.status !== "passed");
  const report = {
    checks,
    generatedAt: new Date().toISOString(),
    ok: failedChecks.length === 0,
    reportPath,
    summary: {
      failed: failedChecks.length,
      passed: checks.length - failedChecks.length,
      total: checks.length
    },
    tabletopIncidentDrill: {
      cadenceDays: validation.cadenceDays,
      conductedAt: validation.conductedAt,
      evidencePath: path.relative(rootDir, evidencePath),
      nextDueAt: validation.nextDueAt,
      valid: validation.valid
    }
  };

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

  console.log(
    JSON.stringify(
      {
        ok: report.ok,
        reportPath,
        summary: report.summary
      },
      null,
      2
    )
  );

  if (!report.ok) {
    process.exitCode = 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
