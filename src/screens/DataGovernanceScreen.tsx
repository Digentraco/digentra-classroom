import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { Archive, DatabaseZap, Download, ShieldCheck } from "lucide-react-native";
import { EnterpriseStatusBanner } from "@/components/EnterpriseStatusBanner";
import { MetricCard } from "@/components/MetricCard";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Screen } from "@/components/Screen";
import { SelectChip } from "@/components/SelectChip";
import { StatusPill } from "@/components/StatusPill";
import { useEnterpriseStore } from "@/features/enterprise/enterpriseStore";
import { useEnterpriseHydration } from "@/features/enterprise/useEnterpriseHydration";
import {
  DataExportFormat,
  DataExportScope,
  DataSubjectRequest,
  DataSubjectRequestStatus,
  DataSubjectRequestType,
  RetentionRunMode
} from "@/features/enterprise/types";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";

const exportScopes: DataExportScope[] = ["tenant", "resources", "students", "audit"];
const exportFormats: DataExportFormat[] = ["json", "csv"];
const requestTypes: DataSubjectRequestType[] = ["access", "export", "correction", "deletion"];
const requestStatuses: DataSubjectRequestStatus[] = [
  "open",
  "in_review",
  "fulfilled",
  "rejected"
];

function formatLabel(value: string) {
  return value.replace(/_/g, " ");
}

function requestTone(request: DataSubjectRequest) {
  if (request.status === "fulfilled") {
    return "success" as const;
  }

  if (request.status === "rejected") {
    return "danger" as const;
  }

  return request.status === "in_review" ? "warning" : "neutral";
}

interface FailedDataGovernanceAction {
  label: string;
  retry: () => void;
}

