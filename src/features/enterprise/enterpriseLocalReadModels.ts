import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AiSafetyEvaluationSummary,
  EnterpriseAccessibilityArtifact,
  EnterpriseAccessibilitySummary,
  EnterpriseContinuityBackupRun,
  EnterpriseContinuitySummary,
  EnterpriseLegalDocument,
  EnterpriseLegalPrivacySummary,
  EnterpriseRestoreDrill,
  EnterpriseServiceHealthCheck,
  EnterpriseServiceHealthSummary,
  EnterpriseSnapshot,
  EnterpriseSupportCase,
  EnterpriseSupportSlaSummary,
  LmsSyncQueueSummary,
  LmsSyncRun
} from "./types";

export function normalizeLocalEnterpriseServiceHealthChecks(
  checks: EnterpriseServiceHealthCheck[] | undefined
): EnterpriseServiceHealthCheck[] {
  return (checks ?? enterpriseSnapshot.serviceHealthChecks ?? []).map((check) => ({
    ...check,
    tenantId: check.tenantId ?? enterpriseSnapshot.tenant.id,
    status: check.status ?? "operational",
    uptimePercent:
      typeof check.uptimePercent === "number" && Number.isFinite(check.uptimePercent)
        ? Math.max(0, Math.min(100, check.uptimePercent))
        : 99.9,
    latencyMs:
      typeof check.latencyMs === "number" && Number.isFinite(check.latencyMs)
        ? Math.max(0, Math.round(check.latencyMs))
        : 0,
    checkedAt: check.checkedAt || new Date().toISOString(),
    ownerRole: check.ownerRole ?? "owner",
    evidence: check.evidence ?? [],
    action:
      check.action ??
      (check.status === "down"
        ? "Open an incident and route ownership to operations."
        : check.status === "degraded"
          ? "Monitor service health and attach remediation evidence if degradation persists."
          : undefined)
  }));
}

export function localServiceHealthPriority(status: EnterpriseServiceHealthCheck["status"]): number {
  if (status === "down") {
    return 4;
  }

  if (status === "degraded") {
    return 3;
  }

  if (status === "maintenance") {
    return 2;
  }

  return 1;
}

export function roundLocalServiceMetric(value: number): number {
  return Math.round(value * 100) / 100;
}

export function buildLocalEnterpriseServiceHealthSummary(
  snapshot: EnterpriseSnapshot
): EnterpriseServiceHealthSummary {
  const checks = normalizeLocalEnterpriseServiceHealthChecks(snapshot.serviceHealthChecks).sort(
    (first, second) => {
      const priority = localServiceHealthPriority(second.status) - localServiceHealthPriority(first.status);
      if (priority !== 0) {
        return priority;
      }

      return first.name.localeCompare(second.name);
    }
  );
  const operational = checks.filter((check) => check.status === "operational").length;
  const degraded = checks.filter((check) => check.status === "degraded").length;
  const down = checks.filter((check) => check.status === "down").length;
  const maintenance = checks.filter((check) => check.status === "maintenance").length;
  const latencyValues = checks.map((check) => check.latencyMs).sort((a, b) => a - b);
  const p95Index = latencyValues.length ? Math.max(0, Math.ceil(latencyValues.length * 0.95) - 1) : 0;
  const status: EnterpriseServiceHealthSummary["status"] =
    down > 0 ? "down" : degraded > 0 ? "degraded" : maintenance > 0 ? "maintenance" : "operational";

  return {
    tenantId: snapshot.tenant.id,
    generatedAt: new Date().toISOString(),
    status,
    servicesTotal: checks.length,
    operational,
    degraded,
    down,
    maintenance,
    averageUptimePercent: checks.length
      ? roundLocalServiceMetric(
          checks.reduce((sum, check) => sum + check.uptimePercent, 0) / checks.length
        )
      : 100,
    p95LatencyMs: latencyValues[p95Index] ?? 0,
    checks,
    recommendedActions: checks
      .filter((check) => check.status !== "operational")
      .map((check) => check.action ?? `Review ${check.name} health evidence.`)
      .slice(0, 6)
  };
}

