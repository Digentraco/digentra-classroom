import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Download,
  Rocket,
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
  ImplementationChecklistItem,
  ImplementationStepCategory,
  ImplementationStepStatus,
  LaunchReadinessCheckStatus
} from "@/features/enterprise/types";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";
import { titleCase } from "@/utils/format";

const statusOptions: ImplementationStepStatus[] = [
  "not_started",
  "in_progress",
  "blocked",
  "completed"
];

const categoryOrder: ImplementationStepCategory[] = [
  "tenant_setup",
  "identity_security",
  "organization",
  "roster",
  "billing",
  "data_governance",
  "lms",
  "training"
];

function statusTone(status: ImplementationStepStatus) {
  if (status === "completed") {
    return "success" as const;
  }

  if (status === "blocked") {
    return "danger" as const;
  }

  return status === "in_progress" ? "warning" : "neutral";
}

function readinessTone(status: LaunchReadinessCheckStatus) {
  if (status === "passed") {
    return "success" as const;
  }

  return status === "blocked" ? "danger" : "warning";
}

function launchEvidenceTone(status?: string) {
  if (status === "signed_off" || status === "ready_for_signoff") {
    return "success" as const;
  }

  return status === "warning_ack_required" ? "warning" : "danger";
}

function dueLabel(item: ImplementationChecklistItem) {
  if (!item.dueAt) {
    return "No due date";
  }

  return new Date(item.dueAt).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric"
  });
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Implementation step update failed.";
}

