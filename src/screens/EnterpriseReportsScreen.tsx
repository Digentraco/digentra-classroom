import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  Activity,
  BarChart3,
  Building2,
  CalendarClock,
  CheckCircle2,
  Download,
  ShieldAlert
} from "lucide-react-native";
import { EnterpriseStatusBanner } from "@/components/EnterpriseStatusBanner";
import { MetricCard } from "@/components/MetricCard";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Screen } from "@/components/Screen";
import { SelectChip } from "@/components/SelectChip";
import { StatusPill } from "@/components/StatusPill";
import { useEnterpriseStore } from "@/features/enterprise/enterpriseStore";
import { useEnterpriseHydration } from "@/features/enterprise/useEnterpriseHydration";
import {
  EnterpriseReportFormat,
  EnterpriseReportType,
  RenewalEvidenceReadinessStatus
} from "@/features/enterprise/types";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";
import { titleCase } from "@/utils/format";

const reportTypes: { label: string; value: EnterpriseReportType }[] = [
  { label: "Usage", value: "usage_summary" },
  { label: "Audit", value: "audit_activity" },
  { label: "Capacity", value: "capacity_planning" },
  { label: "Access Review", value: "access_review_evidence" },
  { label: "Renewal", value: "renewal_evidence" },
  { label: "Procurement", value: "procurement_readiness" }
];

const reportFormats: { label: string; value: EnterpriseReportFormat }[] = [
  { label: "JSON", value: "json" },
  { label: "CSV", value: "csv" }
];

function shortDate(value: string) {
  return new Date(value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric"
  });
}

function maxCount(items: { count: number }[]) {
  return Math.max(1, ...items.map((item) => item.count));
}

function readinessTone(status: RenewalEvidenceReadinessStatus) {
  if (status === "ready") {
    return "success" as const;
  }

  return status === "needs_attention" ? "warning" : "danger";
}

function severityTone(severity: "info" | "warning" | "critical") {
  if (severity === "critical") {
    return "danger" as const;
  }

  return severity === "warning" ? "warning" : "neutral";
}

interface FailedReportsAction {
  label: string;
  retry: () => void;
}

function ActivityRows({
  items,
  emptyLabel
}: {
  items: { label: string; count: number }[];
  emptyLabel: string;
}) {
  const max = maxCount(items);

  if (!items.length) {
    return <Text style={styles.body}>{emptyLabel}</Text>;
  }

  return (
    <View style={styles.activityList}>
      {items.map((item) => (
        <View key={item.label} style={styles.barRow}>
          <Text style={styles.barLabel}>{titleCase(item.label)}</Text>
          <View style={styles.barTrack}>
            <View style={[styles.barFill, { width: `${(item.count / max) * 100}%` }]} />
          </View>
          <Text style={styles.barValue}>{item.count}</Text>
        </View>
      ))}
    </View>
  );
}

