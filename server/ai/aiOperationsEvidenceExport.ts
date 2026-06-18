import type {
  EnterpriseAiOperationsEvidenceCategory,
  EnterpriseAiOperationsEvidenceExportBundle,
  EnterpriseAiOperationsEvidenceExportProfile,
  EnterpriseAiOperationsEvidenceFilter,
  EnterpriseAiOperationsEvidenceRecord
} from "../../src/features/enterprise/enterpriseAiJobs";

const evidenceCategories: EnterpriseAiOperationsEvidenceCategory[] = [
  "ai_evaluation_regression",
  "ai_provider_failover",
  "ai_provider_observability"
];

function emptyCategorySummary(): Record<EnterpriseAiOperationsEvidenceCategory, number> {
  return {
    ai_evaluation_regression: 0,
    ai_provider_failover: 0,
    ai_provider_observability: 0
  };
}

function checklistForProfile(input: {
  evidence: EnterpriseAiOperationsEvidenceRecord[];
  profile: EnterpriseAiOperationsEvidenceExportProfile;
}): string[] {
  const failedRecords = input.evidence.filter((record) => record.status === "failed");
  const common = [
    "Attach source report checksums and release gate names to the evidence packet.",
    "Regenerate the archive after every AI readiness gate run before production promotion."
  ];

  if (input.profile === "incident_review") {
    return [
      "Review failed or critical AI operations evidence before reopening provider traffic.",
      "Link incident tickets to failed check names and the affected release gate.",
      ...common,
      failedRecords.length
        ? `Escalate ${failedRecords.length} failed AI evidence record(s) for incident commander review.`
        : "No failed AI evidence records are included in this incident-review export."
    ];
  }

  return [
    "Include only tenant-scoped records approved for procurement and trust review.",
    "Confirm every included AI evidence record is passed before marking procurement ready.",
    ...common,
    failedRecords.length
      ? `Procurement packet is not ready: ${failedRecords.length} failed evidence record(s) included.`
      : "Procurement packet can cite the included passed evidence records."
  ];
}

export function buildEnterpriseAiOperationsEvidenceExport(input: {
  evidence: EnterpriseAiOperationsEvidenceRecord[];
  filters: EnterpriseAiOperationsEvidenceFilter;
  generatedAt?: string;
  profile: EnterpriseAiOperationsEvidenceExportProfile;
}): EnterpriseAiOperationsEvidenceExportBundle {
  const byCategory = emptyCategorySummary();

  for (const record of input.evidence) {
    if (evidenceCategories.includes(record.category)) {
      byCategory[record.category] += 1;
    }
  }

  return {
    checklist: checklistForProfile({
      evidence: input.evidence,
      profile: input.profile
    }),
    filters: input.filters,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    includedRecordIds: input.evidence.map((record) => record.id),
    profile: input.profile,
    summary: {
      byCategory,
      critical: input.evidence.filter((record) => record.severity === "critical").length,
      failed: input.evidence.filter((record) => record.status === "failed").length,
      passed: input.evidence.filter((record) => record.status === "passed").length,
      total: input.evidence.length
    }
  };
}
