import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { AlertTriangle, FileCheck2, ListChecks, RotateCcw, ShieldAlert } from "lucide-react-native";
import { EnterpriseStatusBanner } from "@/components/EnterpriseStatusBanner";
import { MetricCard } from "@/components/MetricCard";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Screen } from "@/components/Screen";
import { SelectChip } from "@/components/SelectChip";
import { StatusPill } from "@/components/StatusPill";
import { useEnterpriseStore } from "@/features/enterprise/enterpriseStore";
import { useEnterpriseHydration } from "@/features/enterprise/useEnterpriseHydration";
import {
  PolicyRuleEffect,
  PolicyRuleApprovalStatus,
  PolicyRuleStatus,
  PolicySeverity,
  PolicyViolationStatus,
  UpdateCompliancePolicyRuleInput
} from "@/features/enterprise/types";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";

const policyStatuses: PolicyRuleStatus[] = ["enabled", "disabled"];
const policyEffects: PolicyRuleEffect[] = ["allow", "require_approval", "block"];
const policySeverities: PolicySeverity[] = ["info", "warning", "critical"];
const policyApprovalStatuses: PolicyRuleApprovalStatus[] = [
  "approved",
  "pending_approval",
  "draft",
  "rejected"
];
const violationFilters: ("all" | PolicyViolationStatus)[] = [
  "open",
  "acknowledged",
  "resolved",
  "all"
];
const violationPageSize = 5;

interface FailedComplianceAction {
  label: string;
  retry: () => void;
}

function formatLabel(value: string) {
  return value.replace(/_/g, " ").replace(/\./g, " ");
}

function effectTone(effect: PolicyRuleEffect) {
  if (effect === "block") {
    return "danger" as const;
  }

  if (effect === "require_approval") {
    return "warning" as const;
  }

  return "success" as const;
}

function severityTone(severity: PolicySeverity) {
  if (severity === "critical") {
    return "danger" as const;
  }

  if (severity === "warning") {
    return "warning" as const;
  }

  return "neutral" as const;
}

function approvalTone(status: PolicyRuleApprovalStatus | undefined) {
  if (status === "approved") {
    return "success" as const;
  }

  if (status === "rejected") {
    return "danger" as const;
  }

  if (status === "pending_approval") {
    return "warning" as const;
  }

  return "neutral" as const;
}

function formatLifecycleDate(value?: string) {
  return value ? value.slice(0, 16).replace("T", " ") : "not scheduled";
}

function complianceErrorText(error: unknown) {
  return error instanceof Error ? error.message : "Compliance policy request failed.";
}

