import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  AlertTriangle,
  Building2,
  ClipboardList,
  RotateCcw,
  Rocket,
  School,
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
  DistrictLaunchUnitAction,
  DistrictLaunchUnitStatus,
  LaunchWorkOrderStatus
} from "@/features/enterprise/types";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";
import { titleCase } from "@/utils/format";

type WorkOrderFilter = LaunchWorkOrderStatus | "active" | "all";

interface FailedLaunchAction {
  label: string;
  retry: () => void;
}

const workOrderPageSize = 6;
const workOrderFilters: WorkOrderFilter[] = [
  "active",
  "all",
  "open",
  "in_progress",
  "blocked",
  "completed"
];
const workOrderStatusRank: Record<LaunchWorkOrderStatus, number> = {
  blocked: 0,
  open: 1,
  in_progress: 2,
  completed: 3
};

function statusTone(status: DistrictLaunchUnitStatus) {
  if (status === "blocked") {
    return "danger" as const;
  }

  if (status === "needs_attention") {
    return "warning" as const;
  }

  return "success" as const;
}

function formatPercent(value: number) {
  return `${Math.round(value * 100)}%`;
}

function workOrderTone(status: LaunchWorkOrderStatus) {
  if (status === "blocked") {
    return "danger" as const;
  }

  if (status === "open") {
    return "warning" as const;
  }

  return "success" as const;
}

function workOrderFilterLabel(filter: WorkOrderFilter) {
  if (filter === "all") {
    return "All";
  }

  if (filter === "active") {
    return "Active";
  }

  return titleCase(filter.replace(/_/g, " "));
}

