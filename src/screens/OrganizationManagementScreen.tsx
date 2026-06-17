import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Building2, Network, School } from "lucide-react-native";
import { EnterpriseStatusBanner } from "@/components/EnterpriseStatusBanner";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Screen } from "@/components/Screen";
import { SelectChip } from "@/components/SelectChip";
import { StatusPill } from "@/components/StatusPill";
import { useEnterpriseStore } from "@/features/enterprise/enterpriseStore";
import { useEnterpriseHydration } from "@/features/enterprise/useEnterpriseHydration";
import {
  OrganizationUnit,
  OrganizationUnitStatus,
  OrganizationUnitType
} from "@/features/enterprise/types";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";

const unitTypes: OrganizationUnitType[] = ["district", "school", "department"];
const statuses: OrganizationUnitStatus[] = ["implementation", "active", "paused", "archived"];

function splitList(value: string) {
  return Array.from(
    new Set(
      value
        .split(/[,\n]/)
        .map((item) => item.trim())
        .filter(Boolean)
    )
  );
}

function formatLabel(value: string) {
  return value.replace(/_/g, " ");
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType = "default",
  multiline
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  keyboardType?: "default" | "numeric" | "url";
  multiline?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        autoCapitalize="none"
        keyboardType={keyboardType}
        multiline={multiline}
        style={[styles.input, multiline && styles.textArea]}
      />
    </View>
  );
}

