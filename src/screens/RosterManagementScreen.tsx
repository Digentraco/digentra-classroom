import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import {
  AlertTriangle,
  Bell,
  FileSpreadsheet,
  GraduationCap,
  PlayCircle,
  RefreshCw,
  School,
  UserPlus,
  UserX,
  UsersRound
} from "lucide-react-native";
import { EnterpriseStatusBanner } from "@/components/EnterpriseStatusBanner";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Screen } from "@/components/Screen";
import { StatusPill } from "@/components/StatusPill";
import { useEnterpriseStore } from "@/features/enterprise/enterpriseStore";
import { useEnterpriseHydration } from "@/features/enterprise/useEnterpriseHydration";
import {
  EnterpriseRole,
  RosterImportStatus,
  RosterSyncFrequency,
  RosterImportMode,
  RunRosterImportInput
} from "@/features/enterprise/types";
import {
  gradeLevelOptions,
  subjectOptions
} from "@/features/resource-generation/options";
import { Subject } from "@/features/resource-generation/types";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";
import { titleCase } from "@/utils/format";

const roleOptions: EnterpriseRole[] = ["teacher", "reviewer", "curriculum_lead"];

const sampleRosterImport = JSON.stringify(
  {
    source: "sis",
    idempotencyKey: "sis-import-2026-06-14",
    teachers: [
      {
        name: "Elena Rossi",
        email: "elena.rossi@northview.edu",
        roles: ["teacher"]
      }
    ],
    classrooms: [
      {
        name: "Grade 6 Geography Lab",
        gradeLevel: "Grade 6",
        teacherEmail: "elena.rossi@northview.edu",
        subjectFocus: ["geography"]
      }
    ],
    students: [
      {
        name: "Iris M.",
        gradeLevel: "Grade 6",
        classroomName: "Grade 6 Geography Lab"
      },
      {
        name: "Jonah S.",
        gradeLevel: "Grade 6",
        classroomName: "Grade 6 Geography Lab"
      }
    ]
  },
  null,
  2
);

function importStatusTone(status: RosterImportStatus) {
  if (status === "applied") {
    return "success" as const;
  }

  return status === "blocked" ? "danger" : "warning";
}

function notificationTone(severity: "info" | "warning" | "critical") {
  if (severity === "critical") {
    return "danger" as const;
  }

  return severity === "warning" ? "warning" : "neutral";
}

function accountStatusTone(status: "active" | "invited" | "suspended" | "deprovisioned") {
  if (status === "active") {
    return "success" as const;
  }

  if (status === "deprovisioned" || status === "suspended") {
    return "danger" as const;
  }

  return "warning" as const;
}

const syncFrequencies: RosterSyncFrequency[] = ["manual", "hourly", "daily", "weekly"];
const syncModes: RosterImportMode[] = ["dry_run", "apply"];

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType = "default"
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  keyboardType?: "default" | "email-address" | "numeric";
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        keyboardType={keyboardType}
        autoCapitalize={keyboardType === "email-address" ? "none" : "sentences"}
        style={styles.input}
      />
    </View>
  );
}