export function normalizeLocalEnterpriseContinuityBackups(
  backups: EnterpriseContinuityBackupRun[] | undefined
): EnterpriseContinuityBackupRun[] {
  return (backups ?? enterpriseSnapshot.continuityBackups ?? []).map((backup) => ({
    ...backup,
    tenantId: backup.tenantId ?? enterpriseSnapshot.tenant.id,
    status: backup.status ?? "completed",
    storageRegion: backup.storageRegion || "us-east-1",
    encrypted: backup.encrypted ?? true,
    retentionUntil:
      backup.retentionUntil ||
      new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString(),
    rpoMinutes:
      typeof backup.rpoMinutes === "number" && Number.isFinite(backup.rpoMinutes)
        ? Math.max(0, Math.round(backup.rpoMinutes))
        : 60,
    recordCount:
      typeof backup.recordCount === "number" && Number.isFinite(backup.recordCount)
        ? Math.max(0, Math.round(backup.recordCount))
        : 0,
    evidence: backup.evidence ?? [],
    startedAt: backup.startedAt || new Date().toISOString()
  }));
}

export function normalizeLocalEnterpriseRestoreDrills(
  restoreDrills: EnterpriseRestoreDrill[] | undefined
): EnterpriseRestoreDrill[] {
  return (restoreDrills ?? enterpriseSnapshot.restoreDrills ?? []).map((drill) => ({
    ...drill,
    tenantId: drill.tenantId ?? enterpriseSnapshot.tenant.id,
    status: drill.status ?? "scheduled",
    recoveredRecords:
      typeof drill.recoveredRecords === "number" && Number.isFinite(drill.recoveredRecords)
        ? Math.max(0, Math.round(drill.recoveredRecords))
        : 0,
    evidence: drill.evidence ?? [],
    validationSummary: drill.validationSummary || "Restore drill validation is pending.",
    action:
      drill.action ??
      (drill.status === "failed"
        ? "Open an incident and rerun restore validation after remediation."
        : drill.status === "scheduled" || drill.status === "needs_review"
          ? "Complete restore drill validation and attach evidence."
          : undefined)
  }));
}

export function buildLocalEnterpriseContinuitySummary(snapshot: EnterpriseSnapshot): EnterpriseContinuitySummary {
  const backups = normalizeLocalEnterpriseContinuityBackups(snapshot.continuityBackups).sort(
    (first, second) => {
      const secondTime = new Date(second.completedAt ?? second.startedAt).getTime();
      const firstTime = new Date(first.completedAt ?? first.startedAt).getTime();
      return secondTime - firstTime;
    }
  );
  const restoreDrills = normalizeLocalEnterpriseRestoreDrills(snapshot.restoreDrills).sort(
    (first, second) => {
      const secondTime = new Date(second.testedAt ?? second.scheduledAt ?? "").getTime();
      const firstTime = new Date(first.testedAt ?? first.scheduledAt ?? "").getTime();
      return (Number.isFinite(secondTime) ? secondTime : 0) - (Number.isFinite(firstTime) ? firstTime : 0);
    }
  );
  const completedBackups = backups.filter((backup) => backup.status === "completed");
  const failedBackups = backups.filter((backup) => backup.status === "failed");
  const encryptedBackups = backups.filter((backup) => backup.encrypted);
  const retainedBackups = backups.filter((backup) => {
    const retentionTime = new Date(backup.retentionUntil).getTime();
    return Number.isFinite(retentionTime) && retentionTime > Date.now();
  });
  const latestBackup = completedBackups[0];
  const latestRestoreDrill = restoreDrills[0];
  const latestPassedRestoreDrill = restoreDrills.find((drill) => drill.status === "passed");
  const latestRestoreDrillTime = new Date(
    latestRestoreDrill?.testedAt ?? latestRestoreDrill?.scheduledAt ?? ""
  ).getTime();
  const restoreDrillStale =
    !Number.isFinite(latestRestoreDrillTime) ||
    Date.now() - latestRestoreDrillTime > 90 * 24 * 60 * 60 * 1000;
  const status: EnterpriseContinuitySummary["status"] =
    !latestBackup || failedBackups.length > 0 || latestRestoreDrill?.status === "failed"
      ? "blocked"
      : restoreDrillStale || !latestPassedRestoreDrill
        ? "needs_attention"
        : "ready";

  return {
    tenantId: snapshot.tenant.id,
    generatedAt: new Date().toISOString(),
    status,
    backupRuns: backups.length,
    completedBackups: completedBackups.length,
    failedBackups: failedBackups.length,
    encryptedBackups: encryptedBackups.length,
    retainedBackups: retainedBackups.length,
    latestBackupAt: latestBackup?.completedAt ?? latestBackup?.startedAt,
    latestRestoreDrillAt: latestRestoreDrill?.testedAt ?? latestRestoreDrill?.scheduledAt,
    latestRestoreDrillStatus: latestRestoreDrill?.status,
    rpoMinutes: latestBackup?.rpoMinutes,
    rtoMinutes: latestPassedRestoreDrill?.rtoMinutes,
    backups,
    restoreDrills,
    recommendedActions: [
      ...(!latestBackup ? ["Schedule and complete a tenant-state backup run."] : []),
      ...(failedBackups.length ? ["Resolve failed backup runs and document remediation."] : []),
      ...(restoreDrillStale || !latestPassedRestoreDrill
        ? ["Run a restore drill and attach validation evidence before launch expansion."]
        : []),
      ...(encryptedBackups.length < backups.length
        ? ["Encrypt every retained backup before enterprise launch."]
        : [])
    ].slice(0, 6)
  };
}