export function CompliancePolicyScreen() {
  const {
    snapshot,
    auditLog,
    updateCompliancePolicyRule,
    acknowledgePolicyViolation,
    updatePolicyViolationStatus,
    createPolicyViolationWorkOrders,
    loadAuditLog,
    isSaving
  } = useEnterpriseStore();
  const [selectedRuleId, setSelectedRuleId] = useState(
    snapshot.compliancePolicies[0]?.id ?? ""
  );
  const [ruleDraft, setRuleDraft] = useState<Partial<UpdateCompliancePolicyRuleInput>>({});
  const [scopeDraft, setScopeDraft] = useState<string[]>();
  const [violationFilter, setViolationFilter] = useState<"all" | PolicyViolationStatus>("open");
  const [violationPage, setViolationPage] = useState(1);
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});
  const [localError, setLocalError] = useState<string>();
  const [failedAction, setFailedAction] = useState<FailedComplianceAction>();
  const [successMessage, setSuccessMessage] = useState<string>();

  useEnterpriseHydration();

  useEffect(() => {
    void loadAuditLog();
  }, [loadAuditLog]);

  const selectedRule =
    snapshot.compliancePolicies.find((rule) => rule.id === selectedRuleId) ??
    snapshot.compliancePolicies[0];
  const scopedUnitIds = scopeDraft ?? selectedRule?.organizationUnitIds ?? [];
  const ruleForm: UpdateCompliancePolicyRuleInput | undefined = selectedRule
    ? {
        id: selectedRule.id,
        status: ruleDraft.status ?? selectedRule.status,
        effect: ruleDraft.effect ?? selectedRule.effect,
        severity: ruleDraft.severity ?? selectedRule.severity,
        organizationUnitIds: scopedUnitIds.length ? scopedUnitIds : undefined,
        approvalStatus: ruleDraft.approvalStatus ?? selectedRule.approvalStatus ?? "approved",
        effectiveAt: ruleDraft.effectiveAt ?? selectedRule.effectiveAt ?? selectedRule.updatedAt,
        changeSummary: ruleDraft.changeSummary,
        rollbackVersion: ruleDraft.rollbackVersion
      }
    : undefined;
  const openViolations = snapshot.policyViolations.filter(
    (violation) => violation.status === "open"
  );
  const aiGenerationPolicies = snapshot.compliancePolicies.filter(
    (rule) => rule.action === "resource.generate"
  );
  const approvedPolicies = snapshot.compliancePolicies.filter(
    (rule) => (rule.approvalStatus ?? "approved") === "approved"
  );
  const rollbackVersions = [...(selectedRule?.versionHistory ?? [])]
    .sort((left, right) => right.version - left.version)
    .slice(0, 5);
  const filteredViolations = snapshot.policyViolations.filter(
    (violation) => violationFilter === "all" || violation.status === violationFilter
  );
  const violationTotalPages = Math.max(1, Math.ceil(filteredViolations.length / violationPageSize));
  const safeViolationPage = Math.min(violationPage, violationTotalPages);
  const visibleViolations = filteredViolations.slice(
    (safeViolationPage - 1) * violationPageSize,
    safeViolationPage * violationPageSize
  );
  const violationQueueStart = filteredViolations.length
    ? (safeViolationPage - 1) * violationPageSize + 1
    : 0;
  const violationQueueEnd = Math.min(safeViolationPage * violationPageSize, filteredViolations.length);
  const violationQueueStatus = filteredViolations.length
    ? `Showing ${violationQueueStart}-${violationQueueEnd} of ${filteredViolations.length} policy violations`
    : "No policy violations match this queue filter.";
  const policyWorkOrdersByViolationId = useMemo(
    () =>
      new Map(
        snapshot.launchWorkOrders
          .filter(
            (workOrder) => Boolean(workOrder.sourcePolicyViolationId)
          )
          .map((workOrder) => [workOrder.sourcePolicyViolationId, workOrder])
      ),
    [snapshot.launchWorkOrders]
  );
  const activePolicyWorkOrdersByViolationId = useMemo(
    () =>
      new Map(
        snapshot.launchWorkOrders
          .filter(
            (workOrder) =>
              workOrder.status !== "completed" && Boolean(workOrder.sourcePolicyViolationId)
          )
          .map((workOrder) => [workOrder.sourcePolicyViolationId, workOrder])
      ),
    [snapshot.launchWorkOrders]
  );
  const recentPolicyAudit = useMemo(
    () =>
      auditLog.filter((entry) =>
        [
          "policy.rule.updated",
          "policy.decision.recorded",
          "policy.violation.work_orders.created",
          "policy.violation.acknowledged",
          "policy.violation.resolved"
        ].includes(entry.action)
      ),
    [auditLog]
  );
  const decisionById = useMemo(
    () => new Map(snapshot.policyDecisions.map((decision) => [decision.id, decision])),
    [snapshot.policyDecisions]
  );

  function resetDraft(nextRuleId: string) {
    setSelectedRuleId(nextRuleId);
    setRuleDraft({});
    setScopeDraft(undefined);
    setLocalError(undefined);
    setFailedAction(undefined);
    setSuccessMessage(undefined);
  }

  async function runComplianceMutation(label: string, action: () => Promise<string>) {
    setLocalError(undefined);
    setSuccessMessage(undefined);
    setFailedAction(undefined);

    try {
      const nextSuccessMessage = await action();
      setSuccessMessage(nextSuccessMessage);
    } catch (error) {
      setLocalError(complianceErrorText(error));
      setFailedAction({
        label,
        retry: () => {
          void runComplianceMutation(label, action);
        }
      });
    }
  }

  function toggleScope(unitId: string) {
    setScopeDraft((current) => {
      const scope = current ?? selectedRule?.organizationUnitIds ?? [];
      return scope.includes(unitId)
        ? scope.filter((item) => item !== unitId)
        : [...scope, unitId];
    });
  }

  async function saveRule() {
    setLocalError(undefined);
    setSuccessMessage(undefined);
    setFailedAction(undefined);

    if (!ruleForm) {
      setLocalError("Choose a policy rule first.");
      return;
    }

    await runComplianceMutation("Save compliance policy", async () => {
      await updateCompliancePolicyRule(ruleForm);
      setRuleDraft({});
      setScopeDraft(undefined);
      return "Compliance policy was saved.";
    });
  }

  async function acknowledgeViolation(violationId: string) {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    await runComplianceMutation("Acknowledge policy violation", async () => {
      await acknowledgePolicyViolation(violationId);
      return "Policy violation was acknowledged.";
    });
  }

  async function resolveViolation(violationId: string) {
    setLocalError(undefined);
    setSuccessMessage(undefined);
    setFailedAction(undefined);

    const resolutionNote = resolutionNotes[violationId]?.trim();
    if (!resolutionNote) {
      setLocalError("Add a resolution note before closing the violation.");
      return;
    }

    await runComplianceMutation("Resolve policy violation", async () => {
      await updatePolicyViolationStatus(violationId, {
        status: "resolved",
        resolutionNote
      });
      setResolutionNotes((current) => {
        const next = { ...current };
        delete next[violationId];
        return next;
      });
      return "Policy violation was resolved.";
    });
  }

  async function createRemediationWorkOrders(violationIds?: string[]) {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    await runComplianceMutation("Create policy remediation work orders", async () => {
      await createPolicyViolationWorkOrders({
        violationIds,
        note: "Created from compliance policy remediation console."
      });
      return violationIds?.length
        ? "Policy remediation work order was created."
        : "Policy remediation work orders were created for open violations.";
    });
  }

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.mark}>
          <ShieldAlert size={24} color={colors.primaryDark} />
        </View>
        <Text style={styles.title}>Compliance Policy</Text>
        <Text style={styles.subtitle}>
          Safety gates, policy decisions, and review controls for enterprise tenants.
        </Text>
      </View>

      <EnterpriseStatusBanner />

      {localError ? (
        <View accessibilityLiveRegion="assertive" accessibilityRole="alert" style={styles.errorBox}>
          <Text style={styles.errorText}>{localError}</Text>
          {failedAction ? (
            <PrimaryButton
              label={isSaving ? "Retrying..." : "Retry Last Action"}
              variant="secondary"
              disabled={isSaving}
              onPress={failedAction.retry}
              icon={<RotateCcw size={16} color={colors.text} />}
              style={styles.retryButton}
            />
          ) : null}
        </View>
      ) : null}
      {successMessage ? (
        <View accessibilityLiveRegion="polite" accessibilityRole="summary" style={styles.successBox}>
          <Text style={styles.successTitle}>Saved</Text>
          <Text style={styles.successText}>{successMessage}</Text>
        </View>
      ) : null}

      <View style={styles.metricGrid}>
        <MetricCard
          label="Enabled rules"
          value={snapshot.compliancePolicies.filter((rule) => rule.status === "enabled").length}
          helper={`${snapshot.compliancePolicies.length} total policies`}
          icon={<ListChecks size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Open violations"
          value={openViolations.length}
          helper={`${snapshot.policyViolations.length} total recorded`}
          icon={<AlertTriangle size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Approved rules"
          value={approvedPolicies.length}
          helper={`${snapshot.compliancePolicies.length} versioned policies`}
          icon={<FileCheck2 size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="AI generation rules"
          value={aiGenerationPolicies.length}
          helper={`${aiGenerationPolicies.filter((rule) => rule.status === "enabled").length} enabled`}
          icon={<ShieldAlert size={18} color={colors.primaryDark} />}
        />
      </View>

      {selectedRule && ruleForm ? (
        <View style={styles.panel}>
          <View style={styles.panelHeader}>
            <Text style={styles.panelTitle}>Policy Rules</Text>
            <StatusPill label={selectedRule.action} tone={effectTone(ruleForm.effect)} />
          </View>

          <View style={styles.chipRow}>
            {snapshot.compliancePolicies.map((rule) => (
              <SelectChip
                key={rule.id}
                label={rule.name}
                selected={selectedRule.id === rule.id}
                onPress={() => resetDraft(rule.id)}
                style={styles.policyChip}
              />
            ))}
          </View>

          <View style={styles.ruleSummary}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{selectedRule.name}</Text>
              <Text style={styles.rowMeta}>{selectedRule.description}</Text>
              <View style={styles.lifecycleRow}>
                <StatusPill label={`v${selectedRule.version ?? 1}`} />
                <StatusPill
                  label={formatLabel(ruleForm.approvalStatus ?? "approved")}
                  tone={approvalTone(ruleForm.approvalStatus)}
                />
                <StatusPill label={`Effective ${formatLifecycleDate(ruleForm.effectiveAt)}`} />
              </View>
            </View>
            <StatusPill label={formatLabel(selectedRule.action)} />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Status</Text>
            <View style={styles.chipRow}>
              {policyStatuses.map((status) => (
                <SelectChip
                  key={status}
                  label={status}
                  accessibilityLabel={`Set compliance policy status ${status}`}
                  selected={ruleForm.status === status}
                  onPress={() => setRuleDraft((draft) => ({ ...draft, status }))}
                />
              ))}
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Effect</Text>
            <View style={styles.chipRow}>
              {policyEffects.map((effect) => (
                <SelectChip
                  key={effect}
                  label={formatLabel(effect)}
                  accessibilityLabel={`Set compliance policy effect ${effect}`}
                  selected={ruleForm.effect === effect}
                  onPress={() => setRuleDraft((draft) => ({ ...draft, effect }))}
                />
              ))}
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Severity</Text>
            <View style={styles.chipRow}>
              {policySeverities.map((severity) => (
                <SelectChip
                  key={severity}
                  label={severity}
                  accessibilityLabel={`Set compliance policy severity ${severity}`}
                  selected={ruleForm.severity === severity}
                  onPress={() => setRuleDraft((draft) => ({ ...draft, severity }))}
                />
              ))}
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Approval</Text>
            <View style={styles.chipRow}>
              {policyApprovalStatuses.map((approvalStatus) => (
                <SelectChip
                  key={approvalStatus}
                  label={formatLabel(approvalStatus)}
                  accessibilityLabel={`Set compliance policy approval ${approvalStatus}`}
                  selected={ruleForm.approvalStatus === approvalStatus}
                  onPress={() => setRuleDraft((draft) => ({ ...draft, approvalStatus }))}
                />
              ))}
            </View>
          </View>

          <View style={styles.formGrid}>
            <View style={styles.formGridItem}>
              <Text style={styles.label}>Effective At</Text>
              <TextInput
                accessibilityLabel="Policy effective date"
                value={ruleForm.effectiveAt ?? ""}
                onChangeText={(effectiveAt) =>
                  setRuleDraft((draft) => ({ ...draft, effectiveAt }))
                }
                placeholder="2026-06-17T16:00:00.000Z"
                placeholderTextColor={colors.textSoft}
                style={styles.input}
              />
            </View>
            <View style={styles.formGridItem}>
              <Text style={styles.label}>Change Summary</Text>
              <TextInput
                accessibilityLabel="Policy change summary"
                value={ruleDraft.changeSummary ?? ""}
                onChangeText={(changeSummary) =>
                  setRuleDraft((draft) => ({ ...draft, changeSummary }))
                }
                placeholder="Version change summary"
                placeholderTextColor={colors.textSoft}
                style={styles.input}
              />
            </View>
          </View>

          {rollbackVersions.length ? (
            <View style={styles.field}>
              <Text style={styles.label}>Rollback Target</Text>
              <View style={styles.chipRow}>
                <SelectChip
                  label="None"
                  selected={!ruleForm.rollbackVersion}
                  onPress={() =>
                    setRuleDraft((draft) => ({ ...draft, rollbackVersion: undefined }))
                  }
                />
                {rollbackVersions.map((version) => (
                  <SelectChip
                    key={version.version}
                    label={`v${version.version} ${formatLabel(version.effect)}`}
                    selected={ruleForm.rollbackVersion === version.version}
                    onPress={() => {
                      setRuleDraft((draft) => ({
                        ...draft,
                        rollbackVersion: version.version,
                        status: version.status,
                        effect: version.effect,
                        severity: version.severity,
                        changeSummary:
                          draft.changeSummary ?? `Rollback to policy version ${version.version}.`
                      }));
                      setScopeDraft(version.organizationUnitIds ?? []);
                    }}
                  />
                ))}
              </View>
            </View>
          ) : null}

          <View style={styles.field}>
            <Text style={styles.label}>Organization Scope</Text>
            <View style={styles.chipRow}>
              <SelectChip
                label="All units"
                selected={!scopedUnitIds.length}
                onPress={() => setScopeDraft([])}
              />
              {snapshot.organizationUnits.map((unit) => (
                <SelectChip
                  key={unit.id}
                  label={unit.name}
                  selected={scopedUnitIds.includes(unit.id)}
                  onPress={() => toggleScope(unit.id)}
                  style={styles.scopeChip}
                />
              ))}
            </View>
          </View>

          <PrimaryButton
            label={isSaving ? "Saving..." : "Save Policy"}
            disabled={isSaving}
            onPress={() => void saveRule()}
          />
        </View>
      ) : null}

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <View style={styles.rowCopy}>
            <Text style={styles.panelTitle}>Policy Remediation Queue</Text>
            <Text style={styles.body}>Owner-tracked policy remediation work for tenant safety gates.</Text>
          </View>
          <View style={styles.headerActions}>
            <StatusPill label={`${filteredViolations.length} shown`} />
            <PrimaryButton
              label={isSaving ? "Creating..." : "Create Work Orders"}
              accessibilityLabel="Create policy remediation work orders for open violations"
              variant="secondary"
              disabled={isSaving || !openViolations.length}
              onPress={() => void createRemediationWorkOrders()}
              style={styles.headerButton}
            />
          </View>
        </View>
        <View accessibilityRole="toolbar" style={styles.queueToolbar}>
          <View style={styles.queueFilterRow}>
            {violationFilters.map((status) => (
              <SelectChip
                key={status}
                label={formatLabel(status)}
                selected={violationFilter === status}
                onPress={() => {
                  setViolationFilter(status);
                  setViolationPage(1);
                }}
              />
            ))}
          </View>
          <View style={styles.queuePager}>
            <PrimaryButton
              label="Previous"
              accessibilityLabel="Previous policy violations page"
              variant="secondary"
              disabled={safeViolationPage <= 1}
              onPress={() => setViolationPage(Math.max(1, safeViolationPage - 1))}
              style={styles.pagerButton}
            />
            <Text accessibilityLiveRegion="polite" style={styles.queueStatus}>
              {violationQueueStatus}
            </Text>
            <PrimaryButton
              label="Next"
              accessibilityLabel="Next policy violations page"
              variant="secondary"
              disabled={safeViolationPage >= violationTotalPages}
              onPress={() => setViolationPage(Math.min(violationTotalPages, safeViolationPage + 1))}
              style={styles.pagerButton}
            />
          </View>
        </View>
        {filteredViolations.length ? (
          <View accessibilityRole="list" style={styles.queueList}>
            {visibleViolations.map((violation) => {
            const decision = decisionById.get(violation.decisionId);
            const remediationWorkOrder = policyWorkOrdersByViolationId.get(violation.id);
            const activeRemediationWorkOrder = activePolicyWorkOrdersByViolationId.get(violation.id);

            return (
            <View key={violation.id} accessibilityRole="summary" style={styles.violationRow}>
              <View style={styles.rowCopy}>
                <Text style={styles.rowTitle}>{formatLabel(violation.action)}</Text>
                <Text style={styles.rowMeta}>{violation.reasons.join(" ")}</Text>
                <Text style={styles.rowMeta}>
                  {violation.actorName} - {new Date(violation.createdAt).toLocaleString()}
                </Text>
                <Text style={styles.rowMeta}>
                  {decision
                    ? `${formatLabel(decision.effect)} decision - ${decision.ruleIds.join(", ") || "dynamic policy"}`
                    : `Decision ${violation.decisionId}`}
                </Text>
                {violation.resolutionNote ? (
                  <Text style={styles.rowMeta}>Resolution: {violation.resolutionNote}</Text>
                ) : null}
                {remediationWorkOrder ? (
                  <Text style={styles.rowMeta}>
                    Work order: {remediationWorkOrder.title} - {remediationWorkOrder.status}
                  </Text>
                ) : null}
                {violation.status !== "resolved" ? (
                  <TextInput
                    accessibilityLabel={`Resolution note for ${formatLabel(violation.action)}`}
                    multiline
                    value={resolutionNotes[violation.id] ?? ""}
                    onChangeText={(value) =>
                      setResolutionNotes((current) => ({
                        ...current,
                        [violation.id]: value
                      }))
                    }
                    placeholder="Resolution note"
                    placeholderTextColor={colors.textSoft}
                    style={styles.resolutionInput}
                  />
                ) : null}
              </View>
              <View style={styles.violationActions}>
                <StatusPill
                  label={violation.status}
                  tone={severityTone(violation.severity)}
                />
                {violation.status === "open" && !activeRemediationWorkOrder ? (
                  <PrimaryButton
                    label="Work Order"
                    variant="secondary"
                    disabled={isSaving}
                    onPress={() => void createRemediationWorkOrders([violation.id])}
                    style={styles.ackButton}
                  />
                ) : null}
                {violation.status === "open" ? (
                  <PrimaryButton
                    label="Ack"
                    variant="secondary"
                    disabled={isSaving}
                    onPress={() => void acknowledgeViolation(violation.id)}
                    style={styles.ackButton}
                  />
                ) : null}
                {violation.status !== "resolved" ? (
                  <PrimaryButton
                    label="Resolve"
                    variant="secondary"
                    disabled={isSaving}
                    onPress={() => void resolveViolation(violation.id)}
                    style={styles.ackButton}
                  />
                ) : null}
              </View>
            </View>
            );
          })}
          </View>
        ) : (
          <Text style={styles.body}>No policy violations match this filter.</Text>
        )}
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Decision Ledger</Text>
        {snapshot.policyDecisions.length ? (
          snapshot.policyDecisions.slice(0, 8).map((decision) => (
            <View key={decision.id} style={styles.auditRow}>
              <View style={styles.rowCopy}>
                <Text style={styles.rowTitle}>{formatLabel(decision.action)}</Text>
                <Text style={styles.rowMeta}>{decision.reasons.join(" ")}</Text>
                <Text style={styles.rowMeta}>
                  {decision.actorName} - {new Date(decision.createdAt).toLocaleString()}
                </Text>
                <Text style={styles.rowMeta}>
                  {decision.entityType} {decision.entityId ?? "n/a"} - Request {decision.requestId ?? "local"}
                </Text>
              </View>
              <StatusPill label={formatLabel(decision.effect)} tone={effectTone(decision.effect)} />
            </View>
          ))
        ) : (
          <Text style={styles.body}>No policy decisions recorded yet.</Text>
        )}
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Policy Audit</Text>
        {recentPolicyAudit.length ? (
          recentPolicyAudit.slice(0, 5).map((entry) => (
            <View key={entry.id} style={styles.auditRow}>
              <View style={styles.rowCopy}>
                <Text style={styles.rowTitle}>{formatLabel(entry.action)}</Text>
                <Text style={styles.rowMeta}>
                  {entry.actorName} - {new Date(entry.createdAt).toLocaleString()}
                </Text>
              </View>
              <StatusPill label={entry.entityId || entry.entityType} />
            </View>
          ))
        ) : (
          <Text style={styles.body}>No policy audit events yet.</Text>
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
    gap: spacing.md
  },
  panelTitle: { ...typography.h3, color: colors.text },
  headerActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: spacing.sm
  },
  headerButton: { minHeight: 38, paddingHorizontal: spacing.md },
  retryButton: {
    alignSelf: "flex-start",
    minHeight: 38,
    paddingHorizontal: spacing.md
  },
  field: { gap: spacing.sm },
  label: { ...typography.label, color: colors.text },
  formGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  formGridItem: {
    flexGrow: 1,
    minWidth: 220,
    gap: spacing.sm
  },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    color: colors.text,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  queueToolbar: {
    gap: spacing.sm
  },
  queueFilterRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  queuePager: {
    minHeight: 48,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm
  },
  pagerButton: {
    minHeight: 38,
    minWidth: 104,
    paddingHorizontal: spacing.sm
  },
  queueStatus: {
    ...typography.caption,
    minWidth: 220,
    flex: 1,
    color: colors.textMuted,
    textAlign: "center"
  },
  queueList: {
    gap: spacing.md
  },
  policyChip: {
    flexGrow: 1,
    minWidth: "46%"
  },
  scopeChip: {
    flexGrow: 1,
    minWidth: "44%"
  },
  ruleSummary: {
    minHeight: 76,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md
  },
  lifecycleRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
    marginTop: spacing.xs
  },
  violationRow: {
    minHeight: 94,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  violationActions: {
    width: 104,
    gap: spacing.sm,
    alignItems: "stretch"
  },
  ackButton: {
    minHeight: 38,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm
  },
  auditRow: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  rowCopy: { flex: 1, gap: 2 },
  rowTitle: { ...typography.label, color: colors.text },
  rowMeta: { ...typography.caption, color: colors.textMuted },
  resolutionInput: {
    minHeight: 58,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    color: colors.text,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    textAlignVertical: "top"
  },
  body: { ...typography.body, color: colors.text },
  errorBox: {
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: "#ffcbc5",
    borderRadius: 8,
    backgroundColor: colors.dangerSoft,
    padding: spacing.md
  },
  errorText: { ...typography.label, color: colors.danger },
  successBox: {
    gap: 2,
    borderWidth: 1,
    borderColor: "#bde5c8",
    borderRadius: 8,
    backgroundColor: "#eaf7ed",
    padding: spacing.md
  },
  successTitle: { ...typography.label, color: colors.success },
  successText: { ...typography.caption, color: colors.textMuted }
});