export function OrganizationManagementScreen() {
  const {
    snapshot,
    auditLog,
    createOrganizationUnit,
    updateOrganizationUnit,
    loadAuditLog,
    isSaving
  } = useEnterpriseStore();
  const [mode, setMode] = useState<"create" | "update">("create");
  const [selectedUnitId, setSelectedUnitId] = useState(
    snapshot.organizationUnits.find((unit) => unit.type === "school")?.id ||
      snapshot.organizationUnits[0]?.id ||
      ""
  );
  const [name, setName] = useState("Northview High School");
  const [type, setType] = useState<OrganizationUnitType>("school");
  const [status, setStatus] = useState<OrganizationUnitStatus>("implementation");
  const [parentId, setParentId] = useState("org_district_northview");
  const [domain, setDomain] = useState("northview.edu");
  const [gradeBands, setGradeBands] = useState("Grade 9-12");
  const [adminUserIds, setAdminUserIds] = useState("user_001");
  const [teacherSeatLimit, setTeacherSeatLimit] = useState("90");
  const [studentLimit, setStudentLimit] = useState("1800");
  const [localError, setLocalError] = useState<string>();
  const [successMessage, setSuccessMessage] = useState<string>();

  useEnterpriseHydration();

  useEffect(() => {
    void loadAuditLog();
  }, [loadAuditLog]);

  const districtUnits = snapshot.organizationUnits.filter((unit) => unit.type === "district");
  const selectedUnit =
    snapshot.organizationUnits.find((unit) => unit.id === selectedUnitId) ??
    snapshot.organizationUnits[0];
  const organizationAudit = useMemo(
    () =>
      auditLog.filter((entry) =>
        ["organization_unit.created", "organization_unit.updated"].includes(entry.action)
      ),
    [auditLog]
  );
  const totalTeacherSeatLimit = snapshot.organizationUnits.reduce(
    (sum, unit) => sum + unit.teacherSeatLimit,
    0
  );
  const totalStudentLimit = snapshot.organizationUnits.reduce(
    (sum, unit) => sum + unit.studentLimit,
    0
  );

  function loadUnitIntoForm(unit: OrganizationUnit) {
    setMode("update");
    setSelectedUnitId(unit.id);
    setName(unit.name);
    setType(unit.type);
    setStatus(unit.status);
    setParentId(unit.parentId || "");
    setDomain(unit.domain || "");
    setGradeBands(unit.gradeBands.join(", "));
    setAdminUserIds(unit.adminUserIds.join(", "));
    setTeacherSeatLimit(String(unit.teacherSeatLimit));
    setStudentLimit(String(unit.studentLimit));
    setLocalError(undefined);
    setSuccessMessage(undefined);
  }

  function startCreate() {
    setMode("create");
    setName("Northview High School");
    setType("school");
    setStatus("implementation");
    setParentId(districtUnits[0]?.id || "");
    setDomain(snapshot.tenant.primaryDomain);
    setGradeBands("Grade 9-12");
    setAdminUserIds(snapshot.user.id);
    setTeacherSeatLimit("90");
    setStudentLimit("1800");
    setLocalError(undefined);
    setSuccessMessage(undefined);
  }

  async function save() {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    const parsedTeacherLimit = Number(teacherSeatLimit);
    const parsedStudentLimit = Number(studentLimit);

    if (!name.trim()) {
      setLocalError("Organization unit name is required.");
      return;
    }

    if (!Number.isInteger(parsedTeacherLimit) || !Number.isInteger(parsedStudentLimit)) {
      setLocalError("Seat and student limits must be whole numbers.");
      return;
    }

    if (parsedTeacherLimit < 1 || parsedStudentLimit < 1) {
      setLocalError("Seat and student limits must be greater than zero.");
      return;
    }

    const payload = {
      name,
      type,
      status,
      parentId: type === "district" ? undefined : parentId || undefined,
      domain: domain.trim() || undefined,
      gradeBands: splitList(gradeBands),
      adminUserIds: splitList(adminUserIds),
      teacherSeatLimit: parsedTeacherLimit,
      studentLimit: parsedStudentLimit
    };

    if (!payload.gradeBands.length) {
      setLocalError("Add at least one grade band.");
      return;
    }

    if (mode === "update" && selectedUnit) {
      await updateOrganizationUnit({
        id: selectedUnit.id,
        ...payload
      });
      setSuccessMessage(`${payload.name.trim()} was updated.`);
      return;
    }

    await createOrganizationUnit(payload);
    setSuccessMessage(`${payload.name.trim()} was created.`);
  }

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.mark}>
          <Network size={24} color={colors.primaryDark} />
        </View>
        <Text style={styles.title}>Organizations</Text>
        <Text style={styles.subtitle}>
          Tenant account, district hierarchy, school units, capacity, and rollout status.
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

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Tenant Account</Text>
          <Building2 size={18} color={colors.textMuted} />
        </View>
        <Text style={styles.tenantName}>{snapshot.tenant.name}</Text>
        <Text style={styles.body}>
          {snapshot.tenant.plan} plan - {snapshot.tenant.status} - {snapshot.tenant.dataRegion}
        </Text>
        <View style={styles.metricGrid}>
          <View style={styles.metricBox}>
            <Text style={styles.metricValue}>{snapshot.organizationUnits.length}</Text>
            <Text style={styles.metricLabel}>Units</Text>
          </View>
          <View style={styles.metricBox}>
            <Text style={styles.metricValue}>{totalTeacherSeatLimit}</Text>
            <Text style={styles.metricLabel}>Seat capacity</Text>
          </View>
          <View style={styles.metricBox}>
            <Text style={styles.metricValue}>{totalStudentLimit}</Text>
            <Text style={styles.metricLabel}>Student capacity</Text>
          </View>
        </View>
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Organization Units</Text>
          <School size={18} color={colors.textMuted} />
        </View>
        {snapshot.organizationUnits.map((unit) => {
          const parent = snapshot.organizationUnits.find((item) => item.id === unit.parentId);
          const teacherCount = snapshot.teachers.filter(
            (teacher) => teacher.organizationUnitId === unit.id
          ).length;
          const studentCount = snapshot.students.filter(
            (student) => student.organizationUnitId === unit.id
          ).length;

          return (
            <Pressable
              key={unit.id}
              accessibilityRole="button"
              onPress={() => loadUnitIntoForm(unit)}
              style={styles.unitCard}
            >
              <View style={styles.rowTop}>
                <View style={styles.rowCopy}>
                  <Text style={styles.rowTitle}>{unit.name}</Text>
                  <Text style={styles.rowMeta}>
                    {formatLabel(unit.type)}
                    {parent ? ` under ${parent.name}` : ""}
                  </Text>
                </View>
                <StatusPill
                  label={formatLabel(unit.status)}
                  tone={unit.status === "active" ? "success" : "neutral"}
                />
              </View>
              <Text style={styles.rowMeta}>
                {teacherCount}/{unit.teacherSeatLimit} seats - {studentCount}/{unit.studentLimit} students
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>{mode === "create" ? "Create Unit" : "Update Unit"}</Text>
          <PrimaryButton
            label="New"
            variant="secondary"
            onPress={startCreate}
            style={styles.smallButton}
          />
        </View>

        <Field label="Name" value={name} onChangeText={setName} placeholder="School name" />

        <View style={styles.field}>
          <Text style={styles.label}>Type</Text>
          <View style={styles.chipRow}>
            {unitTypes.map((unitType) => (
              <SelectChip
                key={unitType}
                label={unitType}
                selected={type === unitType}
                onPress={() => setType(unitType)}
              />
            ))}
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Status</Text>
          <View style={styles.chipRow}>
            {statuses.map((unitStatus) => (
              <SelectChip
                key={unitStatus}
                label={formatLabel(unitStatus)}
                selected={status === unitStatus}
                onPress={() => setStatus(unitStatus)}
              />
            ))}
          </View>
        </View>

        {type === "district" ? null : (
          <View style={styles.field}>
            <Text style={styles.label}>Parent Unit</Text>
            <View style={styles.chipRow}>
              {snapshot.organizationUnits
                .filter((unit) => unit.type !== "department" && unit.id !== selectedUnit?.id)
                .map((unit) => (
                  <SelectChip
                    key={unit.id}
                    label={unit.name}
                    selected={parentId === unit.id}
                    onPress={() => setParentId(unit.id)}
                  />
                ))}
            </View>
          </View>
        )}

        <Field label="Domain" value={domain} onChangeText={setDomain} placeholder="school.edu" />
        <Field
          label="Grade Bands"
          value={gradeBands}
          onChangeText={setGradeBands}
          placeholder="Grade 9-12"
        />
        <Field
          label="Admin User IDs"
          value={adminUserIds}
          onChangeText={setAdminUserIds}
          placeholder="user_001, teacher_002"
          multiline
        />
        <View style={styles.limitRow}>
          <View style={styles.limitField}>
            <Field
              label="Seat Limit"
              value={teacherSeatLimit}
              onChangeText={setTeacherSeatLimit}
              placeholder="90"
              keyboardType="numeric"
            />
          </View>
          <View style={styles.limitField}>
            <Field
              label="Student Limit"
              value={studentLimit}
              onChangeText={setStudentLimit}
              placeholder="1800"
              keyboardType="numeric"
            />
          </View>
        </View>

        <PrimaryButton
          label={
            isSaving
              ? "Saving..."
              : mode === "create"
                ? "Create Organization Unit"
                : "Update Organization Unit"
          }
          disabled={isSaving}
          onPress={() => void save()}
        />
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Organization Audit</Text>
        {organizationAudit.length ? (
          organizationAudit.slice(0, 5).map((entry) => (
            <View key={entry.id} style={styles.auditRow}>
              <View style={styles.rowCopy}>
                <Text style={styles.rowTitle}>{entry.action.replace(/[._]/g, " ")}</Text>
                <Text style={styles.rowMeta}>
                  {entry.actorName} - {new Date(entry.createdAt).toLocaleString()}
                </Text>
              </View>
              <StatusPill label="unit" />
            </View>
          ))
        ) : (
          <Text style={styles.body}>No organization changes recorded yet.</Text>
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
  tenantName: { ...typography.h2, color: colors.text },
  body: { ...typography.body, color: colors.text },
  metricGrid: { flexDirection: "row", gap: spacing.sm },
  metricBox: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md
  },
  metricValue: { ...typography.h3, color: colors.text },
  metricLabel: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  unitCard: {
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  rowTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md
  },
  rowCopy: { flex: 1, gap: 2 },
  rowTitle: { ...typography.label, color: colors.text },
  rowMeta: { ...typography.caption, color: colors.textMuted },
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
    minHeight: 88,
    textAlignVertical: "top"
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  limitRow: {
    flexDirection: "row",
    gap: spacing.sm
  },
  limitField: { flex: 1 },
  smallButton: {
    minHeight: 38,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm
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