export function EnterpriseReportsScreen() {
  const {
    snapshot,
    usageReport,
    renewalEvidencePacket,
    hydrate,
    loadUsageReport,
    loadRenewalEvidencePacket,
    loadAuditLog,
    createReportExport,
    isSaving,
    error,
    clearError
  } = useEnterpriseStore();
  const [reportType, setReportType] = useState<EnterpriseReportType>("usage_summary");
  const [format, setFormat] = useState<EnterpriseReportFormat>("json");
  const [localError, setLocalError] = useState<string>();
  const [successMessage, setSuccessMessage] = useState<string>();
  const [failedAction, setFailedAction] = useState<FailedReportsAction>();
  useEnterpriseHydration();

  useEffect(() => {
    void loadUsageReport();
    void loadRenewalEvidencePacket();
    void loadAuditLog();
  }, [loadAuditLog, loadRenewalEvidencePacket, loadUsageReport]);

  const report = usageReport;
  const renewalPacket = renewalEvidencePacket;
  const reportWindow = useMemo(() => {
    if (!report) {
      return "Last 30 days";
    }

    return `${shortDate(report.periodStart)} - ${shortDate(report.periodEnd)}`;
  }, [report]);

  function clearReportsMessageState() {
    clearError();
    setFailedAction(undefined);
    setLocalError(undefined);
    setSuccessMessage(undefined);
  }

  function reportsActionErrorMessage(actionError: unknown, fallback: string) {
    return actionError instanceof Error ? actionError.message : fallback;
  }

  async function runReportsMutation(
    label: string,
    fallbackMessage: string,
    action: () => Promise<string>
  ) {
    clearReportsMessageState();

    try {
      const message = await action();
      setSuccessMessage(message);
    } catch (actionError) {
      setLocalError(reportsActionErrorMessage(actionError, fallbackMessage));
      setFailedAction({
        label,
        retry: () => {
          void runReportsMutation(label, fallbackMessage, action);
        }
      });
    }
  }

  function refreshReportsReadModels() {
    clearReportsMessageState();
    void hydrate()
      .then(() => Promise.all([loadUsageReport(), loadRenewalEvidencePacket(), loadAuditLog()]));
  }

  async function exportReport() {
    await runReportsMutation("Create report export", "Report export failed.", async () => {
      await createReportExport({
        reportType,
        format,
        periodStart: report?.periodStart,
        periodEnd: report?.periodEnd
      });
      return "Report export was created.";
    });
  }

  async function exportRenewalEvidence() {
    await runReportsMutation(
      "Create renewal evidence export",
      "Renewal evidence export failed.",
      async () => {
        await createReportExport({
          reportType: "renewal_evidence",
          format,
          periodStart: renewalPacket?.periodStart ?? report?.periodStart,
          periodEnd: renewalPacket?.periodEnd ?? report?.periodEnd
        });
        setReportType("renewal_evidence");
        return "Renewal evidence packet export was created.";
      }
    );
  }

  const visibleStatusMessage = localError || error || successMessage;
  const hasVisibleError = Boolean(localError || error);

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.mark}>
          <BarChart3 size={24} color={colors.primaryDark} />
        </View>
        <Text style={styles.title}>Enterprise Reports</Text>
        <Text style={styles.subtitle}>
          District-ready reporting for usage, capacity, audit activity, and admin exports.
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
              {hasVisibleError ? "Reports action needs attention" : "Reports action completed"}
            </Text>
            {failedAction ? <StatusPill label={failedAction.label} tone="warning" /> : null}
          </View>
          <Text style={styles.noticeText}>{visibleStatusMessage}</Text>
          {hasVisibleError ? (
            <View style={styles.noticeActions}>
              {failedAction ? (
                <PrimaryButton
                  accessibilityLabel={`Retry last reports action: ${failedAction.label}`}
                  label="Retry Last Reports Action"
                  onPress={failedAction.retry}
                  style={styles.noticeButton}
                  variant="secondary"
                />
              ) : null}
              <PrimaryButton
                accessibilityLabel="Refresh enterprise reports read models"
                label="Refresh Enterprise Reports Data"
                onPress={refreshReportsReadModels}
                style={styles.noticeButton}
                variant={failedAction ? "ghost" : "secondary"}
              />
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={styles.metricGrid}>
        <MetricCard
          label="Audit events"
          value={report?.summary.auditEvents ?? 0}
          helper={reportWindow}
          icon={<Activity size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Open risks"
          value={report?.summary.openPolicyViolations ?? 0}
          helper={`${report?.summary.blockedPlanEvents ?? 0} blocked capacity events`}
          icon={<ShieldAlert size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Teacher seats"
          value={`${snapshot.planUsage.teacherSeatsUsed}/${snapshot.planUsage.teacherSeatLimit}`}
          helper={`${snapshot.planUsage.invitedTeacherSeats} invited`}
          icon={<Building2 size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Exports"
          value={snapshot.reportExports.length}
          helper="Admin report files"
          icon={<Download size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Renewal readiness"
          value={renewalPacket?.readinessScore ?? snapshot.tenantHealth.score}
          helper={renewalPacket ? titleCase(renewalPacket.readinessStatus) : "Loading evidence"}
          icon={<CalendarClock size={18} color={colors.primaryDark} />}
        />
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Renewal Evidence Packet</Text>
          <StatusPill
            label={renewalPacket ? titleCase(renewalPacket.readinessStatus) : "Loading"}
            tone={renewalPacket ? readinessTone(renewalPacket.readinessStatus) : "neutral"}
          />
        </View>
        {renewalPacket ? (
          <>
            <View style={styles.renewalSummary}>
              <View style={styles.scoreBox}>
                <Text style={styles.scoreText}>{renewalPacket.readinessScore}</Text>
                <Text style={styles.scoreLabel}>Readiness</Text>
              </View>
              <View style={styles.renewalFacts}>
                <View style={styles.factItem}>
                  <CalendarClock size={16} color={colors.primaryDark} />
                  <View style={styles.rowCopy}>
                    <Text style={styles.rowMeta}>Renewal date</Text>
                    <Text style={styles.rowTitle}>
                      {renewalPacket.daysToRenewal} days - {new Date(renewalPacket.renewalAt).toLocaleDateString()}
                    </Text>
                  </View>
                </View>
                <View style={styles.factItem}>
                  <CheckCircle2 size={16} color={colors.primaryDark} />
                  <View style={styles.rowCopy}>
                    <Text style={styles.rowMeta}>Evidence window</Text>
                    <Text style={styles.rowTitle}>
                      {shortDate(renewalPacket.periodStart)} - {shortDate(renewalPacket.periodEnd)}
                    </Text>
                  </View>
                </View>
                <View style={styles.factItem}>
                  <ShieldAlert size={16} color={colors.primaryDark} />
                  <View style={styles.rowCopy}>
                    <Text style={styles.rowMeta}>Policy remediation</Text>
                    <Text style={styles.rowTitle}>
                      {renewalPacket.policyRemediationEvidence.openViolations} open -{" "}
                      {renewalPacket.policyRemediationEvidence.completedWorkOrders} completed
                    </Text>
                  </View>
                </View>
                <View style={styles.factItem}>
                  <CheckCircle2 size={16} color={colors.primaryDark} />
                  <View style={styles.rowCopy}>
                    <Text style={styles.rowMeta}>Audit integrity</Text>
                    <Text style={styles.rowTitle}>
                      {renewalPacket.auditIntegrity.valid ? "Valid" : "Needs review"} -{" "}
                      {renewalPacket.auditIntegrity.sealedEntries}/{renewalPacket.auditIntegrity.totalEntries} sealed
                    </Text>
                  </View>
                </View>
              </View>
            </View>
            <View style={styles.sectionGrid}>
              <View style={styles.evidenceColumn}>
                <Text style={styles.sectionLabel}>Executive summary</Text>
                {renewalPacket.executiveSummary.map((item) => (
                  <Text key={item} style={styles.body}>- {item}</Text>
                ))}
              </View>
              <View style={styles.evidenceColumn}>
                <Text style={styles.sectionLabel}>Proof points</Text>
                {renewalPacket.proofPoints.slice(0, 5).map((item) => (
                  <Text key={item} style={styles.body}>- {item}</Text>
                ))}
              </View>
            </View>
            <View style={styles.sectionGrid}>
              <View style={styles.evidenceColumn}>
                <Text style={styles.sectionLabel}>Risks</Text>
                {renewalPacket.risks.length ? (
                  renewalPacket.risks.slice(0, 5).map((risk) => (
                    <View key={risk.id} style={styles.compactRow}>
                      <View style={styles.rowCopy}>
                        <Text style={styles.rowTitle}>{risk.label}</Text>
                        <Text style={styles.rowMeta}>{risk.message}</Text>
                      </View>
                      <StatusPill label={risk.severity} tone={severityTone(risk.severity)} />
                    </View>
                  ))
                ) : (
                  <Text style={styles.body}>No renewal risks are open.</Text>
                )}
              </View>
              <View style={styles.evidenceColumn}>
                <Text style={styles.sectionLabel}>Required actions</Text>
                {renewalPacket.requiredActions.length ? (
                  renewalPacket.requiredActions.slice(0, 5).map((item) => (
                    <Text key={item} style={styles.body}>- {item}</Text>
                  ))
                ) : (
                  <Text style={styles.body}>No renewal actions are required.</Text>
                )}
              </View>
            </View>
            <View style={styles.sectionGrid}>
              <View style={styles.evidenceColumn}>
                <Text style={styles.sectionLabel}>Policy remediation evidence</Text>
                <Text style={styles.body}>
                  {renewalPacket.policyRemediationEvidence.activeWorkOrders} active work order(s),{" "}
                  {renewalPacket.policyRemediationEvidence.resolvedViolations} resolved violation(s),{" "}
                  {renewalPacket.policyRemediationEvidence.unresolvedWithoutWorkOrder} without active owner.
                </Text>
                {renewalPacket.policyRemediationEvidence.items.length ? (
                  renewalPacket.policyRemediationEvidence.items.slice(0, 5).map((item) => (
                    <View key={item.violationId} style={styles.compactRow}>
                      <View style={styles.rowCopy}>
                        <Text style={styles.rowTitle}>
                          {titleCase(item.action.replace(".", " "))} - {titleCase(item.status)}
                        </Text>
                        <Text style={styles.rowMeta}>
                          {item.workOrderId
                            ? `WO ${item.workOrderId}: ${titleCase((item.workOrderStatus ?? "open").replace(/_/g, " "))}`
                            : "No active work order"}{" "}
                          - {item.reasons[0]}
                        </Text>
                      </View>
                      <StatusPill label={item.severity} tone={severityTone(item.severity)} />
                    </View>
                  ))
                ) : (
                  <Text style={styles.body}>No policy remediation evidence is recorded.</Text>
                )}
              </View>
              <View style={styles.evidenceColumn}>
                <Text style={styles.sectionLabel}>Audit integrity evidence</Text>
                <Text style={styles.body}>
                  {renewalPacket.auditIntegrity.valid
                    ? `${renewalPacket.auditIntegrity.sealedEntries}/${renewalPacket.auditIntegrity.totalEntries} audit event(s) are sealed in the hash chain.`
                    : renewalPacket.auditIntegrity.firstInvalidReason ?? "Audit integrity needs review."}
                </Text>
                {renewalPacket.auditIntegrity.latestHash ? (
                  <Text style={styles.rowMeta}>
                    Latest hash: {renewalPacket.auditIntegrity.latestHash.slice(0, 16)}...
                  </Text>
                ) : null}
              </View>
            </View>
            <PrimaryButton
              accessibilityLabel={`Create renewal evidence export as ${format.toUpperCase()}`}
              label={isSaving ? "Creating..." : "Create Renewal Evidence Export"}
              variant="secondary"
              icon={<Download size={18} color={colors.primaryDark} />}
              disabled={isSaving}
              onPress={() => void exportRenewalEvidence()}
            />
          </>
        ) : (
          <Text style={styles.body}>Loading renewal evidence...</Text>
        )}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Export Report</Text>
          <StatusPill label={reportWindow} />
        </View>
        <View style={styles.chipGroup}>
          {reportTypes.map((option) => (
            <SelectChip
              key={option.value}
              accessibilityLabel={`Select report type ${option.label}`}
              label={option.label}
              selected={reportType === option.value}
              onPress={() => setReportType(option.value)}
            />
          ))}
        </View>
        <View style={styles.chipGroup}>
          {reportFormats.map((option) => (
            <SelectChip
              key={option.value}
              accessibilityLabel={`Select report export format ${option.label}`}
              label={option.label}
              selected={format === option.value}
              onPress={() => setFormat(option.value)}
            />
          ))}
        </View>
        <PrimaryButton
          accessibilityLabel={`Create ${titleCase(reportType)} report export as ${format.toUpperCase()}`}
          label={isSaving ? "Creating..." : "Create Export"}
          onPress={exportReport}
          disabled={isSaving}
        />
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Executive Summary</Text>
          <Activity size={18} color={colors.textMuted} />
        </View>
        <Text style={styles.body}>
          {report
            ? `${report.summary.resourcesGenerated} resources and ${report.summary.pdfExports} PDF exports this month, with ${report.summary.approvalQueueCount} pending approvals.`
            : "Loading report summary..."}
        </Text>
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Action Activity</Text>
          <StatusPill label="audit" />
        </View>
        <ActivityRows
          items={report?.actionActivity ?? []}
          emptyLabel="No audit events in the selected reporting window."
        />
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Recent Audit Drill-down</Text>
          <StatusPill label={`${report?.recentAudit.length ?? 0} events`} />
        </View>
        {report?.recentAudit.length ? (
          report.recentAudit.map((entry) => (
            <View key={entry.id} style={styles.drillRow}>
              <View style={styles.rowCopy}>
                <Text style={styles.rowTitle}>{titleCase(entry.action.replace(/\./g, " "))}</Text>
                <Text style={styles.rowMeta}>
                  {entry.actorName} - {new Date(entry.createdAt).toLocaleString()}
                </Text>
                <Text style={styles.rowMeta}>
                  {entry.entityType} {entry.entityId ?? "n/a"} - Request {entry.requestId ?? "local"}
                </Text>
              </View>
              <StatusPill label={entry.actorRoles[0] ?? "actor"} />
            </View>
          ))
        ) : (
          <Text style={styles.body}>No recent audit events in this window.</Text>
        )}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Policy Violation Drill-down</Text>
          <StatusPill label={`${report?.recentPolicyViolations.length ?? 0} risks`} />
        </View>
        {report?.recentPolicyViolations.length ? (
          report.recentPolicyViolations.map((violation) => (
            <View key={violation.id} style={styles.drillRow}>
              <View style={styles.rowCopy}>
                <Text style={styles.rowTitle}>{titleCase(violation.action.replace(/\./g, " "))}</Text>
                <Text style={styles.rowMeta}>{violation.reasons.join(" ")}</Text>
                <Text style={styles.rowMeta}>
                  {violation.actorName} - {new Date(violation.createdAt).toLocaleString()}
                </Text>
                {violation.resolutionNote ? (
                  <Text style={styles.rowMeta}>Resolution: {violation.resolutionNote}</Text>
                ) : null}
              </View>
              <StatusPill
                label={violation.status}
                tone={
                  violation.status === "resolved"
                    ? "success"
                    : violation.severity === "critical"
                      ? "danger"
                      : "warning"
                }
              />
            </View>
          ))
        ) : (
          <Text style={styles.body}>No policy violations in this reporting window.</Text>
        )}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Role Activity</Text>
          <StatusPill label="rbac" />
        </View>
        <ActivityRows
          items={report?.roleActivity ?? []}
          emptyLabel="No role activity in the selected reporting window."
        />
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Capacity Planning</Text>
          <Building2 size={18} color={colors.textMuted} />
        </View>
        {snapshot.planUsage.organizationUsage.map((usage) => (
          <View key={usage.organizationUnitId} style={styles.capacityRow}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{usage.organizationUnitName}</Text>
              <Text style={styles.rowMeta}>
                {usage.teacherSeatsUsed}/{usage.teacherSeatLimit} seats - {usage.studentsUsed}/
                {usage.studentLimit} students
              </Text>
            </View>
            <StatusPill
              label={
                usage.teacherSeatsUsed >= usage.teacherSeatLimit ||
                usage.studentsUsed >= usage.studentLimit
                  ? "at limit"
                  : "healthy"
              }
              tone={
                usage.teacherSeatsUsed >= usage.teacherSeatLimit ||
                usage.studentsUsed >= usage.studentLimit
                  ? "danger"
                  : "success"
              }
            />
          </View>
        ))}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Recent Report Exports</Text>
          <Download size={18} color={colors.textMuted} />
        </View>
        {snapshot.reportExports.length ? (
          snapshot.reportExports.slice(0, 5).map((item) => (
            <View key={item.id} style={styles.exportRow}>
              <View style={styles.rowCopy}>
                <Text style={styles.rowTitle}>{titleCase(item.reportType)}</Text>
                <Text style={styles.rowMeta}>
                  {item.format.toUpperCase()} - {item.recordCount} records
                </Text>
              </View>
              <StatusPill label={item.status} tone="success" />
            </View>
          ))
        ) : (
          <Text style={styles.body}>No report exports yet.</Text>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.sm },
  mark: {
    width: 46,
    height: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: colors.primarySoft
  },
  title: { ...typography.h1, color: colors.text },
  subtitle: { ...typography.body, color: colors.textMuted },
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
    backgroundColor: "#eaf7ed"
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
  noticeButton: { minWidth: 210 },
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
  renewalSummary: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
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
  renewalFacts: { flex: 1, minWidth: 220, gap: spacing.sm },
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
  sectionGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  evidenceColumn: {
    flex: 1,
    minWidth: 240,
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    padding: spacing.md
  },
  sectionLabel: { ...typography.label, color: colors.text },
  compactRow: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm
  },
  chipGroup: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  activityList: { gap: spacing.sm },
  barRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm
  },
  barLabel: { ...typography.caption, width: 116, color: colors.text },
  barTrack: {
    flex: 1,
    height: 10,
    overflow: "hidden",
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted
  },
  barFill: {
    height: "100%",
    borderRadius: 8,
    backgroundColor: colors.primary
  },
  barValue: {
    ...typography.caption,
    width: 28,
    textAlign: "right",
    color: colors.textMuted
  },
  capacityRow: {
    minHeight: 62,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  exportRow: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  drillRow: {
    minHeight: 64,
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
  body: { ...typography.body, color: colors.textMuted }
});