export function normalizeLocalEnterpriseLegalDocuments(
  documents: EnterpriseLegalDocument[] | undefined
): EnterpriseLegalDocument[] {
  return (documents ?? enterpriseSnapshot.legalDocuments ?? []).map((document) => {
    const expiresAt = document.expiresAt;
    const expired =
      expiresAt && Number.isFinite(new Date(expiresAt).getTime()) && new Date(expiresAt).getTime() < Date.now();

    return {
      ...document,
      tenantId: document.tenantId ?? enterpriseSnapshot.tenant.id,
      status: expired ? "expired" : document.status ?? "pending",
      version: document.version || "2026.1",
      ownerRole: document.ownerRole ?? "owner",
      evidence: document.evidence ?? [],
      action:
        document.action ??
        (expired
          ? "Renew or re-accept this legal document before expansion."
          : document.status === "pending" || document.status === "needs_review"
            ? "Review, accept, and attach legal evidence."
            : undefined)
    };
  });
}

export function buildLocalEnterpriseLegalPrivacySummary(
  snapshot: EnterpriseSnapshot
): EnterpriseLegalPrivacySummary {
  const documents = normalizeLocalEnterpriseLegalDocuments(snapshot.legalDocuments).sort(
    (first, second) => {
      const statusPriority: Record<EnterpriseLegalDocument["status"], number> = {
        expired: 4,
        pending: 3,
        needs_review: 2,
        accepted: 1
      };
      const priority = statusPriority[second.status] - statusPriority[first.status];
      if (priority !== 0) {
        return priority;
      }

      return first.title.localeCompare(second.title);
    }
  );
  const accepted = documents.filter((document) => document.status === "accepted").length;
  const pending = documents.filter((document) => document.status === "pending").length;
  const needsReview = documents.filter((document) => document.status === "needs_review").length;
  const expired = documents.filter((document) => document.status === "expired").length;
  const latestAcceptedAt = documents
    .map((document) => document.acceptedAt)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1);
  const requiredCategories = new Set<EnterpriseLegalDocument["category"]>([
    "dpa",
    "privacy_notice",
    "subprocessor_list",
    "data_processing_terms",
    "security_addendum"
  ]);
  const acceptedCategories = new Set(
    documents
      .filter((document) => document.status === "accepted")
      .map((document) => document.category)
  );
  const missingRequired = Array.from(requiredCategories).filter(
    (category) => !acceptedCategories.has(category)
  );
  const status: EnterpriseLegalPrivacySummary["status"] =
    expired > 0 || missingRequired.includes("dpa") || missingRequired.includes("privacy_notice")
      ? "blocked"
      : pending > 0 || needsReview > 0 || missingRequired.length > 0
        ? "needs_attention"
        : "ready";

  return {
    tenantId: snapshot.tenant.id,
    generatedAt: new Date().toISOString(),
    status,
    documentsTotal: documents.length,
    accepted,
    pending,
    needsReview,
    expired,
    latestAcceptedAt,
    documents,
    recommendedActions: [
      ...(expired ? ["Renew expired legal/privacy documents."] : []),
      ...(missingRequired.length
        ? [`Accept required legal document(s): ${missingRequired.join(", ")}.`]
        : []),
      ...(pending || needsReview ? ["Complete pending legal/privacy reviews."] : [])
    ].slice(0, 6)
  };
}

