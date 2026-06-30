import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import {
  Activity,
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Download,
  RefreshCw,
  ShieldAlert
} from "lucide-react-native";
import { EnterpriseStatusBanner } from "@/components/EnterpriseStatusBanner";
import { MetricCard } from "@/components/MetricCard";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Screen } from "@/components/Screen";
import { SelectChip } from "@/components/SelectChip";
import { StatusPill } from "@/components/StatusPill";
import { errorMessage as enterpriseActionErrorMessage } from "@/features/enterprise/enterpriseStoreActionUtils";
import { useEnterpriseStore } from "@/features/enterprise/enterpriseStore";
import { useEnterpriseHydration } from "@/features/enterprise/useEnterpriseHydration";
import {
  CustomerSuccessMilestoneStatus,
  EnterpriseProcurementReadinessStatus,
  EnterpriseReportFormat,
  LaunchWorkOrderStatus
} from "@/features/enterprise/types";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";
import { titleCase } from "@/utils/format";
import {
  type AuditFilter,
  type WorkOrderFilter,
  accessibilityTone,
  aiSafetyTone,
  auditFilters,
  auditMatchesFilter,
  continuityTone,
  exportFormats,
  formatShortDate,
  healthTone,
  launchApprovalTone,
  launchCheckTone,
  launchRequirementTone,
  legalPrivacyTone,
  milestoneTone,
  notificationTone,
  procurementTone,
  reviewTaskTone,
  riskSeverityTone,
  serviceHealthTone,
  signalTone,
  supportSlaTone,
  trustEvidenceTone,
  workOrderFilters,
  workOrderTone
} from "./adminCommandCenterViewModel";

interface FailedAdminAction {
  label: string;
  retry: () => void;
}

