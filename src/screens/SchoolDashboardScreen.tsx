import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import {
  AlertTriangle,
  BarChart3,
  Bot,
  Building2,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  DatabaseZap,
  Download,
  KeyRound,
  LineChart,
  Palette,
  PlugZap,
  School,
  ShieldAlert,
  ShieldCheck,
  UsersRound
} from "lucide-react-native";
import { EnterpriseStatusBanner } from "@/components/EnterpriseStatusBanner";
import { MetricCard } from "@/components/MetricCard";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Screen } from "@/components/Screen";
import { StatusPill } from "@/components/StatusPill";
import { ProgressRiskLevel } from "@/features/enterprise/types";
import { useEnterpriseStore } from "@/features/enterprise/enterpriseStore";
import { useEnterpriseHydration } from "@/features/enterprise/useEnterpriseHydration";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";

function formatPercent(rate?: number) {
  return `${Math.round((rate ?? 0) * 100)}%`;
}

function riskTone(risk?: ProgressRiskLevel) {
  if (risk === "high") {
    return "danger" as const;
  }

  if (risk === "medium") {
    return "warning" as const;
  }

  if (risk === "low") {
    return "success" as const;
  }

  return "neutral" as const;
}

export function SchoolDashboardScreen() {
  const {
    snapshot,
    auditLog,
    progressAnalytics,
    loadAnalytics,
    loadAuditLog,
    loadProgressAnalytics
  } = useEnterpriseStore();
  const { analytics } = snapshot;
  useEnterpriseHydration();

  useEffect(() => {
    void loadAnalytics();
    void loadAuditLog();
    void loadProgressAnalytics();
  }, [loadAnalytics, loadAuditLog, loadProgressAnalytics]);

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.mark}>
          <School size={24} color={colors.primaryDark} />
        </View>
        <Text style={styles.title}>School Console</Text>
        <Text style={styles.subtitle}>
          Enterprise controls for seats, classrooms, review workflows, branding, SSO, and LMS connections.
        </Text>
      </View>

      <EnterpriseStatusBanner />

      <View style={styles.metricGrid}>
        <MetricCard
          label="Resources this month"
          value={analytics.resourcesGeneratedThisMonth}
          helper={`${analytics.pdfExportsThisMonth} PDF exports`}
          icon={<BarChart3 size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Active teachers"
          value={analytics.activeTeachers}
          helper={`${snapshot.teachers.length} seats in this demo org`}
          icon={<UsersRound size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Active students"
          value={analytics.activeStudents}
          helper={`${snapshot.classrooms.length} classroom groups`}
          icon={<School size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Approvals"
          value={analytics.approvalQueueCount}
          helper="Pending review queue"
          icon={<ClipboardCheck size={18} color={colors.primaryDark} />}
        />
      </View>

      <View style={styles.metricGrid}>
        <MetricCard
          label="Average completion"
          value={progressAnalytics ? formatPercent(progressAnalytics.averageCompletionRate) : "--"}
          helper={progressAnalytics ? `${progressAnalytics.masteryBand} mastery` : "Loading progress"}
          icon={<LineChart size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Students at risk"
          value={progressAnalytics?.studentsAtRisk ?? "--"}
          helper={`${snapshot.students.length} rostered students`}
          icon={<AlertTriangle size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Classrooms at risk"
          value={progressAnalytics?.classroomsAtRisk ?? "--"}
          helper={`${snapshot.classrooms.length} classroom groups`}
          icon={<School size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Visible assignments"
          value={progressAnalytics?.visibleAssignments ?? "--"}
          helper={`${progressAnalytics?.deliveredAssignments ?? 0} delivered`}
          icon={<ClipboardList size={18} color={colors.primaryDark} />}
        />
      </View>

      <View style={styles.actionRow}>
        <PrimaryButton label="Admin Center" onPress={() => router.push("/admin-center")} style={styles.actionButton} icon={<ClipboardList size={18} color="#ffffff" />} />
        <PrimaryButton label="AI Operations" variant="secondary" onPress={() => router.push("/ai-operations" as never)} style={styles.actionButton} icon={<Bot size={18} color={colors.text} />} />
        <PrimaryButton label="Approvals" onPress={() => router.push("/approvals")} style={styles.actionButton} />
        <PrimaryButton label="Rollout" variant="secondary" onPress={() => router.push("/implementation")} style={styles.actionButton} />
        <PrimaryButton label="District Launch" variant="secondary" onPress={() => router.push("/district-launch")} style={styles.actionButton} />
        <PrimaryButton label="Analytics" variant="secondary" onPress={() => router.push("/analytics")} style={styles.actionButton} />
        <PrimaryButton label="Reports" variant="secondary" onPress={() => router.push("/reports")} style={styles.actionButton} />
        <PrimaryButton label="Organizations" variant="secondary" onPress={() => router.push("/organizations")} style={styles.actionButton} />
        <PrimaryButton label="Roster" variant="secondary" onPress={() => router.push("/roster")} style={styles.actionButton} />
        <PrimaryButton label="Assignments" variant="secondary" onPress={() => router.push("/assignments")} style={styles.actionButton} />
        <PrimaryButton label="Standards" variant="secondary" onPress={() => router.push("/standards")} style={styles.actionButton} />
        <PrimaryButton label="Security" variant="secondary" onPress={() => router.push("/security")} style={styles.actionButton} />
        <PrimaryButton label="Compliance" variant="secondary" onPress={() => router.push("/compliance")} style={styles.actionButton} />
        <PrimaryButton label="Data" variant="secondary" onPress={() => router.push("/data-governance")} style={styles.actionButton} />
        <PrimaryButton label="Billing" variant="secondary" onPress={() => router.push("/billing")} style={styles.actionButton} />
        <PrimaryButton label="Access" variant="secondary" onPress={() => router.push("/access-control")} style={styles.actionButton} />
        <PrimaryButton label="Branding" variant="secondary" onPress={() => router.push("/branding")} style={styles.actionButton} />
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Progress & Intervention</Text>
          <StatusPill
            label={progressAnalytics?.riskLevel ?? "loading"}
            tone={riskTone(progressAnalytics?.riskLevel)}
          />
        </View>
        {progressAnalytics ? (
          <>
            <View style={styles.progressHeaderRow}>
              <Text style={styles.body}>
                {formatPercent(progressAnalytics.averageCompletionRate)} average completion across{" "}
                {progressAnalytics.visibleAssignments} student-visible assignment(s).
              </Text>
              <StatusPill
                label={`${progressAnalytics.overdueAssignments} overdue`}
                tone={progressAnalytics.overdueAssignments ? "danger" : "success"}
              />
            </View>

            {progressAnalytics.interventionFlags.length ? (
              <View style={styles.flagList}>
                {progressAnalytics.interventionFlags.map((flag) => (
                  <Text key={flag} style={styles.flagText}>
                    {flag}
                  </Text>
                ))}
              </View>
            ) : (
              <Text style={styles.body}>No intervention flags are open right now.</Text>
            )}

            <Text style={styles.sectionLabel}>Classroom risk</Text>
            {progressAnalytics.classroomSummaries.slice(0, 3).map((classroom) => (
              <View key={classroom.classroomId} style={styles.progressRow}>
                <View style={styles.rowCopy}>
                  <Text style={styles.rowTitle}>{classroom.classroomName}</Text>
                  <Text style={styles.rowMeta}>
                    {classroom.teacherName} - {formatPercent(classroom.averageCompletionRate)} completion -{" "}
                    {classroom.deliveredAssignments} delivered
                  </Text>
                </View>
                <StatusPill label={classroom.riskLevel} tone={riskTone(classroom.riskLevel)} />
              </View>
            ))}

            <Text style={styles.sectionLabel}>Students needing follow-up</Text>
            {progressAnalytics.studentSummaries.slice(0, 4).map((student) => (
              <View key={student.studentId} style={styles.progressRow}>
                <View style={styles.rowCopy}>
                  <Text style={styles.rowTitle}>{student.studentName}</Text>
                  <Text style={styles.rowMeta}>
                    {student.classroomName} - {formatPercent(student.completionRate)} completion -{" "}
                    {student.visibleAssignments} visible
                  </Text>
                </View>
                <StatusPill label={student.riskLevel} tone={riskTone(student.riskLevel)} />
              </View>
            ))}
          </>
        ) : (
          <Text style={styles.body}>Loading progress analytics...</Text>
        )}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Tenant & Organizations</Text>
          <Building2 size={18} color={colors.textMuted} />
        </View>
        <Text style={styles.body}>
          {snapshot.tenant.name} runs on the {snapshot.tenant.plan} plan with{" "}
          {snapshot.organizationUnits.length} district/school units and{" "}
          {snapshot.tenant.studentLimit} student capacity.
        </Text>
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Teacher Seats</Text>
        {snapshot.teachers.map((teacher) => (
          <View key={teacher.id} style={styles.row}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{teacher.name}</Text>
              <Text style={styles.rowMeta}>{teacher.email}</Text>
            </View>
            <StatusPill
              label={teacher.status}
              tone={teacher.status === "active" ? "success" : "warning"}
            />
          </View>
        ))}
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Classroom Groups</Text>
        {snapshot.classrooms.map((classroom) => (
          <View key={classroom.id} style={styles.row}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{classroom.name}</Text>
              <Text style={styles.rowMeta}>
                {classroom.studentCount} students - {classroom.gradeLevel}
              </Text>
            </View>
            <StatusPill label={classroom.subjectFocus.join(", ")} />
          </View>
        ))}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Integrations</Text>
          <PlugZap size={18} color={colors.textMuted} />
        </View>
        {snapshot.integrations.map((integration) => (
          <Pressable key={integration.id} style={styles.row}>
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
          </Pressable>
        ))}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Branding & Export</Text>
          <Palette size={18} color={colors.textMuted} />
        </View>
        <Text style={styles.body}>
          {snapshot.branding.displayName} PDF exports default to{" "}
          {snapshot.exportPolicy.defaultPaperSize.toUpperCase()} using the{" "}
          {snapshot.exportPolicy.defaultPdfTheme.replace(/_/g, " ")} theme. School branding is{" "}
          {snapshot.exportPolicy.forceSchoolBranding ? "forced" : "optional"}.
        </Text>
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Security</Text>
          <ShieldCheck size={18} color={colors.textMuted} />
        </View>
        <Text style={styles.body}>
          {snapshot.tenant.name} uses {snapshot.sso.provider}. Staff enforcement is{" "}
          {snapshot.sso.enforcedForStaff ? "on" : "off"}; student enforcement is{" "}
          {snapshot.sso.enforcedForStudents ? "on" : "off"}. Allowed domains:{" "}
          {snapshot.securityPolicy.allowedEmailDomains.join(", ")}.
        </Text>
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Compliance Policy</Text>
          <ShieldAlert size={18} color={colors.textMuted} />
        </View>
        <Text style={styles.body}>
          {snapshot.compliancePolicies.filter((rule) => rule.status === "enabled").length} active
          policy rules, {snapshot.policyViolations.filter((item) => item.status === "open").length} open
          violations, and {snapshot.policyDecisions.length} retained policy decisions are tracked.
        </Text>
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Data Governance</Text>
          <DatabaseZap size={18} color={colors.textMuted} />
        </View>
        <Text style={styles.body}>
          {snapshot.dataExports.length} export records, {snapshot.retentionRuns.length} retention
          runs, and {snapshot.dataSubjectRequests.filter((item) => item.status === "open" || item.status === "in_review").length} open
          student data requests are tracked for this tenant.
        </Text>
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Billing & Capacity</Text>
          <CreditCard size={18} color={colors.textMuted} />
        </View>
        <Text style={styles.body}>
          {snapshot.tenant.plan} plan, {snapshot.tenant.billingStatus.replace(/_/g, " ")} billing,{" "}
          {snapshot.planUsage.teacherSeatsUsed}/{snapshot.planUsage.teacherSeatLimit} staff seats,
          and {snapshot.planUsage.studentsUsed}/{snapshot.planUsage.studentLimit} student capacity.
        </Text>
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Implementation</Text>
          <ClipboardList size={18} color={colors.textMuted} />
        </View>
        <Text style={styles.body}>
          Rollout is {snapshot.implementationSummary.percentComplete}% complete with{" "}
          {snapshot.implementationSummary.requiredRemaining} required step(s) remaining. Next:{" "}
          {snapshot.implementationSummary.nextMilestone ?? "launch ready"}.
        </Text>
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Reports</Text>
          <Download size={18} color={colors.textMuted} />
        </View>
        <Text style={styles.body}>
          {snapshot.reportExports.length} admin report exports are tracked, with{" "}
          {auditLog.length} retained audit events available for district reporting.
        </Text>
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Access Control</Text>
          <KeyRound size={18} color={colors.textMuted} />
        </View>
        <Text style={styles.body}>
          {snapshot.rolePermissions.length} role policies and{" "}
          {snapshot.sessions.filter((session) => session.status === "active").length} active
          sessions are tracked for this tenant.
        </Text>
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Audit Log</Text>
        {auditLog.length ? (
          auditLog.slice(0, 4).map((entry) => (
            <View key={entry.id} style={styles.auditRow}>
              <View style={styles.rowCopy}>
                <Text style={styles.rowTitle}>{entry.action.replace(/\./g, " ")}</Text>
                <Text style={styles.rowMeta}>
                  {entry.actorName} - {new Date(entry.createdAt).toLocaleString()}
                </Text>
              </View>
              <StatusPill label={entry.entityType} />
            </View>
          ))
        ) : (
          <Text style={styles.body}>No enterprise audit events yet.</Text>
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
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  actionButton: { flexGrow: 1, minWidth: "31%" },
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
  progressHeaderRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md
  },
  flagList: { gap: spacing.xs },
  flagText: {
    ...typography.caption,
    borderLeftWidth: 3,
    borderLeftColor: colors.amber,
    paddingLeft: spacing.sm,
    color: colors.textMuted
  },
  sectionLabel: {
    ...typography.label,
    color: colors.text,
    marginTop: spacing.xs
  },
  progressRow: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  row: {
    minHeight: 62,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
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
  rowCopy: { flex: 1, gap: 2 },
  rowTitle: { ...typography.label, color: colors.text },
  rowMeta: { ...typography.caption, color: colors.textMuted },
  body: { ...typography.body, color: colors.text }
});
