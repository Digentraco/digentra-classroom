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

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Data governance request failed.";
}

export function DataGovernanceScreen() {
  const {
    snapshot,
    auditLog,
    createDataExport,
    runDataRetention,
    createDataSubjectRequest,
    updateDataSubjectRequest,
    loadAuditLog,
    isSaving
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

  async function requestExport() {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      await createDataExport({
        scope: exportScope,
        format: exportFormat,
        studentId: exportScope === "students" ? exportStudentId : undefined,
        organizationUnitId: exportScope === "students" ? exportOrganizationUnitId : undefined
      });
      setSuccessMessage("Data export was recorded.");
    } catch (error) {
      setLocalError(errorText(error));
    }
  }

  async function runRetention(mode: RetentionRunMode) {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      await runDataRetention({ mode });
      setSuccessMessage(mode === "apply" ? "Retention was applied." : "Retention dry run was recorded.");
    } catch (error) {
      setLocalError(errorText(error));
    }
  }

  async function createSubjectRequest() {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    if (!requestStudentId) {
      setLocalError("Choose a student.");
      return;
    }

    try {
      await createDataSubjectRequest({
        studentId: requestStudentId,
        requesterName,
        requestType,
        reason: requestReason
      });
      setSuccessMessage("Student data request was created.");
    } catch (error) {
      setLocalError(errorText(error));
    }
  }

  async function updateSubjectStatus(id: string, status: DataSubjectRequestStatus) {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      await updateDataSubjectRequest({ id, status });
      setSuccessMessage("Student data request was updated.");
    } catch (error) {
      setLocalError(errorText(error));
    }
  }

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

      {localError ? <Text style={styles.errorText}>{localError}</Text> : null}
      {successMessage ? (
        <View style={styles.successBox}>
          <Text style={styles.successTitle}>Saved</Text>
          <Text style={styles.successText}>{successMessage}</Text>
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
                  label="All students"
                  selected={!exportStudentId}
                  onPress={() => setExportStudentId(undefined)}
                />
                {snapshot.students.map((student) => (
                  <SelectChip
                    key={student.id}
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
                  label="Any unit"
                  selected={!exportOrganizationUnitId}
                  onPress={() => setExportOrganizationUnitId(undefined)}
                />
                {snapshot.organizationUnits.map((unit) => (
                  <SelectChip
                    key={unit.id}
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
            label={isSaving ? "Running..." : "Dry Run"}
            variant="secondary"
            disabled={isSaving}
            onPress={() => void runRetention("dry_run")}
            style={styles.halfButton}
          />
          <PrimaryButton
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
            value={requestReason}
            onChangeText={setRequestReason}
            placeholder="Reason for the request"
            placeholderTextColor={colors.textMuted}
            multiline
            style={[styles.input, styles.textArea]}
          />
        </View>
        <PrimaryButton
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
                    label={formatLabel(status)}
                    selected={request.status === status}
                    onPress={() => void updateSubjectStatus(request.id, status)}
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
  body: { ...typography.body, color: colors.text },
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