export function DataGovernanceScreen() {
  const {
    snapshot,
    auditLog,
    createDataExport,
    runDataRetention,
    createDataSubjectRequest,
    updateDataSubjectRequest,
    hydrate,
    loadAuditLog,
    isSaving,
    error,
    clearError
  } = useEnterpriseStore();
  const [exportScope, setExportScope] = useState<DataExportScope>("tenant");
  const [exportFormat, setExportFormat] = useState<DataExportFormat>("json");
  const [exportStudentId, setExportStudentId] = useState<string>();
  const [exportOrganizationUnitId, setExportOrganizationUnitId] = useState<string>();
  const [requestStudentId, setRequestStudentId] = useState(snapshot.students[0]?.id ?? "");
  const [requesterName, setRequesterName] = useState("Guardian request");
  const [requestType, setRequestType] = useState<DataSubjectRequestType>("access");
  const [requestReason, setRequestReason] = useState("Review requested for student activity data.");
  const [localError, setLocalError] = useState<string>();
  const [successMessage, setSuccessMessage] = useState<string>();
  const [failedAction, setFailedAction] = useState<FailedDataGovernanceAction>();

  useEnterpriseHydration();

  useEffect(() => {
    void loadAuditLog();
  }, [loadAuditLog]);

  const openSubjectRequests = snapshot.dataSubjectRequests.filter(
    (request) => request.status === "open" || request.status === "in_review"
  );
  const latestGovernanceAudit = useMemo(
    () =>
      auditLog.filter((entry) =>
        [
          "data.export.requested",
          "data.export.completed",
          "data.retention.run",
          "data.subject_request.created",
          "data.subject_request.updated"
        ].includes(entry.action)
      ),
    [auditLog]
  );

  function clearDataGovernanceMessageState() {
    clearError();
    setFailedAction(undefined);
    setLocalError(undefined);
    setSuccessMessage(undefined);
  }

  function dataGovernanceActionErrorMessage(actionError: unknown, fallback: string) {
    return actionError instanceof Error ? actionError.message : fallback;
  }

  async function runDataGovernanceMutation(
    label: string,
    fallbackMessage: string,
    action: () => Promise<string>
  ) {
    clearDataGovernanceMessageState();

    try {
      const message = await action();
      setSuccessMessage(message);
    } catch (actionError) {
      setLocalError(dataGovernanceActionErrorMessage(actionError, fallbackMessage));
      setFailedAction({
        label,
        retry: () => {
          void runDataGovernanceMutation(label, fallbackMessage, action);
        }
      });
    }
  }

  function refreshDataGovernanceReadModels() {
    clearDataGovernanceMessageState();
    void hydrate().then(() => loadAuditLog());
  }

  async function requestExport() {
    await runDataGovernanceMutation("Record data export", "Data export request failed.", async () => {
      await createDataExport({
        scope: exportScope,
        format: exportFormat,
        studentId: exportScope === "students" ? exportStudentId : undefined,
        organizationUnitId: exportScope === "students" ? exportOrganizationUnitId : undefined
      });
      return "Data export was recorded.";
    });
  }

  async function runRetention(mode: RetentionRunMode) {
    await runDataGovernanceMutation(
      mode === "apply" ? "Apply retention policy" : "Run retention dry run",
      "Retention run failed.",
      async () => {
        await runDataRetention({ mode });
        return mode === "apply" ? "Retention was applied." : "Retention dry run was recorded.";
      }
    );
  }

  async function createSubjectRequest() {
    clearDataGovernanceMessageState();

    if (!requestStudentId) {
      setLocalError("Choose a student.");
      return;
    }

    await runDataGovernanceMutation(
      "Create student data request",
      "Student data request failed.",
      async () => {
        await createDataSubjectRequest({
          studentId: requestStudentId,
          requesterName,
          requestType,
          reason: requestReason
        });
        return "Student data request was created.";
      }
    );
  }

  async function updateSubjectStatus(request: DataSubjectRequest, status: DataSubjectRequestStatus) {
    await runDataGovernanceMutation(
      `Update ${request.studentName} data request`,
      "Student data request update failed.",
      async () => {
        await updateDataSubjectRequest({ id: request.id, status });
        return "Student data request was updated.";
      }
    );
  }

  const visibleStatusMessage = localError || error || successMessage;
  const hasVisibleError = Boolean(localError || error);

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.mark}>
          <DatabaseZap size={24} color={colors.primaryDark} />
        </View>
        <Text style={styles.title}>Data Governance</Text>
        <Text style={styles.subtitle}>
          Export audit, retention runs, and student data request operations.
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
              {hasVisibleError ? "Data governance action needs attention" : "Data governance action completed"}
            </Text>
            {failedAction ? <StatusPill label={failedAction.label} tone="warning" /> : null}
          </View>
          <Text style={styles.noticeText}>{visibleStatusMessage}</Text>
          {hasVisibleError ? (
            <View style={styles.noticeActions}>
              {failedAction ? (
                <PrimaryButton
                  accessibilityLabel={`Retry last data governance action: ${failedAction.label}`}
                  label="Retry Last Data Governance Action"
                  onPress={failedAction.retry}
                  style={styles.noticeButton}
                  variant="secondary"
                />
              ) : null}
              <PrimaryButton
                accessibilityLabel="Refresh data governance read models"
                label="Refresh Data Governance Data"
                onPress={refreshDataGovernanceReadModels}
                style={styles.noticeButton}
                variant={failedAction ? "ghost" : "secondary"}
              />
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={styles.metricGrid}>
        <MetricCard
          label="Exports"
          value={snapshot.dataExports.length}
          helper="Audited export ledger"
          icon={<Download size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Retention runs"
          value={snapshot.retentionRuns.length}
          helper={`${snapshot.securityPolicy.dataRetentionDays} day policy`}
          icon={<Archive size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Open requests"
          value={openSubjectRequests.length}
          helper="Student data requests"
          icon={<ShieldCheck size={18} color={colors.primaryDark} />}
        />
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Data Export</Text>
        <View style={styles.field}>
          <Text style={styles.label}>Scope</Text>
          <View style={styles.chipRow}>
            {exportScopes.map((scope) => (
              <SelectChip
                key={scope}
                accessibilityLabel={`Select data export scope ${formatLabel(scope)}`}
                label={scope}
                selected={exportScope === scope}
                onPress={() => setExportScope(scope)}
              />
            ))}
          </View>
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>Format</Text>
          <View style={styles.chipRow}>
            {exportFormats.map((format) => (
              <SelectChip
                key={format}
                accessibilityLabel={`Select data export format ${format.toUpperCase()}`}
                label={format.toUpperCase()}
                selected={exportFormat === format}
                onPress={() => setExportFormat(format)}
              />
            ))}
          </View>
        </View>
        {exportScope === "students" ? (
          <>
            <View style={styles.field}>
              <Text style={styles.label}>Student Filter</Text>
              <View style={styles.chipRow}>
                <SelectChip
                  accessibilityLabel="Clear data export student filter"
                  label="All students"
                  selected={!exportStudentId}
                  onPress={() => setExportStudentId(undefined)}
                />
                {snapshot.students.map((student) => (
                  <SelectChip
                    key={student.id}
                    accessibilityLabel={`Filter data export to student ${student.name}`}
                    label={student.name}
                    selected={exportStudentId === student.id}
                    onPress={() => setExportStudentId(student.id)}
                  />
                ))}
              </View>
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Organization Filter</Text>
              <View style={styles.chipRow}>
                <SelectChip
                  accessibilityLabel="Clear data export organization filter"
                  label="Any unit"
                  selected={!exportOrganizationUnitId}
                  onPress={() => setExportOrganizationUnitId(undefined)}
                />
                {snapshot.organizationUnits.map((unit) => (
                  <SelectChip
                    key={unit.id}
                    accessibilityLabel={`Filter data export to organization unit ${unit.name}`}
                    label={unit.name}
                    selected={exportOrganizationUnitId === unit.id}
                    onPress={() => setExportOrganizationUnitId(unit.id)}
                    style={styles.unitChip}
                  />
                ))}
              </View>
            </View>
          </>
        ) : null}
        <PrimaryButton
          accessibilityLabel={`Record ${formatLabel(exportScope)} data export as ${exportFormat.toUpperCase()}`}
          label={isSaving ? "Saving..." : "Record Export"}
          disabled={isSaving}
          onPress={() => void requestExport()}
        />
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Retention Policy</Text>
        <Text style={styles.body}>
          Current retention window is {snapshot.securityPolicy.dataRetentionDays} days. Dry run previews eligible operational records; apply removes only expired sessions, expired invitations, and old governance ledgers.
          {snapshot.securityPolicy.legalHoldEnabled
            ? " Legal hold is enabled, so apply runs preserve eligible records."
            : ""}
        </Text>
        {snapshot.securityPolicy.legalHoldEnabled ? (
          <View style={styles.infoBox}>
            <Text style={styles.rowTitle}>Legal hold active</Text>
            <Text style={styles.rowMeta}>
              {snapshot.securityPolicy.legalHoldReason ?? "Governance evidence is protected."}
            </Text>
          </View>
        ) : null}
        <View style={styles.buttonRow}>
          <PrimaryButton
            accessibilityLabel="Run data retention dry run"
            label={isSaving ? "Running..." : "Dry Run"}
            variant="secondary"
            disabled={isSaving}
            onPress={() => void runRetention("dry_run")}
            style={styles.halfButton}
          />
          <PrimaryButton
            accessibilityLabel="Apply data retention policy"
            label={isSaving ? "Applying..." : "Apply"}
            variant="danger"
            disabled={isSaving}
            onPress={() => void runRetention("apply")}
            style={styles.halfButton}
          />
        </View>
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Student Data Request</Text>
        <View style={styles.field}>
          <Text style={styles.label}>Student</Text>
          <View style={styles.chipRow}>
            {snapshot.students.map((student) => (
              <SelectChip
                key={student.id}
                accessibilityLabel={`Select student ${student.name} for data subject request`}
                label={student.name}
                selected={requestStudentId === student.id}
                onPress={() => setRequestStudentId(student.id)}
              />
            ))}
          </View>
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>Requester</Text>
          <TextInput
            accessibilityLabel="Data subject request requester name"
            value={requesterName}
            onChangeText={setRequesterName}
            placeholder="Guardian or school admin"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>Request Type</Text>
          <View style={styles.chipRow}>
            {requestTypes.map((type) => (
              <SelectChip
                key={type}
                accessibilityLabel={`Select data subject request type ${formatLabel(type)}`}
                label={type}
                selected={requestType === type}
                onPress={() => setRequestType(type)}
              />
            ))}
          </View>
        </View>
        <View style={styles.field}>
          <Text style={styles.label}>Reason</Text>
          <TextInput
            accessibilityLabel="Data subject request reason"
            value={requestReason}
            onChangeText={setRequestReason}
            placeholder="Reason for the request"
            placeholderTextColor={colors.textMuted}
            multiline
            style={[styles.input, styles.textArea]}
          />
        </View>
        <PrimaryButton
          accessibilityLabel={`Create ${formatLabel(requestType)} data subject request`}
          label={isSaving ? "Saving..." : "Create Request"}
          disabled={isSaving}
          onPress={() => void createSubjectRequest()}
        />
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Recent Exports</Text>
        {snapshot.dataExports.length ? (
          snapshot.dataExports.slice(0, 5).map((dataExport) => (
            <View key={dataExport.id} style={styles.row}>
              <View style={styles.rowCopy}>
                <Text style={styles.rowTitle}>
                  {formatLabel(dataExport.scope)} export
                </Text>
                <Text style={styles.rowMeta}>
                  {dataExport.recordCount} records - {dataExport.format.toUpperCase()} - {dataExport.requestedByName}
                </Text>
              </View>
              <StatusPill label={dataExport.status} tone="success" />
            </View>
          ))
        ) : (
          <Text style={styles.body}>No data exports recorded yet.</Text>
        )}
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Retention Runs</Text>
        {snapshot.retentionRuns.length ? (
          snapshot.retentionRuns.slice(0, 5).map((run) => (
            <View key={run.id} style={styles.row}>
              <View style={styles.rowCopy}>
                <Text style={styles.rowTitle}>{formatLabel(run.mode)} retention</Text>
                <Text style={styles.rowMeta}>
                  Eligible {run.summary.auditLog + run.summary.policyDecisions + run.summary.policyViolations + run.summary.expiredSessions + run.summary.expiredInvitations}; removed {run.removed.auditLog + run.removed.policyDecisions + run.removed.policyViolations + run.removed.expiredSessions + run.removed.expiredInvitations}
                  {run.legalHoldEnabled ? "; legal hold protected records" : ""}
                </Text>
              </View>
              <StatusPill
                label={run.status}
                tone={run.mode === "apply" ? "warning" : "neutral"}
              />
            </View>
          ))
        ) : (
          <Text style={styles.body}>No retention runs recorded yet.</Text>
        )}
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Student Data Requests</Text>
        {snapshot.dataSubjectRequests.map((request) => (
          <View key={request.id} style={styles.requestRow}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{request.studentName}</Text>
              <Text style={styles.rowMeta}>
                {formatLabel(request.requestType)} - {request.requesterName}
              </Text>
              {request.reason ? <Text style={styles.rowMeta}>{request.reason}</Text> : null}
              <View style={styles.chipRow}>
                {requestStatuses.map((status) => (
                  <SelectChip
                    key={status}
                    accessibilityLabel={`Set ${request.studentName} data request status to ${formatLabel(status)}`}
                    disabled={isSaving || request.status === status}
                    label={formatLabel(status)}
                    selected={request.status === status}
                    onPress={() => void updateSubjectStatus(request, status)}
                  />
                ))}
              </View>
            </View>
            <StatusPill label={formatLabel(request.status)} tone={requestTone(request)} />
          </View>
        ))}
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Governance Audit</Text>
        {latestGovernanceAudit.length ? (
          latestGovernanceAudit.slice(0, 5).map((entry) => (
            <View key={entry.id} style={styles.row}>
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
          <Text style={styles.body}>No data governance audit events yet.</Text>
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
  noticeButton: { minWidth: 220 },
  metricGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  panel: {
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  infoBox: {
    gap: 4,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md
  },
  panelTitle: { ...typography.h3, color: colors.text },
  field: { gap: spacing.sm },
  label: { ...typography.label, color: colors.text },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    color: colors.text,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    ...typography.body
  },
  textArea: {
    minHeight: 92,
    textAlignVertical: "top"
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  unitChip: {
    flexGrow: 1,
    minWidth: "46%"
  },
  buttonRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  halfButton: {
    flexGrow: 1,
    minWidth: "46%"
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
  requestRow: {
    minHeight: 120,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  rowCopy: { flex: 1, gap: 4 },
  rowTitle: { ...typography.label, color: colors.text },
  rowMeta: { ...typography.caption, color: colors.textMuted },
  body: { ...typography.body, color: colors.text }
});
