import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import {
  BookOpenCheck,
  CalendarClock,
  GraduationCap,
  ShieldAlert
} from "lucide-react-native";
import { EnterpriseStatusBanner } from "@/components/EnterpriseStatusBanner";
import { MetricCard } from "@/components/MetricCard";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Screen } from "@/components/Screen";
import { StatusPill } from "@/components/StatusPill";
import { useEnterpriseStore } from "@/features/enterprise/enterpriseStore";
import { useEnterpriseHydration } from "@/features/enterprise/useEnterpriseHydration";
import { useResourceStore } from "@/features/resource-generation/resourceStore";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";
import { formatPercent, titleCase } from "@/utils/format";

export function StudentModeScreen() {
  const {
    snapshot,
    studentAssignments,
    loadStudentAssignments,
    createStudentSubmission,
    isSaving,
    error,
    clearError,
    isHydrating
  } = useEnterpriseStore();
  const [responses, setResponses] = useState<Record<string, string>>({});
  const [localError, setLocalError] = useState<string>();
  const [successMessage, setSuccessMessage] = useState<string>();
  const setCurrentResource = useResourceStore((state) => state.setCurrentResource);
  const student = snapshot.students[0];
  const studentAccessEnabled = snapshot.securityPolicy.allowStudentSelfAccess;
  const visibleAssignments = studentAccessEnabled ? studentAssignments : [];
  const studentSubmissions = useMemo(
    () =>
      student
        ? snapshot.studentSubmissions.filter((submission) => submission.studentId === student.id)
        : [],
    [snapshot.studentSubmissions, student]
  );
  const reviewedSubmissions = studentSubmissions.filter(
    (submission) => submission.status === "reviewed"
  );
  useEnterpriseHydration();

  useEffect(() => {
    if (!student?.id || !studentAccessEnabled) {
      return;
    }

    void loadStudentAssignments(student.id).catch(() => undefined);
  }, [loadStudentAssignments, student?.id, studentAccessEnabled]);

  async function submitWork(assignmentId: string) {
    if (!student) {
      return;
    }

    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);
    const responseText = responses[assignmentId]?.trim();

    if (!responseText) {
      setLocalError("Write a response before submitting.");
      return;
    }

    try {
      await createStudentSubmission({
        assignmentId,
        studentId: student.id,
        responseText
      });
      setResponses((current) => ({ ...current, [assignmentId]: "" }));
      setSuccessMessage("Your work was submitted for teacher review.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Submission failed.");
    }
  }

  if (!student) {
    return (
      <Screen contentStyle={styles.empty}>
        <GraduationCap size={36} color={colors.primary} />
        <Text style={styles.emptyTitle}>No student selected</Text>
        <Text style={styles.emptyText}>Add a student account before opening Student Mode.</Text>
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.mark}>
          <GraduationCap size={24} color={colors.primaryDark} />
        </View>
        <Text style={styles.title}>Student Mode</Text>
        <Text style={styles.subtitle}>
          Assignment-first access for learners, separate from teacher/admin creation tools.
        </Text>
      </View>

      <EnterpriseStatusBanner />

      {(localError || error || successMessage) ? (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>{localError || error || successMessage}</Text>
        </View>
      ) : null}

      <View style={[styles.accessPanel, !studentAccessEnabled && styles.accessPanelBlocked]}>
        <ShieldAlert
          size={20}
          color={studentAccessEnabled ? colors.success : colors.danger}
        />
        <View style={styles.accessCopy}>
          <Text style={styles.panelTitle}>
            {studentAccessEnabled ? "Student Access Enabled" : "Student Access Disabled"}
          </Text>
          <Text style={styles.body}>
            {studentAccessEnabled
              ? "Assignments are loaded through the student-scoped enterprise endpoint."
              : "Tenant policy currently blocks student self-access. Staff can re-enable this in Security."}
          </Text>
        </View>
      </View>

      <View style={styles.profile}>
        <View>
          <Text style={styles.profileName}>{student.name}</Text>
          <Text style={styles.profileMeta}>{student.gradeLevel}</Text>
        </View>
        <StatusPill label={`${student.activeAssignments} active`} tone="success" />
      </View>

      <View style={styles.metricGrid}>
        <MetricCard
          label="Assigned"
          value={visibleAssignments.length}
          helper={isHydrating ? "Loading student scope" : "Open classroom work"}
        />
        <MetricCard
          label="Submitted"
          value={studentSubmissions.length}
          helper={`${reviewedSubmissions.length} reviewed`}
        />
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Assignments</Text>
        {visibleAssignments.map((assignment) => (
          <View key={assignment.id} style={styles.assignment}>
            {(() => {
              const submission = studentSubmissions.find(
                (item) => item.assignmentId === assignment.id
              );
              return (
                <>
            <View style={styles.assignmentTop}>
              <BookOpenCheck size={18} color={colors.primaryDark} />
              <View style={styles.assignmentCopy}>
                <Text style={styles.assignmentTitle}>{assignment.title}</Text>
                <Text style={styles.assignmentMeta}>
                  {titleCase(assignment.resourceType)} - Completion{" "}
                  {formatPercent(assignment.studentCompletionRate)}
                </Text>
              </View>
              <StatusPill
                label={submission?.status.replace(/_/g, " ") ?? assignment.status.replace(/_/g, " ")}
                tone={submission?.status === "reviewed" ? "success" : assignment.status === "assigned" ? "warning" : "neutral"}
              />
            </View>
            <View style={styles.dueRow}>
              <CalendarClock size={15} color={colors.textMuted} />
              <Text style={styles.dueText}>
                Due {new Date(assignment.dueAt).toLocaleDateString()}
              </Text>
            </View>
            <PrimaryButton
              label={assignment.resource ? "Open Assignment" : "Resource Pending"}
              variant="secondary"
              disabled={!assignment.resource}
              onPress={() => {
                if (assignment.resource) {
                  setCurrentResource(assignment.resource);
                  router.push("/preview");
                }
              }}
            />
            {submission ? (
              <View style={styles.submissionBox}>
                <Text style={styles.assignmentMeta}>
                  Submitted {new Date(submission.submittedAt).toLocaleString()}
                  {submission.score !== undefined ? ` - Score ${submission.score}/${submission.maxScore}` : ""}
                </Text>
                <Text style={styles.submissionText}>{submission.responseText}</Text>
                {submission.feedback ? (
                  <Text style={styles.feedbackText}>Teacher feedback: {submission.feedback}</Text>
                ) : (
                  <Text style={styles.assignmentMeta}>Waiting for teacher review.</Text>
                )}
                {submission.rubricScores?.length ? (
                  <View style={styles.rubricScoreList}>
                    {submission.rubricScores.map((score) => (
                      <Text key={score.criterionId} style={styles.assignmentMeta}>
                        {score.label}: {score.score}/{score.maxScore}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : (
              <View style={styles.submitBox}>
                <TextInput
                  value={responses[assignment.id] ?? ""}
                  onChangeText={(value) =>
                    setResponses((current) => ({ ...current, [assignment.id]: value }))
                  }
                  placeholder="Write your answer or reflection for this assignment."
                  multiline
                  style={styles.responseInput}
                  textAlignVertical="top"
                />
                <PrimaryButton
                  label={isSaving ? "Submitting..." : "Submit Work"}
                  disabled={isSaving}
                  onPress={() => void submitWork(assignment.id)}
                />
              </View>
            )}
                </>
              );
            })()}
          </View>
        ))}
        {!visibleAssignments.length ? (
          <Text style={styles.body}>
            {studentAccessEnabled
              ? "No visible assignments are available for this student."
              : "Assignments are hidden while student self-access is disabled."}
          </Text>
        ) : null}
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
  profile: {
    minHeight: 82,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  profileName: { ...typography.h3, color: colors.text },
  profileMeta: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  metricGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  accessPanel: {
    flexDirection: "row",
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: "#b9e6c2",
    borderRadius: 8,
    backgroundColor: "#eaf7ed",
    padding: spacing.md
  },
  accessPanelBlocked: {
    borderColor: "#ffcbc5",
    backgroundColor: colors.dangerSoft
  },
  accessCopy: {
    flex: 1,
    gap: spacing.xs
  },
  panel: {
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  panelTitle: { ...typography.h3, color: colors.text },
  body: { ...typography.body, color: colors.text },
  notice: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  noticeText: { ...typography.body, color: colors.text },
  assignment: {
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  assignmentTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm
  },
  assignmentCopy: { flex: 1, gap: 2 },
  assignmentTitle: { ...typography.label, color: colors.text },
  assignmentMeta: { ...typography.caption, color: colors.textMuted },
  dueRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs
  },
  dueText: { ...typography.caption, color: colors.textMuted },
  submitBox: {
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md
  },
  responseInput: {
    minHeight: 92,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md,
    ...typography.body,
    color: colors.text
  },
  submissionBox: {
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md
  },
  submissionText: { ...typography.body, color: colors.text },
  feedbackText: { ...typography.caption, color: colors.primaryDark },
  rubricScoreList: {
    gap: 2,
    marginTop: spacing.xs
  },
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
