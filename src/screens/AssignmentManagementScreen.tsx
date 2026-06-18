import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Bell, BookOpenCheck, CheckCircle2, Eye, PlugZap, ShieldAlert } from "lucide-react-native";
import { EnterpriseStatusBanner } from "@/components/EnterpriseStatusBanner";
import { MetricCard } from "@/components/MetricCard";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Screen } from "@/components/Screen";
import { StatusPill } from "@/components/StatusPill";
import { useEnterpriseStore } from "@/features/enterprise/enterpriseStore";
import { evaluateOperationalPolicyGate } from "@/features/enterprise/policyGate";
import { useEnterpriseHydration } from "@/features/enterprise/useEnterpriseHydration";
import { useResourceStore } from "@/features/resource-generation/resourceStore";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";
import { formatPercent, titleCase } from "@/utils/format";

function deliveryTone(status: string) {
  if (status === "delivered" || status === "ready") {
    return "success" as const;
  }

  if (status === "blocked" || status === "closed") {
    return "danger" as const;
  }

  return "warning" as const;
}

function lmsRunTone(status: string) {
  if (status === "synced") {
    return "success" as const;
  }

  if (status === "failed") {
    return "danger" as const;
  }

  return "warning" as const;
}

function aiSafetyTone(status?: string, riskLevel?: string) {
  if (status === "blocked" || riskLevel === "high") {
    return "danger" as const;
  }

  if (!status || status === "needs_review" || riskLevel === "medium") {
    return "warning" as const;
  }

  return "success" as const;
}

function aiSafetyLabel(status?: string) {
  if (!status) {
    return "AI provenance missing";
  }

  return `AI ${titleCase(status.replace(/_/g, " "))}`;
}

interface FailedAssignmentAction {
  label: string;
  retry: () => void;
}

