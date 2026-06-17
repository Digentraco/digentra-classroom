import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { BookOpenCheck, ClipboardList, LineChart, ShieldAlert } from "lucide-react-native";
import { EnterpriseStatusBanner } from "@/components/EnterpriseStatusBanner";
import { MetricCard } from "@/components/MetricCard";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Screen } from "@/components/Screen";
import { SelectChip } from "@/components/SelectChip";
import { StatusPill } from "@/components/StatusPill";
import { useEnterpriseStore } from "@/features/enterprise/enterpriseStore";
import { useEnterpriseHydration } from "@/features/enterprise/useEnterpriseHydration";
import { CreateCurriculumStandardInput } from "@/features/enterprise/types";
import { Subject } from "@/features/resource-generation/types";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";
import { formatPercent, titleCase } from "@/utils/format";

const subjects: Subject[] = [
  "science",
  "social_studies",
  "history",
  "geography",
  "english_language_arts",
  "esl",
  "general"
];

const defaultForm: CreateCurriculumStandardInput = {
  code: "SCI.4.NEW.1",
  subject: "science",
  gradeBand: "Grade 4",
  strand: "Inquiry",
  description: "Describe a lesson objective and the evidence students should produce."
};

export function CurriculumStandardsScreen() {
  const {
    snapshot,
    curriculumCoverageReport,
    loadCurriculumCoverageReport,
    createCurriculumStandard,
    updateCurriculumStandard,
    isSaving,
    error,
    clearError
  } = useEnterpriseStore();
  const [form, setForm] = useState<CreateCurriculumStandardInput>(defaultForm);
  const [editingId, setEditingId] = useState<string>();
  const [localError, setLocalError] = useState<string>();
  const [successMessage, setSuccessMessage] = useState<string>();
  useEnterpriseHydration();

  useEffect(() => {
    void loadCurriculumCoverageReport();
  }, [loadCurriculumCoverageReport]);

  const standardsBySubject = useMemo(
    () =>
      subjects.map((subject) => ({
        subject,
        standards: snapshot.curriculumStandards.filter((standard) => standard.subject === subject)
      })),
    [snapshot.curriculumStandards]
  );
  const coverage = curriculumCoverageReport;

  function startEdit(id: string) {
    const standard = snapshot.curriculumStandards.find((item) => item.id === id);

    if (!standard) {
      return;
    }

    setEditingId(standard.id);
    setForm({
      code: standard.code,
      subject: standard.subject,
      gradeBand: standard.gradeBand,
      strand: standard.strand,
      description: standard.description
    });
    setSuccessMessage(undefined);
    setLocalError(undefined);
  }

  async function saveStandard() {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    if (!form.code.trim() || !form.gradeBand.trim() || !form.description.trim()) {
      setLocalError("Code, grade band, and description are required.");
      return;
    }

    try {
      if (editingId) {
        await updateCurriculumStandard({ id: editingId, ...form });
        setSuccessMessage("Curriculum standard was updated.");
      } else {
        await createCurriculumStandard(form);
        setSuccessMessage("Curriculum standard was added.");
      }
      setEditingId(undefined);
      setForm(defaultForm);
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Curriculum standard save failed.");
    }
  }

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.mark}>
          <BookOpenCheck size={24} color={colors.primaryDark} />
        </View>
        <Text style={styles.title}>Curriculum Standards</Text>
        <Text style={styles.subtitle}>
          Standards registry, assignment coverage, rubric evidence, and mastery gaps.
        </Text>
      </View>

      <EnterpriseStatusBanner />

      {(localError || error || successMessage) ? (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>{localError || error || successMessage}</Text>
        </View>
      ) : null}

      <View style={styles.metricGrid}>
        <MetricCard
          label="Standards"
          value={coverage?.standards ?? snapshot.curriculumStandards.length}
          helper="Tenant registry"
          icon={<ClipboardList size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Coverage"
          value={coverage ? formatPercent(coverage.coverageRate) : "--"}
          helper={`${coverage?.coveredStandards ?? 0} covered`}
          icon={<LineChart size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Assessed"
          value={coverage?.assessedStandards ?? "--"}
          helper="Rubric evidence"
          icon={<BookOpenCheck size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Gaps"
          value={coverage?.gapStandards.length ?? "--"}
          helper={`${coverage?.needsEvidenceStandards.length ?? 0} need evidence`}
          icon={<ShieldAlert size={18} color={colors.primaryDark} />}
        />
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Coverage by Subject</Text>
          <StatusPill
            label={coverage ? formatPercent(coverage.masteryRate) : "loading"}
            tone={coverage?.masteryRate && coverage.masteryRate >= 0.75 ? "success" : "warning"}
          />
        </View>
        {coverage?.subjectSummaries.map((summary) => (
          <View key={summary.subject} style={styles.row}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{titleCase(summary.subject)}</Text>
              <Text style={styles.rowMeta}>
                {summary.coveredStandards}/{summary.standards} covered -{" "}
                {summary.assessedStandards} assessed - {summary.gapCount} gap(s)
              </Text>
            </View>
            <StatusPill label={formatPercent(summary.coverageRate)} tone={summary.gapCount ? "warning" : "success"} />
          </View>
        ))}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Add / Edit Standard</Text>
          <StatusPill label={editingId ? "editing" : "new"} />
        </View>
        <View style={styles.formGrid}>
          <TextInput
            value={form.code}
            onChangeText={(code) => setForm((current) => ({ ...current, code }))}
            placeholder="Code"
            style={styles.input}
          />
          <TextInput
            value={form.gradeBand}
            onChangeText={(gradeBand) => setForm((current) => ({ ...current, gradeBand }))}
            placeholder="Grade band"
            style={styles.input}
          />
          <TextInput
            value={form.strand}
            onChangeText={(strand) => setForm((current) => ({ ...current, strand }))}
            placeholder="Strand"
            style={styles.input}
          />
        </View>
        <View style={styles.chipRow}>
          {subjects.map((subject) => (
            <SelectChip
              key={subject}
              label={titleCase(subject)}
              selected={form.subject === subject}
              onPress={() => setForm((current) => ({ ...current, subject }))}
            />
          ))}
        </View>
        <TextInput
          value={form.description}
          onChangeText={(description) => setForm((current) => ({ ...current, description }))}
          placeholder="Description"
          multiline
          textAlignVertical="top"
          style={styles.textArea}
        />
        <View style={styles.buttonRow}>
          <PrimaryButton
            label={editingId ? "Update Standard" : "Add Standard"}
            disabled={isSaving}
            onPress={() => void saveStandard()}
            style={styles.button}
          />
          {editingId ? (
            <PrimaryButton
              label="Cancel"
              variant="secondary"
              onPress={() => {
                setEditingId(undefined);
                setForm(defaultForm);
              }}
              style={styles.button}
            />
          ) : null}
        </View>
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Standards Registry</Text>
        {standardsBySubject.map((group) =>
          group.standards.length ? (
            <View key={group.subject} style={styles.subjectGroup}>
              <Text style={styles.sectionLabel}>{titleCase(group.subject)}</Text>
              {group.standards.map((standard) => {
                const gap = coverage?.gapStandards.some((item) => item.id === standard.id);
                const needsEvidence = coverage?.needsEvidenceStandards.some(
                  (item) => item.id === standard.id
                );
                return (
                  <View key={standard.id} style={styles.standardRow}>
                    <View style={styles.rowCopy}>
                      <Text style={styles.rowTitle}>{standard.code}</Text>
                      <Text style={styles.rowMeta}>
                        {standard.gradeBand}
                        {standard.strand ? ` - ${standard.strand}` : ""}
                      </Text>
                      <Text style={styles.body}>{standard.description}</Text>
                    </View>
                    <View style={styles.statusStack}>
                      <StatusPill
                        label={gap ? "gap" : needsEvidence ? "needs evidence" : "covered"}
                        tone={gap ? "danger" : needsEvidence ? "warning" : "success"}
                      />
                      <PrimaryButton
                        label="Edit"
                        variant="secondary"
                        onPress={() => startEdit(standard.id)}
                        style={styles.smallButton}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          ) : null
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
  notice: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  noticeText: { ...typography.body, color: colors.text },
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
  row: {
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
  body: { ...typography.body, color: colors.text },
  formGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  input: {
    flex: 1,
    minWidth: 150,
    minHeight: 46,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: spacing.md,
    ...typography.body,
    color: colors.text
  },
  textArea: {
    minHeight: 92,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md,
    ...typography.body,
    color: colors.text
  },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  buttonRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  button: { flex: 1, minWidth: 160 },
  subjectGroup: { gap: spacing.sm },
  sectionLabel: { ...typography.label, color: colors.text },
  standardRow: {
    minHeight: 84,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  statusStack: {
    minWidth: 112,
    alignItems: "flex-end",
    gap: spacing.sm
  },
  smallButton: { minWidth: 92, minHeight: 40 }
});
