import { useEffect, useMemo, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View
} from "react-native";
import { router } from "expo-router";
import { WandSparkles } from "lucide-react-native";
import { FormSection } from "@/components/FormSection";
import { PrimaryButton } from "@/components/PrimaryButton";
import { ResourceTypeCard } from "@/components/ResourceTypeCard";
import { ChipGroup, SelectChip } from "@/components/SelectChip";
import { Screen } from "@/components/Screen";
import {
  colorModeOptions,
  defaultResourceInput,
  detailLevelOptions,
  difficultyOptions,
  gradeLevelOptions,
  questionCountOptions,
  resourceTypeOptions,
  subjectOptions,
  visualStyleOptions
} from "@/features/resource-generation/options";
import { useResourceStore } from "@/features/resource-generation/resourceStore";
import {
  ResourceInput,
  ResourceType
} from "@/features/resource-generation/types";
import { validateResourceInput } from "@/features/resource-generation/validateResourceInput";
import { loadSettings } from "@/storage/settingsStorage";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";

function needsQuestionCount(resourceType: ResourceType) {
  return ["worksheet", "quiz", "exit_ticket"].includes(resourceType);
}

export function CreateResourceScreen() {
  const { draftInput, setDraftInput, error, clearError } = useResourceStore();
  const [input, setInput] = useState<ResourceInput>(draftInput);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    loadSettings().then((settings) => {
      setInput((current) => ({
        ...current,
        gradeLevel: current.gradeLevel || settings.defaultGradeLevel,
        subject: current.subject || settings.defaultSubject,
        colorMode: current.colorMode || settings.defaultColorMode,
        includeAnswerKey: settings.defaultAnswerKey
      }));
    });
  }, []);

  const selectedResource = useMemo(
    () =>
      resourceTypeOptions.find((option) => option.value === input.resourceType) ??
      resourceTypeOptions[0],
    [input.resourceType]
  );

  function update(patch: Partial<ResourceInput>) {
    clearError();
    setErrors([]);
    setInput((current) => ({ ...current, ...patch }));
  }

  function submit() {
    const nextErrors = validateResourceInput(input);
    const selected = resourceTypeOptions.find(
      (option) => option.value === input.resourceType
    );

    if (selected?.comingSoon) {
      nextErrors.push(`${selected.label} is coming soon.`);
    }

    if (nextErrors.length) {
      setErrors(nextErrors);
      return;
    }

    setDraftInput(input);
    router.push("/generating");
  }

  return (
    <Screen>
      <View style={styles.intro}>
        <Text style={styles.title}>Teacher Mode</Text>
        <Text style={styles.subtitle}>
          Choose the structure once. The app builds the classroom prompt behind the scenes.
        </Text>
      </View>

      <FormSection title="Output Type" hint="Template-based visuals are included for flashcards and posters.">
        <View style={styles.resourceGrid}>
          {resourceTypeOptions.map((option) => (
            <ResourceTypeCard
              key={option.value}
              option={option}
              selected={option.value === input.resourceType}
              onPress={() => update({ resourceType: option.value })}
            />
          ))}
        </View>
      </FormSection>

      <FormSection title="Subject">
        <ChipGroup
          options={subjectOptions}
          value={input.subject}
          onChange={(subject) => update({ subject })}
        />
      </FormSection>

      <FormSection title="Grade Level">
        <View style={styles.gradeGrid}>
          {gradeLevelOptions.map((gradeLevel) => (
            <Pressable
              key={gradeLevel}
              accessibilityRole="button"
              accessibilityState={{ selected: input.gradeLevel === gradeLevel }}
              onPress={() => update({ gradeLevel })}
              style={[
                styles.gradeOption,
                input.gradeLevel === gradeLevel && styles.gradeSelected
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.gradeText,
                  input.gradeLevel === gradeLevel && styles.gradeSelectedText
                ]}
              >
                {gradeLevel}
              </Text>
            </Pressable>
          ))}
        </View>
      </FormSection>

      <FormSection title="Difficulty">
        <ChipGroup
          options={difficultyOptions}
          value={input.difficulty}
          onChange={(difficulty) => update({ difficulty })}
        />
      </FormSection>

      <FormSection title="Detail Level">
        <ChipGroup
          options={detailLevelOptions}
          value={input.detailLevel}
          onChange={(detailLevel) => update({ detailLevel })}
        />
      </FormSection>

      {needsQuestionCount(input.resourceType) ? (
        <FormSection title="Number of Questions">
          <View style={styles.countRow}>
            {questionCountOptions.map((questionCount) => (
              <SelectChip
                key={questionCount}
                label={String(questionCount)}
                selected={input.questionCount === questionCount}
                onPress={() => update({ questionCount })}
                style={styles.countChip}
              />
            ))}
          </View>
        </FormSection>
      ) : null}

      <FormSection title="Answer Key">
        <View style={styles.toggleRow}>
          <View style={styles.toggleCopy}>
            <Text style={styles.toggleTitle}>Include answer key</Text>
            <Text style={styles.toggleHint}>
              Answer key exports on a separate PDF page.
            </Text>
          </View>
          <Switch
            value={input.includeAnswerKey}
            onValueChange={(includeAnswerKey) => update({ includeAnswerKey })}
            trackColor={{ false: colors.borderStrong, true: colors.primarySoft }}
            thumbColor={input.includeAnswerKey ? colors.primary : "#ffffff"}
          />
        </View>
      </FormSection>

      <FormSection title="Visual Style">
        <ChipGroup
          options={visualStyleOptions}
          value={input.visualStyle}
          onChange={(visualStyle) => update({ visualStyle })}
        />
      </FormSection>

      <FormSection title="Color Mode">
        <ChipGroup
          options={colorModeOptions}
          value={input.colorMode}
          onChange={(colorMode) => update({ colorMode })}
        />
      </FormSection>

      <FormSection title="Topic / Instruction">
        <TextInput
          multiline
          value={input.topic}
          onChangeText={(topic) => update({ topic })}
          placeholder="Create a worksheet about the water cycle."
          placeholderTextColor={colors.textSoft}
          style={styles.textArea}
          textAlignVertical="top"
        />
      </FormSection>

      {errors.length || error ? (
        <View style={styles.errorBox}>
          {errors.map((item) => (
            <Text key={item} style={styles.errorText}>
              {item}
            </Text>
          ))}
          {error ? <Text style={styles.errorText}>{error}</Text> : null}
        </View>
      ) : null}

      <PrimaryButton
        label={`Generate ${selectedResource.label}`}
        onPress={submit}
        icon={<WandSparkles size={18} color="#ffffff" />}
      />
      <PrimaryButton
        label="Reset to demo"
        variant="ghost"
        onPress={() => update(defaultResourceInput)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: {
    gap: spacing.sm
  },
  title: {
    ...typography.h1,
    color: colors.text
  },
  subtitle: {
    ...typography.body,
    color: colors.textMuted
  },
  resourceGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  gradeGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  gradeOption: {
    minHeight: 38,
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md
  },
  gradeSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft
  },
  gradeText: {
    ...typography.label,
    color: colors.textMuted
  },
  gradeSelectedText: {
    color: colors.primaryDark
  },
  countRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  countChip: {
    width: 54,
    justifyContent: "center"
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
  errorBox: {
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: "#ffcbc5",
    borderRadius: 8,
    backgroundColor: colors.dangerSoft,
    padding: spacing.md
  },
  errorText: {
    ...typography.caption,
    color: colors.danger
  }
});