export function AssignmentManagementScreen() {
  const {
    snapshot,
    lmsSyncQueue,
    loadLmsSyncQueue,
    syncAssignmentToLms,
    retryLmsSyncRun,
    updateAssignmentDelivery,
    upsertAssignmentRubric,
    reviewStudentSubmission,
    isSaving,
    error,
    clearError
  } = useEnterpriseStore();
  const setCurrentResource = useResourceStore((state) => state.setCurrentResource);
  const [localError, setLocalError] = useState<string>();
  const [failedAction, setFailedAction] = useState<FailedAssignmentAction>();
  const [successMessage, setSuccessMessage] = useState<string>();
  const connectedIntegration = snapshot.integrations.find(
    (integration) => integration.status === "connected"
  );
  const deliveredAssignments = useMemo(
    () => snapshot.assignments.filter((assignment) => assignment.deliveryStatus === "delivered"),
    [snapshot.assignments]
  );
  const readyAssignments = useMemo(
    () => snapshot.assignments.filter((assignment) => assignment.deliveryStatus === "ready"),
    [snapshot.assignments]
  );
  const blockedAssignments = useMemo(
    () =>
      snapshot.assignments.filter((assignment) =>
        ["not_ready", "blocked"].includes(assignment.deliveryStatus)
      ),
    [snapshot.assignments]
  );
  const lmsSyncedAssignments = useMemo(
    () => snapshot.assignments.filter((assignment) => assignment.lmsSyncStatus === "synced"),
    [snapshot.assignments]
  );
  const submittedSubmissions = useMemo(
    () => snapshot.studentSubmissions.filter((submission) => submission.status === "submitted"),
    [snapshot.studentSubmissions]
  );
  const reviewedSubmissions = useMemo(
    () => snapshot.studentSubmissions.filter((submission) => submission.status === "reviewed"),
    [snapshot.studentSubmissions]
  );
  const rubricAlignedAssignments = useMemo(
    () => snapshot.assignments.filter((assignment) => assignment.rubric),
    [snapshot.assignments]
  );
  const deliveryComplianceGate = useMemo(
    () =>
      evaluateOperationalPolicyGate(snapshot, {
        label: "assignment delivery",
        actions: ["assignment.deliver"]
      }),
    [snapshot]
  );

  useEnterpriseHydration();

  useEffect(() => {
    void loadLmsSyncQueue();
  }, [loadLmsSyncQueue]);

  function clearAssignmentMessageState() {
    clearError();
    setFailedAction(undefined);
    setLocalError(undefined);
    setSuccessMessage(undefined);
  }

  function assignmentActionErrorMessage(actionError: unknown, fallback: string) {
    return actionError instanceof Error ? actionError.message : fallback;
  }

  async function runAssignmentMutation(
    label: string,
    fallbackMessage: string,
    action: () => Promise<string>
  ) {
    clearAssignmentMessageState();

    try {
      const message = await action();
      setSuccessMessage(message);
    } catch (actionError) {
      setLocalError(assignmentActionErrorMessage(actionError, fallbackMessage));
      setFailedAction({
        label,
        retry: () => {
          void runAssignmentMutation(label, fallbackMessage, action);
        }
      });
    }
  }

  function refreshAssignmentReadModels() {
    clearAssignmentMessageState();
    void loadLmsSyncQueue();
  }

  async function syncLms(assignmentId: string) {
    clearAssignmentMessageState();

    if (!connectedIntegration) {
      setLocalError("No connected LMS integration is available.");
      return;
    }

    await runAssignmentMutation("Sync assignment to LMS", "LMS sync failed.", async () => {
      await syncAssignmentToLms({
        assignmentId,
        integrationId: connectedIntegration.id
      });
      return "Assignment was synced to LMS.";
    });
  }

  async function retryLms(runId: string) {
    clearAssignmentMessageState();

    if (!connectedIntegration) {
      setLocalError("No connected LMS integration is available for retry.");
      return;
    }

    await runAssignmentMutation("Retry LMS sync", "LMS retry failed.", async () => {
      await retryLmsSyncRun({
        runId,
        integrationId: connectedIntegration.id
      });
      return "LMS sync retry completed.";
    });
  }

  async function deliveryAction(
    assignmentId: string,
    action: "publish" | "close" | "remind"
  ) {
    const actionCopy = {
      close: {
        label: "Close assignment",
        note: "Closed from assignment delivery console.",
        success: "Assignment was closed."
      },
      publish: {
        label: "Publish assignment",
        note: "Published from assignment delivery console.",
        success: "Assignment is visible to students."
      },
      remind: {
        label: "Send assignment reminder",
        note: "Reminder sent from assignment delivery console.",
        success: "Reminder was recorded."
      }
    } satisfies Record<typeof action, { label: string; note: string; success: string }>;

    await runAssignmentMutation(actionCopy[action].label, "Assignment delivery update failed.", async () => {
      await updateAssignmentDelivery({
        assignmentId,
        action,
        note: actionCopy[action].note
      });
      return actionCopy[action].success;
    });
  }

  async function reviewSubmission(submissionId: string) {
    await runAssignmentMutation("Review student submission", "Submission review failed.", async () => {
      const submission = snapshot.studentSubmissions.find((item) => item.id === submissionId);
      const assignment = snapshot.assignments.find(
        (item) => item.id === submission?.assignmentId
      );
      const rubricScores = assignment?.rubric?.criteria.map((criterion, index) => ({
        criterionId: criterion.id,
        score: Math.max(0, criterion.maxScore - (index === 0 ? 1 : 0)),
        feedback: `${criterion.label} reviewed against the aligned standard.`
      }));
      await reviewStudentSubmission({
        submissionId,
        score: 8,
        maxScore: 10,
        feedback: assignment?.rubric
          ? "Reviewed with rubric criteria and standards alignment."
          : "Reviewed from the assignment console. Good progress; revise any missed details before the next activity.",
        rubricScores
      });
      return "Student submission was reviewed.";
    });
  }

  async function attachRubric(assignmentId: string) {
    const assignment = snapshot.assignments.find((item) => item.id === assignmentId);
    const classroom = snapshot.classrooms.find((item) => item.id === assignment?.classroomId);
    const subject = assignment?.resource?.input.subject ?? classroom?.subjectFocus[0] ?? "general";
    const standards = snapshot.curriculumStandards
      .filter(
        (standard) =>
          standard.subject === subject || classroom?.subjectFocus.includes(standard.subject)
      )
      .slice(0, 3);
    const fallbackStandards = standards.length ? standards : snapshot.curriculumStandards.slice(0, 3);

    await runAssignmentMutation("Attach assignment rubric", "Rubric update failed.", async () => {
      await upsertAssignmentRubric({
        assignmentId,
        title: `${assignment?.title ?? "Assignment"} Rubric`,
        standardIds: fallbackStandards.map((standard) => standard.id),
        criteria: [
          {
            label: "Content understanding",
            description: "Shows accurate understanding of the lesson objective.",
            maxScore: 4,
            standardIds: fallbackStandards.slice(0, 1).map((standard) => standard.id)
          },
          {
            label: "Academic vocabulary",
            description: "Uses relevant vocabulary and precise classroom language.",
            maxScore: 3,
            standardIds: fallbackStandards.slice(1, 2).map((standard) => standard.id)
          },
          {
            label: "Clear response",
            description: "Communicates the answer clearly with useful supporting detail.",
            maxScore: 3,
            standardIds: fallbackStandards.slice(2, 3).map((standard) => standard.id)
          }
        ]
      });
      return "Rubric and standards alignment were attached.";
    });
  }

  const lmsRuns = lmsSyncQueue?.runs ?? snapshot.lmsSyncRuns;
  const failedLmsRuns = lmsRuns.filter((run) => run.status === "failed");
  const retryableLmsRuns = failedLmsRuns.filter((run) => run.attempt < run.maxAttempts);
  const visibleStatusMessage = localError || error || successMessage;
  const hasVisibleError = Boolean(localError || error);

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.mark}>
          <BookOpenCheck size={24} color={colors.primaryDark} />
        </View>
        <Text style={styles.title}>Assignments</Text>
        <Text style={styles.subtitle}>
          Classroom work, attached resources, completion status, and LMS handoff.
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
              {hasVisibleError ? "Assignment action needs attention" : "Assignment action completed"}
            </Text>
            {failedAction ? <StatusPill label={failedAction.label} tone="warning" /> : null}
          </View>
          <Text style={styles.noticeText}>{visibleStatusMessage}</Text>
          {hasVisibleError ? (
            <View style={styles.noticeActions}>
              {failedAction ? (
                <PrimaryButton
                  accessibilityLabel={`Retry last assignment action: ${failedAction.label}`}
                  label="Retry Last Assignment Action"
                  onPress={failedAction.retry}
                  style={styles.noticeButton}
                  variant="secondary"
                />
              ) : null}
              <PrimaryButton
                accessibilityLabel="Refresh assignment LMS read models"
                label="Refresh Assignment Data"
                onPress={refreshAssignmentReadModels}
                style={styles.noticeButton}
                variant={failedAction ? "ghost" : "secondary"}
              />
            </View>
          ) : null}
        </View>
      ) : null}

      {deliveryComplianceGate.blocked ? (
        <View style={[styles.notice, styles.warningNotice]}>
          <Text style={styles.noticeTitle}>Compliance gate blocking delivery</Text>
          {deliveryComplianceGate.blockers.slice(0, 3).map((blocker) => (
            <Text key={blocker} style={styles.noticeText}>- {blocker}</Text>
          ))}
        </View>
      ) : null}

      <View style={styles.metricGrid}>
        <MetricCard
          label="Delivered"
          value={deliveredAssignments.length}
          helper={`${readyAssignments.length} ready`}
          icon={<Eye size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Needs action"
          value={blockedAssignments.length}
          helper="blocked or not ready"
          icon={<ShieldAlert size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="LMS synced"
          value={lmsSyncedAssignments.length}
          helper={`${retryableLmsRuns.length} retryable issue`}
          icon={<PlugZap size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Needs review"
          value={submittedSubmissions.length}
          helper={`${reviewedSubmissions.length} reviewed`}
          icon={<CheckCircle2 size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Rubric aligned"
          value={rubricAlignedAssignments.length}
          helper={`${snapshot.curriculumStandards.length} standards available`}
          icon={<BookOpenCheck size={18} color={colors.primaryDark} />}
        />
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Submission Review Queue</Text>
          <StatusPill
            label={`${submittedSubmissions.length} pending`}
            tone={submittedSubmissions.length ? "warning" : "success"}
          />
        </View>
        {snapshot.studentSubmissions.slice(0, 5).map((submission) => {
          const assignment = snapshot.assignments.find(
            (item) => item.id === submission.assignmentId
          );
          return (
            <View key={submission.id} style={styles.submissionRow}>
              <View style={styles.rowCopy}>
                <Text style={styles.rowTitle}>{submission.studentName}</Text>
                <Text style={styles.rowMeta}>
                  {assignment?.title ?? "Assignment"} - {submission.status.replace(/_/g, " ")}
                </Text>
                <Text style={styles.submissionText} numberOfLines={2}>
                  {submission.responseText}
                </Text>
                {submission.feedback ? (
                  <Text style={styles.feedbackText}>
                    Feedback: {submission.feedback}
                  </Text>
                ) : null}
                {submission.rubricScores?.length ? (
                  <View style={styles.rubricScoreList}>
                    {submission.rubricScores.map((score) => (
                      <Text key={score.criterionId} style={styles.rowMeta}>
                        {score.label}: {score.score}/{score.maxScore}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </View>
              <View style={styles.submissionActions}>
                <StatusPill
                  label={
                    submission.score !== undefined
                      ? `${submission.score}/${submission.maxScore}`
                      : submission.status
                  }
                  tone={submission.status === "reviewed" ? "success" : "warning"}
                />
                {submission.status === "submitted" ? (
                  <PrimaryButton
                    accessibilityLabel={`Review submission for ${submission.studentName}`}
                    label={assignment?.rubric ? "Review Rubric" : "Review 8/10"}
                    disabled={isSaving}
                    onPress={() => void reviewSubmission(submission.id)}
                    style={styles.reviewButton}
                  />
                ) : null}
              </View>
            </View>
          );
        })}
        {!snapshot.studentSubmissions.length ? (
          <Text style={styles.rowMeta}>No student submissions have been received yet.</Text>
        ) : null}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>LMS Sync Operations</Text>
          <StatusPill
            label={`${lmsSyncQueue?.failed ?? failedLmsRuns.length} failed`}
            tone={(lmsSyncQueue?.failed ?? failedLmsRuns.length) ? "danger" : "success"}
          />
        </View>
        {lmsRuns.slice(0, 5).map((run) => (
          <View key={run.id} style={styles.integrationRow}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{run.assignmentTitle}</Text>
              <Text style={styles.rowMeta}>
                {run.integrationName} - attempt {run.attempt}/{run.maxAttempts} -{" "}
                {run.classroomName ?? "Classroom"}
              </Text>
              {run.errorMessage ? (
                <Text style={styles.warningText}>{run.errorMessage}</Text>
              ) : null}
            </View>
            <View style={styles.lmsRunActions}>
              <StatusPill label={run.status} tone={lmsRunTone(run.status)} />
              {run.status === "failed" && run.attempt < run.maxAttempts ? (
                <PrimaryButton
                  accessibilityLabel={`Retry LMS sync for ${run.assignmentTitle}`}
                  label={isSaving ? "Retrying..." : "Retry"}
                  variant="secondary"
                  disabled={isSaving || !connectedIntegration}
                  onPress={() => void retryLms(run.id)}
                  style={styles.retryButton}
                />
              ) : null}
            </View>
          </View>
        ))}
        {!lmsRuns.length ? (
          <Text style={styles.rowMeta}>No LMS sync runs have been recorded yet.</Text>
        ) : null}
      </View>

      <View style={styles.integrationPanel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>LMS Connections</Text>
          <PlugZap size={18} color={colors.textMuted} />
        </View>
        {snapshot.integrations.map((integration) => (
          <View key={integration.id} style={styles.integrationRow}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{integration.name}</Text>
              <Text style={styles.rowMeta}>{integration.description}</Text>
            </View>
            <StatusPill
              label={integration.status.replace(/_/g, " ")}
              tone={
                integration.status === "connected"
                  ? "success"
                  : integration.status === "needs_attention"
                    ? "warning"
                    : "neutral"
              }
            />
          </View>
        ))}
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Assignment Queue</Text>
        {snapshot.assignments.map((assignment) => {
          const classroom = snapshot.classrooms.find(
            (item) => item.id === assignment.classroomId
          );
          const isSynced = assignment.lmsSyncStatus === "synced";
          const readiness = assignment.deliveryReadiness;
          const aiSafety = assignment.resource?.governance;
          const complianceGate = evaluateOperationalPolicyGate(snapshot, {
            label: "assignment delivery",
            actions: ["assignment.deliver"],
            entityType: "assignment",
            entityId: assignment.id
          });
          const canPublish =
            assignment.deliveryStatus === "ready" &&
            !readiness.blockers.length &&
            !complianceGate.blocked;
          return (
            <View key={assignment.id} style={styles.assignmentCard}>
              <View style={styles.assignmentTop}>
                <View style={styles.rowCopy}>
                  <Text style={styles.assignmentTitle}>{assignment.title}</Text>
                  <Text style={styles.rowMeta}>
                    {classroom?.name || "Classroom"} - {titleCase(assignment.resourceType)}
                  </Text>
                </View>
                <StatusPill
                  label={titleCase(assignment.deliveryStatus)}
                  tone={deliveryTone(assignment.deliveryStatus)}
                />
              </View>

              <View style={styles.detailGrid}>
                <View style={styles.detailBox}>
                  <Text style={styles.detailLabel}>Completion</Text>
                  <Text style={styles.detailValue}>
                    {formatPercent(assignment.studentCompletionRate)}
                  </Text>
                </View>
                <View style={styles.detailBox}>
                  <Text style={styles.detailLabel}>Reviewed</Text>
                  <Text style={styles.detailValue}>
                    {assignment.reviewedCount ?? 0}/{assignment.submittedCount ?? 0}
                  </Text>
                </View>
                <View style={styles.detailBox}>
                  <Text style={styles.detailLabel}>Avg score</Text>
                  <Text style={styles.detailValue}>
                    {assignment.averageScore !== undefined ? formatPercent(assignment.averageScore) : "Pending"}
                  </Text>
                </View>
                <View style={styles.detailBox}>
                  <Text style={styles.detailLabel}>Due</Text>
                  <Text style={styles.detailValue}>
                    {new Date(assignment.dueAt).toLocaleDateString()}
                  </Text>
                </View>
                <View style={styles.detailBox}>
                  <Text style={styles.detailLabel}>Students</Text>
                  <Text style={styles.detailValue}>
                    {assignment.studentVisible ? "Visible" : "Hidden"}
                  </Text>
                </View>
                <View style={styles.detailBox}>
                  <Text style={styles.detailLabel}>Readiness</Text>
                  <Text style={styles.detailValue}>
                    {readiness.blockers.length ? `${readiness.blockers.length} blocker` : "Ready"}
                  </Text>
                </View>
                <View style={styles.detailBox}>
                  <Text style={styles.detailLabel}>Compliance</Text>
                  <Text style={styles.detailValue}>
                    {complianceGate.blocked ? `${complianceGate.blockers.length} blocker` : "Clear"}
                  </Text>
                </View>
              </View>

              <View style={styles.rubricPanel}>
                <View style={styles.panelHeader}>
                  <Text style={styles.sectionLabel}>Rubric & Standards</Text>
                  <StatusPill
                    label={assignment.rubric ? `${assignment.rubric.criteria.length} criteria` : "not aligned"}
                    tone={assignment.rubric ? "success" : "warning"}
                  />
                </View>
                {assignment.rubric ? (
                  <>
                    {assignment.rubric.criteria.map((criterion) => (
                      <Text key={criterion.id} style={styles.rowMeta}>
                        {criterion.label} - {criterion.maxScore} pts -{" "}
                        {criterion.standardIds
                          .map(
                            (standardId) =>
                              snapshot.curriculumStandards.find((standard) => standard.id === standardId)
                                ?.code ?? standardId
                          )
                          .join(", ")}
                      </Text>
                    ))}
                  </>
                ) : (
                  <PrimaryButton
                    accessibilityLabel={`Attach rubric for ${assignment.title}`}
                    label="Attach Rubric"
                    variant="secondary"
                    disabled={isSaving}
                    onPress={() => void attachRubric(assignment.id)}
                  />
                )}
              </View>

              {assignment.lmsName ? (
                <Text style={styles.syncText}>
                  Synced to {assignment.lmsName} on{" "}
                  {assignment.lmsSyncedAt
                    ? new Date(assignment.lmsSyncedAt).toLocaleString()
                    : "recently"}
                </Text>
              ) : null}

              <View style={styles.approvalRow}>
                <StatusPill
                  label={assignment.approvalStatus === "approved" ? "approved resource" : "review required"}
                  tone={assignment.approvalStatus === "approved" ? "success" : "warning"}
                />
                <StatusPill
                  label={aiSafetyLabel(aiSafety?.status)}
                  tone={aiSafetyTone(aiSafety?.status, aiSafety?.riskLevel)}
                />
                {assignment.policyDecisionId ? (
                  <Text style={styles.rowMeta}>Policy decision recorded</Text>
                ) : null}
                <StatusPill
                  label={isSynced ? "lms synced" : "lms pending"}
                  tone={isSynced ? "success" : connectedIntegration ? "warning" : "neutral"}
                />
                <StatusPill
                  label={complianceGate.blocked ? "policy blocked" : "policy clear"}
                  tone={complianceGate.blocked ? "danger" : "success"}
                />
              </View>

              {readiness.blockers.length || readiness.warnings.length || complianceGate.blockers.length ? (
                <View style={styles.readinessBox}>
                  {complianceGate.blockers.map((blocker) => (
                    <Text key={blocker} style={styles.blockerText}>- {blocker}</Text>
                  ))}
                  {readiness.blockers.map((blocker) => (
                    <Text key={blocker} style={styles.blockerText}>- {blocker}</Text>
                  ))}
                  {readiness.warnings.map((warning) => (
                    <Text key={warning} style={styles.warningText}>- {warning}</Text>
                  ))}
                </View>
              ) : null}

              {assignment.lastReminderAt ? (
                <Text style={styles.syncText}>
                  Last reminder {new Date(assignment.lastReminderAt).toLocaleString()}
                </Text>
              ) : null}

              <View style={styles.buttonRow}>
                <PrimaryButton
                  accessibilityLabel={
                    assignment.resource
                      ? `Open assignment resource ${assignment.title}`
                      : `Assignment resource pending for ${assignment.title}`
                  }
                  label={assignment.resource ? "Open Resource" : "Resource Pending"}
                  variant="secondary"
                  disabled={!assignment.resource}
                  onPress={() => {
                    if (assignment.resource) {
                      setCurrentResource(assignment.resource);
                      router.push("/preview");
                    }
                  }}
                  style={styles.button}
                />
                <PrimaryButton
                  accessibilityLabel={
                    isSynced
                      ? `Assignment ${assignment.title} already synced to LMS`
                      : `Sync assignment ${assignment.title} to LMS`
                  }
                  label={isSynced ? "Synced" : isSaving ? "Syncing..." : "Sync LMS"}
                  disabled={isSaving || isSynced || !connectedIntegration}
                  onPress={() => void syncLms(assignment.id)}
                  style={styles.button}
                />
                <PrimaryButton
                  accessibilityLabel={
                    assignment.studentVisible
                      ? `Assignment ${assignment.title} already delivered`
                      : `Publish assignment ${assignment.title}`
                  }
                  label={assignment.studentVisible ? "Delivered" : "Publish"}
                  variant={assignment.studentVisible ? "secondary" : "primary"}
                  icon={<CheckCircle2 size={16} color={assignment.studentVisible ? colors.primaryDark : "#ffffff"} />}
                  disabled={isSaving || !canPublish || assignment.studentVisible}
                  onPress={() => void deliveryAction(assignment.id, "publish")}
                  style={styles.button}
                />
                <PrimaryButton
                  accessibilityLabel={`Send reminder for assignment ${assignment.title}`}
                  label="Remind"
                  variant="secondary"
                  icon={<Bell size={16} color={colors.primaryDark} />}
                  disabled={isSaving || !assignment.studentVisible || assignment.deliveryStatus === "closed"}
                  onPress={() => void deliveryAction(assignment.id, "remind")}
                  style={styles.button}
                />
                <PrimaryButton
                  accessibilityLabel={`Close assignment ${assignment.title}`}
                  label="Close"
                  variant="danger"
                  disabled={isSaving || assignment.deliveryStatus === "closed"}
                  onPress={() => void deliveryAction(assignment.id, "close")}
                  style={styles.button}
                />
              </View>
            </View>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.sm, maxWidth: "100%", minWidth: 0 },
  mark: {
    width: 46,
    height: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: colors.primarySoft
  },
  title: { ...typography.h1, color: colors.text },
  subtitle: {
    ...typography.body,
    color: colors.textMuted,
    flexShrink: 1,
    maxWidth: "100%",
    minWidth: 0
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
    backgroundColor: "#eaf7ed"
  },
  warningNotice: {
    borderColor: colors.amber,
    backgroundColor: colors.amberSoft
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
  integrationPanel: {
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
  integrationRow: {
    minHeight: 62,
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
  submissionRow: {
    minHeight: 84,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  submissionText: { ...typography.caption, color: colors.text },
  feedbackText: { ...typography.caption, color: colors.primaryDark },
  rubricScoreList: {
    gap: 2,
    marginTop: spacing.xs
  },
  submissionActions: {
    minWidth: 116,
    alignItems: "flex-end",
    gap: spacing.sm
  },
  lmsRunActions: {
    minWidth: 112,
    alignItems: "flex-end",
    gap: spacing.sm
  },
  reviewButton: { minWidth: 112 },
  retryButton: { minWidth: 104 },
  assignmentCard: {
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  assignmentTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md
  },
  assignmentTitle: { ...typography.label, color: colors.text },
  detailGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  detailBox: {
    flex: 1,
    minWidth: 126,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md
  },
  detailLabel: { ...typography.caption, color: colors.textMuted },
  detailValue: { ...typography.label, color: colors.text, marginTop: 2 },
  sectionLabel: { ...typography.label, color: colors.text },
  rubricPanel: {
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md
  },
  syncText: { ...typography.caption, color: colors.primaryDark },
  readinessBox: {
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md
  },
  blockerText: { ...typography.caption, color: colors.danger },
  warningText: { ...typography.caption, color: "#8a5a00" },
  approvalRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.sm
  },
  buttonRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  button: { flex: 1, minWidth: 136 }
});