export function ImplementationChecklistScreen() {
  const {
    snapshot,
    auditLog,
    launchEvidencePacket,
    updateImplementationStep,
    activateTenantLaunch,
    signOffTenantLaunch,
    createReportExport,
    loadAuditLog,
    loadImplementationReadiness,
    loadLaunchEvidencePacket,
    isSaving,
    error,
    clearError
  } = useEnterpriseStore();
  const [selectedCategory, setSelectedCategory] = useState<ImplementationStepCategory | "all">(
    "all"
  );
  const [selectedStepId, setSelectedStepId] = useState<string>();
  const [blockerNote, setBlockerNote] = useState("");
  const [acknowledgeWarnings, setAcknowledgeWarnings] = useState(false);
  const [signOffWarningsAcknowledged, setSignOffWarningsAcknowledged] = useState(false);
  const [signOffCriticalRisksAcknowledged, setSignOffCriticalRisksAcknowledged] = useState(false);
  const [signOffNote, setSignOffNote] = useState("");
  const [localError, setLocalError] = useState<string>();
  const [successMessage, setSuccessMessage] = useState<string>();
  useEnterpriseHydration();

  useEffect(() => {
    void loadAuditLog();
    void loadImplementationReadiness();
    void loadLaunchEvidencePacket();
  }, [loadAuditLog, loadImplementationReadiness, loadLaunchEvidencePacket]);

  const checklist = snapshot.implementationChecklist;
  const summary = snapshot.implementationSummary;
  const readiness = snapshot.launchReadiness;
  const visibleChecklist = useMemo(
    () =>
      selectedCategory === "all"
        ? checklist
        : checklist.filter((item) => item.category === selectedCategory),
    [checklist, selectedCategory]
  );
  const implementationAudit = useMemo(
    () =>
      auditLog
        .filter(
          (entry) =>
            entry.action === "implementation.step.updated" ||
            entry.action === "tenant.launch.blocked" ||
            entry.action === "tenant.launch.warning_acknowledgement_required" ||
            entry.action === "tenant.launch.activated" ||
            entry.action === "tenant.launch.signed_off"
        )
        .slice(0, 5),
    [auditLog]
  );
  const blockingChecks = useMemo(
    () =>
      readiness.checks.filter((check) => check.blocking && check.status === "blocked"),
    [readiness.checks]
  );
  const warningChecks = useMemo(
    () => readiness.checks.filter((check) => check.status === "warning"),
    [readiness.checks]
  );
  const canActivate =
    readiness.ready && (warningChecks.length === 0 || acknowledgeWarnings);
  const approvalGate = launchEvidencePacket?.approvalGate;
  const criticalRiskAckRequired =
    (approvalGate?.criticalRisks ?? 0) > 0 &&
    launchEvidencePacket?.ownerSignOff.status !== "signed_off";
  const signOffReady =
    launchEvidencePacket?.ownerSignOff.status === "ready" &&
    approvalGate?.status !== "blocked" &&
    snapshot.tenant.status === "active" &&
    readiness.ready &&
    (readiness.warnings === 0 || signOffWarningsAcknowledged) &&
    (!criticalRiskAckRequired || signOffCriticalRisksAcknowledged);

  async function updateStep(item: ImplementationChecklistItem, status: ImplementationStepStatus) {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    if (status === "blocked" && !blockerNote.trim() && selectedStepId === item.id) {
      setLocalError("Add a blocker note before marking this step blocked.");
      return;
    }

    try {
      await updateImplementationStep({
        id: item.id,
        status,
        blockerNote: selectedStepId === item.id ? blockerNote : undefined
      });
      setSelectedStepId(undefined);
      setBlockerNote("");
      setSuccessMessage(`${item.title} was updated.`);
    } catch (error) {
      setLocalError(errorText(error));
    }
  }

  async function activateLaunch() {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    if (warningChecks.length && !acknowledgeWarnings) {
      setLocalError("Acknowledge launch warning gates before activating this tenant.");
      return;
    }

    try {
      await activateTenantLaunch({
        acknowledgeWarnings: warningChecks.length > 0 && acknowledgeWarnings
      });
      setSuccessMessage("Tenant is active. Enterprise launch gate is complete.");
    } catch (error) {
      setLocalError(errorText(error));
    }
  }

  async function signOffLaunch() {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    if (readiness.warnings && !signOffWarningsAcknowledged) {
      setLocalError("Acknowledge launch warnings before owner sign-off.");
      return;
    }

    if (criticalRiskAckRequired && !signOffCriticalRisksAcknowledged) {
      setLocalError("Acknowledge critical enterprise risks before owner sign-off.");
      return;
    }

    try {
      await signOffTenantLaunch({
        acknowledgeWarnings: readiness.warnings > 0 && signOffWarningsAcknowledged,
        acknowledgeCriticalRisks: criticalRiskAckRequired && signOffCriticalRisksAcknowledged,
        note: signOffNote
      });
      setSignOffNote("");
      setSignOffCriticalRisksAcknowledged(false);
      setSuccessMessage("Launch owner sign-off is recorded and customer success handoff is active.");
    } catch (error) {
      setLocalError(errorText(error));
    }
  }

  async function createLaunchEvidenceExport() {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      await createReportExport({
        reportType: "launch_evidence",
        format: "json"
      });
      setSuccessMessage("Launch evidence export was created.");
    } catch (error) {
      setLocalError(errorText(error));
    }
  }

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.mark}>
          <ClipboardList size={24} color={colors.primaryDark} />
        </View>
        <Text style={styles.title}>Implementation</Text>
        <Text style={styles.subtitle}>
          Rollout checklist for tenant setup, security, roster, billing, governance, LMS, and training.
        </Text>
      </View>

      <EnterpriseStatusBanner />

      {(localError || error || successMessage) ? (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>{localError || error || successMessage}</Text>
        </View>
      ) : null}

      <View style={styles.metricGrid}>
        <MetricCard
          label="Complete"
          value={`${summary.percentComplete}%`}
          helper={`${summary.completed}/${summary.total} steps`}
          icon={<CheckCircle2 size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Required left"
          value={summary.requiredRemaining}
          helper={summary.nextMilestone ?? "Ready for launch"}
          icon={<Clock3 size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Blocked"
          value={summary.blocked}
          helper="Needs admin attention"
          icon={<ShieldAlert size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Tenant phase"
          value={snapshot.tenant.status === "implementation" ? "Rollout" : titleCase(snapshot.tenant.status)}
          helper={`${titleCase(snapshot.tenant.status)} - ${snapshot.tenant.plan}`}
          icon={<ClipboardList size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Launch gate"
          value={readiness.ready ? "Ready" : `${readiness.blockers} blockers`}
          helper={`${readiness.warnings} warnings`}
          icon={
            readiness.ready ? (
              <Rocket size={18} color={colors.primaryDark} />
            ) : (
              <AlertTriangle size={18} color={colors.danger} />
            )
          }
        />
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <View style={styles.rowCopy}>
            <Text style={styles.panelTitle}>Launch Readiness</Text>
            <Text style={styles.body}>
              {readiness.completedRequiredSteps}/{readiness.requiredSteps} required steps complete.
              Last checked {new Date(readiness.generatedAt).toLocaleTimeString()}.
            </Text>
          </View>
          <StatusPill
            label={readiness.ready ? "Ready" : "Blocked"}
            tone={readiness.ready ? "success" : "danger"}
          />
        </View>

        {blockingChecks.length ? (
          <View style={styles.blockerBox}>
            <Text style={styles.blockerTitle}>Blocking launch</Text>
            {blockingChecks.slice(0, 4).map((check) => (
              <Text key={check.id} style={styles.blockerText}>
                {check.title}: {check.message}
              </Text>
            ))}
          </View>
        ) : (
          <Text style={styles.body}>No blocking launch gates remain.</Text>
        )}

        {warningChecks.length ? (
          <View style={styles.warningBox}>
            <Text style={styles.warningTitle}>Launch warnings require owner acknowledgement</Text>
            {warningChecks.slice(0, 4).map((check) => (
              <Text key={check.id} style={styles.warningText}>
                {check.title}: {check.message}
              </Text>
            ))}
            <SelectChip
              label="Warning gates acknowledged"
              selected={acknowledgeWarnings}
              disabled={Boolean(blockingChecks.length) || snapshot.tenant.status === "active" || isSaving}
              onPress={() => setAcknowledgeWarnings((value) => !value)}
            />
          </View>
        ) : null}

        {readiness.checks.map((check) => (
          <View key={check.id} style={styles.checkRow}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{check.title}</Text>
              <Text style={styles.rowMeta}>
                {titleCase(check.category)} - {check.message}
              </Text>
              {check.evidence ? <Text style={styles.body}>{check.evidence}</Text> : null}
            </View>
            <StatusPill label={titleCase(check.status)} tone={readinessTone(check.status)} />
          </View>
        ))}

        <PrimaryButton
          label={
            snapshot.tenant.status === "active"
              ? "Tenant Active"
              : warningChecks.length && !acknowledgeWarnings
                ? "Acknowledge Warnings"
                : "Activate Tenant"
          }
          icon={<Rocket size={18} color="#ffffff" />}
          onPress={() => void activateLaunch()}
          disabled={!canActivate || snapshot.tenant.status === "active" || isSaving}
        />
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <View style={styles.rowCopy}>
            <Text style={styles.panelTitle}>Launch Evidence & Handoff</Text>
            <Text style={styles.body}>
              Owner sign-off, audit evidence, and customer success handoff for enterprise launch.
            </Text>
          </View>
          <StatusPill
            label={titleCase((launchEvidencePacket?.launchStatus ?? "blocked").replace(/_/g, " "))}
            tone={launchEvidenceTone(launchEvidencePacket?.launchStatus)}
          />
        </View>

        {launchEvidencePacket ? (
          <>
            <View style={styles.factGrid}>
              <View style={styles.factItem}>
                <Text style={styles.factLabel}>Sign-off</Text>
                <Text style={styles.factValue}>
                  {titleCase(launchEvidencePacket.ownerSignOff.status.replace(/_/g, " "))}
                </Text>
              </View>
              <View style={styles.factItem}>
                <Text style={styles.factLabel}>Evidence items</Text>
                <Text style={styles.factValue}>{launchEvidencePacket.evidenceItems.length}</Text>
              </View>
              <View style={styles.factItem}>
                <Text style={styles.factLabel}>Review queue</Text>
                <Text style={styles.factValue}>
                  {launchEvidencePacket.reviewQueueSummary.open} open
                </Text>
              </View>
              <View style={styles.factItem}>
                <Text style={styles.factLabel}>CS handoff</Text>
                <Text style={styles.factValue}>
                  {launchEvidencePacket.customerSuccessHandoff.openMilestones} open
                </Text>
              </View>
              <View style={styles.factItem}>
                <Text style={styles.factLabel}>Approval gate</Text>
                <Text style={styles.factValue}>
                  {titleCase(launchEvidencePacket.approvalGate.status.replace(/_/g, " "))}
                </Text>
              </View>
              <View style={styles.factItem}>
                <Text style={styles.factLabel}>Policy remediation</Text>
                <Text style={styles.factValue}>
                  {launchEvidencePacket.policyRemediationEvidence.openViolations} open
                </Text>
              </View>
              <View style={styles.factItem}>
                <Text style={styles.factLabel}>Audit integrity</Text>
                <Text style={styles.factValue}>
                  {launchEvidencePacket.auditIntegrity.valid ? "Valid" : "Review"}
                </Text>
              </View>
            </View>

            <View style={styles.infoBox}>
              <Text style={styles.rowTitle}>Customer Success Handoff</Text>
              <Text style={styles.body}>
                {launchEvidencePacket.customerSuccessHandoff.ownerName} owns the{" "}
                {titleCase(launchEvidencePacket.customerSuccessHandoff.lifecycleStage)} stage.
                Next: {launchEvidencePacket.customerSuccessHandoff.nextMilestone ?? "No open milestone"}.
              </Text>
              {launchEvidencePacket.recommendedActions.slice(0, 3).map((action) => (
                <Text key={action} style={styles.rowMeta}>
                  {action}
                </Text>
              ))}
            </View>

            <View style={styles.infoBox}>
              <Text style={styles.rowTitle}>Policy Remediation Evidence</Text>
              <Text style={styles.body}>
                {launchEvidencePacket.policyRemediationEvidence.openViolations} open violation(s),{" "}
                {launchEvidencePacket.policyRemediationEvidence.activeWorkOrders} active work order(s),{" "}
                {launchEvidencePacket.policyRemediationEvidence.completedWorkOrders} completed.
              </Text>
              {launchEvidencePacket.policyRemediationEvidence.items.length ? (
                launchEvidencePacket.policyRemediationEvidence.items.slice(0, 3).map((item) => (
                  <Text key={item.violationId} style={styles.rowMeta}>
                    {titleCase(item.severity)} - {titleCase(item.status)} -{" "}
                    {item.workOrderId
                      ? `WO ${item.workOrderId} ${titleCase((item.workOrderStatus ?? "open").replace(/_/g, " "))}`
                      : "No active work order"}{" "}
                    - {item.reasons[0]}
                  </Text>
                ))
              ) : (
                <Text style={styles.rowMeta}>No policy violations are recorded.</Text>
              )}
            </View>

            <View style={styles.infoBox}>
              <Text style={styles.rowTitle}>Audit Integrity Evidence</Text>
              <Text style={styles.body}>
                {launchEvidencePacket.auditIntegrity.valid
                  ? `${launchEvidencePacket.auditIntegrity.sealedEntries}/${launchEvidencePacket.auditIntegrity.totalEntries} audit event(s) are sealed in the launch evidence chain.`
                  : launchEvidencePacket.auditIntegrity.firstInvalidReason ?? "Audit integrity needs review."}
              </Text>
              {launchEvidencePacket.auditIntegrity.latestHash ? (
                <Text style={styles.rowMeta}>
                  Latest hash: {launchEvidencePacket.auditIntegrity.latestHash.slice(0, 16)}...
                </Text>
              ) : null}
            </View>

            {launchEvidencePacket.ownerSignOff.status === "signed_off" ? (
              <View style={styles.infoBox}>
                <Text style={styles.rowTitle}>Signed off by {launchEvidencePacket.ownerSignOff.signedOffByName}</Text>
                <Text style={styles.body}>
                  {launchEvidencePacket.ownerSignOff.signedOffAt
                    ? new Date(launchEvidencePacket.ownerSignOff.signedOffAt).toLocaleString()
                    : "Sign-off timestamp recorded."}
                </Text>
                {launchEvidencePacket.ownerSignOff.note ? (
                  <Text style={styles.rowMeta}>{launchEvidencePacket.ownerSignOff.note}</Text>
                ) : null}
              </View>
            ) : (
              <>
                {readiness.warnings ? (
                  <SelectChip
                    label="Sign-off warning acknowledgement"
                    selected={signOffWarningsAcknowledged}
                    disabled={snapshot.tenant.status !== "active" || !readiness.ready || isSaving}
                    onPress={() => setSignOffWarningsAcknowledged((value) => !value)}
                  />
                ) : null}
                {criticalRiskAckRequired ? (
                  <SelectChip
                    label="Critical risk acknowledgement"
                    selected={signOffCriticalRisksAcknowledged}
                    disabled={
                      snapshot.tenant.status !== "active" ||
                      launchEvidencePacket.approvalGate.status === "blocked" ||
                      isSaving
                    }
                    onPress={() => setSignOffCriticalRisksAcknowledged((value) => !value)}
                  />
                ) : null}
                <TextInput
                  value={signOffNote}
                  onChangeText={setSignOffNote}
                  placeholder="Launch sign-off note"
                  multiline
                  style={styles.textArea}
                />
              </>
            )}

            <View style={styles.buttonRow}>
              <PrimaryButton
                label={
                  launchEvidencePacket.ownerSignOff.status === "signed_off"
                    ? "Launch Signed Off"
                    : "Sign Off Launch"
                }
                disabled={
                  launchEvidencePacket.ownerSignOff.status === "signed_off" ||
                  !signOffReady ||
                  isSaving
                }
                onPress={() => void signOffLaunch()}
                style={styles.flexButton}
              />
              <PrimaryButton
                label="Evidence Export"
                variant="secondary"
                icon={<Download size={18} color={colors.primaryDark} />}
                disabled={isSaving}
                onPress={() => void createLaunchEvidenceExport()}
                style={styles.flexButton}
              />
            </View>
          </>
        ) : (
          <Text style={styles.body}>Loading launch evidence packet...</Text>
        )}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Rollout Stage</Text>
          <StatusPill label={summary.nextMilestone ?? "launch ready"} />
        </View>
        <View style={styles.chipRow}>
          <SelectChip
            label="All"
            selected={selectedCategory === "all"}
            onPress={() => setSelectedCategory("all")}
          />
          {categoryOrder.map((category) => (
            <SelectChip
              key={category}
              label={titleCase(category)}
              selected={selectedCategory === category}
              onPress={() => setSelectedCategory(category)}
            />
          ))}
        </View>
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Checklist</Text>
        {visibleChecklist.map((item) => (
          <View key={item.id} style={styles.stepRow}>
            <View style={styles.stepHeader}>
              <View style={styles.rowCopy}>
                <Text style={styles.rowTitle}>{item.title}</Text>
                <Text style={styles.rowMeta}>
                  {titleCase(item.category)} - owner: {titleCase(item.ownerRole)} - due{" "}
                  {dueLabel(item)}
                </Text>
              </View>
              <StatusPill label={titleCase(item.status)} tone={statusTone(item.status)} />
            </View>
            <Text style={styles.body}>{item.description}</Text>
            {item.blockerNote ? (
              <Text style={styles.blockerText}>Blocker: {item.blockerNote}</Text>
            ) : null}
            {selectedStepId === item.id ? (
              <TextInput
                value={blockerNote}
                onChangeText={setBlockerNote}
                placeholder="Blocker note"
                multiline
                style={styles.textArea}
              />
            ) : null}
            <View style={styles.statusRow}>
              {statusOptions.map((status) => (
                <SelectChip
                  key={status}
                  label={titleCase(status)}
                  selected={item.status === status}
                  disabled={isSaving}
                  onPress={() => {
                    if (status === "blocked" && selectedStepId !== item.id) {
                      setSelectedStepId(item.id);
                      setBlockerNote(item.blockerNote ?? "");
                      return;
                    }

                    void updateStep(item, status);
                  }}
                />
              ))}
            </View>
          </View>
        ))}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Implementation Audit</Text>
          <ShieldAlert size={18} color={colors.textMuted} />
        </View>
        {implementationAudit.length ? (
          implementationAudit.map((entry) => (
            <View key={entry.id} style={styles.auditRow}>
              <View style={styles.rowCopy}>
                <Text style={styles.rowTitle}>{entry.actorName}</Text>
                <Text style={styles.rowMeta}>
                  {entry.metadata?.status ?? titleCase(entry.action.replace(/\./g, " "))} -{" "}
                  {new Date(entry.createdAt).toLocaleString()}
                </Text>
              </View>
              <StatusPill label="rollout" />
            </View>
          ))
        ) : (
          <Text style={styles.body}>No implementation updates yet.</Text>
        )}
      </View>

      <PrimaryButton
        label="Refresh Audit"
        variant="secondary"
        onPress={() => void loadAuditLog()}
        disabled={isSaving}
      />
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
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  noticeText: { ...typography.body, color: colors.text },
  metricGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  factGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  factItem: {
    flex: 1,
    minWidth: 142,
    gap: 2,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md
  },
  factLabel: { ...typography.caption, color: colors.textMuted },
  factValue: { ...typography.label, color: colors.text },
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
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  stepRow: {
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  checkRow: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  stepHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md
  },
  statusRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  buttonRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  flexButton: { flex: 1, minWidth: 150 },
  auditRow: {
    minHeight: 58,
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
  body: { ...typography.body, color: colors.textMuted },
  infoBox: {
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md
  },
  blockerBox: {
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: "#ffcbc5",
    borderRadius: 8,
    backgroundColor: colors.dangerSoft,
    padding: spacing.md
  },
  blockerTitle: { ...typography.label, color: colors.danger },
  blockerText: { ...typography.caption, color: colors.danger },
  warningBox: {
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: "#f7d58b",
    borderRadius: 8,
    backgroundColor: colors.amberSoft,
    padding: spacing.md
  },
  warningTitle: { ...typography.label, color: "#8a5a00" },
  warningText: { ...typography.caption, color: "#8a5a00" },
  textArea: {
    minHeight: 82,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.background,
    padding: spacing.md,
    color: colors.text,
    textAlignVertical: "top",
    ...typography.body
  }
});
