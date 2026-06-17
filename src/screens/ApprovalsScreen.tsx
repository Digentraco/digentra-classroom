import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { CalendarClock, ClipboardCheck, LibraryBig, ShieldAlert } from "lucide-react-native";
import { EnterpriseStatusBanner } from "@/components/EnterpriseStatusBanner";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Screen } from "@/components/Screen";
import { SelectChip } from "@/components/SelectChip";
import { StatusPill } from "@/components/StatusPill";
import { useEnterpriseStore } from "@/features/enterprise/enterpriseStore";
import { evaluateOperationalPolicyGate } from "@/features/enterprise/policyGate";
import { useEnterpriseHydration } from "@/features/enterprise/useEnterpriseHydration";
import { TemplateVisibility } from "@/features/enterprise/types";
import { useResourceStore } from "@/features/resource-generation/resourceStore";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";
import { titleCase } from "@/utils/format";

function reviewTaskTone(status: string, priority: string) {
  if (status === "overdue" || priority === "urgent") {
    return "danger" as const;
  }

  if (priority === "high" || status === "in_progress") {
    return "warning" as const;
  }

  return status === "completed" ? "success" as const : "neutral";
}

export function ApprovalsScreen() {
  const { snapshot, setApprovalStatus, publishTemplate, isSaving, error, clearError } =
    useEnterpriseStore();
  const setCurrentResource = useResourceStore((state) => state.setCurrentResource);
  const [publishDraft, setPublishDraft] = useState<
    Record<string, { visibility?: TemplateVisibility; organizationUnitId?: string }>
  >({});
  const [localError, setLocalError] = useState<string>();
  const [successMessage, setSuccessMessage] = useState<string>();
  const templatePublishGate = useMemo(
    () =>
      evaluateOperationalPolicyGate(snapshot, {
        label: "template publish",
        actions: ["template.publish"]
      }),
    [snapshot]
  );
  useEnterpriseHydration();

  async function publishApprovedTemplate(input: {
    approvalId: string;
    title: string;
    gradeBand: string;
    visibility: TemplateVisibility;
    organizationUnitId?: string;
  }) {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      await publishTemplate(input);
      setSuccessMessage("Template was published to the governed library.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Template publish failed.");
    }
  }

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.mark}>
          <ClipboardCheck size={24} color={colors.primaryDark} />
        </View>
        <Text style={styles.title}>Approval Workflows</Text>
        <Text style={styles.subtitle}>
          Curriculum and safety review before resources are shared across a school.
        </Text>
      </View>

      <EnterpriseStatusBanner />

      {(localError || error || successMessage) ? (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>{localError || error || successMessage}</Text>
        </View>
      ) : null}

      {templatePublishGate.blocked ? (
        <View style={styles.notice}>
          <Text style={styles.noticeTitle}>Compliance gate blocking template publish</Text>
          {templatePublishGate.blockers.slice(0, 3).map((blocker) => (
            <Text key={blocker} style={styles.noticeText}>- {blocker}</Text>
          ))}
        </View>
      ) : null}

      {snapshot.approvals.map((approval) => {
        const isTemplateVersionReview = approval.requestType === "template_version";
        const isApproved = approval.status === "approved";
        const hasRequestedChanges = approval.status === "changes_requested";
        const isRejected = approval.status === "rejected";
        const reviewTask = snapshot.reviewTasks.find((task) => task.approvalId === approval.id);
        const isPublished = isTemplateVersionReview
          ? snapshot.templates.some(
              (template) =>
                template.id === approval.templateId &&
                template.currentVersionApprovalId === approval.id &&
                template.currentVersionApprovalStatus === "approved"
            )
          : snapshot.templates.some((template) => template.sourceApprovalId === approval.id);
        const draft = publishDraft[approval.id] ?? {};
        const publishVisibility = draft.visibility ?? snapshot.securityPolicy.defaultTemplateVisibility;
        const districtOrganizationUnitId = snapshot.organizationUnits.find(
          (unit) => unit.type === "district"
        )?.id;
        const schoolOrganizationUnitId =
          approval.organizationUnitId ??
          snapshot.organizationUnits.find((unit) => unit.type === "school")?.id;
        const publishOrganizationUnitId =
          draft.organizationUnitId ??
          (publishVisibility === "district"
            ? districtOrganizationUnitId
            : schoolOrganizationUnitId);
        const complianceGate = evaluateOperationalPolicyGate(snapshot, {
          label: "template publish",
          actions: ["template.publish"],
          entityType: "approval",
          entityId: approval.id
        });

        return (
          <View key={approval.id} style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={styles.cardTitleWrap}>
                <Text style={styles.cardTitle}>{approval.title}</Text>
                <Text style={styles.cardMeta}>
                  {approval.requesterName} -{" "}
                  {isTemplateVersionReview ? "Template Version Review" : "Resource Review"} -{" "}
                  {titleCase(approval.resourceType)} -{" "}
                  {titleCase(approval.subject)}
                </Text>
                {isTemplateVersionReview ? (
                  <Text style={styles.cardMeta}>
                    {approval.templateTitle ?? "Template"} v{approval.templateVersion ?? "?"} -{" "}
                    approval controls template publish status
                  </Text>
                ) : null}
              </View>
              <StatusPill
                label={approval.status.replace(/_/g, " ")}
                tone={
                  isApproved
                    ? "success"
                    : hasRequestedChanges
                      ? "warning"
                      : "neutral"
                }
              />
            </View>

            <View style={styles.flags}>
              <ShieldAlert size={17} color={colors.amber} />
              <View style={styles.flagCopy}>
                {approval.riskFlags.map((flag) => (
                  <Text key={flag} style={styles.flag}>
                    - {flag}
                  </Text>
                ))}
              </View>
            </View>

            {approval.resource ? (
              <View style={styles.resourceBox}>
                <View style={styles.cardTitleWrap}>
                  <Text style={styles.resourceLabel}>Attached Resource</Text>
                  <Text style={styles.resourceTitle}>{approval.resource.title}</Text>
                  <Text style={styles.cardMeta}>
                    {approval.resource.gradeLevel} - {approval.resource.subject} -{" "}
                    {approval.resource.resourceType}
                  </Text>
                </View>
                <PrimaryButton
                  label="Open"
                  variant="secondary"
                  onPress={() => {
                    if (approval.resource) {
                      setCurrentResource(approval.resource);
                      router.push("/preview");
                    }
                  }}
                />
              </View>
            ) : null}

            {approval.reviewerNote ? (
              <Text style={styles.note}>{approval.reviewerNote}</Text>
            ) : null}

            {reviewTask ? (
              <View style={styles.taskBox}>
                <CalendarClock size={17} color={colors.primaryDark} />
                <View style={styles.cardTitleWrap}>
                  <Text style={styles.resourceTitle}>Review task SLA</Text>
                  <Text style={styles.cardMeta}>
                    Due {new Date(reviewTask.dueAt).toLocaleDateString()} - assigned to{" "}
                    {titleCase(reviewTask.assignedRole.replace(/_/g, " "))}
                  </Text>
                </View>
                <View style={styles.taskPills}>
                  <StatusPill
                    label={titleCase(reviewTask.status.replace(/_/g, " "))}
                    tone={reviewTaskTone(reviewTask.status, reviewTask.priority)}
                  />
                  <StatusPill
                    label={`${titleCase(reviewTask.priority)} priority`}
                    tone={reviewTaskTone(reviewTask.status, reviewTask.priority)}
                  />
                </View>
              </View>
            ) : null}

            {isTemplateVersionReview ? (
              <View style={styles.publishBox}>
                <View style={styles.cardTitleWrap}>
                  <Text style={styles.resourceTitle}>
                    {isApproved
                      ? "Template Version Approved"
                      : hasRequestedChanges
                        ? "Changes Requested"
                        : "Template Version Waiting for Review"}
                  </Text>
                  <Text style={styles.cardMeta}>
                    Approving this request publishes the linked template version as school-safe.
                  </Text>
                </View>
                <StatusPill
                  label={isPublished ? "published" : "governance gate"}
                  tone={isPublished ? "success" : "warning"}
                />
              </View>
            ) : null}

            {!isTemplateVersionReview && isApproved && approval.resource ? (
              <View style={styles.publishBox}>
                <View style={styles.cardTitleWrap}>
                  <Text style={styles.resourceTitle}>
                    {isPublished ? "Published to Template Library" : "Ready to Publish"}
                  </Text>
                  <Text style={styles.cardMeta}>
                    Choose a controlled visibility and organization scope before publishing.
                  </Text>
                </View>
                {complianceGate.blocked ? (
                  <View style={styles.gateBox}>
                    <ShieldAlert size={16} color={colors.danger} />
                    <View style={styles.cardTitleWrap}>
                      {complianceGate.blockers.slice(0, 3).map((blocker) => (
                        <Text key={blocker} style={styles.gateText}>- {blocker}</Text>
                      ))}
                    </View>
                  </View>
                ) : null}
                {!isPublished ? (
                  <View style={styles.publishControls}>
                    <View style={styles.chipGroup}>
                      {(["private", "school", "district"] as const).map((visibility) => (
                        <SelectChip
                          key={visibility}
                          label={titleCase(visibility)}
                          selected={publishVisibility === visibility}
                          onPress={() =>
                            setPublishDraft((current) => ({
                              ...current,
                              [approval.id]: {
                                ...current[approval.id],
                                visibility,
                                organizationUnitId:
                                  visibility === "district"
                                    ? districtOrganizationUnitId
                                    : schoolOrganizationUnitId
                              }
                            }))
                          }
                        />
                      ))}
                    </View>
                    <View style={styles.chipGroup}>
                      {snapshot.organizationUnits.map((unit) => (
                        <SelectChip
                          key={unit.id}
                          label={unit.name}
                          selected={publishOrganizationUnitId === unit.id}
                          onPress={() =>
                            setPublishDraft((current) => ({
                              ...current,
                              [approval.id]: {
                                ...current[approval.id],
                                organizationUnitId: unit.id
                              }
                            }))
                          }
                        />
                      ))}
                    </View>
                  </View>
                ) : null}
                <PrimaryButton
                  label={isPublished ? "Published" : isSaving ? "Publishing..." : "Publish"}
                  disabled={isPublished || isSaving || complianceGate.blocked}
                  variant="secondary"
                  icon={<LibraryBig size={16} color={colors.text} />}
                  onPress={() =>
                    void publishApprovedTemplate({
                      approvalId: approval.id,
                      title: approval.title,
                      gradeBand: approval.resource?.gradeLevel || "All",
                      visibility: publishVisibility,
                      organizationUnitId: publishOrganizationUnitId
                    })
                  }
                />
              </View>
            ) : null}

            <View style={styles.buttonRow}>
              <PrimaryButton
                label={isApproved ? "Approved" : "Approve"}
                disabled={isApproved}
                onPress={() => void setApprovalStatus(approval.id, "approved")}
                style={styles.button}
              />
              <PrimaryButton
                label={hasRequestedChanges ? "Changes Requested" : "Request Changes"}
                disabled={isApproved || hasRequestedChanges || isRejected}
                variant="secondary"
                onPress={() => void setApprovalStatus(approval.id, "changes_requested")}
                style={styles.button}
              />
              <PrimaryButton
                label={isRejected ? "Rejected" : "Reject"}
                disabled={isApproved || isRejected}
                variant="danger"
                onPress={() => void setApprovalStatus(approval.id, "rejected")}
                style={styles.button}
              />
            </View>
          </View>
        );
      })}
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
  noticeTitle: { ...typography.label, color: colors.text, marginBottom: spacing.xs },
  noticeText: { ...typography.body, color: colors.text },
  card: {
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md
  },
  cardTitleWrap: { flex: 1, gap: 3 },
  cardTitle: { ...typography.h3, color: colors.text },
  cardMeta: { ...typography.caption, color: colors.textMuted },
  flags: {
    flexDirection: "row",
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.amberSoft,
    padding: spacing.md
  },
  flagCopy: { flex: 1, gap: 3 },
  flag: { ...typography.caption, color: colors.text },
  resourceBox: {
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
  resourceLabel: { ...typography.caption, color: colors.textMuted },
  resourceTitle: { ...typography.label, color: colors.text },
  note: { ...typography.caption, color: colors.textMuted },
  taskBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md
  },
  taskPills: { alignItems: "flex-end", gap: spacing.xs },
  publishBox: {
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.primarySoft,
    padding: spacing.md
  },
  gateBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.danger,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.sm
  },
  gateText: { ...typography.caption, color: colors.danger },
  publishControls: {
    gap: spacing.sm
  },
  chipGroup: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  buttonRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  button: { flex: 1, minWidth: 140 }
});
