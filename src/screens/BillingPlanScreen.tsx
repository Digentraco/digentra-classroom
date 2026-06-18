import { useMemo, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { AlertTriangle, Building2, CreditCard, Gauge } from "lucide-react-native";
import { EnterpriseStatusBanner } from "@/components/EnterpriseStatusBanner";
import { MetricCard } from "@/components/MetricCard";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Screen } from "@/components/Screen";
import { SelectChip } from "@/components/SelectChip";
import { StatusPill } from "@/components/StatusPill";
import { useEnterpriseStore } from "@/features/enterprise/enterpriseStore";
import { useEnterpriseHydration } from "@/features/enterprise/useEnterpriseHydration";
import {
  BillingStatus,
  PlanLimitEvent,
  TenantPlan
} from "@/features/enterprise/types";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";

const planOptions: { label: string; value: TenantPlan }[] = [
  { label: "Pilot", value: "pilot" },
  { label: "School", value: "school" },
  { label: "District", value: "district" },
  { label: "Enterprise", value: "enterprise" }
];

const billingStatusOptions: { label: string; value: BillingStatus }[] = [
  { label: "Trialing", value: "trialing" },
  { label: "Active", value: "active" },
  { label: "Past due", value: "past_due" },
  { label: "Paused", value: "paused" }
];

function formatStatus(status: string) {
  return status.replace(/_/g, " ");
}

function eventTone(event: PlanLimitEvent) {
  if (event.status === "blocked") {
    return "danger" as const;
  }

  if (event.status === "warning") {
    return "warning" as const;
  }

  return "success" as const;
}

function percent(used: number, limit: number) {
  if (!limit) {
    return 0;
  }

  return Math.min(100, Math.round((used / limit) * 100));
}

function UsageBar({
  label,
  used,
  limit
}: {
  label: string;
  used: number;
  limit: number;
}) {
  const usagePercent = percent(used, limit);
  const tone =
    usagePercent >= 100 ? colors.danger : usagePercent >= 90 ? "#8a5a00" : colors.primary;

  return (
    <View style={styles.usageBlock}>
      <View style={styles.usageTopRow}>
        <Text style={styles.usageLabel}>{label}</Text>
        <Text style={styles.usageValue}>
          {used} / {limit}
        </Text>
      </View>
      <View style={styles.progressTrack}>
        <View
          style={[
            styles.progressFill,
            { width: `${usagePercent}%` as `${number}%`, backgroundColor: tone }
          ]}
        />
      </View>
    </View>
  );
}

function numberDraft(value: number) {
  return Number.isFinite(value) ? String(value) : "";
}

interface FailedBillingAction {
  label: string;
  retry: () => void;
}

interface BillingDraft {
  plan?: TenantPlan;
  billingStatus?: BillingStatus;
  billingEmail?: string;
  seatLimit?: string;
  studentLimit?: string;
  renewalAt?: string;
}