export function localSupportCaseSlaStatus(caseItem: EnterpriseSupportCase): EnterpriseSupportCase["slaStatus"] {
  if (caseItem.status === "resolved" || caseItem.status === "closed") {
    return "resolved";
  }

  if (caseItem.slaStatus) {
    return caseItem.slaStatus;
  }

  const now = Date.now();
  const firstResponseDue = new Date(caseItem.firstResponseDueAt).getTime();
  const resolutionDue = new Date(caseItem.resolutionDueAt).getTime();
  const dueAt = caseItem.firstRespondedAt ? resolutionDue : Math.min(firstResponseDue, resolutionDue);

  if (Number.isFinite(dueAt) && dueAt < now) {
    return "breached";
  }

  if (Number.isFinite(dueAt) && dueAt - now <= 24 * 60 * 60 * 1000) {
    return "due_soon";
  }

  return "on_track";
}

export function localSupportCasePriorityScore(priority: EnterpriseSupportCase["priority"]): number {
  if (priority === "p1") {
    return 4;
  }

  if (priority === "p2") {
    return 3;
  }

  if (priority === "p3") {
    return 2;
  }

  return 1;
}

export function normalizeLocalEnterpriseSupportCases(
  cases: EnterpriseSupportCase[] | undefined
): EnterpriseSupportCase[] {
  return (cases ?? enterpriseSnapshot.supportCases ?? []).map((caseItem) => {
    const normalized: EnterpriseSupportCase = {
      ...caseItem,
      tenantId: caseItem.tenantId ?? enterpriseSnapshot.tenant.id,
      category: caseItem.category ?? "technical",
      priority: caseItem.priority ?? "p3",
      status: caseItem.status ?? "open",
      channel: caseItem.channel ?? "admin_portal",
      requesterRole: caseItem.requesterRole ?? "teacher",
      ownerRole: caseItem.ownerRole ?? "school_admin",
      firstResponseDueAt: caseItem.firstResponseDueAt || caseItem.createdAt,
      resolutionDueAt: caseItem.resolutionDueAt || caseItem.createdAt,
      evidence: caseItem.evidence ?? [],
      escalationLevel:
        typeof caseItem.escalationLevel === "number" && Number.isFinite(caseItem.escalationLevel)
          ? Math.max(0, Math.round(caseItem.escalationLevel))
          : 0
    };

    const slaStatus = localSupportCaseSlaStatus(normalized);

    return {
      ...normalized,
      slaStatus,
      action:
        normalized.action ??
        (slaStatus === "breached"
          ? "Escalate the support case and attach remediation evidence."
          : slaStatus === "due_soon"
            ? "Confirm owner response before the support SLA expires."
            : undefined)
    };
  });
}