function SelectableChip({
  label,
  selected,
  onPress
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

export function RosterManagementScreen() {
  const {
    snapshot,
    auditLog,
    createTeacherSeat,
    createClassroom,
    createStudent,
    runRosterImport,
    upsertRosterSyncJob,
    runRosterSyncJob,
    updateRosterImportIssue,
    updateAdminNotification,
    deprovisionUser,
    loadAuditLog,
    isSaving
  } = useEnterpriseStore();
  const [teacherName, setTeacherName] = useState("Nora Patel");
  const [teacherEmail, setTeacherEmail] = useState("nora.patel@northview.edu");
  const [teacherRoles, setTeacherRoles] = useState<EnterpriseRole[]>(["teacher"]);
  const [classroomName, setClassroomName] = useState("Grade 6 Geography");
  const [classroomGrade, setClassroomGrade] = useState("Grade 6");
  const [classroomTeacherId, setClassroomTeacherId] = useState(
    snapshot.teachers[0]?.id || ""
  );
  const [classroomSubjects, setClassroomSubjects] = useState<Subject[]>(["geography"]);
  const [studentName, setStudentName] = useState("Alex R.");
  const [studentGrade, setStudentGrade] = useState("Grade 4");
  const [studentClassroomId, setStudentClassroomId] = useState(
    snapshot.classrooms[0]?.id || ""
  );
  const [rosterImportJson, setRosterImportJson] = useState(sampleRosterImport);
  const [syncProviderName, setSyncProviderName] = useState(
    snapshot.rosterSyncJobs[0]?.providerName ?? "Northview SIS"
  );
  const [syncFrequency, setSyncFrequency] = useState<RosterSyncFrequency>(
    snapshot.rosterSyncJobs[0]?.frequency ?? "daily"
  );
  const [syncMode, setSyncMode] = useState<RosterImportMode>(
    snapshot.rosterSyncJobs[0]?.mode ?? "dry_run"
  );
  const [deprovisionUserType, setDeprovisionUserType] = useState<"teacher" | "student">("teacher");
  const [deprovisionUserId, setDeprovisionUserId] = useState(
    snapshot.teachers.find((teacher) => teacher.status !== "deprovisioned")?.id ?? ""
  );
  const [deprovisionReason, setDeprovisionReason] = useState("User left the school roster.");
  const [localError, setLocalError] = useState<string>();
  const [successMessage, setSuccessMessage] = useState<string>();

  useEnterpriseHydration();

  useEffect(() => {
    void loadAuditLog();
  }, [loadAuditLog]);

  const latestRosterEvents = useMemo(
    () =>
      auditLog.filter((entry) =>
        [
          "teacher.invited",
          "classroom.created",
          "student.created",
          "teacher.deprovisioned",
          "student.deprovisioned",
          "roster.import.validated",
          "roster.import.applied",
          "roster.import.blocked",
          "roster.import.idempotent_replay",
          "roster.sync.scheduled",
          "roster.sync.run",
          "roster.import_issue.updated",
          "admin.notification.updated"
        ].includes(entry.action)
      ),
    [auditLog]
  );
  const latestImportRun = snapshot.rosterImportRuns[0];
  const latestSyncJob = snapshot.rosterSyncJobs[0];
  const latestSyncRun = snapshot.rosterSyncRuns[0];
  const openImportIssues = snapshot.rosterImportIssueQueue.filter(
    (issue) => issue.status === "open"
  );
  const openNotifications = snapshot.adminNotifications.filter(
    (notification) => notification.status !== "resolved"
  );
  const deprovisionTargets =
    deprovisionUserType === "teacher"
      ? snapshot.teachers.filter((teacher) => teacher.status !== "deprovisioned")
      : snapshot.students.filter((student) => student.status !== "deprovisioned");

  function selectDeprovisionType(userType: "teacher" | "student") {
    const nextTarget =
      userType === "teacher"
        ? snapshot.teachers.find((teacher) => teacher.status !== "deprovisioned")?.id
        : snapshot.students.find((student) => student.status !== "deprovisioned")?.id;

    setDeprovisionUserType(userType);
    setDeprovisionUserId(nextTarget ?? "");
  }

  function toggleRole(role: EnterpriseRole) {
    setTeacherRoles((current) =>
      current.includes(role)
        ? current.filter((item) => item !== role)
        : [...current, role]
    );
  }

  function toggleSubject(subject: Subject) {
    setClassroomSubjects((current) =>
      current.includes(subject)
        ? current.filter((item) => item !== subject)
        : [...current, subject]
    );
  }

  async function submitTeacher() {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    if (!teacherName.trim() || !teacherEmail.trim()) {
      setLocalError("Teacher name and email are required.");
      return;
    }

    if (!teacherRoles.length) {
      setLocalError("Choose at least one staff role.");
      return;
    }

    await createTeacherSeat({
      name: teacherName,
      email: teacherEmail,
      roles: teacherRoles
    });
    setSuccessMessage(`${teacherName.trim()} was invited as a staff seat.`);
  }

  async function submitClassroom() {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    if (!classroomName.trim() || !classroomTeacherId || !classroomSubjects.length) {
      setLocalError("Classroom name, teacher, and subject focus are required.");
      return;
    }

    await createClassroom({
      name: classroomName,
      gradeLevel: classroomGrade,
      teacherId: classroomTeacherId,
      subjectFocus: classroomSubjects
    });
    setSuccessMessage(`${classroomName.trim()} was added to the school roster.`);
  }

  async function submitStudent() {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    if (!studentName.trim() || !studentClassroomId) {
      setLocalError("Student name and classroom group are required.");
      return;
    }

    await createStudent({
      name: studentName,
      gradeLevel: studentGrade,
      classroomId: studentClassroomId
    });
    setSuccessMessage(`${studentName.trim()} was added to the classroom roster.`);
  }

  async function submitDeprovision() {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    if (!deprovisionUserId) {
      setLocalError("Choose a user to deprovision.");
      return;
    }

    if (deprovisionReason.trim().length < 3) {
      setLocalError("Add a deprovision reason for the audit log.");
      return;
    }

    try {
      const result = await deprovisionUser({
        userId: deprovisionUserId,
        userType: deprovisionUserType,
        reason: deprovisionReason
      });
      setSuccessMessage(
        `${titleCase(result.userType)} was deprovisioned; ${result.revokedSessionIds.length} active session(s) were revoked.`
      );
      const nextTarget =
        deprovisionUserType === "teacher"
          ? result.snapshot.teachers.find((teacher) => teacher.status !== "deprovisioned")?.id
          : result.snapshot.students.find((student) => student.status !== "deprovisioned")?.id;
      setDeprovisionUserId(nextTarget ?? "");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Deprovisioning failed.");
    }
  }

  async function submitRosterImport(mode: RunRosterImportInput["mode"]) {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      const parsed = JSON.parse(rosterImportJson) as Omit<RunRosterImportInput, "mode"> & {
        mode?: RunRosterImportInput["mode"];
      };

      await runRosterImport({
        source: parsed.source ?? "manual",
        mode,
        teachers: parsed.teachers ?? [],
        classrooms: parsed.classrooms ?? [],
        students: parsed.students ?? []
      });
      setSuccessMessage(
        mode === "apply"
          ? "Roster import was applied or recorded with validation issues."
          : "Roster import dry run finished."
      );
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Roster import failed.");
    }
  }

  function parseRosterPayload() {
    const parsed = JSON.parse(rosterImportJson) as Omit<RunRosterImportInput, "mode"> & {
      mode?: RunRosterImportInput["mode"];
    };

    return {
      teachers: parsed.teachers ?? [],
      classrooms: parsed.classrooms ?? [],
      students: parsed.students ?? []
    };
  }

  async function saveSyncSchedule() {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      await upsertRosterSyncJob({
        id: latestSyncJob?.id,
        source: "sis",
        providerName: syncProviderName,
        enabled: true,
        frequency: syncFrequency,
        mode: syncMode,
        samplePayload: parseRosterPayload()
      });
      setSuccessMessage("Roster sync schedule was saved.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Roster sync schedule failed.");
    }
  }

  async function runSelectedSyncJob() {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    if (!latestSyncJob) {
      setLocalError("Save a roster sync schedule before running it.");
      return;
    }

    try {
      await runRosterSyncJob({ jobId: latestSyncJob.id });
      setSuccessMessage("Roster sync run finished.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Roster sync run failed.");
    }
  }

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.mark}>
          <UsersRound size={24} color={colors.primaryDark} />
        </View>
        <Text style={styles.title}>Roster Management</Text>
        <Text style={styles.subtitle}>
          Manage staff seats, classroom groups, and student accounts for school
          deployment.
        </Text>
      </View>

      <EnterpriseStatusBanner />

      {localError ? <Text style={styles.errorText}>{localError}</Text> : null}
      {successMessage ? (
        <View style={styles.successBox}>
          <Text style={styles.successTitle}>Saved</Text>
          <Text style={styles.successText}>{successMessage}</Text>
        </View>
      ) : null}

      <View style={styles.metricGrid}>
        <View style={styles.metricCard}>
          <Text style={styles.metricValue}>{snapshot.teachers.length}</Text>
          <Text style={styles.metricLabel}>Staff seats</Text>
        </View>
        <View style={styles.metricCard}>
          <Text style={styles.metricValue}>{snapshot.classrooms.length}</Text>
          <Text style={styles.metricLabel}>Classrooms</Text>
        </View>
        <View style={styles.metricCard}>
          <Text style={styles.metricValue}>{snapshot.students.length}</Text>
          <Text style={styles.metricLabel}>Students</Text>
        </View>
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <View style={styles.optionCopy}>
            <Text style={styles.panelTitle}>Bulk Roster Import</Text>
            <Text style={styles.body}>
              Validate SIS or CSV-shaped roster data before applying teacher seats,
              classrooms, and students.
            </Text>
          </View>
          <FileSpreadsheet size={18} color={colors.textMuted} />
        </View>
        <TextInput
          value={rosterImportJson}
          onChangeText={setRosterImportJson}
          multiline
          autoCapitalize="none"
          style={styles.textArea}
        />
        <View style={styles.buttonRow}>
          <PrimaryButton
            label={isSaving ? "Validating..." : "Validate Dry Run"}
            variant="secondary"
            disabled={isSaving}
            icon={<PlayCircle size={18} color={colors.primaryDark} />}
            style={styles.flexButton}
            onPress={() => void submitRosterImport("dry_run")}
          />
          <PrimaryButton
            label={isSaving ? "Applying..." : "Apply Import"}
            disabled={isSaving}
            icon={<FileSpreadsheet size={18} color="#ffffff" />}
            style={styles.flexButton}
            onPress={() => void submitRosterImport("apply")}
          />
        </View>
        {latestImportRun ? (
          <View style={styles.importSummary}>
            <View style={styles.panelHeader}>
              <View style={styles.optionCopy}>
                <Text style={styles.optionTitle}>Latest import</Text>
                <Text style={styles.optionMeta}>
                  {latestImportRun.requestedByName} - {new Date(latestImportRun.createdAt).toLocaleString()}
                </Text>
              </View>
              <StatusPill
                label={titleCase(latestImportRun.status)}
                tone={importStatusTone(latestImportRun.status)}
              />
            </View>
            <Text style={styles.body}>
              {latestImportRun.summary.teachersToCreate} teachers,{" "}
              {latestImportRun.summary.classroomsToCreate} classrooms,{" "}
              {latestImportRun.summary.studentsToCreate} students.{" "}
              {latestImportRun.summary.errors} errors, {latestImportRun.summary.warnings} warnings,{" "}
              {latestImportRun.summary.conflicts} conflicts.
            </Text>
            <View style={styles.proofGrid}>
              <View style={styles.proofItem}>
                <Text style={styles.optionMeta}>Idempotency key</Text>
                <Text style={styles.optionTitle}>{latestImportRun.idempotencyKey ?? "Not provided"}</Text>
              </View>
              <View style={styles.proofItem}>
                <Text style={styles.optionMeta}>Payload hash</Text>
                <Text style={styles.optionTitle}>
                  {latestImportRun.payloadHash ? `${latestImportRun.payloadHash.slice(0, 16)}...` : "Not sealed"}
                </Text>
              </View>
              {latestImportRun.idempotentReplayOf ? (
                <View style={styles.proofItem}>
                  <Text style={styles.optionMeta}>Replay of</Text>
                  <Text style={styles.optionTitle}>{latestImportRun.idempotentReplayOf}</Text>
                </View>
              ) : null}
            </View>
            {latestImportRun.issues.slice(0, 4).map((issue) => (
              <Text
                key={`${issue.rowType}-${issue.rowIndex}-${issue.message}`}
                style={issue.level === "error" ? styles.errorText : styles.warningText}
              >
                {titleCase(issue.level)}: {titleCase(issue.rowType)}
                {issue.rowIndex >= 0 ? ` row ${issue.rowIndex + 1}` : " summary"} - {issue.message}
              </Text>
            ))}
          </View>
        ) : null}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <View style={styles.optionCopy}>
            <Text style={styles.panelTitle}>Scheduled SIS Sync</Text>
            <Text style={styles.body}>
              Run roster validation on a schedule and promote clean imports when ready.
            </Text>
          </View>
          <RefreshCw size={18} color={colors.textMuted} />
        </View>
        <Field
          label="Provider"
          value={syncProviderName}
          onChangeText={setSyncProviderName}
          placeholder="Northview SIS"
        />
        <View style={styles.field}>
          <Text style={styles.label}>Frequency</Text>
          <View style={styles.chipRow}>
            {syncFrequencies.map((frequency) => (
              <SelectableChip
                key={frequency}
                label={titleCase(frequency)}
                selected={syncFrequency === frequency}
                onPress={() => setSyncFrequency(frequency)}
              />
            ))}
          </View>
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>Run Mode</Text>
          <View style={styles.chipRow}>
            {syncModes.map((mode) => (
              <SelectableChip
                key={mode}
                label={titleCase(mode)}
                selected={syncMode === mode}
                onPress={() => setSyncMode(mode)}
              />
            ))}
          </View>
        </View>
        {latestSyncJob ? (
          <View style={styles.importSummary}>
            <View style={styles.panelHeader}>
              <View style={styles.optionCopy}>
                <Text style={styles.optionTitle}>{latestSyncJob.providerName}</Text>
                <Text style={styles.optionMeta}>
                  {titleCase(latestSyncJob.status)} - next{" "}
                  {latestSyncJob.nextRunAt
                    ? new Date(latestSyncJob.nextRunAt).toLocaleString()
                    : "manual"}
                </Text>
              </View>
              <StatusPill
                label={titleCase(latestSyncJob.mode)}
                tone={latestSyncJob.status === "needs_attention" ? "danger" : "neutral"}
              />
            </View>
            {latestSyncRun ? (
              <Text style={styles.body}>
                Last run: {titleCase(latestSyncRun.status)} with {latestSyncRun.issueCount} issue(s).
              </Text>
            ) : null}
          </View>
        ) : null}
        <View style={styles.buttonRow}>
          <PrimaryButton
            label={isSaving ? "Saving..." : "Save Schedule"}
            variant="secondary"
            disabled={isSaving}
            style={styles.flexButton}
            onPress={() => void saveSyncSchedule()}
          />
          <PrimaryButton
            label={isSaving ? "Running..." : "Run Sync Now"}
            disabled={isSaving || !latestSyncJob}
            icon={<RefreshCw size={18} color="#ffffff" />}
            style={styles.flexButton}
            onPress={() => void runSelectedSyncJob()}
          />
        </View>
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <View style={styles.optionCopy}>
            <Text style={styles.panelTitle}>Import Issue Queue</Text>
            <Text style={styles.body}>{openImportIssues.length} open issue(s) need admin review.</Text>
          </View>
          <AlertTriangle size={18} color={openImportIssues.length ? colors.danger : colors.textMuted} />
        </View>
        {openImportIssues.length ? (
          openImportIssues.slice(0, 5).map((issue) => (
            <View key={issue.id} style={styles.eventRow}>
              <View style={styles.optionCopy}>
                <Text style={styles.optionTitle}>
                  {titleCase(issue.issue.level)} - {titleCase(issue.issue.rowType)}
                  {issue.issue.rowIndex >= 0 ? ` row ${issue.issue.rowIndex + 1}` : " summary"}
                </Text>
                <Text style={styles.optionMeta}>{issue.issue.message}</Text>
              </View>
              <View style={styles.rowActions}>
                <PrimaryButton
                  label="Resolve"
                  variant="secondary"
                  disabled={isSaving}
                  onPress={() =>
                    void updateRosterImportIssue({
                      id: issue.id,
                      status: "resolved",
                      resolutionNote: "Resolved from roster queue."
                    })
                  }
                />
                <PrimaryButton
                  label="Ignore"
                  variant="ghost"
                  disabled={isSaving}
                  onPress={() =>
                    void updateRosterImportIssue({
                      id: issue.id,
                      status: "ignored",
                      resolutionNote: "Ignored by admin."
                    })
                  }
                />
              </View>
            </View>
          ))
        ) : (
          <Text style={styles.body}>No open import issues.</Text>
        )}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <View style={styles.optionCopy}>
            <Text style={styles.panelTitle}>Admin Notifications</Text>
            <Text style={styles.body}>{openNotifications.length} active notification(s).</Text>
          </View>
          <Bell size={18} color={colors.textMuted} />
        </View>
        {openNotifications.length ? (
          openNotifications.slice(0, 5).map((notification) => (
            <View key={notification.id} style={styles.eventRow}>
              <View style={styles.optionCopy}>
                <Text style={styles.optionTitle}>{notification.title}</Text>
                <Text style={styles.optionMeta}>{notification.message}</Text>
              </View>
              <View style={styles.rowActions}>
                <StatusPill
                  label={titleCase(notification.severity)}
                  tone={notificationTone(notification.severity)}
                />
                <PrimaryButton
                  label={notification.status === "unread" ? "Read" : "Resolve"}
                  variant="secondary"
                  disabled={isSaving}
                  onPress={() =>
                    void updateAdminNotification({
                      id: notification.id,
                      status: notification.status === "unread" ? "read" : "resolved"
                    })
                  }
                />
              </View>
            </View>
          ))
        ) : (
          <Text style={styles.body}>No active admin notifications.</Text>
        )}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Invite Teacher Seat</Text>
          <UserPlus size={18} color={colors.textMuted} />
        </View>
        <Field
          label="Name"
          value={teacherName}
          onChangeText={setTeacherName}
          placeholder="Teacher name"
        />
        <Field
          label="Email"
          value={teacherEmail}
          onChangeText={setTeacherEmail}
          placeholder="teacher@school.edu"
          keyboardType="email-address"
        />
        <View style={styles.field}>
          <Text style={styles.label}>Roles</Text>
          <View style={styles.chipRow}>
            {roleOptions.map((role) => (
              <SelectableChip
                key={role}
                label={role.replace(/_/g, " ")}
                selected={teacherRoles.includes(role)}
                onPress={() => toggleRole(role)}
              />
            ))}
          </View>
        </View>
        <PrimaryButton
          label={isSaving ? "Inviting..." : "Invite Staff"}
          disabled={isSaving}
          onPress={() => void submitTeacher()}
        />
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Create Classroom Group</Text>
          <School size={18} color={colors.textMuted} />
        </View>
        <Field
          label="Classroom Name"
          value={classroomName}
          onChangeText={setClassroomName}
          placeholder="Grade 6 Geography"
        />
        <View style={styles.field}>
          <Text style={styles.label}>Grade Level</Text>
          <View style={styles.chipRow}>
            {gradeLevelOptions.slice(0, 14).map((grade) => (
              <SelectableChip
                key={grade}
                label={grade}
                selected={classroomGrade === grade}
                onPress={() => setClassroomGrade(grade)}
              />
            ))}
          </View>
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>Teacher</Text>
          <View style={styles.optionList}>
            {snapshot.teachers.map((teacher) => (
              <Pressable
                key={teacher.id}
                accessibilityRole="button"
                accessibilityState={{ selected: classroomTeacherId === teacher.id }}
                onPress={() => setClassroomTeacherId(teacher.id)}
                style={[
                  styles.optionCard,
                  classroomTeacherId === teacher.id && styles.optionCardSelected
                ]}
              >
                <View style={styles.optionCopy}>
                  <Text style={styles.optionTitle}>{teacher.name}</Text>
                  <Text style={styles.optionMeta}>{teacher.email}</Text>
                </View>
                <StatusPill
                  label={classroomTeacherId === teacher.id ? "selected" : teacher.status}
                  tone={classroomTeacherId === teacher.id ? "success" : "neutral"}
                />
              </Pressable>
            ))}
          </View>
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>Subject Focus</Text>
          <View style={styles.chipRow}>
            {subjectOptions.map((subject) => (
              <SelectableChip
                key={subject.value}
                label={subject.label}
                selected={classroomSubjects.includes(subject.value)}
                onPress={() => toggleSubject(subject.value)}
              />
            ))}
          </View>
        </View>
        <PrimaryButton
          label={isSaving ? "Creating..." : "Create Classroom"}
          disabled={isSaving}
          onPress={() => void submitClassroom()}
        />
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Add Student</Text>
          <GraduationCap size={18} color={colors.textMuted} />
        </View>
        <Field
          label="Student Name"
          value={studentName}
          onChangeText={setStudentName}
          placeholder="Student name"
        />
        <View style={styles.field}>
          <Text style={styles.label}>Grade Level</Text>
          <View style={styles.chipRow}>
            {gradeLevelOptions.slice(0, 14).map((grade) => (
              <SelectableChip
                key={grade}
                label={grade}
                selected={studentGrade === grade}
                onPress={() => setStudentGrade(grade)}
              />
            ))}
          </View>
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>Classroom</Text>
          <View style={styles.optionList}>
            {snapshot.classrooms.map((classroom) => (
              <Pressable
                key={classroom.id}
                accessibilityRole="button"
                accessibilityState={{ selected: studentClassroomId === classroom.id }}
                onPress={() => setStudentClassroomId(classroom.id)}
                style={[
                  styles.optionCard,
                  studentClassroomId === classroom.id && styles.optionCardSelected
                ]}
              >
                <View style={styles.optionCopy}>
                  <Text style={styles.optionTitle}>{classroom.name}</Text>
                  <Text style={styles.optionMeta}>
                    {classroom.studentCount} students - {classroom.gradeLevel}
                  </Text>
                </View>
                <StatusPill
                  label={studentClassroomId === classroom.id ? "selected" : "available"}
                  tone={studentClassroomId === classroom.id ? "success" : "neutral"}
                />
              </Pressable>
            ))}
          </View>
        </View>
        <PrimaryButton
          label={isSaving ? "Adding..." : "Add Student"}
          disabled={isSaving}
          onPress={() => void submitStudent()}
        />
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Deprovision Access</Text>
          <UserX size={18} color={colors.textMuted} />
        </View>
        <View style={styles.chipRow}>
          <SelectableChip
            label="Teacher"
            selected={deprovisionUserType === "teacher"}
            onPress={() => selectDeprovisionType("teacher")}
          />
          <SelectableChip
            label="Student"
            selected={deprovisionUserType === "student"}
            onPress={() => selectDeprovisionType("student")}
          />
        </View>
        <View style={styles.optionList}>
          {deprovisionTargets.map((target) => (
            <Pressable
              key={target.id}
              accessibilityRole="button"
              accessibilityState={{ selected: deprovisionUserId === target.id }}
              onPress={() => setDeprovisionUserId(target.id)}
              style={[
                styles.optionCard,
                deprovisionUserId === target.id && styles.optionCardSelected
              ]}
            >
              <View style={styles.optionCopy}>
                <Text style={styles.optionTitle}>{target.name}</Text>
                <Text style={styles.optionMeta}>
                  {deprovisionUserType === "teacher"
                    ? "email" in target
                      ? target.email
                      : ""
                    : "gradeLevel" in target
                      ? `${target.gradeLevel} - ${target.activeAssignments} active assignment(s)`
                      : ""}
                </Text>
              </View>
              <StatusPill
                label={deprovisionUserId === target.id ? "selected" : titleCase(target.status)}
                tone={deprovisionUserId === target.id ? "success" : accountStatusTone(target.status)}
              />
            </Pressable>
          ))}
        </View>
        {!deprovisionTargets.length ? (
          <Text style={styles.body}>No active roster users are available for deprovisioning.</Text>
        ) : null}
        <View style={styles.field}>
          <Text style={styles.label}>Audit Reason</Text>
          <TextInput
            value={deprovisionReason}
            onChangeText={setDeprovisionReason}
            placeholder="Reason for offboarding"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />
        </View>
        <PrimaryButton
          label={isSaving ? "Deprovisioning..." : "Deprovision User"}
          disabled={isSaving || !deprovisionUserId}
          variant="secondary"
          onPress={() => void submitDeprovision()}
        />
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Recent Roster Events</Text>
        {latestRosterEvents.length ? (
          latestRosterEvents.slice(0, 5).map((entry) => (
            <View key={entry.id} style={styles.eventRow}>
              <View style={styles.optionCopy}>
                <Text style={styles.optionTitle}>{entry.action.replace(/\./g, " ")}</Text>
                <Text style={styles.optionMeta}>
                  {entry.actorName} - {new Date(entry.createdAt).toLocaleString()}
                </Text>
              </View>
              <StatusPill label={titleCase(entry.entityType)} />
            </View>
          ))
        ) : (
          <Text style={styles.body}>No roster events yet.</Text>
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
  metricGrid: {
    flexDirection: "row",
    gap: spacing.sm
  },
  metricCard: {
    flex: 1,
    minHeight: 78,
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  metricValue: { ...typography.h2, color: colors.text },
  metricLabel: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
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
  field: { gap: spacing.sm },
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
  textArea: {
    minHeight: 180,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    color: colors.text,
    padding: spacing.md,
    textAlignVertical: "top",
    ...typography.caption
  },
  buttonRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  flexButton: {
    flex: 1,
    minWidth: 158
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  chip: {
    minHeight: 38,
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs
  },
  chipSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft
  },
  chipText: { ...typography.caption, color: colors.textMuted },
  chipTextSelected: { color: colors.primaryDark },
  optionList: { gap: spacing.sm },
  optionCard: {
    minHeight: 66,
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
  optionCardSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft
  },
  optionCopy: { flex: 1, gap: 2 },
  optionTitle: { ...typography.label, color: colors.text },
  optionMeta: { ...typography.caption, color: colors.textMuted },
  eventRow: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  rowActions: {
    alignItems: "flex-end",
    gap: spacing.xs
  },
  importSummary: {
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  proofGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  proofItem: {
    flexGrow: 1,
    minWidth: 150,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.sm
  },
  successBox: {
    borderWidth: 1,
    borderColor: "#b9e6c2",
    borderRadius: 8,
    backgroundColor: "#eaf7ed",
    padding: spacing.md
  },
  successTitle: { ...typography.label, color: colors.success },
  successText: { ...typography.caption, color: colors.text, marginTop: 2 },
  errorText: { ...typography.caption, color: colors.danger },
  warningText: { ...typography.caption, color: "#8a5a00" },
  body: { ...typography.body, color: colors.text }
});