export function AdminCommandCenterScreen() {
  const { width } = useWindowDimensions();
  const isCompactLayout = width < 640;
  const {
    snapshot,
    auditLog,
    auditIntegrity,
    usageReport,
    loadAuditLog,
    loadAuditIntegrity,
    loadUsageReport,
    riskRegister,
    loadRiskRegister,
    serviceHealthSummary,
    loadServiceHealth,
    continuitySummary,
    loadContinuity,
    legalPrivacySummary,
    loadLegalPrivacy,
    supportSlaSummary,
    loadSupportSla,
    accessibilitySummary,
    loadAccessibility,
    procurementReadinessPacket,
    loadProcurementReadiness,
    lastRiskRemediationPlan,
    renewalEvidencePacket,
    loadRenewalEvidencePacket,
    launchEvidencePacket,
    loadLaunchEvidencePacket,
    trustEvidencePacket,
    loadTrustEvidencePacket,
    launchWorkOrderQueue,
    incidentQueue,
    loadIncidentQueue,
    loadLaunchWorkOrderQueue,
    reviewTaskQueue,
    loadReviewTaskQueue,
    lmsSyncQueue,
    loadLmsSyncQueue,
    aiSafetySummary,
    loadAiSafetySummary,
    createReportExport,
    createRiskRemediationPlan,
    hardenAdoptionReadiness,
    hardenAccessReviewReadiness,
    hardenAiSafetyReadiness,
    hardenDataGovernanceReadiness,
    hardenIdpDirectoryReadiness,
    hardenLaunchApproval,
    hardenLaunchReadiness,
    hardenLmsReadiness,
    hardenPolicyReadiness,
    hardenRenewalReadiness,
    hardenSsoReadiness,
    createIncident,
    updateIncident,
    createLaunchApprovalWorkOrders,
    signOffTenantLaunch,
    runRosterSyncJob,
    updateRosterImportIssue,
    updateAdminNotification,
    updateLaunchWorkOrder,
    updateLaunchOperationsPolicy,
    reviewLaunchWorkOrderSla,
    runLaunchSlaMonitor,
    reviewTenantHealth,
    updateCustomerSuccessMilestone,
    isSaving,
    error,
    clearError
  } = useEnterpriseStore();
  const [query, setQuery] = useState("");
  const [auditFilter, setAuditFilter] = useState<AuditFilter>("all");
  const [workOrderFilter, setWorkOrderFilter] = useState<WorkOrderFilter>("visible");
  const [exportFormat, setExportFormat] = useState<EnterpriseReportFormat>("json");
  const [localError, setLocalError] = useState<string>();
  const [failedAction, setFailedAction] = useState<FailedAdminAction>();
  const [longOperationNotice, setLongOperationNotice] = useState<string>();
  const [successMessage, setSuccessMessage] = useState<string>();
  const [renderNow] = useState(() => Date.now());
  const launchMonitorAbortRef = useRef<AbortController | null>(null);
  useEnterpriseHydration();

  useEffect(() => {
    void loadAuditLog();
    void loadAuditIntegrity();
    void loadUsageReport();
    void loadRiskRegister();
    void loadServiceHealth();
    void loadContinuity();
    void loadLegalPrivacy();
    void loadSupportSla();
    void loadAccessibility();
    void loadProcurementReadiness();
    void loadRenewalEvidencePacket();
    void loadLaunchEvidencePacket();
    void loadTrustEvidencePacket();
    void loadIncidentQueue();
    void loadLaunchWorkOrderQueue();
    void loadReviewTaskQueue();
    void loadLmsSyncQueue();
    void loadAiSafetySummary();
  }, [
    loadAiSafetySummary,
    loadAccessibility,
    loadAuditIntegrity,
    loadAuditLog,
    loadContinuity,
    loadIncidentQueue,
    loadLegalPrivacy,
    loadLaunchEvidencePacket,
    loadLaunchWorkOrderQueue,
    loadLmsSyncQueue,
    loadProcurementReadiness,
    loadRenewalEvidencePacket,
    loadRiskRegister,
    loadReviewTaskQueue,
    loadServiceHealth,
    loadSupportSla,
    loadTrustEvidencePacket,
    loadUsageReport
  ]);

  function clearAdminMessageState() {
    clearError();
    setFailedAction(undefined);
    setLongOperationNotice(undefined);
    setLocalError(undefined);
    setSuccessMessage(undefined);
  }

  function adminActionErrorMessage(error: unknown, fallback: string) {
    const message = enterpriseActionErrorMessage(error);
    return message === "Enterprise request failed." ? fallback : message;
  }

  function isAbortError(error: unknown) {
    return error instanceof Error && error.name === "AbortError";
  }

  async function runAdminMutation(
    label: string,
    fallbackMessage: string,
    action: () => Promise<string>
  ) {
    clearAdminMessageState();

    try {
      const message = await action();
      setSuccessMessage(message);
    } catch (error) {
      setLocalError(adminActionErrorMessage(error, fallbackMessage));
      setFailedAction({
        label,
        retry: () => {
          void runAdminMutation(label, fallbackMessage, action);
        }
      });
    }
  }

  function refreshAdminCommandCenterReadModels() {
    clearAdminMessageState();
    void loadAuditLog();
    void loadAuditIntegrity();
    void loadUsageReport();
    void loadRiskRegister();
    void loadServiceHealth();
    void loadContinuity();
    void loadLegalPrivacy();
    void loadSupportSla();
    void loadAccessibility();
    void loadProcurementReadiness();
    void loadRenewalEvidencePacket();
    void loadLaunchEvidencePacket();
    void loadTrustEvidencePacket();
    void loadIncidentQueue();
    void loadLaunchWorkOrderQueue();
    void loadReviewTaskQueue();
    void loadLmsSyncQueue();
    void loadAiSafetySummary();
  }

  const activeNotifications = snapshot.adminNotifications.filter(
    (notification) => notification.status !== "resolved"
  );
  const unreadNotifications = activeNotifications.filter(
    (notification) => notification.status === "unread"
  );
  const reviewTasks = reviewTaskQueue?.tasks ?? snapshot.reviewTasks;
  const activeReviewTasks = reviewTasks.filter(
    (task) => task.status !== "completed" && task.status !== "blocked"
  );
  const overdueReviewTasks = activeReviewTasks.filter((task) => task.status === "overdue");
  const aiEvaluations = aiSafetySummary?.evaluations ?? snapshot.aiSafetyEvaluations;
  const aiNeedsReview =
    aiSafetySummary?.needsReview ??
    aiEvaluations.filter((evaluation) => evaluation.status === "needs_review").length;
  const aiBlocked =
    aiSafetySummary?.blocked ??
    aiEvaluations.filter((evaluation) => evaluation.status === "blocked").length;
  const aiHighRisk =
    aiSafetySummary?.highRisk ??
    aiEvaluations.filter((evaluation) => evaluation.riskLevel === "high").length;
  const openRosterIssues = snapshot.rosterImportIssueQueue.filter(
    (issue) => issue.status === "open"
  );
  const openPolicyViolations = snapshot.policyViolations.filter(
    (violation) => violation.status !== "resolved"
  );
  const blockedCapacityEvents = snapshot.planLimitEvents.filter(
    (event) => event.status === "blocked"
  );
  const launchBlockers = snapshot.launchReadiness.checks.filter(
    (check) => check.blocking && check.status === "blocked"
  );
  const launchWarnings = snapshot.launchReadiness.checks.filter(
    (check) => check.status === "warning"
  );
  const launchAttentionChecks = snapshot.launchReadiness.checks.filter(
    (check) => check.status !== "passed"
  );
  const latestSyncJob = snapshot.rosterSyncJobs[0];
  const tenantHealth = snapshot.tenantHealth;
  const serviceHealthChecks = serviceHealthSummary?.checks ?? snapshot.serviceHealthChecks;
  const serviceHealthStatus =
    serviceHealthSummary?.status ??
    (serviceHealthChecks.some((check) => check.status === "down")
      ? "down"
      : serviceHealthChecks.some((check) => check.status === "degraded")
        ? "degraded"
        : serviceHealthChecks.some((check) => check.status === "maintenance")
          ? "maintenance"
          : "operational");
  const degradedServiceCount =
    serviceHealthSummary?.degraded ??
    serviceHealthChecks.filter((check) => check.status === "degraded").length;
  const downServiceCount =
    serviceHealthSummary?.down ??
    serviceHealthChecks.filter((check) => check.status === "down").length;
  const operationalServiceCount =
    serviceHealthSummary?.operational ??
    serviceHealthChecks.filter((check) => check.status === "operational").length;
  const averageServiceUptime =
    serviceHealthSummary?.averageUptimePercent ??
    (serviceHealthChecks.length
      ? Math.round(
          (serviceHealthChecks.reduce((sum, check) => sum + check.uptimePercent, 0) /
            serviceHealthChecks.length) *
            100
        ) / 100
      : 100);
  const continuityBackups = continuitySummary?.backups ?? snapshot.continuityBackups;
  const restoreDrills = continuitySummary?.restoreDrills ?? snapshot.restoreDrills;
  const latestContinuityBackup = continuityBackups.find((backup) => backup.status === "completed");
  const latestRestoreDrill = restoreDrills[0];
  const continuityStatus =
    continuitySummary?.status ??
    (continuityBackups.some((backup) => backup.status === "failed") ||
    latestRestoreDrill?.status === "failed"
      ? "blocked"
      : latestRestoreDrill?.status === "passed"
        ? "ready"
        : "needs_attention");
  const completedBackupCount =
    continuitySummary?.completedBackups ??
    continuityBackups.filter((backup) => backup.status === "completed").length;
  const failedBackupCount =
    continuitySummary?.failedBackups ??
    continuityBackups.filter((backup) => backup.status === "failed").length;
  const continuityRpoMinutes = continuitySummary?.rpoMinutes ?? latestContinuityBackup?.rpoMinutes;
  const continuityRtoMinutes = continuitySummary?.rtoMinutes ?? latestRestoreDrill?.rtoMinutes;
  const legalDocuments = legalPrivacySummary?.documents ?? snapshot.legalDocuments;
  const legalPrivacyStatus =
    legalPrivacySummary?.status ??
    (legalDocuments.some((document) => document.status === "expired")
      ? "blocked"
      : legalDocuments.some(
            (document) => document.status === "pending" || document.status === "needs_review"
          )
        ? "needs_attention"
        : "ready");
  const legalAcceptedCount =
    legalPrivacySummary?.accepted ??
    legalDocuments.filter((document) => document.status === "accepted").length;
  const legalPendingCount =
    legalPrivacySummary?.pending ??
    legalDocuments.filter((document) => document.status === "pending").length;
  const legalExpiredCount =
    legalPrivacySummary?.expired ??
    legalDocuments.filter((document) => document.status === "expired").length;
  const supportCases = supportSlaSummary?.cases ?? snapshot.supportCases;
  const activeSupportCases =
    supportSlaSummary?.active ??
    supportCases.filter((caseItem) => caseItem.status !== "resolved" && caseItem.status !== "closed").length;
  const breachedSupportCases =
    supportSlaSummary?.breached ??
    supportCases.filter((caseItem) => caseItem.slaStatus === "breached").length;
  const dueSoonSupportCases =
    supportSlaSummary?.dueSoon ??
    supportCases.filter((caseItem) => caseItem.slaStatus === "due_soon").length;
  const supportSlaStatus =
    supportSlaSummary?.status ??
    (breachedSupportCases > 0
      ? "blocked"
      : dueSoonSupportCases > 0 || supportCases.some((caseItem) => caseItem.priority === "p1")
        ? "needs_attention"
        : "ready");
  const accessibilityArtifacts = accessibilitySummary?.artifacts ?? snapshot.accessibilityArtifacts;
  const accessibilityReadyCount =
    accessibilitySummary?.ready ??
    accessibilityArtifacts.filter((artifact) => artifact.status === "ready").length;
  const accessibilityNeedsReviewCount =
    accessibilitySummary?.needsReview ??
    accessibilityArtifacts.filter((artifact) => artifact.status === "needs_review").length;
  const accessibilityBlockedCount =
    accessibilitySummary?.blocked ??
    accessibilityArtifacts.filter((artifact) => artifact.status === "blocked").length;
  const accessibilityStatus =
    accessibilitySummary?.status ??
    (accessibilityBlockedCount > 0
      ? "blocked"
      : accessibilityNeedsReviewCount > 0
        ? "needs_attention"
        : "ready");
  const successPlan = snapshot.customerSuccessPlan;
  const launchPolicy = snapshot.launchOperationsPolicy;
  const latestLaunchDigest = snapshot.launchSlaDigests[0];
  const launchApprovalGate = launchEvidencePacket?.approvalGate;
  const launchApprovalStatus = launchApprovalGate?.status ?? "blocked";
  const requiredLaunchApprovers =
    launchApprovalGate?.requiredApproverRoles
      .map((role) => titleCase(role.replace(/_/g, " ")))
      .join(", ") || "None";
  const openLaunchApprovalRequirements =
    launchApprovalGate?.requirements.filter((requirement) => requirement.status !== "met") ?? [];
  const criticalRisks = riskRegister?.critical ?? 0;
  const warningRisks = riskRegister?.warning ?? 0;
  const openRisks = riskRegister?.open ?? 0;
  const topEnterpriseRisks = riskRegister?.topRisks ?? [];
  const renewalRiskCount = renewalEvidencePacket?.riskRegister.total ?? riskRegister?.total ?? 0;
  const renewalCriticalRiskCount =
    renewalEvidencePacket?.riskRegister.critical ?? criticalRisks;
  const renewalRemediationActionCount =
    renewalEvidencePacket?.riskRemediationPlan?.actions.length ??
    lastRiskRemediationPlan?.actions.length ??
    0;
  const renewalPolicyOpenCount =
    renewalEvidencePacket?.policyRemediationEvidence?.openViolations ??
    snapshot.policyViolations.filter((violation) => violation.status !== "resolved").length;
  const trustControls = trustEvidencePacket?.controls ?? [];
  const trustBlockedControls = trustControls.filter((control) => control.status === "blocked").length;
  const trustAttentionControls = trustControls.filter(
    (control) => control.status === "needs_attention"
  ).length;
  const trustMetControls = trustControls.filter((control) => control.status === "met").length;
  const trustStatus =
    trustEvidencePacket?.status ??
    (launchBlockers.length || aiBlocked || openPolicyViolations.some((violation) => violation.severity === "critical")
      ? "blocked"
      : openPolicyViolations.length || openRosterIssues.length || aiNeedsReview
        ? "needs_attention"
        : "ready");
  const trustScore =
    trustEvidencePacket?.score ??
    Math.max(
      0,
      100 -
        (trustBlockedControls || launchBlockers.length) * 14 -
        (trustAttentionControls || openPolicyViolations.length + openRosterIssues.length) * 6
    );
  const procurementStatus: EnterpriseProcurementReadinessStatus =
    procurementReadinessPacket?.status ??
    (trustStatus === "ready" ? "ready" : trustStatus === "needs_attention" ? "needs_attention" : "blocked");
  const procurementScore = procurementReadinessPacket?.score ?? trustScore;
  const procurementEvidenceItems = procurementReadinessPacket?.evidenceItems ?? [];
  const procurementReadyItems = procurementEvidenceItems.filter((item) => item.status === "ready").length;
  const procurementBlockedItems = procurementEvidenceItems.filter((item) => item.status === "blocked").length;
  const procurementAttentionItems = procurementEvidenceItems.filter(
    (item) => item.status === "needs_attention"
  ).length;
  const procurementIdentityBlocked = procurementEvidenceItems.some(
    (item) => item.id === "procurement_identity" && item.status !== "ready"
  );
  const procurementIdpBlocked = procurementReadinessPacket?.requiredActions.some((action) =>
    /idp directory|directory dry-run|reconciliation/i.test(action)
  ) ?? false;
  const procurementAccessReviewBlocked = procurementReadinessPacket?.requiredActions.some((action) =>
    /access review|renewal evidence/i.test(action)
  ) ?? false;
  const procurementDataGovernanceBlocked = procurementReadinessPacket?.requiredActions.some((action) =>
    /data subject|data governance/i.test(action)
  ) ?? false;
  const procurementPolicyBlocked = procurementReadinessPacket?.requiredActions.some((action) =>
    /policy violation|policy remediation|remediation work order/i.test(action)
  ) ?? false;
  const procurementAiSafetyBlocked = procurementReadinessPacket?.requiredActions.some((action) =>
    /ai safety|flagged ai/i.test(action)
  ) ?? false;
  const procurementLaunchReadinessBlocked = procurementReadinessPacket?.requiredActions.some((action) =>
    /launch readiness|blocking launch|readiness checks/i.test(action)
  ) ?? false;
  const lmsRuns = lmsSyncQueue?.runs ?? snapshot.lmsSyncRuns;
  const retryableLmsRuns = lmsRuns.filter(
    (run) => ["failed", "retrying"].includes(run.status) && run.attempt < run.maxAttempts
  );
  const unsyncedReadyAssignments = snapshot.assignments.filter(
    (assignment) =>
      assignment.deliveryStatus !== "closed" &&
      assignment.lmsSyncStatus !== "synced" &&
      (assignment.studentVisible ||
        assignment.deliveryStatus === "delivered" ||
        assignment.deliveryStatus === "ready")
  );
  const lmsChecklistOpen = snapshot.implementationChecklist.some(
    (item) => item.category === "lms" && item.status !== "completed"
  );
  const procurementLmsBlocked =
    (procurementReadinessPacket?.requiredActions.some((action) =>
      /lms|learning management|assignment sync|handoff/i.test(action)
    ) ?? false) ||
    retryableLmsRuns.length > 0 ||
    unsyncedReadyAssignments.length > 0 ||
    lmsChecklistOpen;
  const openSuccessMilestones = successPlan.milestones.filter(
    (milestone) => milestone.status !== "completed"
  );
  const notReadyAssignments = snapshot.assignments.filter(
    (assignment) => assignment.deliveryStatus !== "delivered" && assignment.deliveryStatus !== "closed"
  );
  const activeWorkOrders = snapshot.launchWorkOrders.filter(
    (workOrder) => workOrder.status !== "completed"
  );
  const incidentQueueSummary = incidentQueue ?? {
    tenantId: snapshot.tenant.id,
    generatedAt: new Date().toISOString(),
    total: snapshot.enterpriseIncidents.length,
    active: snapshot.enterpriseIncidents.filter((incident) => incident.status !== "resolved").length,
    open: snapshot.enterpriseIncidents.filter((incident) => incident.status === "open").length,
    triaging: snapshot.enterpriseIncidents.filter((incident) => incident.status === "triaging").length,
    mitigating: snapshot.enterpriseIncidents.filter((incident) => incident.status === "mitigating").length,
    postmortemRequired: snapshot.enterpriseIncidents.filter((incident) => incident.status === "postmortem_required").length,
    resolved: snapshot.enterpriseIncidents.filter((incident) => incident.status === "resolved").length,
    sev1: snapshot.enterpriseIncidents.filter((incident) => incident.status !== "resolved" && incident.severity === "sev1").length,
    sev2: snapshot.enterpriseIncidents.filter((incident) => incident.status !== "resolved" && incident.severity === "sev2").length,
    dueSoon: snapshot.enterpriseIncidents.filter((incident) => incident.slaStatus === "due_soon").length,
    breached: snapshot.enterpriseIncidents.filter((incident) => incident.slaStatus === "breached").length,
    incidents: snapshot.enterpriseIncidents
  };
  const activeIncidents = incidentQueueSummary.incidents.filter(
    (incident) => incident.status !== "resolved"
  );
  const latestIncident = activeIncidents[0] ?? incidentQueueSummary.incidents[0];
  const sortedLaunchWorkOrders = (launchWorkOrderQueue?.workOrders ?? snapshot.launchWorkOrders)
    .slice()
    .sort((a, b) => {
      const statusRank = { blocked: 0, open: 1, in_progress: 2, completed: 3 };
      const priorityRank = { urgent: 0, high: 1, normal: 2 };
      const statusDelta = statusRank[a.status] - statusRank[b.status];

      if (statusDelta !== 0) {
        return statusDelta;
      }

      const priorityDelta = priorityRank[a.priority] - priorityRank[b.priority];

      if (priorityDelta !== 0) {
        return priorityDelta;
      }

      return new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime();
    });
  const launchWorkOrders = sortedLaunchWorkOrders.filter((workOrder) => {
    if (workOrderFilter === "mine") {
      return workOrder.ownerUserId === snapshot.user.id;
    }

    if (workOrderFilter === "unassigned") {
      return !workOrder.ownerUserId && workOrder.status !== "completed";
    }

    if (workOrderFilter === "blocked") {
      return workOrder.status === "blocked";
    }

    return true;
  });
  const overdueWorkOrders =
    launchWorkOrderQueue?.overdue ??
    activeWorkOrders.filter((workOrder) => new Date(workOrder.dueAt).getTime() < renderNow).length;
  const blockedWorkOrders =
    launchWorkOrderQueue?.blocked ??
    snapshot.launchWorkOrders.filter((workOrder) => workOrder.status === "blocked").length;
  const breachedWorkOrders =
    launchWorkOrderQueue?.breached ??
    activeWorkOrders.filter((workOrder) => workOrder.slaStatus === "breached").length;
  const maxEscalationLevel =
    launchWorkOrderQueue?.maxEscalationLevel ??
    Math.max(0, ...snapshot.launchWorkOrders.map((workOrder) => workOrder.escalationLevel ?? 0));
  const auditIntegrityValid = auditIntegrity?.valid ?? false;
  const auditIntegrityHelper = auditIntegrity
    ? `${auditIntegrity.sealedEntries}/${auditIntegrity.totalEntries} sealed`
    : "Checking chain";

  const filteredAudit = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return auditLog
      .filter((entry) => auditMatchesFilter(entry, auditFilter))
      .filter((entry) => {
        if (!normalizedQuery) {
          return true;
        }

        return [
          entry.action,
          entry.actorName,
          entry.entityType,
          entry.entityId,
          entry.requestId
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(normalizedQuery);
      })
      .slice(0, 12);
  }, [auditFilter, auditLog, query]);

  async function exportAuditReport() {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      await createReportExport({
        reportType: "audit_activity",
        format: exportFormat,
        periodStart: usageReport?.periodStart,
        periodEnd: usageReport?.periodEnd
      });
      setSuccessMessage("Audit report export was created.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Audit export failed.");
    }
  }

  async function exportLaunchOperationsReport() {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      await createReportExport({
        reportType: "launch_operations",
        format: exportFormat,
        periodStart: usageReport?.periodStart,
        periodEnd: usageReport?.periodEnd
      });
      setSuccessMessage("Launch operations report export was created.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Launch operations export failed.");
    }
  }

  async function exportRenewalEvidenceReport() {
    await runAdminMutation(
      "Export renewal evidence",
      "Renewal evidence export failed.",
      async () => {
      await createReportExport({
        reportType: "renewal_evidence",
        format: exportFormat,
        periodStart: usageReport?.periodStart,
        periodEnd: usageReport?.periodEnd
      });
        return "Renewal evidence export was created with enterprise risk evidence.";
      }
    );
  }

  async function exportTrustEvidenceReport() {
    await runAdminMutation(
      "Export trust evidence",
      "Trust evidence export failed.",
      async () => {
      await createReportExport({
        reportType: "trust_evidence",
        format: exportFormat,
        periodStart: usageReport?.periodStart,
        periodEnd: usageReport?.periodEnd
      });
        return "Trust evidence bundle export was created.";
      }
    );
  }

  async function exportProcurementReadinessReport() {
    await runAdminMutation(
      "Export procurement packet",
      "Procurement readiness export failed.",
      async () => {
      await createReportExport({
        reportType: "procurement_readiness",
        format: exportFormat,
        periodStart: usageReport?.periodStart,
        periodEnd: usageReport?.periodEnd
      });
        return "Procurement readiness packet export was created.";
      }
    );
  }

  async function exportEnterpriseEvidenceBundle() {
    await runAdminMutation(
      "Export enterprise evidence bundle",
      "Enterprise evidence bundle export failed.",
      async () => {
      await createReportExport({
        reportType: "enterprise_evidence_bundle",
        format: exportFormat,
        periodStart: usageReport?.periodStart,
        periodEnd: usageReport?.periodEnd
      });
        return "Enterprise evidence bundle export was created.";
      }
    );
  }

  async function hardenProcurementIdentity() {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      await hardenSsoReadiness({
        provider: snapshot.sso.provider,
        staffEmailDomain: snapshot.securityPolicy.allowedEmailDomains[0],
        adminGroup: "northview-admins",
        organizationUnitId:
          snapshot.organizationUnits.find((unit) => unit.type === "district" && unit.status === "active")?.id ??
          snapshot.organizationUnits.find((unit) => unit.status === "active")?.id
      });
      setSuccessMessage("Staff SSO identity controls were hardened for procurement.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "SSO hardening failed.");
    }
  }

  async function hardenProcurementDirectory() {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      await hardenIdpDirectoryReadiness({
        providerName: `${snapshot.sso.provider} SCIM`,
        staffEmailDomain: snapshot.securityPolicy.allowedEmailDomains[0],
        adminGroup: "northview-admins",
        organizationUnitId:
          snapshot.organizationUnits.find((unit) => unit.type === "district" && unit.status === "active")?.id ??
          snapshot.organizationUnits.find((unit) => unit.status === "active")?.id
      });
      setSuccessMessage("IdP directory reconciliation was hardened for procurement.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "IdP directory hardening failed.");
    }
  }

  async function hardenProcurementAccessReview() {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      await hardenAccessReviewReadiness({
        completionNote: "Procurement readiness access review completed from Admin Command Center."
      });
      setSuccessMessage("Access review was completed for procurement readiness.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Access review hardening failed.");
    }
  }

  async function hardenProcurementDataGovernance() {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      await hardenDataGovernanceReadiness({ subjectRequestStatus: "fulfilled" });
      setSuccessMessage("Open data subject requests were closed for procurement readiness.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Data governance hardening failed.");
    }
  }

  async function hardenProcurementPolicyReadiness() {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      await hardenPolicyReadiness({
        note: "Policy remediation completed from Admin Command Center for procurement readiness."
      });
      setSuccessMessage("Policy remediation evidence was completed for procurement readiness.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Policy readiness hardening failed.");
    }
  }

  async function hardenProcurementAiSafety() {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      await hardenAiSafetyReadiness({
        reviewNote: "AI safety evaluations reviewed from Admin Command Center for procurement readiness."
      });
      setSuccessMessage("AI safety evaluations were reviewed for procurement readiness.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "AI safety hardening failed.");
    }
  }

  async function hardenProcurementLaunchReadiness() {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      await hardenLaunchReadiness({
        note: "Launch readiness hardened from Admin Command Center for procurement readiness.",
        activateBilling: true
      });
      setSuccessMessage("Launch readiness checks were hardened for procurement readiness.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Launch readiness hardening failed.");
    }
  }

  async function hardenProcurementLmsReadiness() {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    const connectedIntegration = snapshot.integrations.find(
      (integration) => integration.status === "connected"
    );

    if (!connectedIntegration) {
      setLocalError("No connected LMS integration is available.");
      return;
    }

    try {
      await hardenLmsReadiness({
        integrationId: connectedIntegration.id,
        note: "LMS readiness hardened from Admin Command Center for procurement and launch handoff.",
        retryFailedRuns: true,
        syncDeliveredAssignments: true,
        completeChecklist: true
      });
      setSuccessMessage("LMS readiness was hardened for launch handoff.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "LMS readiness hardening failed.");
    }
  }

  async function hardenLaunchApprovalGate() {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      await hardenLaunchApproval({
        note: "Launch approval hardened from Admin Command Center with activation and owner sign-off evidence.",
        activateBilling: true,
        acknowledgeWarnings: true,
        acknowledgeCriticalRisks: true
      });
      setSuccessMessage("Launch approval gate was activated and signed off.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Launch approval hardening failed.");
    }
  }

  async function runLaunchSlaReview() {
    await runAdminMutation(
      "Review launch SLA",
      "Launch SLA review failed.",
      async () => {
      await reviewLaunchWorkOrderSla({
        dueSoonHours: launchPolicy.dueSoonHours,
        escalateOverdueHours: launchPolicy.escalateOverdueHours,
        note: "Reviewed from command center."
      });
        return "Launch work order SLA review was completed.";
      }
    );
  }

  async function runLaunchMonitor() {
    const controller = new AbortController();
    const longOperationTimeout = setTimeout(() => {
      setLongOperationNotice(
        "SLA monitor is still running. You can keep waiting or cancel this browser wait, then refresh Admin Center to reconcile the audited result."
      );
    }, 1200);
    launchMonitorAbortRef.current = controller;

    await runAdminMutation(
      "Run launch SLA monitor",
      "Launch SLA monitor failed.",
      async () => {
        try {
          await runLaunchSlaMonitor(
            {
              trigger: "manual",
              note: "Manual launch SLA monitor run from command center."
            },
            { signal: controller.signal }
          );
        } catch (error) {
          if (isAbortError(error)) {
            throw new Error(
              "SLA monitor wait was cancelled. Refresh Admin Center to reconcile the audited operation state before retrying."
            );
          }

          throw error;
        } finally {
          clearTimeout(longOperationTimeout);
          launchMonitorAbortRef.current = null;
          setLongOperationNotice(undefined);
        }

        return "Launch SLA monitor digest was created.";
      }
    );
  }

  function cancelLaunchMonitorWait() {
    launchMonitorAbortRef.current?.abort();
  }

  async function openDemoIncident() {
    await runAdminMutation(
      "Log enterprise incident",
      "Incident creation failed.",
      async () => {
      await createIncident({
        title: "District SSO login disruption",
        description: "Staff login success rate dropped during launch readiness testing.",
        category: "identity",
        severity: "sev2",
        impact: "Teachers may be unable to access classroom resource generation until identity access is stable.",
        createWorkOrder: true,
        note: "Opened from Admin Command Center operational drill."
      });
        return "Enterprise incident was logged with a remediation work order.";
      }
    );
  }

  async function triageLatestIncident() {
    clearAdminMessageState();

    if (!latestIncident) {
      setLocalError("No incident is available to triage.");
      return;
    }

    await runAdminMutation(
      "Start incident triage",
      "Incident update failed.",
      async () => {
      await updateIncident({
        id: latestIncident.id,
        status: "triaging",
        ownerUserId: snapshot.user.id,
        note: "Triage started from Admin Command Center."
      });
        return "Incident triage was started.";
      }
    );
  }

  async function completeIncidentRunbookStep() {
    clearAdminMessageState();

    const step = latestIncident?.runbookSteps.find((item) => item.status !== "completed");

    if (!latestIncident || !step) {
      setLocalError("No open runbook step is available.");
      return;
    }

    await runAdminMutation(
      "Complete incident runbook step",
      "Runbook update failed.",
      async () => {
      await updateIncident({
        id: latestIncident.id,
        status: latestIncident.status === "open" ? "triaging" : latestIncident.status,
        runbookStepId: step.id,
        runbookStepStatus: "completed",
        evidence: "Command center drill evidence captured.",
        note: `Completed runbook step: ${step.title}`
      });
        return "Incident runbook evidence was updated.";
      }
    );
  }

  async function resolveLatestIncident() {
    clearAdminMessageState();

    if (!latestIncident) {
      setLocalError("No incident is available to resolve.");
      return;
    }

    await runAdminMutation(
      "Resolve enterprise incident",
      "Incident resolution failed.",
      async () => {
      await updateIncident({
        id: latestIncident.id,
        status: "resolved",
        note: "Incident resolved and linked remediation work order closed."
      });
        return "Incident was resolved and linked work order was closed.";
      }
    );
  }

  async function createRiskPlan() {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      await createRiskRemediationPlan({
        includeWatchItems: false,
        notifyOwners: true,
        note: "Created from command center risk register."
      });
      setSuccessMessage("Risk remediation plan was created.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Risk remediation plan failed.");
    }
  }

  async function signOffLaunchApprovalGate() {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      await signOffTenantLaunch({
        acknowledgeWarnings: true,
        acknowledgeCriticalRisks: true,
        note: "Signed off from command center approval gate."
      });
      await loadLaunchEvidencePacket();
      setSuccessMessage("Launch owner sign-off was captured with approval gate evidence.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Launch sign-off failed.");
    }
  }

  async function createLaunchGateWorkOrders() {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      await createLaunchApprovalWorkOrders({
        note: "Created from command center launch approval gate."
      });
      setSuccessMessage("Launch approval gate work orders were created.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Launch approval work orders failed.");
    }
  }

  async function updateLaunchPolicy(
    input: Partial<typeof launchPolicy>,
    success = "Launch operations policy was updated."
  ) {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      const nextPolicy = {
        ...launchPolicy,
        ...input
      };
      await updateLaunchOperationsPolicy({
        dueSoonHours: nextPolicy.dueSoonHours,
        escalateOverdueHours: nextPolicy.escalateOverdueHours,
        autoReviewEnabled: nextPolicy.autoReviewEnabled,
        notifyOnDueSoon: nextPolicy.notifyOnDueSoon,
        notifyOnOverdue: nextPolicy.notifyOnOverdue
      });
      setSuccessMessage(success);
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Launch operations policy update failed.");
    }
  }

  async function runLatestSync() {
    clearAdminMessageState();

    if (!latestSyncJob) {
      setLocalError("No roster sync job is configured.");
      return;
    }

    await runAdminMutation(
      "Run roster sync",
      "Roster sync failed.",
      async () => {
      await runRosterSyncJob({ jobId: latestSyncJob.id });
        return "Roster sync finished.";
      }
    );
  }

  async function reviewHealth() {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      await reviewTenantHealth();
      setSuccessMessage("Tenant health review was logged.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Tenant health review failed.");
    }
  }

  async function hardenRenewalEvidenceReadiness() {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);
    const connectedIntegration = snapshot.integrations.find(
      (integration) => integration.status === "connected"
    );

    try {
      await hardenRenewalReadiness({
        note: "Renewal evidence readiness hardened from Admin Command Center.",
        activateBilling: true,
        acknowledgeWarnings: true,
        acknowledgeCriticalRisks: true,
        publishAssignments: true,
        completeTeacherEnablement: true,
        syncAssignmentsToLms: true,
        lmsIntegrationId: connectedIntegration?.id,
        completeOpenWorkOrders: true,
        exportFormat: "json"
      });
      setSuccessMessage("Renewal evidence readiness was hardened and exports were created.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Renewal readiness hardening failed.");
    }
  }

  async function updateMilestone(id: string, status: CustomerSuccessMilestoneStatus) {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    const note =
      status === "completed"
        ? "Completed from command center."
        : status === "blocked"
          ? "Blocked from command center."
          : "Updated from command center.";

    try {
      await updateCustomerSuccessMilestone({ id, status, note });
      setSuccessMessage("Customer success milestone was updated.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Milestone update failed.");
    }
  }

  async function hardenCustomerSuccessAdoption() {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);
    const connectedIntegration = snapshot.integrations.find(
      (integration) => integration.status === "connected"
    );

    try {
      await hardenAdoptionReadiness({
        note: "Adoption readiness hardened from Admin Command Center after launch sign-off.",
        activateBilling: true,
        acknowledgeWarnings: true,
        acknowledgeCriticalRisks: true,
        publishAssignments: true,
        completeTeacherEnablement: true,
        syncAssignmentsToLms: true,
        lmsIntegrationId: connectedIntegration?.id
      });
      setSuccessMessage("Adoption readiness was hardened for launch handoff.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Adoption readiness hardening failed.");
    }
  }

  async function updateWorkOrderStatus(id: string, status: LaunchWorkOrderStatus) {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);
    const workOrder = snapshot.launchWorkOrders.find((item) => item.id === id);
    const note =
      status === "completed" && workOrder?.sourcePolicyViolationId
        ? `Completed policy remediation from command center. Linked violation ${workOrder.sourcePolicyViolationId} resolved through work order ${workOrder.id}.`
        : `${titleCase(status.replace(/_/g, " "))} from command center.`;

    try {
      await updateLaunchWorkOrder({
        id,
        status,
        note
      });
      setSuccessMessage("Launch work order was updated.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Launch work order update failed.");
    }
  }

  async function assignWorkOrderToMe(id: string) {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      await updateLaunchWorkOrder({
        id,
        ownerUserId: snapshot.user.id,
        ownerName: snapshot.user.name,
        note: "Assigned from command center."
      });
      setSuccessMessage("Launch work order was assigned.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Launch work order assignment failed.");
    }
  }

  const visibleStatusMessage = localError || error || successMessage;
  const hasVisibleError = Boolean(localError || error);

  return (
    <Screen>
      <View style={[styles.header, isCompactLayout && styles.compactHeader]}>
        <View style={[styles.mark, isCompactLayout && styles.compactMark]}>
          <ClipboardList size={24} color={colors.primaryDark} />
        </View>
        <Text style={[styles.title, isCompactLayout && styles.compactTitle]}>
          Admin Command Center
        </Text>
        <Text style={[styles.subtitle, isCompactLayout && styles.compactSubtitle]}>
          Search audit activity, triage enterprise alerts, and launch admin exports from one place.
        </Text>
      </View>

      <EnterpriseStatusBanner />

      {visibleStatusMessage ? (
        <View
          accessibilityLiveRegion={hasVisibleError ? "assertive" : "polite"}
          accessibilityRole={hasVisibleError ? "alert" : "summary"}
          style={[styles.notice, hasVisibleError ? styles.errorNotice : styles.successNotice]}
        >
          <View style={styles.noticeHeader}>
            <Text style={styles.noticeTitle}>
              {hasVisibleError ? "Admin command needs attention" : "Admin command completed"}
            </Text>
            {failedAction ? <StatusPill label={failedAction.label} tone="warning" /> : null}
          </View>
          <Text style={styles.noticeText}>{visibleStatusMessage}</Text>
          {hasVisibleError ? (
            <View style={styles.noticeActions}>
              {failedAction ? (
                <PrimaryButton
                  accessibilityLabel={`Retry last admin action: ${failedAction.label}`}
                  label="Retry Last Admin Action"
                  onPress={failedAction.retry}
                  style={styles.noticeButton}
                  variant="secondary"
                />
              ) : null}
              <PrimaryButton
                accessibilityLabel="Refresh Admin Command Center read models"
                label="Refresh Admin Center"
                onPress={refreshAdminCommandCenterReadModels}
                style={styles.noticeButton}
                variant={failedAction ? "ghost" : "secondary"}
              />
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={styles.metricGrid}>
        <MetricCard
          label="Tenant health"
          value={tenantHealth.score}
          helper={titleCase(tenantHealth.status)}
          icon={<Activity size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Unread alerts"
          value={unreadNotifications.length}
          helper={`${activeNotifications.length} active notifications`}
          icon={<Bell size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Review SLA"
          value={overdueReviewTasks.length}
          helper={`${activeReviewTasks.length} open review tasks`}
          icon={<CalendarClock size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="AI safety"
          value={aiNeedsReview + aiBlocked}
          helper={`${aiHighRisk} high risk evaluations`}
          icon={<ShieldAlert size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Roster issues"
          value={openRosterIssues.length}
          helper={`${snapshot.rosterSyncRuns.length} sync runs`}
          icon={<RefreshCw size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Policy risks"
          value={openPolicyViolations.length}
          helper={`${blockedCapacityEvents.length} capacity blocks`}
          icon={<ShieldAlert size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Enterprise risk"
          value={criticalRisks}
          helper={`${warningRisks} warning, ${openRisks} open`}
          icon={<AlertTriangle size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Launch blockers"
          value={launchBlockers.length}
          helper={snapshot.launchReadiness.ready ? "Ready for activation" : "Needs action"}
          icon={<AlertTriangle size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Launch ops"
          value={blockedWorkOrders}
          helper={`${overdueWorkOrders} overdue, ${launchWorkOrderQueue?.assignedToMe ?? 0} mine`}
          icon={<ClipboardList size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Audit integrity"
          value={auditIntegrityValid ? "Valid" : "Check"}
          helper={auditIntegrityHelper}
          icon={
            auditIntegrityValid ? (
              <CheckCircle2 size={18} color={colors.primaryDark} />
            ) : (
              <ShieldAlert size={18} color={colors.primaryDark} />
            )
          }
        />
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Platform Health & Observability</Text>
          <StatusPill
            label={titleCase(serviceHealthStatus.replace(/_/g, " "))}
            tone={serviceHealthTone(serviceHealthStatus)}
          />
        </View>
        <View style={styles.signalGrid}>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Operational</Text>
            <Text style={styles.factValue}>{operationalServiceCount}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Degraded</Text>
            <Text style={styles.factValue}>{degradedServiceCount}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Down</Text>
            <Text style={styles.factValue}>{downServiceCount}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Avg uptime</Text>
            <Text style={styles.factValue}>{averageServiceUptime}%</Text>
          </View>
        </View>
        {serviceHealthChecks.slice(0, 6).map((check) => (
          <View key={check.id} style={styles.actionRow}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{check.name}</Text>
              <Text style={styles.rowMeta}>
                {titleCase(check.category.replace(/_/g, " "))} - {check.uptimePercent}% uptime - {check.latencyMs}ms
              </Text>
              {check.evidence[0] ? <Text style={styles.rowMeta}>{check.evidence[0]}</Text> : null}
              {check.action ? <Text style={styles.rowMeta}>{check.action}</Text> : null}
            </View>
            <View style={styles.rowActions}>
              <StatusPill
                label={titleCase(check.status.replace(/_/g, " "))}
                tone={serviceHealthTone(check.status)}
              />
              <StatusPill label={titleCase(check.ownerRole.replace(/_/g, " "))} />
            </View>
          </View>
        ))}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Backup & Restore Continuity</Text>
          <StatusPill
            label={titleCase(continuityStatus.replace(/_/g, " "))}
            tone={continuityTone(continuityStatus)}
          />
        </View>
        <View style={styles.signalGrid}>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Completed backups</Text>
            <Text style={styles.factValue}>{completedBackupCount}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Failed backups</Text>
            <Text style={styles.factValue}>{failedBackupCount}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>RPO</Text>
            <Text style={styles.factValue}>
              {continuityRpoMinutes ? `${continuityRpoMinutes}m` : "Unset"}
            </Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>RTO</Text>
            <Text style={styles.factValue}>
              {continuityRtoMinutes ? `${continuityRtoMinutes}m` : "Unset"}
            </Text>
          </View>
        </View>
        {continuityBackups.slice(0, 3).map((backup) => (
          <View key={backup.id} style={styles.actionRow}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{titleCase(backup.scope.replace(/_/g, " "))}</Text>
              <Text style={styles.rowMeta}>
                {backup.recordCount} records - {backup.storageRegion} - retention until {formatShortDate(backup.retentionUntil)}
              </Text>
              {backup.evidence[0] ? <Text style={styles.rowMeta}>{backup.evidence[0]}</Text> : null}
            </View>
            <View style={styles.rowActions}>
              <StatusPill
                label={titleCase(backup.status)}
                tone={backup.status === "completed" ? "success" : backup.status === "failed" ? "danger" : "warning"}
              />
              <StatusPill label={backup.encrypted ? "Encrypted" : "Unencrypted"} />
            </View>
          </View>
        ))}
        {latestRestoreDrill ? (
          <View style={styles.actionRow}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Latest Restore Drill</Text>
              <Text style={styles.rowMeta}>{latestRestoreDrill.validationSummary}</Text>
              <Text style={styles.rowMeta}>
                {latestRestoreDrill.recoveredRecords} records recovered - {formatShortDate(latestRestoreDrill.testedAt ?? latestRestoreDrill.scheduledAt)}
              </Text>
            </View>
            <View style={styles.rowActions}>
              <StatusPill
                label={titleCase(latestRestoreDrill.status.replace(/_/g, " "))}
                tone={
                  latestRestoreDrill.status === "passed"
                    ? "success"
                    : latestRestoreDrill.status === "failed"
                      ? "danger"
                      : "warning"
                }
              />
              {latestRestoreDrill.rtoMinutes ? (
                <StatusPill label={`${latestRestoreDrill.rtoMinutes}m RTO`} />
              ) : null}
            </View>
          </View>
        ) : null}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Legal & Privacy Readiness</Text>
          <StatusPill
            label={titleCase(legalPrivacyStatus.replace(/_/g, " "))}
            tone={legalPrivacyTone(legalPrivacyStatus)}
          />
        </View>
        <View style={styles.signalGrid}>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Accepted</Text>
            <Text style={styles.factValue}>{legalAcceptedCount}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Pending</Text>
            <Text style={styles.factValue}>{legalPendingCount}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Expired</Text>
            <Text style={styles.factValue}>{legalExpiredCount}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Documents</Text>
            <Text style={styles.factValue}>{legalDocuments.length}</Text>
          </View>
        </View>
        {legalDocuments.slice(0, 5).map((document) => (
          <View key={document.id} style={styles.actionRow}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{document.title}</Text>
              <Text style={styles.rowMeta}>
                {titleCase(document.category.replace(/_/g, " "))} - version {document.version}
              </Text>
              {document.evidence[0] ? <Text style={styles.rowMeta}>{document.evidence[0]}</Text> : null}
              {document.action ? <Text style={styles.rowMeta}>{document.action}</Text> : null}
            </View>
            <View style={styles.rowActions}>
              <StatusPill
                label={titleCase(document.status.replace(/_/g, " "))}
                tone={
                  document.status === "accepted"
                    ? "success"
                    : document.status === "expired"
                      ? "danger"
                      : "warning"
                }
              />
              <StatusPill label={titleCase(document.ownerRole.replace(/_/g, " "))} />
              <Text style={styles.rowMeta}>{formatShortDate(document.acceptedAt ?? document.reviewedAt)}</Text>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Support & SLA Readiness</Text>
          <StatusPill
            label={titleCase(supportSlaStatus.replace(/_/g, " "))}
            tone={supportSlaTone(supportSlaStatus)}
          />
        </View>
        <View style={styles.signalGrid}>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Active cases</Text>
            <Text style={styles.factValue}>{activeSupportCases}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Due soon</Text>
            <Text style={styles.factValue}>{dueSoonSupportCases}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Breached</Text>
            <Text style={styles.factValue}>{breachedSupportCases}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Avg first response</Text>
            <Text style={styles.factValue}>
              {supportSlaSummary?.averageFirstResponseMinutes
                ? `${supportSlaSummary.averageFirstResponseMinutes}m`
                : "n/a"}
            </Text>
          </View>
        </View>
        {supportCases.slice(0, 4).map((caseItem) => (
          <View key={caseItem.id} style={styles.actionRow}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{caseItem.title}</Text>
              <Text style={styles.rowMeta}>
                {caseItem.priority.toUpperCase()} - {titleCase(caseItem.category.replace(/_/g, " "))} - {titleCase(caseItem.channel.replace(/_/g, " "))}
              </Text>
              <Text style={styles.rowMeta}>{caseItem.description}</Text>
              {caseItem.evidence[0] ? <Text style={styles.rowMeta}>{caseItem.evidence[0]}</Text> : null}
            </View>
            <View style={styles.rowActions}>
              <StatusPill
                label={titleCase((caseItem.slaStatus ?? "on_track").replace(/_/g, " "))}
                tone={
                  caseItem.slaStatus === "breached"
                    ? "danger"
                    : caseItem.slaStatus === "due_soon"
                      ? "warning"
                      : "success"
                }
              />
              <StatusPill label={titleCase(caseItem.status.replace(/_/g, " "))} />
              <Text style={styles.rowMeta}>{formatShortDate(caseItem.resolvedAt ?? caseItem.resolutionDueAt)}</Text>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Accessibility & Inclusion Readiness</Text>
          <StatusPill
            label={titleCase(accessibilityStatus.replace(/_/g, " "))}
            tone={accessibilityTone(accessibilityStatus)}
          />
        </View>
        <View style={styles.signalGrid}>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Ready</Text>
            <Text style={styles.factValue}>{accessibilityReadyCount}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Needs review</Text>
            <Text style={styles.factValue}>{accessibilityNeedsReviewCount}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Blocked</Text>
            <Text style={styles.factValue}>{accessibilityBlockedCount}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Artifacts</Text>
            <Text style={styles.factValue}>{accessibilityArtifacts.length}</Text>
          </View>
        </View>
        {accessibilityArtifacts.slice(0, 5).map((artifact) => (
          <View key={artifact.id} style={styles.actionRow}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{artifact.title}</Text>
              <Text style={styles.rowMeta}>
                {titleCase(artifact.category.replace(/_/g, " "))} - {artifact.standard}
              </Text>
              {artifact.evidence[0] ? <Text style={styles.rowMeta}>{artifact.evidence[0]}</Text> : null}
              {artifact.action ? <Text style={styles.rowMeta}>{artifact.action}</Text> : null}
            </View>
            <View style={styles.rowActions}>
              <StatusPill
                label={titleCase(artifact.status.replace(/_/g, " "))}
                tone={
                  artifact.status === "ready"
                    ? "success"
                    : artifact.status === "blocked"
                      ? "danger"
                      : "warning"
                }
              />
              <StatusPill label={titleCase(artifact.ownerRole.replace(/_/g, " "))} />
              <Text style={styles.rowMeta}>{formatShortDate(artifact.reviewedAt ?? artifact.dueAt)}</Text>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Procurement Readiness Packet</Text>
          <StatusPill
            label={titleCase(procurementStatus.replace(/_/g, " "))}
            tone={procurementTone(procurementStatus)}
          />
        </View>
        <View style={styles.healthSummary}>
          <View style={styles.scoreBox}>
            <Text style={styles.scoreText}>{procurementScore}</Text>
            <Text style={styles.scoreLabel}>Procurement score</Text>
          </View>
          <View style={styles.factGrid}>
            <View style={styles.factItem}>
              <ShieldAlert size={16} color={colors.primaryDark} />
              <View style={styles.rowCopy}>
                <Text style={styles.factLabel}>Evidence ready</Text>
                <Text style={styles.factValue}>
                  {procurementReadyItems}/{procurementEvidenceItems.length || 9}
                </Text>
              </View>
            </View>
            <View style={styles.factItem}>
              <AlertTriangle size={16} color={colors.primaryDark} />
              <View style={styles.rowCopy}>
                <Text style={styles.factLabel}>Open actions</Text>
                <Text style={styles.factValue}>
                  {procurementBlockedItems} blocked - {procurementAttentionItems} attention
                </Text>
              </View>
            </View>
          </View>
        </View>
        {procurementReadinessPacket?.buyerSummary.map((summary, index) => (
          <Text key={`procurement-summary-${index}`} style={styles.body}>
            - {summary}
          </Text>
        ))}
        {procurementEvidenceItems.slice(0, 6).map((item) => (
          <View key={item.id} style={styles.actionRow}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{item.label}</Text>
              <Text style={styles.rowMeta}>{item.evidence.join(" - ")}</Text>
              {item.action ? <Text style={styles.rowMeta}>{item.action}</Text> : null}
            </View>
            <View style={styles.rowActions}>
              <StatusPill
                label={titleCase(item.status.replace(/_/g, " "))}
                tone={procurementTone(item.status)}
              />
              <StatusPill label={titleCase(item.ownerRole.replace(/_/g, " "))} />
            </View>
          </View>
        ))}
        {procurementIdentityBlocked ? (
          <PrimaryButton
            label={isSaving ? "Hardening..." : "Harden Staff SSO"}
            variant="secondary"
            disabled={isSaving}
            onPress={() => void hardenProcurementIdentity()}
          />
        ) : null}
        {procurementIdpBlocked ? (
          <PrimaryButton
            label={isSaving ? "Reconciling..." : "Harden IdP Directory"}
            variant="secondary"
            disabled={isSaving}
            onPress={() => void hardenProcurementDirectory()}
          />
        ) : null}
        {procurementAccessReviewBlocked ? (
          <PrimaryButton
            label={isSaving ? "Reviewing..." : "Complete Access Review"}
            variant="secondary"
            disabled={isSaving}
            onPress={() => void hardenProcurementAccessReview()}
          />
        ) : null}
        {procurementDataGovernanceBlocked ? (
          <PrimaryButton
            label={isSaving ? "Closing..." : "Close Data Requests"}
            variant="secondary"
            disabled={isSaving}
            onPress={() => void hardenProcurementDataGovernance()}
          />
        ) : null}
        {procurementPolicyBlocked ? (
          <PrimaryButton
            label={isSaving ? "Resolving..." : "Resolve Policy Evidence"}
            variant="secondary"
            disabled={isSaving}
            onPress={() => void hardenProcurementPolicyReadiness()}
          />
        ) : null}
        {procurementAiSafetyBlocked ? (
          <PrimaryButton
            label={isSaving ? "Reviewing..." : "Review AI Safety"}
            variant="secondary"
            disabled={isSaving}
            onPress={() => void hardenProcurementAiSafety()}
          />
        ) : null}
        {procurementLaunchReadinessBlocked ? (
          <PrimaryButton
            label={isSaving ? "Hardening..." : "Harden Launch Readiness"}
            variant="secondary"
            disabled={isSaving}
            onPress={() => void hardenProcurementLaunchReadiness()}
          />
        ) : null}
        {procurementLmsBlocked ? (
          <PrimaryButton
            label={isSaving ? "Syncing..." : "Harden LMS Readiness"}
            variant="secondary"
            disabled={isSaving}
            onPress={() => void hardenProcurementLmsReadiness()}
          />
        ) : null}
        {procurementReadinessPacket?.requiredActions.length ? (
          <>
            <Text style={styles.sectionLabel}>Procurement actions</Text>
            {procurementReadinessPacket.requiredActions.slice(0, 4).map((action, index) => (
              <Text key={`procurement-action-${index}`} style={styles.body}>
                - {action}
              </Text>
            ))}
          </>
        ) : null}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Enterprise Risk Register</Text>
          <StatusPill
            label={
              criticalRisks
                ? `${criticalRisks} critical`
                : warningRisks
                  ? `${warningRisks} warning`
                  : "Clear"
            }
            tone={criticalRisks ? "danger" : warningRisks ? "warning" : "success"}
          />
        </View>
        <View style={styles.signalGrid}>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Total risks</Text>
            <Text style={styles.factValue}>{riskRegister?.total ?? 0}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Critical</Text>
            <Text style={styles.factValue}>{criticalRisks}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Open</Text>
            <Text style={styles.factValue}>{openRisks}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Watch</Text>
            <Text style={styles.factValue}>{riskRegister?.watch ?? 0}</Text>
          </View>
        </View>
        <View style={styles.buttonRow}>
          <PrimaryButton
            label="Create Remediation Plan"
            icon={<ClipboardList size={18} color="#ffffff" />}
            onPress={() => void createRiskPlan()}
            disabled={isSaving || !topEnterpriseRisks.length}
            style={styles.flexButton}
          />
        </View>
        {lastRiskRemediationPlan ? (
          <View style={styles.signalGrid}>
            <View style={styles.signalCard}>
              <Text style={styles.factLabel}>Last plan</Text>
              <Text style={styles.factValue}>{formatShortDate(lastRiskRemediationPlan.generatedAt)}</Text>
            </View>
            <View style={styles.signalCard}>
              <Text style={styles.factLabel}>Selected risks</Text>
              <Text style={styles.factValue}>{lastRiskRemediationPlan.selectedRiskCount}</Text>
            </View>
            <View style={styles.signalCard}>
              <Text style={styles.factLabel}>Notifications</Text>
              <Text style={styles.factValue}>{lastRiskRemediationPlan.notificationsCreated}</Text>
            </View>
          </View>
        ) : null}
        {topEnterpriseRisks.map((risk) => (
          <View key={risk.id} style={styles.actionRow}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{risk.title}</Text>
              <Text style={styles.rowMeta}>{risk.message}</Text>
              {risk.evidence ? <Text style={styles.rowMeta}>{risk.evidence}</Text> : null}
              <Text style={styles.rowMeta}>{risk.recommendedAction}</Text>
            </View>
            <View style={styles.rowActions}>
              <StatusPill
                label={titleCase(risk.severity)}
                tone={riskSeverityTone(risk.severity)}
              />
              <StatusPill label={titleCase(risk.category.replace(/_/g, " "))} />
              <Text style={styles.rowMeta}>{formatShortDate(risk.detectedAt)}</Text>
            </View>
          </View>
        ))}
        {!topEnterpriseRisks.length ? (
          <Text style={styles.body}>No enterprise risks are currently open.</Text>
        ) : null}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Launch Readiness Gates</Text>
          <StatusPill
            label={snapshot.launchReadiness.ready ? "Ready" : `${snapshot.launchReadiness.blockers} blockers`}
            tone={snapshot.launchReadiness.ready ? "success" : "danger"}
          />
        </View>
        <View style={styles.signalGrid}>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Blockers</Text>
            <Text style={styles.factValue}>{snapshot.launchReadiness.blockers}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Warnings</Text>
            <Text style={styles.factValue}>{snapshot.launchReadiness.warnings}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Required complete</Text>
            <Text style={styles.factValue}>
              {snapshot.launchReadiness.completedRequiredSteps}/
              {snapshot.launchReadiness.requiredSteps}
            </Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Attention gates</Text>
            <Text style={styles.factValue}>{launchAttentionChecks.length}</Text>
          </View>
        </View>
        {launchAttentionChecks.slice(0, 6).map((check) => (
          <View key={check.id} style={styles.actionRow}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{check.title}</Text>
              <Text style={styles.rowMeta}>{check.message}</Text>
              {check.evidence ? <Text style={styles.rowMeta}>{check.evidence}</Text> : null}
            </View>
            <View style={styles.rowActions}>
              <StatusPill
                label={titleCase(check.status)}
                tone={launchCheckTone(check.status)}
              />
              <StatusPill label={titleCase(check.category.replace(/_/g, " "))} />
            </View>
          </View>
        ))}
        {!launchAttentionChecks.length ? (
          <Text style={styles.body}>All launch readiness gates are clear.</Text>
        ) : null}
        {launchWarnings.length ? (
          <Text style={styles.body}>
            Warning gates can launch with owner acknowledgement; blockers must be resolved first.
          </Text>
        ) : null}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Launch Approval Gate</Text>
          <StatusPill
            label={titleCase(launchApprovalStatus.replace(/_/g, " "))}
            tone={launchApprovalTone(launchApprovalStatus)}
          />
        </View>
        <View style={styles.signalGrid}>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Critical risks</Text>
            <Text style={styles.factValue}>{launchApprovalGate?.criticalRisks ?? criticalRisks}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Launch blockers</Text>
            <Text style={styles.factValue}>
              {launchApprovalGate?.launchBlockers ?? snapshot.launchReadiness.blockers}
            </Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Remediation actions</Text>
            <Text style={styles.factValue}>{launchApprovalGate?.remediationActions ?? 0}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Warning gates</Text>
            <Text style={styles.factValue}>
              {launchApprovalGate?.warnings ?? snapshot.launchReadiness.warnings}
            </Text>
          </View>
        </View>
        <View style={styles.factItem}>
          <ShieldAlert size={16} color={colors.primaryDark} />
          <View style={styles.rowCopy}>
            <Text style={styles.factLabel}>Required approvers</Text>
            <Text style={styles.factValue}>{requiredLaunchApprovers}</Text>
          </View>
        </View>
        {launchApprovalGate?.requirements.map((requirement) => (
          <View key={requirement.id} style={styles.actionRow}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{requirement.label}</Text>
              <Text style={styles.rowMeta}>{requirement.message}</Text>
              {requirement.evidence ? <Text style={styles.rowMeta}>{requirement.evidence}</Text> : null}
            </View>
            <View style={styles.rowActions}>
              <StatusPill
                label={titleCase(requirement.status.replace(/_/g, " "))}
                tone={launchRequirementTone(requirement.status)}
              />
              <StatusPill label={titleCase(requirement.ownerRole.replace(/_/g, " "))} />
            </View>
          </View>
        ))}
        {!launchApprovalGate ? (
          <Text style={styles.body}>Launch approval evidence is loading.</Text>
        ) : null}
        <View style={styles.buttonRow}>
          <PrimaryButton
            label="Create Remediation Plan"
            variant="secondary"
            icon={<ClipboardList size={18} color={colors.primaryDark} />}
            disabled={isSaving || !topEnterpriseRisks.length}
            style={styles.flexButton}
            onPress={() => void createRiskPlan()}
          />
          <PrimaryButton
            label="Create Gate Work Orders"
            variant="secondary"
            icon={<ClipboardList size={18} color={colors.primaryDark} />}
            disabled={isSaving || !openLaunchApprovalRequirements.length}
            style={styles.flexButton}
            onPress={() => void createLaunchGateWorkOrders()}
          />
          <PrimaryButton
            label={
              launchEvidencePacket?.ownerSignOff.status === "signed_off"
                ? "Approval Hardened"
                : "Harden Launch Approval"
            }
            variant="secondary"
            disabled={
              isSaving ||
              !launchApprovalGate ||
              launchEvidencePacket?.ownerSignOff.status === "signed_off"
            }
            style={styles.flexButton}
            onPress={() => void hardenLaunchApprovalGate()}
          />
          <PrimaryButton
            label={
              launchEvidencePacket?.ownerSignOff.status === "signed_off"
                ? "Signed Off"
                : "Sign Off Launch"
            }
            disabled={
              isSaving ||
              !launchApprovalGate ||
              launchApprovalGate.status === "blocked" ||
              launchEvidencePacket?.ownerSignOff.status === "signed_off"
            }
            style={styles.flexButton}
            onPress={() => void signOffLaunchApprovalGate()}
          />
        </View>
        {launchApprovalGate?.recommendedActions[0] ? (
          <Text style={styles.body}>{launchApprovalGate.recommendedActions[0]}</Text>
        ) : null}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Launch Work Order Queue</Text>
          <StatusPill
            label={`${blockedWorkOrders} blocked`}
            tone={blockedWorkOrders || breachedWorkOrders ? "danger" : overdueWorkOrders ? "warning" : "success"}
          />
        </View>
        <Text style={styles.body}>
          Scope:{" "}
          {launchWorkOrderQueue?.visibleScope === "organization_unit"
            ? launchWorkOrderQueue.visibleOrganizationUnitName ?? "Organization unit"
            : "Tenant-wide"}{" "}
          - {launchWorkOrderQueue?.canManageAll ? "full launch operations" : "scoped launch operations"}
        </Text>
        <Text style={styles.sectionLabel}>SLA policy</Text>
        <View style={styles.signalGrid}>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Due soon</Text>
            <Text style={styles.factValue}>{launchPolicy.dueSoonHours}h</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Escalate after</Text>
            <Text style={styles.factValue}>{launchPolicy.escalateOverdueHours}h</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Auto review</Text>
            <Text style={styles.factValue}>{launchPolicy.autoReviewEnabled ? "On" : "Off"}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Notifications</Text>
            <Text style={styles.factValue}>
              {launchPolicy.notifyOnDueSoon && launchPolicy.notifyOnOverdue
                ? "All"
                : launchPolicy.notifyOnOverdue
                  ? "Overdue"
                  : "Limited"}
            </Text>
          </View>
        </View>
        <View style={styles.buttonRow}>
          <PrimaryButton
            label={launchPolicy.autoReviewEnabled ? "Pause Auto Review" : "Enable Auto Review"}
            variant="secondary"
            disabled={isSaving}
            style={styles.flexButton}
            onPress={() =>
              void updateLaunchPolicy(
                { autoReviewEnabled: !launchPolicy.autoReviewEnabled },
                launchPolicy.autoReviewEnabled
                  ? "Launch SLA auto review was paused."
                  : "Launch SLA auto review was enabled."
              )
            }
          />
          <PrimaryButton
            label="12h SLA"
            variant="secondary"
            disabled={isSaving}
            style={styles.flexButton}
            onPress={() =>
              void updateLaunchPolicy(
                { dueSoonHours: 12, escalateOverdueHours: 12 },
                "Launch SLA policy was tightened to 12 hours."
              )
            }
          />
          <PrimaryButton
            label="Default 24h"
            variant="ghost"
            disabled={isSaving}
            style={styles.flexButton}
            onPress={() =>
              void updateLaunchPolicy(
                { dueSoonHours: 24, escalateOverdueHours: 24 },
                "Launch SLA policy was restored to 24 hours."
              )
            }
          />
          <PrimaryButton
            label="6h Timeout Policy"
            variant="secondary"
            disabled={isSaving}
            style={styles.flexButton}
            onPress={() =>
              void updateLaunchPolicy(
                {
                  dueSoonHours: 6,
                  escalateOverdueHours: 6,
                  autoReviewEnabled: true,
                  notifyOnDueSoon: true,
                  notifyOnOverdue: true
                },
                "Launch timeout policy was tightened to 6 hours with notifications."
              )
            }
          />
        </View>
        <Text style={styles.sectionLabel}>Monitor digest</Text>
        <View style={styles.signalGrid}>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Last run</Text>
            <Text style={styles.factValue}>
              {latestLaunchDigest ? formatShortDate(latestLaunchDigest.createdAt) : "None"}
            </Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Digest status</Text>
            <Text style={styles.factValue}>
              {latestLaunchDigest ? titleCase(latestLaunchDigest.status) : "Not run"}
            </Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Events</Text>
            <Text style={styles.factValue}>{latestLaunchDigest?.eventsCreated ?? 0}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Notifications</Text>
            <Text style={styles.factValue}>{latestLaunchDigest?.notificationsCreated ?? 0}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Escalated</Text>
            <Text style={styles.factValue}>{latestLaunchDigest?.escalated ?? 0}</Text>
          </View>
        </View>
        {latestLaunchDigest?.recommendedActions[0] ? (
          <Text style={styles.body}>{latestLaunchDigest.recommendedActions[0]}</Text>
        ) : null}
        {longOperationNotice ? (
          <View
            accessibilityLiveRegion="polite"
            accessibilityRole="summary"
            style={styles.operationNotice}
          >
            <Text style={styles.noticeTitle}>Long-running operation</Text>
            <Text style={styles.noticeText}>{longOperationNotice}</Text>
            <View style={styles.noticeActions}>
              <PrimaryButton
                accessibilityLabel="Cancel SLA Monitor Wait"
                label="Cancel SLA Monitor Wait"
                onPress={cancelLaunchMonitorWait}
                style={styles.noticeButton}
                variant="secondary"
              />
            </View>
          </View>
        ) : null}
        <View style={styles.buttonRow}>
          <PrimaryButton
            label={isSaving ? "Monitoring..." : "Run SLA Monitor"}
            variant={launchPolicy.autoReviewEnabled ? "secondary" : "danger"}
            disabled={isSaving}
            style={styles.flexButton}
            onPress={() => void runLaunchMonitor()}
          />
        </View>
        <View style={styles.signalGrid}>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Open</Text>
            <Text style={styles.factValue}>{launchWorkOrderQueue?.open ?? 0}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>In progress</Text>
            <Text style={styles.factValue}>{launchWorkOrderQueue?.inProgress ?? 0}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Overdue</Text>
            <Text style={styles.factValue}>{overdueWorkOrders}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>SLA breaches</Text>
            <Text style={styles.factValue}>{breachedWorkOrders}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Unassigned</Text>
            <Text style={styles.factValue}>{launchWorkOrderQueue?.unassigned ?? 0}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Max escalation</Text>
            <Text style={styles.factValue}>L{maxEscalationLevel}</Text>
          </View>
        </View>
        <View style={styles.buttonRow}>
          <PrimaryButton
            label={isSaving ? "Reviewing..." : "Run SLA Review"}
            variant={launchWorkOrderQueue?.slaReviewRecommended ? "danger" : "secondary"}
            disabled={isSaving}
            style={styles.flexButton}
            onPress={() => void runLaunchSlaReview()}
          />
        </View>
        <View style={styles.chipRow}>
          {workOrderFilters.map((filter) => (
            <SelectChip
              key={filter}
              label={filter === "visible" ? "All visible" : titleCase(filter)}
              selected={workOrderFilter === filter}
              onPress={() => setWorkOrderFilter(filter)}
            />
          ))}
        </View>
        {launchWorkOrders.slice(0, 5).map((workOrder) => (
          <View key={workOrder.id} style={styles.actionRow}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{workOrder.title}</Text>
              <Text style={styles.rowMeta}>
                {workOrder.organizationUnitName} - {titleCase(workOrder.category.replace(/_/g, " "))} - due{" "}
                {formatShortDate(workOrder.dueAt)}
              </Text>
              <Text style={styles.rowMeta}>
                Owner: {workOrder.ownerName ?? "Unassigned"} - priority {titleCase(workOrder.priority)}
              </Text>
              {workOrder.sourcePolicyViolationId ? (
                <Text style={styles.rowMeta}>
                  Policy remediation source: {workOrder.sourcePolicyViolationId}
                </Text>
              ) : null}
              <Text style={styles.rowMeta}>
                SLA: {titleCase((workOrder.slaStatus ?? "on_track").replace(/_/g, " "))}
                {workOrder.slaBreachedAt ? ` - breached ${formatShortDate(workOrder.slaBreachedAt)}` : ""}
              </Text>
              {workOrder.assignmentHistory?.[0] ? (
                <Text style={styles.rowMeta}>
                  Last assignment: {workOrder.assignmentHistory[0].nextOwnerName} by{" "}
                  {workOrder.assignmentHistory[0].actorName}
                </Text>
              ) : null}
              {workOrder.escalationHistory?.[0] ? (
                <Text style={styles.rowMeta}>
                  Escalation L{workOrder.escalationHistory[0].level}:{" "}
                  {workOrder.escalationHistory[0].reason}
                </Text>
              ) : null}
              {workOrder.slaEvents?.[0] ? (
                <Text style={styles.rowMeta}>
                  SLA event: {titleCase(workOrder.slaEvents[0].type.replace(/_/g, " "))} by{" "}
                  {workOrder.slaEvents[0].actorName}
                </Text>
              ) : null}
              <Text style={styles.rowMeta}>{workOrder.description}</Text>
            </View>
            <View style={styles.rowActions}>
              <StatusPill
                label={titleCase(workOrder.status.replace(/_/g, " "))}
                tone={workOrderTone(workOrder.status)}
              />
              <View style={styles.smallButtonRow}>
                {!workOrder.ownerUserId ? (
                  <PrimaryButton
                    label="Assign me"
                    variant="ghost"
                    disabled={isSaving}
                    style={styles.smallButton}
                    onPress={() => void assignWorkOrderToMe(workOrder.id)}
                  />
                ) : null}
                {workOrder.status === "open" || workOrder.status === "blocked" ? (
                  <PrimaryButton
                    label="Start"
                    variant="ghost"
                    disabled={isSaving}
                    style={styles.smallButton}
                    onPress={() => void updateWorkOrderStatus(workOrder.id, "in_progress")}
                  />
                ) : null}
                {workOrder.status !== "blocked" && workOrder.status !== "completed" ? (
                  <PrimaryButton
                    label="Block"
                    variant="danger"
                    disabled={isSaving}
                    style={styles.smallButton}
                    onPress={() => void updateWorkOrderStatus(workOrder.id, "blocked")}
                  />
                ) : null}
                {workOrder.status !== "completed" ? (
                  <PrimaryButton
                    label="Complete"
                    variant="ghost"
                    disabled={isSaving}
                    style={styles.smallButton}
                    onPress={() => void updateWorkOrderStatus(workOrder.id, "completed")}
                  />
                ) : null}
              </View>
            </View>
          </View>
        ))}
        {!launchWorkOrders.length ? (
          <Text style={styles.body}>No launch work orders match this filter.</Text>
        ) : null}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Review Task Queue</Text>
          <StatusPill
            label={`${reviewTaskQueue?.overdue ?? overdueReviewTasks.length} overdue`}
            tone={(reviewTaskQueue?.overdue ?? overdueReviewTasks.length) ? "danger" : "success"}
          />
        </View>
        <View style={styles.signalGrid}>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Open</Text>
            <Text style={styles.factValue}>
              {reviewTaskQueue?.open ?? activeReviewTasks.filter((task) => task.status === "open").length}
            </Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>In progress</Text>
            <Text style={styles.factValue}>{reviewTaskQueue?.inProgress ?? 0}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Urgent</Text>
            <Text style={styles.factValue}>
              {reviewTaskQueue?.urgent ??
                activeReviewTasks.filter((task) => task.priority === "urgent").length}
            </Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Average age</Text>
            <Text style={styles.factValue}>{reviewTaskQueue?.averageHoursOpen ?? 0}h</Text>
          </View>
        </View>
        {activeReviewTasks.slice(0, 5).map((task) => (
          <View key={task.id} style={styles.actionRow}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{task.title}</Text>
              <Text style={styles.rowMeta}>
                {titleCase(task.approvalRequestType.replace(/_/g, " "))} - due{" "}
                {formatShortDate(task.dueAt)} - {task.organizationUnitName ?? "Tenant scope"}
              </Text>
            </View>
            <View style={styles.rowActions}>
              <StatusPill
                label={titleCase(task.status.replace(/_/g, " "))}
                tone={reviewTaskTone(task.status, task.priority)}
              />
              <StatusPill
                label={`${titleCase(task.priority)} priority`}
                tone={reviewTaskTone(task.status, task.priority)}
              />
            </View>
          </View>
        ))}
        {!activeReviewTasks.length ? (
          <Text style={styles.body}>No curriculum reviews are waiting.</Text>
        ) : null}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>AI Governance</Text>
          <StatusPill
            label={`${aiBlocked} blocked`}
            tone={aiBlocked ? "danger" : aiNeedsReview ? "warning" : "success"}
          />
        </View>
        <View style={styles.signalGrid}>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Evaluated</Text>
            <Text style={styles.factValue}>{aiSafetySummary?.total ?? aiEvaluations.length}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Needs review</Text>
            <Text style={styles.factValue}>{aiNeedsReview}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Blocked</Text>
            <Text style={styles.factValue}>{aiBlocked}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>High risk</Text>
            <Text style={styles.factValue}>{aiHighRisk}</Text>
          </View>
        </View>
        {aiEvaluations.slice(0, 5).map((evaluation) => (
          <View key={evaluation.id} style={styles.actionRow}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{evaluation.resourceTitle}</Text>
              <Text style={styles.rowMeta}>
                {evaluation.gradeLevel} - {evaluation.subject} - {evaluation.resourceType}
              </Text>
              <Text style={styles.rowMeta}>
                Policy {evaluation.promptPolicyVersion} - {evaluation.inputFingerprint}
              </Text>
              {evaluation.flags[0] ? (
                <Text style={styles.rowMeta}>{evaluation.flags[0].message}</Text>
              ) : null}
            </View>
            <View style={styles.rowActions}>
              <StatusPill
                label={titleCase(evaluation.status.replace(/_/g, " "))}
                tone={aiSafetyTone(evaluation.status, evaluation.riskLevel)}
              />
              <StatusPill
                label={`${titleCase(evaluation.riskLevel)} risk`}
                tone={aiSafetyTone(evaluation.status, evaluation.riskLevel)}
              />
            </View>
          </View>
        ))}
        {!aiEvaluations.length ? (
          <Text style={styles.body}>No AI safety evaluations have been recorded.</Text>
        ) : null}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Enterprise Trust Evidence</Text>
          <StatusPill
            label={titleCase(trustStatus.replace(/_/g, " "))}
            tone={trustEvidenceTone(trustStatus)}
          />
        </View>
        <View style={styles.healthSummary}>
          <View style={styles.scoreBox}>
            <Text style={styles.scoreText}>{trustScore}</Text>
            <Text style={styles.scoreLabel}>Trust score</Text>
          </View>
          <View style={styles.factGrid}>
            <View style={styles.factItem}>
              <ShieldAlert size={16} color={colors.primaryDark} />
              <View style={styles.rowCopy}>
                <Text style={styles.factLabel}>Controls</Text>
                <Text style={styles.factValue}>
                  {trustMetControls}/{trustControls.length || 9} met
                </Text>
              </View>
            </View>
            <View style={styles.factItem}>
              <CheckCircle2 size={16} color={colors.primaryDark} />
              <View style={styles.rowCopy}>
                <Text style={styles.factLabel}>Audit chain</Text>
                <Text style={styles.factValue}>
                  {trustEvidencePacket
                    ? `${trustEvidencePacket.auditIntegrity.sealedEntries}/${trustEvidencePacket.auditIntegrity.totalEntries} sealed`
                    : auditIntegrityHelper}
                </Text>
              </View>
            </View>
          </View>
        </View>
        <View style={styles.signalGrid}>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Identity</Text>
            <Text style={styles.factValue}>
              {trustEvidencePacket
                ? `${trustEvidencePacket.identitySummary.enabledClaimMappings} mappings`
                : `${snapshot.ssoClaimMappings.filter((mapping) => mapping.status === "enabled").length} mappings`}
            </Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>IdP sync</Text>
            <Text style={styles.factValue}>
              {trustEvidencePacket?.identitySummary.latestDirectorySyncStatus
                ? titleCase(trustEvidencePacket.identitySummary.latestDirectorySyncStatus)
                : "Pending"}
            </Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Data requests</Text>
            <Text style={styles.factValue}>
              {trustEvidencePacket?.dataGovernanceSummary.openDataSubjectRequests ??
                snapshot.dataSubjectRequests.filter(
                  (request) => request.status === "open" || request.status === "in_review"
                ).length}{" "}
              open
            </Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Policy</Text>
            <Text style={styles.factValue}>
              {trustEvidencePacket?.policySummary.openViolations ?? openPolicyViolations.length} open
            </Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Incidents</Text>
            <Text style={styles.factValue}>
              {trustEvidencePacket?.operationsSummary.activeIncidents ?? incidentQueueSummary.active} active
            </Text>
          </View>
        </View>
        {trustControls.filter((control) => control.status !== "met").slice(0, 4).map((control) => (
          <View key={control.id} style={styles.actionRow}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{control.label}</Text>
              <Text style={styles.rowMeta}>{control.evidence.join(" - ")}</Text>
              {control.action ? <Text style={styles.rowMeta}>{control.action}</Text> : null}
            </View>
            <StatusPill
              label={titleCase(control.status.replace(/_/g, " "))}
              tone={trustEvidenceTone(control.status)}
            />
          </View>
        ))}
        {trustEvidencePacket?.recommendedActions.length ? (
          <>
            <Text style={styles.sectionLabel}>Trust actions</Text>
            {trustEvidencePacket.recommendedActions.slice(0, 3).map((action, index) => (
              <Text key={`trust-action-${index}`} style={styles.body}>
                - {action}
              </Text>
            ))}
          </>
        ) : null}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Incident Response Center</Text>
          <StatusPill
            label={`${incidentQueueSummary.active} active`}
            tone={incidentQueueSummary.breached || incidentQueueSummary.sev1 ? "danger" : incidentQueueSummary.active ? "warning" : "success"}
          />
        </View>
        <View style={styles.signalGrid}>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>SEV1</Text>
            <Text style={styles.factValue}>{incidentQueueSummary.sev1}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>SEV2</Text>
            <Text style={styles.factValue}>{incidentQueueSummary.sev2}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>SLA breach</Text>
            <Text style={styles.factValue}>{incidentQueueSummary.breached}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Postmortem</Text>
            <Text style={styles.factValue}>{incidentQueueSummary.postmortemRequired}</Text>
          </View>
        </View>

        {latestIncident ? (
          <View style={styles.actionRow}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{latestIncident.title}</Text>
              <Text style={styles.rowMeta}>
                {latestIncident.severity.toUpperCase()} - {titleCase(latestIncident.category.replace(/_/g, " "))} -{" "}
                {titleCase(latestIncident.status.replace(/_/g, " "))}
              </Text>
              <Text style={styles.rowMeta}>{latestIncident.impact}</Text>
              <Text style={styles.rowMeta}>
                Due {formatShortDate(latestIncident.dueAt)}
                {latestIncident.workOrderId ? ` - work order ${latestIncident.workOrderId}` : ""}
              </Text>
            </View>
            <View style={styles.rowActions}>
              <StatusPill
                label={titleCase((latestIncident.slaStatus ?? "on_track").replace(/_/g, " "))}
                tone={latestIncident.slaStatus === "breached" ? "danger" : latestIncident.slaStatus === "due_soon" ? "warning" : "neutral"}
              />
              <StatusPill label={latestIncident.ownerName ?? titleCase(latestIncident.ownerRole)} />
            </View>
          </View>
        ) : (
          <Text style={styles.body}>No enterprise incidents are open.</Text>
        )}

        {latestIncident?.runbookSteps.slice(0, 4).map((step) => (
          <View key={step.id} style={styles.actionRow}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{step.title}</Text>
              <Text style={styles.rowMeta}>
                {titleCase(step.ownerRole)} - due {formatShortDate(step.dueAt)}
              </Text>
              {step.evidence ? <Text style={styles.rowMeta}>{step.evidence}</Text> : null}
            </View>
            <StatusPill
              label={titleCase(step.status.replace(/_/g, " "))}
              tone={step.status === "blocked" ? "danger" : step.status === "completed" ? "success" : "neutral"}
            />
          </View>
        ))}

        <View style={styles.buttonRow}>
          <PrimaryButton
            label={isSaving ? "Logging..." : "Log Incident"}
            accessibilityLabel="Log enterprise incident from admin command center"
            disabled={isSaving}
            onPress={() => void openDemoIncident()}
            style={styles.flexButton}
          />
          <PrimaryButton
            label={isSaving ? "Updating..." : "Start Triage"}
            accessibilityLabel="Start latest enterprise incident triage"
            variant="secondary"
            disabled={isSaving || !latestIncident || latestIncident.status === "resolved"}
            onPress={() => void triageLatestIncident()}
            style={styles.flexButton}
          />
        </View>
        <View style={styles.buttonRow}>
          <PrimaryButton
            label={isSaving ? "Saving..." : "Complete Step"}
            accessibilityLabel="Complete latest enterprise incident runbook step"
            variant="secondary"
            disabled={isSaving || !latestIncident}
            onPress={() => void completeIncidentRunbookStep()}
            style={styles.flexButton}
          />
          <PrimaryButton
            label={isSaving ? "Resolving..." : "Resolve Incident"}
            accessibilityLabel="Resolve latest enterprise incident"
            variant="ghost"
            disabled={isSaving || !latestIncident || latestIncident.status === "resolved"}
            onPress={() => void resolveLatestIncident()}
            style={styles.flexButton}
          />
        </View>
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Customer Health & Renewal</Text>
          <StatusPill label={titleCase(tenantHealth.status)} tone={healthTone(tenantHealth.status)} />
        </View>
        <View style={styles.healthSummary}>
          <View style={styles.scoreBox}>
            <Text style={styles.scoreText}>{tenantHealth.score}</Text>
            <Text style={styles.scoreLabel}>Health score</Text>
          </View>
          <View style={styles.factGrid}>
            <View style={styles.factItem}>
              <CalendarClock size={16} color={colors.primaryDark} />
              <View style={styles.rowCopy}>
                <Text style={styles.factLabel}>Renewal</Text>
                <Text style={styles.factValue}>
                  {tenantHealth.daysToRenewal} days - {formatShortDate(tenantHealth.renewalAt)}
                </Text>
              </View>
            </View>
            <View style={styles.factItem}>
              <CheckCircle2 size={16} color={colors.primaryDark} />
              <View style={styles.rowCopy}>
                <Text style={styles.factLabel}>Last review</Text>
                <Text style={styles.factValue}>
                  {tenantHealth.reviewedAt
                    ? `${formatShortDate(tenantHealth.reviewedAt)} by ${tenantHealth.reviewedByName ?? "Admin"}`
                    : "Not reviewed yet"}
                </Text>
              </View>
            </View>
          </View>
        </View>
        <View style={styles.divider} />
        <Text style={styles.sectionLabel}>Renewal evidence packet</Text>
        <View style={styles.signalGrid}>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Readiness</Text>
            <Text style={styles.factValue}>
              {renewalEvidencePacket
                ? titleCase(renewalEvidencePacket.readinessStatus.replace(/_/g, " "))
                : titleCase(tenantHealth.status)}
            </Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Risk evidence</Text>
            <Text style={styles.factValue}>{renewalRiskCount}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Critical risk</Text>
            <Text style={styles.factValue}>{renewalCriticalRiskCount}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Remediation actions</Text>
            <Text style={styles.factValue}>{renewalRemediationActionCount}</Text>
          </View>
          <View style={styles.signalCard}>
            <Text style={styles.factLabel}>Policy remediation</Text>
            <Text style={styles.factValue}>{renewalPolicyOpenCount} open</Text>
          </View>
        </View>
        <Text style={styles.sectionLabel}>Recommended actions</Text>
        {tenantHealth.recommendedActions.length ? (
          tenantHealth.recommendedActions.map((action, index) => (
            <Text key={`tenant-health-action-${index}`} style={styles.body}>
              - {action}
            </Text>
          ))
        ) : (
          <Text style={styles.body}>No customer health actions are open.</Text>
        )}
        <View style={styles.signalGrid}>
          {tenantHealth.signals.map((signal) => (
            <View key={signal.id} style={styles.signalCard}>
              <View style={styles.panelHeader}>
                <Text style={styles.rowTitle}>{signal.label}</Text>
                <StatusPill label={titleCase(signal.status)} tone={signalTone(signal.status)} />
              </View>
              <Text style={styles.rowMeta}>{signal.message}</Text>
              <Text style={styles.rowMeta}>
                {signal.evidence ?? "No evidence"} - impact {signal.scoreImpact > 0 ? "+" : ""}
                {signal.scoreImpact}
              </Text>
            </View>
          ))}
        </View>
        <PrimaryButton
          label={isSaving ? "Reviewing..." : "Review Health"}
          variant="secondary"
          disabled={isSaving}
          onPress={() => void reviewHealth()}
        />
        <PrimaryButton
          label={isSaving ? "Hardening..." : "Harden Renewal Evidence"}
          variant="secondary"
          disabled={isSaving || renewalEvidencePacket?.readinessStatus === "ready"}
          onPress={() => void hardenRenewalEvidenceReadiness()}
        />
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Customer Success Plan</Text>
          <StatusPill label={`${openSuccessMilestones.length} open`} />
        </View>
        <View style={styles.factItem}>
          <ClipboardList size={16} color={colors.primaryDark} />
          <View style={styles.rowCopy}>
            <Text style={styles.factLabel}>{successPlan.ownerName}</Text>
            <Text style={styles.factValue}>
              {titleCase(successPlan.lifecycleStage)} stage - updated {formatShortDate(successPlan.updatedAt)}
            </Text>
          </View>
        </View>
        <Text style={styles.sectionLabel}>Goals</Text>
        {successPlan.goals.slice(0, 3).map((goal) => (
          <Text key={goal} style={styles.body}>
            - {goal}
          </Text>
        ))}
        {successPlan.milestones.map((milestone) => (
          <View key={milestone.id} style={styles.actionRow}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{milestone.title}</Text>
              <Text style={styles.rowMeta}>
                {titleCase(milestone.ownerRole)} - due {formatShortDate(milestone.dueAt)}
              </Text>
              {milestone.note ? <Text style={styles.rowMeta}>{milestone.note}</Text> : null}
            </View>
            <View style={styles.rowActions}>
              <StatusPill label={titleCase(milestone.status)} tone={milestoneTone(milestone.status)} />
              <View style={styles.smallButtonRow}>
                {milestone.status === "not_started" ? (
                  <PrimaryButton
                    label="Start"
                    variant="ghost"
                    disabled={isSaving}
                    style={styles.smallButton}
                    onPress={() => void updateMilestone(milestone.id, "in_progress")}
                  />
                ) : null}
                {milestone.status !== "completed" ? (
                  <PrimaryButton
                    label="Complete"
                    variant="ghost"
                    disabled={isSaving}
                    style={styles.smallButton}
                    onPress={() => void updateMilestone(milestone.id, "completed")}
                  />
                ) : null}
                {milestone.status !== "blocked" && milestone.status !== "completed" ? (
                  <PrimaryButton
                    label="Block"
                    variant="danger"
                    disabled={isSaving}
                    style={styles.smallButton}
                    onPress={() => void updateMilestone(milestone.id, "blocked")}
                  />
                ) : null}
              </View>
            </View>
          </View>
        ))}
        <PrimaryButton
          label={isSaving ? "Hardening..." : "Harden Adoption Readiness"}
          variant="secondary"
          disabled={isSaving || (!openSuccessMilestones.length && !notReadyAssignments.length)}
          onPress={() => void hardenCustomerSuccessAdoption()}
        />
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Action Queue</Text>
          <StatusPill
            label={`${activeNotifications.length + openRosterIssues.length + activeReviewTasks.length + activeWorkOrders.length + activeIncidents.length} items`}
          />
        </View>
        {activeNotifications.slice(0, 4).map((notification) => (
          <View key={notification.id} style={styles.actionRow}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{notification.title}</Text>
              <Text style={styles.rowMeta}>{notification.message}</Text>
            </View>
            <View style={styles.rowActions}>
              <StatusPill
                label={titleCase(notification.severity)}
                tone={notificationTone(notification.severity)}
              />
              <PrimaryButton
                label={notification.status === "unread" ? "Read" : "Resolve"}
                variant="secondary"
                disabled={isSaving}
                onPress={() =>
                  void updateAdminNotification({
                    id: notification.id,
                    status: notification.status === "unread" ? "read" : "resolved"
                  })
                }
              />
            </View>
          </View>
        ))}
        {openRosterIssues.slice(0, 4).map((issue) => (
          <View key={issue.id} style={styles.actionRow}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>
                {titleCase(issue.issue.level)} roster {issue.issue.rowType}
              </Text>
              <Text style={styles.rowMeta}>{issue.issue.message}</Text>
            </View>
            <PrimaryButton
              label="Resolve"
              variant="secondary"
              disabled={isSaving}
              onPress={() =>
                void updateRosterImportIssue({
                  id: issue.id,
                  status: "resolved",
                  resolutionNote: "Resolved from command center."
                })
              }
            />
          </View>
        ))}
        {!activeNotifications.length && !openRosterIssues.length ? (
          <Text style={styles.body}>No active admin actions.</Text>
        ) : null}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Operations</Text>
          <RefreshCw size={18} color={colors.textMuted} />
        </View>
        <View style={styles.buttonRow}>
          <PrimaryButton
            label={isSaving ? "Running..." : "Run Roster Sync"}
            disabled={isSaving || !latestSyncJob}
            icon={<RefreshCw size={18} color="#ffffff" />}
            style={styles.flexButton}
            onPress={() => void runLatestSync()}
          />
          <PrimaryButton
            label={isSaving ? "Exporting..." : "Export Audit"}
            variant="secondary"
            disabled={isSaving}
            icon={<Download size={18} color={colors.primaryDark} />}
            style={styles.flexButton}
            onPress={() => void exportAuditReport()}
          />
          <PrimaryButton
            label={isSaving ? "Exporting..." : "Export Launch Ops"}
            variant="secondary"
            disabled={isSaving}
            icon={<Download size={18} color={colors.primaryDark} />}
            style={styles.flexButton}
            onPress={() => void exportLaunchOperationsReport()}
          />
          <PrimaryButton
            label={isSaving ? "Exporting..." : "Export Renewal Evidence"}
            variant="secondary"
            disabled={isSaving}
            icon={<Download size={18} color={colors.primaryDark} />}
            style={styles.flexButton}
            onPress={() => void exportRenewalEvidenceReport()}
          />
          <PrimaryButton
            label={isSaving ? "Exporting..." : "Export Trust Bundle"}
            accessibilityLabel="Export trust evidence bundle from admin command center"
            variant="secondary"
            disabled={isSaving}
            icon={<Download size={18} color={colors.primaryDark} />}
            style={styles.flexButton}
            onPress={() => void exportTrustEvidenceReport()}
          />
          <PrimaryButton
            label={isSaving ? "Exporting..." : "Export Procurement Packet"}
            variant="secondary"
            disabled={isSaving}
            icon={<Download size={18} color={colors.primaryDark} />}
            style={styles.flexButton}
            onPress={() => void exportProcurementReadinessReport()}
          />
          <PrimaryButton
            label={isSaving ? "Exporting..." : "Export Evidence Bundle"}
            variant="secondary"
            disabled={isSaving}
            icon={<Download size={18} color={colors.primaryDark} />}
            style={styles.flexButton}
            onPress={() => void exportEnterpriseEvidenceBundle()}
          />
        </View>
        <View style={styles.chipRow}>
          {exportFormats.map((format) => (
            <SelectChip
              key={format}
              accessibilityLabel={`Admin export format ${format.toUpperCase()}`}
              label={format.toUpperCase()}
              selected={exportFormat === format}
              onPress={() => setExportFormat(format)}
            />
          ))}
        </View>
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Audit Search</Text>
          <StatusPill label={`${filteredAudit.length} shown`} />
        </View>
        <TextInput
          accessibilityLabel="Admin audit search"
          accessibilityHint="Searches command center audit entries by action, actor, entity, or request id."
          value={query}
          onChangeText={setQuery}
          placeholder="Search action, actor, entity, request..."
          placeholderTextColor={colors.textMuted}
          style={styles.input}
        />
        <View style={styles.chipRow}>
          {auditFilters.map((filter) => (
            <SelectChip
              key={filter}
              accessibilityLabel={`Admin audit filter ${titleCase(filter)}`}
              label={titleCase(filter)}
              selected={auditFilter === filter}
              onPress={() => setAuditFilter(filter)}
            />
          ))}
        </View>
        {filteredAudit.length ? (
          filteredAudit.map((entry) => (
            <View key={entry.id} style={styles.auditRow}>
              <View style={styles.rowCopy}>
                <Text style={styles.rowTitle}>{titleCase(entry.action.replace(/\./g, " "))}</Text>
                <Text style={styles.rowMeta}>
                  {entry.actorName} - {new Date(entry.createdAt).toLocaleString()}
                </Text>
                <Text style={styles.rowMeta}>
                  {entry.entityType} {entry.entityId ?? "n/a"} - {entry.requestId ?? "local"}
                </Text>
              </View>
              <StatusPill label={entry.actorRoles[0] ?? "actor"} />
            </View>
          ))
        ) : (
          <Text style={styles.body}>No audit events match this search.</Text>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.sm },
  compactHeader: { gap: spacing.xs },
  mark: {
    width: 46,
    height: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: colors.primarySoft
  },
  compactMark: {
    width: 36,
    height: 36
  },
  title: { ...typography.h1, color: colors.text },
  compactTitle: {
    fontSize: 24,
    lineHeight: 30
  },
  subtitle: { ...typography.body, color: colors.textMuted },
  compactSubtitle: {
    fontSize: 14,
    lineHeight: 20
  },
  notice: {
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  errorNotice: {
    borderColor: colors.danger,
    backgroundColor: colors.dangerSoft
  },
  successNotice: {
    borderColor: colors.success,
    backgroundColor: "#eef8f1"
  },
  operationNotice: {
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.amber,
    borderRadius: 8,
    backgroundColor: "#fff8e8",
    padding: spacing.md
  },
  noticeHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm
  },
  noticeTitle: { ...typography.label, color: colors.text },
  noticeText: { ...typography.body, color: colors.text },
  noticeActions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  noticeButton: { minWidth: 190 },
  metricGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  panel: {
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  panelHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm
  },
  panelTitle: { ...typography.h3, color: colors.text },
  healthSummary: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md
  },
  scoreBox: {
    width: 128,
    minHeight: 104,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.primarySoft
  },
  scoreText: { fontSize: 42, lineHeight: 48, fontWeight: "800", color: colors.primaryDark },
  scoreLabel: { ...typography.caption, color: colors.primaryDark },
  factGrid: { flex: 1, minWidth: 210, gap: spacing.sm },
  factItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md
  },
  factLabel: { ...typography.caption, color: colors.textMuted },
  factValue: { ...typography.label, color: colors.text },
  divider: { height: 1, backgroundColor: colors.border },
  sectionLabel: { ...typography.label, color: colors.text },
  signalGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  signalCard: {
    flex: 1,
    minWidth: 218,
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    padding: spacing.md
  },
  actionRow: {
    minHeight: 68,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  auditRow: {
    minHeight: 66,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  rowCopy: { flex: 1, gap: 3 },
  rowTitle: { ...typography.label, color: colors.text },
  rowMeta: { ...typography.caption, color: colors.textMuted },
  rowActions: { alignItems: "flex-end", gap: spacing.xs },
  buttonRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  smallButtonRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: spacing.xs
  },
  smallButton: { minHeight: 34, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  flexButton: { flex: 1, minWidth: 156 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    color: colors.text,
    paddingHorizontal: spacing.md,
    ...typography.body
  },
  body: { ...typography.body, color: colors.textMuted }
});
