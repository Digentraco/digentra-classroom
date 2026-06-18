import { createHash } from "crypto";
import fs from "fs/promises";
import path from "path";
import { pathToFileURL } from "url";
import { closePostgresPool } from "../../server/db/pool";
import { upsertEnterpriseOperationalRecordsToPostgres } from "../../server/enterprise/enterprisePostgresOperationalRecords";
import { buildReleaseProvenance } from "../lib/releaseProvenance.mjs";
import {
  resolveEnterpriseEvidenceTenantExternalKey,
  type EnterpriseEvidenceTenantEnvironment
} from "./enterpriseEvidenceTenant";

type EvidenceStatus = "failed" | "passed";
type EvidenceSeverity = "critical" | "info";

interface ContractReportResult {
  details?: unknown;
  name?: string;
  status?: string;
  title?: string;
}

interface ContractReport {
  generatedAt?: string;
  ok?: boolean;
  reportPath?: string;
  results?: ContractReportResult[];
  summary?: {
    failed?: number;
    failedRequired?: number;
    passed?: number;
    skipped?: number;
    total?: number;
  };
}

interface AiOperationalEvidencePayload {
  category:
    | "ai_evaluation_regression"
    | "ai_provider_failover"
    | "ai_provider_observability";
  checks: {
    failed: string[];
    passed: number;
    total: number;
  };
  completedAt: string;
  evidence: string[];
  generatedAt: string;
  id: string;
  incidentUse: string;
  recommendations: string[];
  releaseGate: string;
  severity: EvidenceSeverity;
  sourceAction: "ai_operations_evidence_archive";
  sourceEntityId: string;
  sourceEntityType: "enterprise_readiness_report";
  sourceReport: {
    path: string;
    sha256: string;
  };
  status: EvidenceStatus;
  tenantId: string;
  title: string;
}

export interface AiOperationsEvidenceArchive {
  evaluationRegression: AiOperationalEvidencePayload;
  providerFailover: AiOperationalEvidencePayload;
  providerObservability: AiOperationalEvidencePayload;
}

export interface ArchiveOptions {
  dryRun: boolean;
  evalFailoverReportPath: string;
  outputPath: string;
  providerObservabilityReportPath: string;
  tenantExternalKey: string;
}

const rootDir = process.cwd();
const defaultEvalFailoverReportPath = path.join(
  rootDir,
  "work",
  "enterprise-ai-eval-failover-report.json"
);
const defaultProviderObservabilityReportPath = path.join(
  rootDir,
  "work",
  "enterprise-ai-provider-observability-report.json"
);
const defaultOutputPath = path.join(
  rootDir,
  "work",
  "ai-operations-evidence-archive-report.json"
);

export function parseAiOperationsEvidenceArchiveArgs(
  argv = process.argv.slice(2),
  env: EnterpriseEvidenceTenantEnvironment = process.env
): ArchiveOptions {
  let explicitTenantExternalKey: string | undefined;
  const options: ArchiveOptions = {
    dryRun: false,
    evalFailoverReportPath: defaultEvalFailoverReportPath,
    outputPath: defaultOutputPath,
    providerObservabilityReportPath: defaultProviderObservabilityReportPath,
    tenantExternalKey: ""
  };

  for (const arg of argv) {
    if (arg === "--dry-run") {
      options.dryRun = true;
    } else if (arg.startsWith("--ai-eval-failover-report=")) {
      options.evalFailoverReportPath = path.resolve(
        rootDir,
        arg.slice("--ai-eval-failover-report=".length)
      );
    } else if (arg.startsWith("--output=")) {
      options.outputPath = path.resolve(rootDir, arg.slice("--output=".length));
    } else if (arg.startsWith("--provider-observability-report=")) {
      options.providerObservabilityReportPath = path.resolve(
        rootDir,
        arg.slice("--provider-observability-report=".length)
      );
    } else if (arg.startsWith("--tenant-id=")) {
      explicitTenantExternalKey = arg.slice("--tenant-id=".length);
    }
  }

  options.tenantExternalKey = resolveEnterpriseEvidenceTenantExternalKey({
    allowDefaultTenant: options.dryRun,
    env,
    explicitTenantExternalKey,
    missingMessage:
      "Provide --tenant-id or ENTERPRISE_EVIDENCE_TENANT_ID before archiving AI operations evidence to PostgreSQL."
  });

  return options;
}

