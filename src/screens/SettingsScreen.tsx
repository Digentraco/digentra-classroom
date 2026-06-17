import { useEffect, useState } from "react";
import { Alert, StyleSheet, Switch, Text, View } from "react-native";
import { APP_NAME, APP_VERSION } from "@/config/appConfig";
import { FormSection } from "@/components/FormSection";
import { PrimaryButton } from "@/components/PrimaryButton";
import { ChipGroup } from "@/components/SelectChip";
import { Screen } from "@/components/Screen";
import {
  colorModeOptions,
  gradeLevelOptions,
  subjectOptions
} from "@/features/resource-generation/options";
import { clearResourceHistory } from "@/storage/resourceHistoryStorage";
import {
  AppSettings,
  defaultSettings,
  loadSettings,
  saveSettings
} from "@/storage/settingsStorage";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";

export function SettingsScreen() {
  const [settings, setSettings] = useState<AppSettings>(defaultSettings);

  useEffect(() => {
    loadSettings().then(setSettings);
  }, []);

  async function update(patch: Partial<AppSettings>) {
    const next = { ...settings, ...patch };
    setSettings(next);
    await saveSettings(next);
  }

  async function clearHistory() {
    await clearResourceHistory();
    Alert.alert("History cleared", "Saved resources were removed from this device.");
  }

  return (
    <Screen>
      <View>
        <Text style={styles.title}>Settings</Text>
        <Text style={styles.subtitle}>Defaults for new Teacher Mode resources.</Text>
      </View>

      <FormSection title="Default Grade Level">
        <View style={styles.gradeGrid}>
          {gradeLevelOptions.map((gradeLevel) => (
            <PrimaryButton
              key={gradeLevel}
              label={gradeLevel}
              variant={
                settings.defaultGradeLevel === gradeLevel ? "secondary" : "ghost"
              }
              onPress={() => update({ defaultGradeLevel: gradeLevel })}
              style={styles.gradeButton}
            />
          ))}
        </View>
      </FormSection>

      <FormSection title="Default Subject">
        <ChipGroup
          options={subjectOptions}
          value={settings.defaultSubject}
          onChange={(defaultSubject) => update({ defaultSubject })}
        />
      </FormSection>

      <FormSection title="Default Color Mode">
        <ChipGroup
          options={colorModeOptions}
          value={settings.defaultColorMode}
          onChange={(defaultColorMode) => update({ defaultColorMode })}
        />
      </FormSection>

      <FormSection title="Answer Key">
        <View style={styles.toggleRow}>
          <View style={styles.toggleCopy}>
            <Text style={styles.toggleTitle}>Include by default</Text>
            <Text style={styles.toggleHint}>
              Teachers can still turn this off per resource.
            </Text>
          </View>
          <Switch
            value={settings.defaultAnswerKey}
            onValueChange={(defaultAnswerKey) => update({ defaultAnswerKey })}
            trackColor={{ false: colors.borderStrong, true: colors.primarySoft }}
            thumbColor={settings.defaultAnswerKey ? colors.primary : "#ffffff"}
          />
        </View>
      </FormSection>

      <FormSection title="Legal / Privacy">
        <View style={styles.legalBox}>
          <Text style={styles.legalText}>
            Use only your own materials, public domain content, or content you have permission to use.
          </Text>
          <Text style={styles.legalText}>
            AI-generated resources should be reviewed by a teacher before classroom use.
          </Text>
        </View>
      </FormSection>

      <View style={styles.versionBox}>
        <Text style={styles.versionTitle}>{APP_NAME}</Text>
        <Text style={styles.versionText}>Version {APP_VERSION}</Text>
      </View>

      <PrimaryButton
        label="Clear Local History"
        variant="danger"
        onPress={clearHistory}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    ...typography.h1,
    color: colors.text
  },
  subtitle: {
    ...typography.body,
    color: colors.textMuted,
    marginTop: spacing.xs
  },
  gradeGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  gradeButton: {
    minHeight: 38,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm
  },
  toggleRow: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  toggleCopy: {
    flex: 1,
    gap: 2,
    paddingRight: spacing.md
  },
  toggleTitle: {
    ...typography.label,
    color: colors.text
  },
  toggleHint: {
    ...typography.caption,
    color: colors.textMuted
  },
  legalBox: {
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  legalText: {
    ...typography.body,
    color: colors.text
  },
  versionBox: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  versionTitle: {
    ...typography.h3,
    color: colors.text
  },
  versionText: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 2
  }
});