export function buildLocalEnterpriseSupportSlaSummary(snapshot: EnterpriseSnapshot): EnterpriseSupportSlaSummary {
  const cases = normalizeLocalEnterpriseSupportCases(snapshot.supportCases).sort((first, second) => {
    const priority = localSupportCasePriorityScore(second.priority) - localSupportCasePriorityScore(first.priority);
    if (priority !== 0) {
      return priority;
    }

    return new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime();
  });
  const activeCases = cases.filter((caseItem) => caseItem.status !== "resolved" && caseItem.status !== "closed");
  const resolved = cases.filter((caseItem) => caseItem.status === "resolved" || caseItem.status === "closed").length;
  const p1 = activeCases.filter((caseItem) => caseItem.priority === "p1").length;
  const p2 = activeCases.filter((caseItem) => caseItem.priority === "p2").length;
  const dueSoon = activeCases.filter((caseItem) => caseItem.slaStatus === "due_soon").length;
  const breached = activeCases.filter((caseItem) => caseItem.slaStatus === "breached").length;
  const latestCaseAt = cases.map((caseItem) => caseItem.createdAt).sort().at(-1);
  const firstResponseMinutes = cases
    .filter((caseItem) => caseItem.firstRespondedAt)
    .map((caseItem) => {
      const respondedAt = new Date(caseItem.firstRespondedAt ?? "").getTime();
      const createdAt = new Date(caseItem.createdAt).getTime();
      return Number.isFinite(respondedAt) && Number.isFinite(createdAt)
        ? Math.max(0, Math.round((respondedAt - createdAt) / 60_000))
        : undefined;
    })
    .filter((value): value is number => typeof value === "number");
  const averageFirstResponseMinutes = firstResponseMinutes.length
    ? Math.round(firstResponseMinutes.reduce((sum, value) => sum + value, 0) / firstResponseMinutes.length)
    : undefined;
  const status: EnterpriseSupportSlaSummary["status"] =
    breached > 0 || p1 > 0
      ? "blocked"
      : dueSoon > 0 || p2 > 0 || cases.length === 0
        ? "needs_attention"
        : "ready";

  return {
    tenantId: snapshot.tenant.id,
    generatedAt: new Date().toISOString(),
    status,
    casesTotal: cases.length,
    active: activeCases.length,
    resolved,
    p1,
    p2,
    dueSoon,
    breached,
    averageFirstResponseMinutes,
    latestCaseAt,
    cases,
    recommendedActions: [
      ...(breached ? ["Escalate breached support cases and attach remediation evidence."] : []),
      ...(p1 ? ["Resolve active P1 support cases before district expansion."] : []),
      ...(dueSoon ? ["Confirm owners for support cases due within 24 hours."] : []),
      ...(p2 ? ["Review active P2 support cases during launch standup."] : []),
      ...(!cases.length ? ["Create support coverage evidence before procurement review."] : [])
    ].slice(0, 6)
  };
}

export function localAccessibilityArtifactPriority(status: EnterpriseAccessibilityArtifact["status"]): number {
  if (status === "blocked") {
    return 3;
  }

  if (status === "needs_review") {
    return 2;
  }

  return 1;
}

export function normalizeLocalEnterpriseAccessibilityArtifacts(
  artifacts: EnterpriseAccessibilityArtifact[] | undefined
): EnterpriseAccessibilityArtifact[] {
  return (artifacts ?? enterpriseSnapshot.accessibilityArtifacts ?? []).map((artifact) => ({
    ...artifact,
    tenantId: artifact.tenantId ?? enterpriseSnapshot.tenant.id,
    status: artifact.status ?? "needs_review",
    ownerRole: artifact.ownerRole ?? "school_admin",
    standard: artifact.standard || "WCAG 2.2 AA",
    evidence: artifact.evidence ?? [],
    action:
      artifact.action ??
      (artifact.status === "blocked"
        ? "Resolve accessibility blocker before district procurement review."
        : artifact.status === "needs_review"
          ? "Complete accessibility review and attach evidence."
          : undefined)
  }));
}

export function buildLocalEnterpriseAccessibilitySummary(snapshot: EnterpriseSnapshot): EnterpriseAccessibilitySummary {
  const artifacts = normalizeLocalEnterpriseAccessibilityArtifacts(snapshot.accessibilityArtifacts).sort(
    (first, second) => {
      const priority =
        localAccessibilityArtifactPriority(second.status) - localAccessibilityArtifactPriority(first.status);
      if (priority !== 0) {
        return priority;
      }

      return first.title.localeCompare(second.title);
    }
  );
  const ready = artifacts.filter((artifact) => artifact.status === "ready").length;
  const needsReview = artifacts.filter((artifact) => artifact.status === "needs_review").length;
  const blocked = artifacts.filter((artifact) => artifact.status === "blocked").length;
  const latestReviewAt = artifacts
    .map((artifact) => artifact.reviewedAt)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1);
  const requiredCategories = new Set<EnterpriseAccessibilityArtifact["category"]>([
    "wcag_ui",
    "keyboard_navigation",
    "screen_reader",
    "pdf_accessibility",
    "print_accessibility"
  ]);
  const readyCategories = new Set(
    artifacts.filter((artifact) => artifact.status === "ready").map((artifact) => artifact.category)
  );
  const missingRequired = Array.from(requiredCategories).filter((category) => !readyCategories.has(category));
  const status: EnterpriseAccessibilitySummary["status"] =
    blocked > 0 || missingRequired.includes("wcag_ui") || missingRequired.includes("pdf_accessibility")
      ? "blocked"
      : needsReview > 0 || missingRequired.length > 0 || artifacts.length === 0
        ? "needs_attention"
        : "ready";

  return {
    tenantId: snapshot.tenant.id,
    generatedAt: new Date().toISOString(),
    status,
    artifactsTotal: artifacts.length,
    ready,
    needsReview,
    blocked,
    latestReviewAt,
    artifacts,
    recommendedActions: [
      ...(blocked ? ["Resolve blocked accessibility artifacts before procurement review."] : []),
      ...(missingRequired.length
        ? [`Complete required accessibility evidence: ${missingRequired.join(", ")}.`]
        : []),
      ...(needsReview ? ["Complete pending accessibility reviews and attach evidence."] : []),
      ...(!artifacts.length ? ["Create accessibility evidence before district procurement review."] : [])
    ].slice(0, 6)
  };
}

