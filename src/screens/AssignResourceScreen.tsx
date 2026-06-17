import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import {
  CalendarClock,
  CheckCircle2,
  Send,
  ShieldAlert,
  UsersRound
} from "lucide-react-native";
import { EnterpriseStatusBanner } from "@/components/EnterpriseStatusBanner";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Screen } from "@/components/Screen";
import { StatusPill } from "@/components/StatusPill";
import { useEnterpriseStore } from "@/features/enterprise/enterpriseStore";
import { useEnterpriseHydration } from "@/features/enterprise/useEnterpriseHydration";
import { useResourceStore } from "@/features/resource-generation/resourceStore";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";
import { titleCase } from "@/utils/format";

const duePresets = [
  { label: "3 days", days: 3 },
  { label: "1 week", days: 7 },
  { label: "2 weeks", days: 14 }
];

function dateInDays(days: number) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
}

export function AssignResourceScreen() {
  const { currentResource } = useResourceStore();
  const {
    snapshot,
    createAssignment,
    submitApprovalRequest,
    isSaving
  } = useEnterpriseStore();
  const [selectedClassroomId, setSelectedClassroomId] = useState(
    snapshot.classrooms[0]?.id || ""
  );
  const [title, setTitle] = useState(currentResource?.title || "");
  const [dueDate, setDueDate] = useState(dateInDays(7));
  const [localError, setLocalError] = useState<string>();
  const [createdAssignmentId, setCreatedAssignmentId] = useState<string>();

  useEnterpriseHydration();

  const selectedClassroom = useMemo(
    () => snapshot.classrooms.find((classroom) => classroom.id === selectedClassroomId),
    [selectedClassroomId, snapshot.classrooms]
  );
  const relatedApprovals = useMemo(
    () =>
      currentResource
        ? snapshot.approvals.filter((approval) => approval.resource?.id === currentResource.id)
        : [],
    [currentResource, snapshot.approvals]
  );
  const approvedApproval = relatedApprovals.find((approval) => approval.status === "approved");
  const pendingApproval = relatedApprovals.find((approval) =>
    ["pending", "changes_requested"].includes(approval.status)
  );
  const assignmentNeedsApproval =
    snapshot.securityPolicy.requireApprovalBeforeSharing && !approvedApproval;

  async function submitAssignment() {
    if (!currentResource) {
      setLocalError("Create or open a resource before assigning it.");
      return;
    }

    if (!selectedClassroom) {
      setLocalError("Choose a classroom group.");
      return;
    }

    const dueAt = new Date(`${dueDate}T15:00:00.000Z`);
    if (Number.isNaN(dueAt.getTime())) {
      setLocalError("Use a valid due date in YYYY-MM-DD format.");
      return;
    }

    const assignmentTitle = title.trim();
    if (!assignmentTitle) {
      setLocalError("Add an assignment title.");
      return;
    }

    setLocalError(undefined);

    await createAssignment({
      title: assignmentTitle,
      classroomId: selectedClassroom.id,
      resourceType: currentResource.input.resourceType,
      dueAt: dueAt.toISOString(),
      resource: currentResource,
      approvalId: approvedApproval?.id
    });

    const latestAssignment = useEnterpriseStore
      .getState()
      .snapshot.assignments.find(
        (assignment) =>
          assignment.title === assignmentTitle &&
          assignment.classroomId === selectedClassroom.id
      );
    setCreatedAssignmentId(latestAssignment?.id || "created");
  }

  async function submitReviewRequest() {
    if (!currentResource) {
      setLocalError("Create or open a resource before requesting review.");
      return;
    }

    if (!selectedClassroom) {
      setLocalError("Choose a classroom group before requesting review.");
      return;
    }

    setLocalError(undefined);
    await submitApprovalRequest({
      title: currentResource.title,
      resourceType: currentResource.input.resourceType,
      subject: currentResource.input.subject,
      riskFlags: [
        "Approval required before classroom assignment",
        currentResource.answerKey?.length ? "Answer key included" : "No answer key attached",
        `${selectedClassroom.name} assignment scope`
      ],
      resource: currentResource,
      organizationUnitId: selectedClassroom.organizationUnitId,
      reviewerNote: "Teacher requested approval before assigning this resource to a classroom."
    });
  }

  if (!currentResource) {
    return (
      <Screen contentStyle={styles.empty}>
        <Send size={36} color={colors.primary} />
        <Text style={styles.emptyTitle}>No resource ready to assign</Text>
        <Text style={styles.emptyText}>
          Generate a worksheet, quiz, vocabulary sheet, or exit ticket first.
        </Text>
        <PrimaryButton label="Create Resource" onPress={() => router.replace("/create")} />
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.mark}>
          <Send size={24} color={colors.primaryDark} />
        </View>
        <Text style={styles.title}>Assign Resource</Text>
        <Text style={styles.subtitle}>
          Turn this generated resource into classroom work with a due date and
          enterprise audit trail.
        </Text>
      </View>

      <EnterpriseStatusBanner />

      {createdAssignmentId ? (
        <View style={styles.successPanel}>
          <CheckCircle2 size={22} color={colors.success} />
          <View style={styles.successCopy}>
            <Text style={styles.panelTitle}>Assignment Created</Text>
            <Text style={styles.body}>
              {title.trim()} is now assigned to {selectedClassroom?.name}.
            </Text>
          </View>
        </View>
      ) : null}

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Resource</Text>
        <View style={styles.resourceSummary}>
          <View style={styles.resourceCopy}>
            <Text style={styles.resourceTitle}>{currentResource.title}</Text>
            <Text style={styles.resourceMeta}>
              {currentResource.gradeLevel} - {currentResource.subject} -{" "}
              {titleCase(currentResource.input.resourceType)}
            </Text>
          </View>
          <StatusPill label={titleCase(currentResource.input.resourceType)} tone="success" />
        </View>
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Assignment Details</Text>
        <View style={styles.inputGroup}>
          <Text style={styles.label}>Title</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Assignment title"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />
        </View>
        <View style={styles.inputGroup}>
          <Text style={styles.label}>Due Date</Text>
          <View style={styles.presetRow}>
            {duePresets.map((preset) => (
              <Pressable
                key={preset.label}
                accessibilityRole="button"
                onPress={() => setDueDate(dateInDays(preset.days))}
                style={styles.presetButton}
              >
                <Text style={styles.presetText}>{preset.label}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.dateRow}>
            <CalendarClock size={17} color={colors.textMuted} />
            <TextInput
              value={dueDate}
              onChangeText={setDueDate}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.textMuted}
              style={styles.dateInput}
            />
          </View>
        </View>
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Classroom Group</Text>
          <UsersRound size={18} color={colors.textMuted} />
        </View>
        {snapshot.classrooms.map((classroom) => {
          const selected = classroom.id === selectedClassroomId;
          return (
            <Pressable
              key={classroom.id}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => setSelectedClassroomId(classroom.id)}
              style={[styles.classroomCard, selected && styles.classroomCardSelected]}
            >
              <View style={styles.classroomCopy}>
                <Text style={styles.classroomTitle}>{classroom.name}</Text>
                <Text style={styles.classroomMeta}>
                  {classroom.studentCount} students - {classroom.gradeLevel}
                </Text>
              </View>
              <StatusPill
                label={selected ? "selected" : "available"}
                tone={selected ? "success" : "neutral"}
              />
            </Pressable>
          );
        })}
      </View>

      <View style={[styles.policyPanel, assignmentNeedsApproval && styles.policyPanelWarning]}>
        <ShieldAlert
          size={20}
          color={assignmentNeedsApproval ? colors.danger : colors.success}
        />
        <View style={styles.policyCopy}>
          <Text style={styles.panelTitle}>
            {assignmentNeedsApproval ? "Approval Required" : "Approved for Assignment"}
          </Text>
          <Text style={styles.body}>
            {assignmentNeedsApproval
              ? pendingApproval
                ? `Review status is ${pendingApproval.status.replace(/_/g, " ")}. Assignment is locked until approval.`
                : "Tenant policy requires curriculum approval before assigning this resource."
              : `Approved through ${approvedApproval?.title ?? "curriculum review"}.`}
          </Text>
          {assignmentNeedsApproval ? (
            <View style={styles.policyActions}>
              <PrimaryButton
                label={pendingApproval ? "Open Approvals" : isSaving ? "Submitting..." : "Submit Review"}
                variant={pendingApproval ? "secondary" : "primary"}
                disabled={isSaving}
                onPress={() =>
                  pendingApproval ? router.push("/approvals") : void submitReviewRequest()
                }
              />
            </View>
          ) : null}
        </View>
      </View>

      {localError ? <Text style={styles.error}>{localError}</Text> : null}

      <View style={styles.buttonRow}>
        <PrimaryButton
          label={isSaving ? "Assigning..." : "Assign to Class"}
          disabled={isSaving || assignmentNeedsApproval}
          onPress={() => void submitAssignment()}
          icon={<Send size={17} color="#ffffff" />}
          style={styles.button}
        />
        <PrimaryButton
          label="Student View"
          variant="secondary"
          onPress={() => router.push("/student")}
          style={styles.button}
        />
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
    justifyContent: "space-between"
  },
  panelTitle: { ...typography.h3, color: colors.text },
  resourceSummary: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md
  },
  resourceCopy: { flex: 1, gap: 2 },
  resourceTitle: { ...typography.label, color: colors.text },
  resourceMeta: { ...typography.caption, color: colors.textMuted },
  inputGroup: { gap: spacing.sm },
  label: { ...typography.label, color: colors.text },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    color: colors.text,
    paddingHorizontal: spacing.md
  },
  presetRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  presetButton: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm
  },
  presetText: { ...typography.caption, color: colors.primaryDark },
  dateRow: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: spacing.md
  },
  dateInput: {
    flex: 1,
    color: colors.text
  },
  classroomCard: {
    minHeight: 70,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  classroomCardSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft
  },
  classroomCopy: { flex: 1, gap: 2 },
  classroomTitle: { ...typography.label, color: colors.text },
  classroomMeta: { ...typography.caption, color: colors.textMuted },
  policyPanel: {
    flexDirection: "row",
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: "#b9e6c2",
    borderRadius: 8,
    backgroundColor: "#eaf7ed",
    padding: spacing.md
  },
  policyPanelWarning: {
    borderColor: "#ffcbc5",
    backgroundColor: colors.dangerSoft
  },
  policyCopy: {
    flex: 1,
    gap: spacing.sm
  },
  policyActions: {
    alignItems: "flex-start"
  },
  successPanel: {
    flexDirection: "row",
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: "#b9e6c2",
    borderRadius: 8,
    backgroundColor: "#eaf7ed",
    padding: spacing.md
  },
  successCopy: { flex: 1, gap: 3 },
  body: { ...typography.body, color: colors.text },
  error: { ...typography.caption, color: colors.danger },
  buttonRow: {
    flexDirection: "row",
    gap: spacing.sm
  },
  button: { flex: 1 },
  empty: {
    alignItems: "center",
    justifyContent: "center"
  },
  emptyTitle: { ...typography.h2, color: colors.text },
  emptyText: {
    ...typography.body,
    color: colors.textMuted,
    textAlign: "center"
  }
});
