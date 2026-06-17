import { useMemo, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { ClipboardCheck, FileSearch, ShieldCheck } from "lucide-react-native";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Screen } from "@/components/Screen";
import { SelectChip } from "@/components/SelectChip";
import { StatusPill } from "@/components/StatusPill";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";

type SourceType = "notes" | "whiteboard" | "own_draft" | "public_domain" | "licensed_excerpt";
type PermissionBasis = "own_material" | "public_domain" | "permissioned";
type SourceOutputType = "worksheet" | "quiz" | "vocabulary" | "exit_ticket";

const sourceTypes: { label: string; value: SourceType }[] = [
  { label: "Notes", value: "notes" },
  { label: "Whiteboard", value: "whiteboard" },
  { label: "Own draft", value: "own_draft" },
  { label: "Public domain", value: "public_domain" },
  { label: "Licensed excerpt", value: "licensed_excerpt" }
];

const permissionOptions: { label: string; value: PermissionBasis }[] = [
  { label: "I own it", value: "own_material" },
  { label: "Public domain", value: "public_domain" },
  { label: "Permission granted", value: "permissioned" }
];

const outputTypes: { label: string; value: SourceOutputType }[] = [
  { label: "Worksheet", value: "worksheet" },
  { label: "Quiz", value: "quiz" },
  { label: "Vocabulary", value: "vocabulary" },
  { label: "Exit ticket", value: "exit_ticket" }
];

function labelFor<T extends string>(items: { label: string; value: T }[], value: T) {
  return items.find((item) => item.value === value)?.label ?? value;
}

export function ImportMaterialScreen() {
  const [sourceType, setSourceType] = useState<SourceType>("notes");
  const [permissionBasis, setPermissionBasis] = useState<PermissionBasis>();
  const [outputType, setOutputType] = useState<SourceOutputType>("worksheet");
  const [sourceNote, setSourceNote] = useState(
    "Whiteboard notes about evaporation, condensation, precipitation, and collection."
  );
  const [briefReady, setBriefReady] = useState(false);

  const trimmedSource = sourceNote.trim();
  const canPrepare = Boolean(permissionBasis && trimmedSource.length >= 12);
  const riskStatus = permissionBasis ? "Ready" : "Permission required";
  const briefSummary = useMemo(
    () => [
      `Source: ${labelFor(sourceTypes, sourceType)}`,
      `Output: ${labelFor(outputTypes, outputType)}`,
      permissionBasis ? `Permission: ${labelFor(permissionOptions, permissionBasis)}` : "Permission: not confirmed",
      `Notes: ${trimmedSource.length ? trimmedSource.slice(0, 110) : "No source notes yet"}`
    ],
    [outputType, permissionBasis, sourceType, trimmedSource]
  );

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.mark}>
          <FileSearch size={24} color={colors.primaryDark} />
        </View>
        <Text style={styles.title}>Source Import</Text>
        <Text style={styles.subtitle}>
          Convert permitted teaching notes into a structured resource brief before generation.
        </Text>
      </View>

      <View style={styles.notice}>
        <ShieldCheck size={18} color={colors.primaryDark} />
        <Text style={styles.noticeText}>
          Use only your own materials, public domain content, or content you have permission to use.
        </Text>
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Source</Text>
          <StatusPill label={riskStatus} tone={permissionBasis ? "success" : "warning"} />
        </View>
        <View style={styles.chipGrid}>
          {sourceTypes.map((item) => (
            <SelectChip
              key={item.value}
              label={item.label}
              selected={sourceType === item.value}
              onPress={() => setSourceType(item.value)}
            />
          ))}
        </View>
        <TextInput
          multiline
          value={sourceNote}
          onChangeText={(value) => {
            setSourceNote(value);
            setBriefReady(false);
          }}
          placeholder="Paste notes or describe a permitted source."
          placeholderTextColor={colors.textSoft}
          style={styles.textArea}
          textAlignVertical="top"
        />
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Permission Basis</Text>
        <View style={styles.chipGrid}>
          {permissionOptions.map((item) => (
            <SelectChip
              key={item.value}
              label={item.label}
              selected={permissionBasis === item.value}
              onPress={() => {
                setPermissionBasis(item.value);
                setBriefReady(false);
              }}
            />
          ))}
        </View>
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Output</Text>
        <View style={styles.chipGrid}>
          {outputTypes.map((item) => (
            <SelectChip
              key={item.value}
              label={item.label}
              selected={outputType === item.value}
              onPress={() => {
                setOutputType(item.value);
                setBriefReady(false);
              }}
            />
          ))}
        </View>
        <View style={styles.statusRow}>
          <StatusPill label="OCR planned" tone="neutral" />
          <StatusPill label="Camera planned" tone="neutral" />
          <StatusPill label="Policy guarded" tone="success" />
        </View>
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Resource Brief</Text>
          <ClipboardCheck size={18} color={briefReady ? colors.success : colors.textSoft} />
        </View>
        {briefSummary.map((item) => (
          <Text key={item} style={styles.body}>
            {item}
          </Text>
        ))}
      </View>

      <PrimaryButton
        label={briefReady ? "Brief Ready" : "Prepare Resource Brief"}
        disabled={!canPrepare}
        onPress={() => setBriefReady(true)}
      />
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
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 8,
    backgroundColor: colors.primarySoft,
    padding: spacing.md
  },
  noticeText: { ...typography.body, flex: 1, color: colors.primaryDark },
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
    gap: spacing.sm
  },
  panelTitle: { ...typography.h3, color: colors.text },
  chipGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  textArea: {
    minHeight: 132,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    color: colors.text,
    padding: spacing.md,
    ...typography.body
  },
  statusRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  body: { ...typography.body, color: colors.text }
});