export function DistrictLaunchConsoleScreen() {
  const {
    snapshot,
    districtLaunchConsole,
    loadDistrictLaunchConsole,
    runDistrictLaunchUnitAction,
    updateLaunchWorkOrder,
    clearError,
    error,
    isHydrating,
    isSaving
  } = useEnterpriseStore();
  const [notice, setNotice] = useState<string>();
  const [localError, setLocalError] = useState<string>();
  const [failedAction, setFailedAction] = useState<FailedLaunchAction>();
  const [workOrderFilter, setWorkOrderFilter] = useState<WorkOrderFilter>("active");
  const [workOrderPage, setWorkOrderPage] = useState(1);

  useEnterpriseHydration();

  useEffect(() => {
    void loadDistrictLaunchConsole();
  }, [loadDistrictLaunchConsole]);

  const console = districtLaunchConsole;
  const visibleError = localError ?? error;
  const launchWorkOrders = useMemo(() => snapshot.launchWorkOrders
    .slice()
    .sort((a, b) => {
      const statusDelta = workOrderStatusRank[a.status] - workOrderStatusRank[b.status];

      if (statusDelta !== 0) {
        return statusDelta;
      }

      return new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime();
    }), [snapshot.launchWorkOrders]);
  const filteredWorkOrders = useMemo(
    () =>
      workOrderFilter === "all"
        ? launchWorkOrders
        : workOrderFilter === "active"
          ? launchWorkOrders.filter((workOrder) => workOrder.status !== "completed")
          : launchWorkOrders.filter((workOrder) => workOrder.status === workOrderFilter),
    [launchWorkOrders, workOrderFilter]
  );
  const workOrderTotalPages = Math.max(1, Math.ceil(filteredWorkOrders.length / workOrderPageSize));
  const safeWorkOrderPage = Math.min(workOrderPage, workOrderTotalPages);
  const visibleWorkOrders = filteredWorkOrders.slice(
    (safeWorkOrderPage - 1) * workOrderPageSize,
    safeWorkOrderPage * workOrderPageSize
  );
  const workOrderQueueStatus = `${visibleWorkOrders.length} of ${filteredWorkOrders.length} ${workOrderFilterLabel(
    workOrderFilter
  ).toLowerCase()} work order(s), page ${safeWorkOrderPage} of ${workOrderTotalPages}.`;

  async function runLaunchMutation(label: string, action: () => Promise<string>) {
    clearError();
    setLocalError(undefined);
    setNotice(undefined);
    setFailedAction(undefined);

    try {
      const message = await action();
      setNotice(message);
    } catch (actionError) {
      setLocalError(
        actionError instanceof Error
          ? actionError.message
          : `${label} could not be completed.`
      );
      setFailedAction({
        label,
        retry: () => {
          void runLaunchMutation(label, action);
        }
      });
    }
  }

  async function refreshConsole() {
    await runLaunchMutation("Refresh district launch console", async () => {
      await loadDistrictLaunchConsole();
      return "District launch console refreshed.";
    });
  }

  async function handleUnitAction(
    organizationUnitId: string,
    action: DistrictLaunchUnitAction,
    label: string
  ) {
    await runLaunchMutation(label, async () => {
      await runDistrictLaunchUnitAction({ organizationUnitId, action });
      return `${label} queued for district rollout.`;
    });
  }

  async function handleWorkOrderStatus(
    id: string,
    status: LaunchWorkOrderStatus,
    label: string
  ) {
    await runLaunchMutation(label, async () => {
      await updateLaunchWorkOrder({
        id,
        status,
        note: `${label} from district launch console.`
      });
      return `${label} recorded for launch work order.`;
    });
  }

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.mark}>
          <Building2 size={24} color={colors.primaryDark} />
        </View>
        <Text style={styles.title}>District Launch Console</Text>
        <Text style={styles.subtitle}>
          School-by-school launch readiness, adoption, review SLA, AI safety, and capacity.
        </Text>
      </View>

      <EnterpriseStatusBanner />

      {(visibleError || notice) ? (
        <View
          accessibilityLiveRegion={visibleError ? "assertive" : "polite"}
          accessibilityRole={visibleError ? "alert" : "summary"}
          style={[styles.notice, visibleError ? styles.noticeError : styles.noticeSuccess]}
        >
          <Text style={[styles.noticeText, visibleError ? styles.noticeErrorText : styles.noticeSuccessText]}>
            {visibleError ?? notice}
          </Text>
          {visibleError && failedAction ? (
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

      {!console ? (
        <View style={styles.panel}>
          <Text style={styles.body}>
            {isHydrating ? "Loading district rollout state..." : "District launch state is not loaded yet."}
          </Text>
          <PrimaryButton
            label={isSaving ? "Refreshing..." : "Refresh Console"}
            variant="secondary"
            disabled={isSaving}
            onPress={() => void refreshConsole()}
          />
        </View>
      ) : (
        <>
          <View style={styles.metricGrid}>
            <MetricCard
              label="Overall launch"
              value={titleCase(console.overallStatus.replace(/_/g, " "))}
              helper={`${console.blockedUnits} blocked, ${console.needsAttentionUnits} attention`}
              icon={<Rocket size={18} color={colors.primaryDark} />}
            />
            <MetricCard
              label="Schools"
              value={`${console.activeSchools}/${console.schoolUnits}`}
              helper={`${console.launchedUnits} launched, ${console.readyUnits} ready`}
              icon={<School size={18} color={colors.primaryDark} />}
            />
            <MetricCard
              label="Review SLA"
              value={console.overdueReviewTasks}
              helper={`${console.openReviewTasks} open review tasks`}
              icon={<ClipboardList size={18} color={colors.primaryDark} />}
            />
            <MetricCard
              label="AI safety"
              value={console.aiSafetyNeedsReview + console.aiSafetyBlocked}
              helper={`${console.aiSafetyBlocked} blocked or high risk`}
              icon={<ShieldAlert size={18} color={colors.primaryDark} />}
            />
            <MetricCard
              label="Capacity warnings"
              value={console.capacityWarnings}
              helper={`${console.totalUnits} org units tracked`}
              icon={<AlertTriangle size={18} color={colors.primaryDark} />}
            />
          </View>

          <View style={styles.panel}>
            <View style={styles.panelHeader}>
              <View style={styles.rowCopy}>
                <Text style={styles.panelTitle}>{console.tenantName}</Text>
                <Text style={styles.body}>
                  Generated {new Date(console.generatedAt).toLocaleString()}.
                </Text>
              </View>
              <StatusPill
                label={titleCase(console.overallStatus.replace(/_/g, " "))}
                tone={statusTone(console.overallStatus)}
              />
            </View>

            {console.topRisks.length ? (
              <View style={styles.riskBox}>
                <Text style={styles.riskTitle}>Top rollout risks</Text>
                {console.topRisks.slice(0, 5).map((risk) => (
                  <Text key={risk} style={styles.riskText}>
                    {risk}
                  </Text>
                ))}
              </View>
            ) : (
              <Text style={styles.body}>No district rollout risks are open.</Text>
            )}

            <View style={styles.buttonRow}>
              <PrimaryButton
                label={isSaving ? "Refreshing..." : "Refresh Console"}
                variant="secondary"
                disabled={isSaving}
                onPress={() => void refreshConsole()}
                style={styles.flexButton}
              />
            </View>
          </View>

          <View style={styles.panel}>
            <View style={styles.panelHeader}>
              <View style={styles.rowCopy}>
                <Text style={styles.panelTitle}>Launch Work Orders</Text>
                <Text style={styles.body}>
                  Owner-tracked rollout work created from district launch actions.
                </Text>
              </View>
              <StatusPill
                label={`${launchWorkOrders.filter((item) => item.status !== "completed").length} open`}
                tone={launchWorkOrders.some((item) => item.status === "blocked") ? "danger" : "warning"}
              />
            </View>

            <View accessibilityRole="toolbar" style={styles.queueToolbar}>
              <View style={styles.queueFilterRow}>
                {workOrderFilters.map((filter) => (
                  <SelectChip
                    key={filter}
                    label={workOrderFilterLabel(filter)}
                    selected={workOrderFilter === filter}
                    onPress={() => {
                      setWorkOrderFilter(filter);
                      setWorkOrderPage(1);
                    }}
                  />
                ))}
              </View>
              <View style={styles.queuePager}>
                <PrimaryButton
                  label="Previous"
                  accessibilityLabel="Previous launch work orders page"
                  variant="secondary"
                  disabled={safeWorkOrderPage <= 1}
                  onPress={() => setWorkOrderPage(Math.max(1, safeWorkOrderPage - 1))}
                  style={styles.pagerButton}
                />
                <Text accessibilityLiveRegion="polite" style={styles.queueStatus}>
                  {workOrderQueueStatus}
                </Text>
                <PrimaryButton
                  label="Next"
                  accessibilityLabel="Next launch work orders page"
                  variant="secondary"
                  disabled={safeWorkOrderPage >= workOrderTotalPages}
                  onPress={() => setWorkOrderPage(Math.min(workOrderTotalPages, safeWorkOrderPage + 1))}
                  style={styles.pagerButton}
                />
              </View>
            </View>

            {visibleWorkOrders.length ? (
              <View accessibilityRole="list" style={styles.queueList}>
                {visibleWorkOrders.map((workOrder) => (
                  <View key={workOrder.id} accessibilityRole="summary" style={styles.workOrderRow}>
                    <View style={styles.rowHeader}>
                      <View style={styles.rowCopy}>
                        <Text style={styles.rowTitle}>{workOrder.title}</Text>
                        <Text style={styles.rowMeta}>
                          {workOrder.organizationUnitName} - {titleCase(workOrder.category.replace(/_/g, " "))} - due{" "}
                          {new Date(workOrder.dueAt).toLocaleDateString()}
                        </Text>
                        <Text style={styles.rowMeta}>
                          Owner: {workOrder.ownerName ?? "Unassigned"} - priority {titleCase(workOrder.priority)}
                        </Text>
                      </View>
                      <StatusPill
                        label={titleCase(workOrder.status.replace(/_/g, " "))}
                        tone={workOrderTone(workOrder.status)}
                      />
                    </View>
                    <Text style={styles.rowMeta}>{workOrder.description}</Text>
                    <View style={styles.unitActions}>
                      {workOrder.status !== "in_progress" && workOrder.status !== "completed" ? (
                        <PrimaryButton
                          label="Start"
                          accessibilityLabel={`Start ${workOrder.title}`}
                          variant="secondary"
                          disabled={isSaving}
                          onPress={() =>
                            void handleWorkOrderStatus(workOrder.id, "in_progress", "Start")
                          }
                          style={styles.actionButton}
                        />
                      ) : null}
                      {workOrder.status !== "blocked" && workOrder.status !== "completed" ? (
                        <PrimaryButton
                          label="Block"
                          accessibilityLabel={`Block ${workOrder.title}`}
                          variant="danger"
                          disabled={isSaving}
                          onPress={() =>
                            void handleWorkOrderStatus(workOrder.id, "blocked", "Block")
                          }
                          style={styles.actionButton}
                        />
                      ) : null}
                      {workOrder.status !== "completed" ? (
                        <PrimaryButton
                          label="Complete"
                          accessibilityLabel={`Complete ${workOrder.title}`}
                          variant="secondary"
                          disabled={isSaving}
                          onPress={() =>
                            void handleWorkOrderStatus(workOrder.id, "completed", "Complete")
                          }
                          style={styles.actionButton}
                        />
                      ) : null}
                    </View>
                  </View>
                ))}
              </View>
            ) : (
              <View style={styles.emptyPanel}>
                <Text style={styles.body}>No launch work orders match this queue filter.</Text>
              </View>
            )}
          </View>

          <View style={styles.panel}>
            <Text style={styles.panelTitle}>School & Unit Readiness</Text>
            {console.unitSummaries.map((unit) => (
              <View key={unit.organizationUnitId} style={styles.unitRow}>
                <View style={styles.rowHeader}>
                  <View style={styles.rowCopy}>
                    <Text style={styles.rowTitle}>{unit.organizationUnitName}</Text>
                    <Text style={styles.rowMeta}>
                      {titleCase(unit.type)} - {titleCase(unit.organizationStatus)}
                    </Text>
                  </View>
                  <StatusPill
                    label={titleCase(unit.launchStatus.replace(/_/g, " "))}
                    tone={statusTone(unit.launchStatus)}
                  />
                </View>

                <View style={styles.signalGrid}>
                  <View style={styles.signalCard}>
                    <Text style={styles.factLabel}>Teachers</Text>
                    <Text style={styles.factValue}>
                      {unit.teacherSeatsUsed}/{unit.teacherSeatLimit}
                    </Text>
                  </View>
                  <View style={styles.signalCard}>
                    <Text style={styles.factLabel}>Students</Text>
                    <Text style={styles.factValue}>
                      {unit.studentsUsed}/{unit.studentLimit}
                    </Text>
                  </View>
                  <View style={styles.signalCard}>
                    <Text style={styles.factLabel}>Assignments</Text>
                    <Text style={styles.factValue}>
                      {unit.deliveredAssignments}/{unit.activeAssignments}
                    </Text>
                  </View>
                  <View style={styles.signalCard}>
                    <Text style={styles.factLabel}>Completion</Text>
                    <Text style={styles.factValue}>{formatPercent(unit.averageCompletionRate)}</Text>
                  </View>
                </View>

                {[...unit.blockers, ...unit.warnings].slice(0, 4).map((item) => (
                  <Text key={item} style={styles.rowMeta}>
                    {item}
                  </Text>
                ))}

                <View style={styles.unitActions}>
                  {unit.organizationStatus === "active" ? (
                    <PrimaryButton
                      label="Pause unit"
                      variant="ghost"
                      disabled={isSaving}
                      onPress={() =>
                        void handleUnitAction(unit.organizationUnitId, "pause_unit", "Pause unit")
                      }
                      style={styles.actionButton}
                    />
                  ) : (
                    <PrimaryButton
                      label="Activate unit"
                      variant="secondary"
                      disabled={isSaving}
                      onPress={() =>
                        void handleUnitAction(unit.organizationUnitId, "activate_unit", "Activate unit")
                      }
                      style={styles.actionButton}
                    />
                  )}
                  <PrimaryButton
                    label="Review triage"
                    variant="secondary"
                    disabled={isSaving}
                    onPress={() =>
                      void handleUnitAction(
                        unit.organizationUnitId,
                        "open_review_triage",
                        "Review triage"
                      )
                    }
                    style={styles.actionButton}
                  />
                  <PrimaryButton
                    label="Capacity plan"
                    variant="secondary"
                    disabled={isSaving}
                    onPress={() =>
                      void handleUnitAction(
                        unit.organizationUnitId,
                        "create_capacity_plan",
                        "Capacity plan"
                      )
                    }
                    style={styles.actionButton}
                  />
                </View>
              </View>
            ))}
          </View>
        </>
      )}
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
  notice: {
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: 8,
    padding: spacing.md
  },
  noticeSuccess: {
    borderColor: "#b8dec4",
    backgroundColor: "#eef8f1"
  },
  noticeError: {
    borderColor: "#ffcbc5",
    backgroundColor: colors.dangerSoft
  },
  noticeText: { ...typography.caption },
  noticeSuccessText: { color: colors.success },
  noticeErrorText: { color: colors.danger },
  retryButton: {
    alignSelf: "flex-start",
    minHeight: 38,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm
  },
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
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.sm
  },
  panelTitle: { ...typography.h3, color: colors.text },
  body: { ...typography.body, color: colors.textMuted },
  rowCopy: { flex: 1, gap: 3 },
  rowHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md
  },
  rowTitle: { ...typography.label, color: colors.text },
  rowMeta: { ...typography.caption, color: colors.textMuted },
  riskBox: {
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: "#f7d58b",
    borderRadius: 8,
    backgroundColor: colors.amberSoft,
    padding: spacing.md
  },
  riskTitle: { ...typography.label, color: "#8a5a00" },
  riskText: { ...typography.caption, color: "#8a5a00" },
  buttonRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  flexButton: { flex: 1, minWidth: 150 },
  queueToolbar: {
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md
  },
  queueFilterRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  queuePager: {
    minHeight: 46,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.sm
  },
  queueStatus: {
    ...typography.caption,
    flex: 1,
    minWidth: 220,
    color: colors.textMuted,
    textAlign: "center"
  },
  pagerButton: {
    minWidth: 118,
    minHeight: 38,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm
  },
  queueList: {
    gap: spacing.sm
  },
  emptyPanel: {
    minHeight: 72,
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md
  },
  unitActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    paddingTop: spacing.xs
  },
  actionButton: { flex: 1, minWidth: 132 },
  workOrderRow: {
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md
  },
  unitRow: {
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  signalGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  signalCard: {
    flex: 1,
    minWidth: 132,
    gap: 2,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md
  },
  factLabel: { ...typography.caption, color: colors.textMuted },
  factValue: { ...typography.label, color: colors.text }
});