export function BillingPlanScreen() {
  const { snapshot, hydrate, updateTenantPlan, isSaving, error, clearError } = useEnterpriseStore();
  const { tenant, planUsage } = snapshot;
  const [draft, setDraft] = useState<BillingDraft>({});
  const [localError, setLocalError] = useState<string>();
  const [successMessage, setSuccessMessage] = useState<string>();
  const [failedAction, setFailedAction] = useState<FailedBillingAction>();

  useEnterpriseHydration();

  const plan = draft.plan ?? tenant.plan;
  const billingStatus = draft.billingStatus ?? tenant.billingStatus;
  const billingEmail = draft.billingEmail ?? tenant.billingEmail ?? "";
  const seatLimit = draft.seatLimit ?? numberDraft(tenant.seatLimit);
  const studentLimit = draft.studentLimit ?? numberDraft(tenant.studentLimit);
  const renewalAt = draft.renewalAt ?? tenant.renewalAt;

  const recentLimitEvents = useMemo(
    () => snapshot.planLimitEvents.slice(0, 6),
    [snapshot.planLimitEvents]
  );

  function clearBillingMessageState() {
    clearError();
    setFailedAction(undefined);
    setLocalError(undefined);
    setSuccessMessage(undefined);
  }

  function billingActionErrorMessage(actionError: unknown, fallback: string) {
    return actionError instanceof Error ? actionError.message : fallback;
  }

  async function runBillingMutation(
    label: string,
    fallbackMessage: string,
    action: () => Promise<string>
  ) {
    clearBillingMessageState();

    try {
      const message = await action();
      setSuccessMessage(message);
    } catch (actionError) {
      setLocalError(billingActionErrorMessage(actionError, fallbackMessage));
      setFailedAction({
        label,
        retry: () => {
          void runBillingMutation(label, fallbackMessage, action);
        }
      });
    }
  }

  function refreshBillingReadModels() {
    clearBillingMessageState();
    void hydrate();
  }

  async function savePlan() {
    clearBillingMessageState();

    const parsedSeatLimit = Number.parseInt(seatLimit, 10);
    const parsedStudentLimit = Number.parseInt(studentLimit, 10);

    if (!Number.isFinite(parsedSeatLimit) || parsedSeatLimit < 1) {
      setLocalError("Teacher seat limit must be a positive number.");
      return;
    }

    if (!Number.isFinite(parsedStudentLimit) || parsedStudentLimit < 1) {
      setLocalError("Student limit must be a positive number.");
      return;
    }

    if (Number.isNaN(Date.parse(renewalAt))) {
      setLocalError("Renewal date must be a valid ISO date.");
      return;
    }

    await runBillingMutation("Save billing plan", "Billing plan update failed.", async () => {
      await updateTenantPlan({
        plan,
        billingStatus,
        billingEmail,
        seatLimit: parsedSeatLimit,
        studentLimit: parsedStudentLimit,
        renewalAt
      });
      setDraft({});
      return "Plan and capacity limits were saved.";
    });
  }

  const visibleStatusMessage = localError || error || successMessage;
  const hasVisibleError = Boolean(localError || error);

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.mark}>
          <CreditCard size={24} color={colors.primaryDark} />
        </View>
        <Text style={styles.title}>Billing & Plan</Text>
        <Text style={styles.subtitle}>
          Manage tenant plan status, contracted capacity, and limit events for school rollout.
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
              {hasVisibleError ? "Billing action needs attention" : "Billing action completed"}
            </Text>
            {failedAction ? <StatusPill label={failedAction.label} tone="warning" /> : null}
          </View>
          <Text style={styles.noticeText}>{visibleStatusMessage}</Text>
          {hasVisibleError ? (
            <View style={styles.noticeActions}>
              {failedAction ? (
                <PrimaryButton
                  accessibilityLabel={`Retry last billing action: ${failedAction.label}`}
                  label="Retry Last Billing Action"
                  onPress={failedAction.retry}
                  style={styles.noticeButton}
                  variant="secondary"
                />
              ) : null}
              <PrimaryButton
                accessibilityLabel="Refresh billing plan read models"
                label="Refresh Billing Data"
                onPress={refreshBillingReadModels}
                style={styles.noticeButton}
                variant={failedAction ? "ghost" : "secondary"}
              />
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={styles.metricGrid}>
        <MetricCard
          label="Teacher seats"
          value={`${planUsage.teacherSeatsUsed}/${planUsage.teacherSeatLimit}`}
          helper={`${planUsage.activeTeacherSeats} active, ${planUsage.invitedTeacherSeats} invited`}
          icon={<Gauge size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Students"
          value={`${planUsage.studentsUsed}/${planUsage.studentLimit}`}
          helper={`${snapshot.classrooms.length} classroom groups`}
          icon={<Building2 size={18} color={colors.primaryDark} />}
        />
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Tenant Contract</Text>
          <StatusPill
            label={formatStatus(tenant.billingStatus)}
            tone={tenant.billingStatus === "active" ? "success" : "warning"}
          />
        </View>

        <View style={styles.chipGroup}>
          {planOptions.map((option) => (
            <SelectChip
              key={option.value}
              accessibilityLabel={`Select tenant plan ${option.label}`}
              label={option.label}
              selected={plan === option.value}
              onPress={() => setDraft((current) => ({ ...current, plan: option.value }))}
            />
          ))}
        </View>

        <View style={styles.chipGroup}>
          {billingStatusOptions.map((option) => (
            <SelectChip
              key={option.value}
              accessibilityLabel={`Select billing status ${option.label}`}
              label={option.label}
              selected={billingStatus === option.value}
              onPress={() =>
                setDraft((current) => ({ ...current, billingStatus: option.value }))
              }
            />
          ))}
        </View>

        <View style={styles.inputGrid}>
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Billing email</Text>
            <TextInput
              accessibilityLabel="Billing owner email"
              autoCapitalize="none"
              keyboardType="email-address"
              value={billingEmail}
              onChangeText={(value) =>
                setDraft((current) => ({ ...current, billingEmail: value }))
              }
              style={styles.input}
            />
          </View>
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Renewal ISO date</Text>
            <TextInput
              accessibilityLabel="Billing renewal ISO date"
              value={renewalAt}
              onChangeText={(value) =>
                setDraft((current) => ({ ...current, renewalAt: value }))
              }
              style={styles.input}
            />
          </View>
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Teacher seat limit</Text>
            <TextInput
              accessibilityLabel="Teacher seat limit"
              keyboardType="number-pad"
              value={seatLimit}
              onChangeText={(value) =>
                setDraft((current) => ({ ...current, seatLimit: value }))
              }
              style={styles.input}
            />
          </View>
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Student limit</Text>
            <TextInput
              accessibilityLabel="Student seat limit"
              keyboardType="number-pad"
              value={studentLimit}
              onChangeText={(value) =>
                setDraft((current) => ({ ...current, studentLimit: value }))
              }
              style={styles.input}
            />
          </View>
        </View>

        <PrimaryButton
          accessibilityHint="Saves tenant plan, billing status, renewal date, and capacity limits."
          accessibilityLabel={`Save billing plan ${plan} with ${formatStatus(billingStatus)} status`}
          label={isSaving ? "Saving..." : "Save Plan"}
          onPress={savePlan}
          disabled={isSaving}
        />
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Capacity Usage</Text>
          <StatusPill label={tenant.plan} />
        </View>
        <UsageBar
          label="Tenant teacher seats"
          used={planUsage.teacherSeatsUsed}
          limit={planUsage.teacherSeatLimit}
        />
        <UsageBar
          label="Tenant students"
          used={planUsage.studentsUsed}
          limit={planUsage.studentLimit}
        />
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Organization Capacity</Text>
          <Building2 size={18} color={colors.textMuted} />
        </View>
        {planUsage.organizationUsage.map((usage) => (
          <View key={usage.organizationUnitId} style={styles.orgRow}>
            <Text style={styles.rowTitle}>{usage.organizationUnitName}</Text>
            <UsageBar
              label="Teacher seats"
              used={usage.teacherSeatsUsed}
              limit={usage.teacherSeatLimit}
            />
            <UsageBar label="Students" used={usage.studentsUsed} limit={usage.studentLimit} />
          </View>
        ))}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Limit Events</Text>
          <AlertTriangle size={18} color={colors.textMuted} />
        </View>
        {recentLimitEvents.length ? (
          recentLimitEvents.map((event) => (
            <View key={event.id} style={styles.eventRow}>
              <View style={styles.rowCopy}>
                <Text style={styles.rowTitle}>{event.message}</Text>
                <Text style={styles.rowMeta}>
                  {formatStatus(event.metric)} - {event.currentValue}/{event.limitValue}
                </Text>
              </View>
              <StatusPill label={event.status} tone={eventTone(event)} />
            </View>
          ))
        ) : (
          <Text style={styles.body}>No capacity events recorded yet.</Text>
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
  chipGroup: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  inputGrid: { gap: spacing.md },
  inputGroup: { gap: spacing.xs },
  inputLabel: { ...typography.caption, color: colors.textMuted },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.background,
    paddingHorizontal: spacing.md,
    color: colors.text,
    ...typography.body
  },
  usageBlock: { gap: spacing.xs },
  usageTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm
  },
  usageLabel: { ...typography.caption, flex: 1, color: colors.textMuted },
  usageValue: { ...typography.caption, color: colors.text },
  progressTrack: {
    height: 8,
    overflow: "hidden",
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted
  },
  progressFill: {
    height: 8,
    borderRadius: 8
  },
  orgRow: {
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  eventRow: {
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