export function normalizeLocalLmsSyncRuns(
  runs: LmsSyncRun[] | undefined,
  snapshot: EnterpriseSnapshot
): LmsSyncRun[] {
  return (runs ?? enterpriseSnapshot.lmsSyncRuns).map((run) => {
    const assignment = snapshot.assignments.find((item) => item.id === run.assignmentId);
    const classroom = snapshot.classrooms.find((item) => item.id === (run.classroomId ?? assignment?.classroomId));
    const integration = snapshot.integrations.find((item) => item.id === run.integrationId);

    return {
      ...run,
      tenantId: run.tenantId ?? snapshot.tenant.id,
      assignmentTitle: run.assignmentTitle || assignment?.title || "Assignment",
      classroomId: run.classroomId ?? assignment?.classroomId,
      classroomName: run.classroomName ?? classroom?.name,
      integrationName: run.integrationName ?? integration?.name ?? "Google Classroom",
      status: run.status ?? "queued",
      attempt: run.attempt ?? 1,
      maxAttempts: run.maxAttempts ?? 3,
      queuedAt: run.queuedAt || new Date().toISOString()
    };
  }).sort((a, b) => {
    const aTime = new Date(a.completedAt ?? a.startedAt ?? a.queuedAt).getTime();
    const bTime = new Date(b.completedAt ?? b.startedAt ?? b.queuedAt).getTime();
    return bTime - aTime;
  });
}

export function buildLocalLmsSyncQueueSummary(snapshot: EnterpriseSnapshot): LmsSyncQueueSummary {
  const runs = normalizeLocalLmsSyncRuns(snapshot.lmsSyncRuns, snapshot);

  return {
    tenantId: snapshot.tenant.id,
    generatedAt: new Date().toISOString(),
    queued: runs.filter((run) => run.status === "queued").length,
    failed: runs.filter((run) => run.status === "failed").length,
    synced: runs.filter((run) => run.status === "synced").length,
    retrying: runs.filter((run) => run.status === "retrying").length,
    retryable: runs.filter((run) => run.status === "failed" && run.attempt < run.maxAttempts).length,
    runs
  };
}

export function buildLocalAiSafetyEvaluationSummary(
  snapshot: EnterpriseSnapshot
): AiSafetyEvaluationSummary {
  const evaluations = [...snapshot.aiSafetyEvaluations].sort((a, b) => {
    const aTime = new Date(a.checkedAt).getTime();
    const bTime = new Date(b.checkedAt).getTime();
    return bTime - aTime;
  });

  return {
    tenantId: snapshot.tenant.id,
    generatedAt: new Date().toISOString(),
    total: evaluations.length,
    cleared: evaluations.filter((evaluation) => evaluation.status === "cleared").length,
    needsReview: evaluations.filter((evaluation) => evaluation.status === "needs_review").length,
    blocked: evaluations.filter((evaluation) => evaluation.status === "blocked").length,
    highRisk: evaluations.filter((evaluation) => evaluation.riskLevel === "high").length,
    evaluations
  };
}