async function readJsonFile<T>(filePath: string): Promise<{
  contents: string;
  parsed: T;
}> {
  const contents = await fs.readFile(filePath, "utf8");

  return {
    contents,
    parsed: JSON.parse(contents) as T
  };
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function stableHash(value: unknown): string {
  return sha256(JSON.stringify(value ?? null));
}

function shortSha(value: string): string {
  return value.slice(0, 16);
}

function relativeSourcePath(filePath: string): string {
  const relativePath = path.relative(rootDir, filePath);

  if (!relativePath || relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
    return path.basename(filePath);
  }

  return relativePath;
}

function reportGeneratedAt(report: ContractReport): string {
  const generatedAt = report.generatedAt;
  const parsed = generatedAt ? new Date(generatedAt) : undefined;

  return parsed && Number.isFinite(parsed.getTime())
    ? parsed.toISOString()
    : new Date().toISOString();
}

function resultText(result: ContractReportResult): string {
  return [
    result.name,
    result.title,
    ...(Array.isArray((result.details as { requiredTokens?: unknown })?.requiredTokens)
      ? ((result.details as { requiredTokens: unknown[] }).requiredTokens as unknown[])
          .filter((token): token is string => typeof token === "string")
      : [])
  ].filter(Boolean).join(" ");
}

function matchingResults(
  report: ContractReport,
  keywords: string[]
): ContractReportResult[] {
  const results = report.results ?? [];
  const loweredKeywords = keywords.map((keyword) => keyword.toLowerCase());
  const matches = results.filter((result) => {
    const text = resultText(result).toLowerCase();

    return loweredKeywords.some((keyword) => text.includes(keyword));
  });

  return matches.length ? matches : results;
}

function failedResultNames(results: ContractReportResult[]): string[] {
  return results
    .filter((result) => result.status !== "passed")
    .map((result) => result.name || result.title || "unnamed-check")
    .slice(0, 10);
}

function reportStatus(report: ContractReport, results: ContractReportResult[]): EvidenceStatus {
  if (report.ok === false || failedResultNames(results).length > 0) {
    return "failed";
  }

  return "passed";
}

function compactRecommendations(
  status: EvidenceStatus,
  category: AiOperationalEvidencePayload["category"]
): string[] {
  if (status === "passed") {
    return [
      "Attach this PostgreSQL operational record to procurement and incident review packets.",
      "Regenerate and archive this evidence before each production AI release."
    ];
  }

  const actionByCategory: Record<AiOperationalEvidencePayload["category"], string> = {
    ai_evaluation_regression:
      "Block production AI release until failed evaluation regression checks are remediated.",
    ai_provider_failover:
      "Block production AI release until provider failover policy and ledger evidence pass.",
    ai_provider_observability:
      "Block production AI release until provider SLA, cost anomaly, and rollback evidence pass."
  };

  return [
    actionByCategory[category],
    "Open or update an enterprise incident record and link the failed readiness report."
  ];
}

export function buildAiOperationalEvidencePayload(input: {
  category: AiOperationalEvidencePayload["category"];
  incidentUse: string;
  keywords: string[];
  releaseGate: string;
  report: ContractReport;
  reportContents: string;
  reportPath: string;
  tenantExternalKey: string;
  title: string;
}): AiOperationalEvidencePayload {
  const reportSha = sha256(input.reportContents);
  const generatedAt = reportGeneratedAt(input.report);
  const selectedResults = matchingResults(input.report, input.keywords);
  const failed = failedResultNames(selectedResults);
  const status = reportStatus(input.report, selectedResults);
  const id = `${input.category}_${shortSha(
    stableHash({
      category: input.category,
      generatedAt,
      reportSha,
      tenant: input.tenantExternalKey
    })
  )}`;
  const relativePath = relativeSourcePath(input.reportPath);

  return {
    category: input.category,
    checks: {
      failed,
      passed: selectedResults.filter((result) => result.status === "passed").length,
      total: selectedResults.length
    },
    completedAt: generatedAt,
    evidence: [
      `${input.title} archived from ${relativePath}.`,
      `Source report checksum: sha256:${shortSha(reportSha)}.`,
      `${selectedResults.length} readiness check(s) summarized without raw stdout or local absolute paths.`,
      `Release gate: ${input.releaseGate}.`
    ],
    generatedAt,
    id,
    incidentUse: input.incidentUse,
    recommendations: compactRecommendations(status, input.category),
    releaseGate: input.releaseGate,
    severity: status === "passed" ? "info" : "critical",
    sourceAction: "ai_operations_evidence_archive",
    sourceEntityId: input.releaseGate,
    sourceEntityType: "enterprise_readiness_report",
    sourceReport: {
      path: relativePath,
      sha256: `sha256:${reportSha}`
    },
    status,
    tenantId: input.tenantExternalKey,
    title: input.title
  };
}

export async function buildAiOperationsEvidenceArchive(
  options: ArchiveOptions
): Promise<AiOperationsEvidenceArchive & {
  evalFailoverReportPath: string;
  providerObservabilityReportPath: string;
}> {
  const [evalFailoverReport, providerObservabilityReport] = await Promise.all([
    readJsonFile<ContractReport>(options.evalFailoverReportPath),
    readJsonFile<ContractReport>(options.providerObservabilityReportPath)
  ]);

  return {
    evalFailoverReportPath: options.evalFailoverReportPath,
    evaluationRegression: buildAiOperationalEvidencePayload({
      category: "ai_evaluation_regression",
      incidentUse:
        "Procurement reviewers and AI safety responders can confirm evaluation regression status before model rollout.",
      keywords: ["evaluation", "regression", "ai-eval"],
      releaseGate: "verify:enterprise-ai-eval-failover",
      report: evalFailoverReport.parsed,
      reportContents: evalFailoverReport.contents,
      reportPath: options.evalFailoverReportPath,
      tenantExternalKey: options.tenantExternalKey,
      title: "AI evaluation regression evidence"
    }),
    providerFailover: buildAiOperationalEvidencePayload({
      category: "ai_provider_failover",
      incidentUse:
        "Incident responders can verify bounded provider failover attempts and ledger reassignment before reopening traffic.",
      keywords: ["failover", "provider-failover", "ledger reassignment", "incident runbook"],
      releaseGate: "verify:enterprise-ai-eval-failover",
      report: evalFailoverReport.parsed,
      reportContents: evalFailoverReport.contents,
      reportPath: options.evalFailoverReportPath,
      tenantExternalKey: options.tenantExternalKey,
      title: "AI provider failover evidence"
    }),
    providerObservability: buildAiOperationalEvidencePayload({
      category: "ai_provider_observability",
      incidentUse:
        "Procurement and SecOps can review provider SLA, cost anomaly, and model rollback evidence from the same operational record surface.",
      keywords: ["observability", "sla", "cost", "rollback"],
      releaseGate: "verify:enterprise-ai-provider-observability",
      report: providerObservabilityReport.parsed,
      reportContents: providerObservabilityReport.contents,
      reportPath: options.providerObservabilityReportPath,
      tenantExternalKey: options.tenantExternalKey,
      title: "AI provider observability evidence"
    }),
    providerObservabilityReportPath: options.providerObservabilityReportPath
  };
}

async function main() {
  const options = parseAiOperationsEvidenceArchiveArgs();
  const archive = await buildAiOperationsEvidenceArchive(options);
  const writes = options.dryRun
    ? []
    : await upsertEnterpriseOperationalRecordsToPostgres({
        records: [
          {
            externalKey: archive.evaluationRegression.id,
            payload: archive.evaluationRegression as unknown as Record<string, unknown>,
            recordType: "ai_evaluation_regression_evidence"
          },
          {
            externalKey: archive.providerFailover.id,
            payload: archive.providerFailover as unknown as Record<string, unknown>,
            recordType: "ai_provider_failover_evidence"
          },
          {
            externalKey: archive.providerObservability.id,
            payload: archive.providerObservability as unknown as Record<string, unknown>,
            recordType: "ai_provider_observability_evidence"
          }
        ],
        tenantExternalKey: options.tenantExternalKey
      });

  await closePostgresPool();
  await fs.mkdir(path.dirname(options.outputPath), { recursive: true });
  await fs.writeFile(
    options.outputPath,
    `${JSON.stringify(
      {
        dryRun: options.dryRun,
        evalFailoverReportPath: relativeSourcePath(archive.evalFailoverReportPath),
        evidence: {
          evaluationRegression: archive.evaluationRegression,
          providerFailover: archive.providerFailover,
          providerObservability: archive.providerObservability
        },
        ok: true,
        releaseProvenance: buildReleaseProvenance({
          rootDir,
          tool: "scripts/db/archiveAiOperationsEvidence.ts"
        }),
        providerObservabilityReportPath: relativeSourcePath(
          archive.providerObservabilityReportPath
        ),
        tenantExternalKey: options.tenantExternalKey,
        writes
      },
      null,
      2
    )}\n`,
    "utf8"
  );

  console.log(
    JSON.stringify(
      {
        dryRun: options.dryRun,
        evidenceIds: [
          archive.evaluationRegression.id,
          archive.providerFailover.id,
          archive.providerObservability.id
        ],
        ok: true,
        outputPath: options.outputPath,
        writes
      },
      null,
      2
    )
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch(async (error) => {
    await closePostgresPool().catch(() => undefined);
    console.error(error instanceof Error ? error.stack ?? error.message : error);
    process.exitCode = 1;
  });
}
