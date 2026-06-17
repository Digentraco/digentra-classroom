import { StyleSheet, Text, View } from "react-native";
import {
  GeneratedResource,
  GeneratedVocabularyItem
} from "@/features/resource-generation/types";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";
import { AnswerKeyView } from "./AnswerKeyView";
import { QuestionList } from "./QuestionList";

interface GeneratedResourceViewProps {
  resource: GeneratedResource;
}

function Chip({ label }: { label: string }) {
  return <Text style={styles.chip}>{label}</Text>;
}

function formatGovernanceLabel(value: string) {
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function governanceToneStyle(status: NonNullable<GeneratedResource["governance"]>["status"]) {
  if (status === "blocked") {
    return styles.governanceDanger;
  }

  if (status === "needs_review") {
    return styles.governanceWarning;
  }

  return styles.governanceSuccess;
}

function GovernanceNotice({ resource }: { resource: GeneratedResource }) {
  const governance = resource.governance;

  if (!governance) {
    return null;
  }

  return (
    <View style={[styles.governance, governanceToneStyle(governance.status)]}>
      <View style={styles.governanceHeader}>
        <Text style={styles.governanceTitle}>AI Governance</Text>
        <Text style={styles.governanceStatus}>
          {formatGovernanceLabel(governance.status)} - {formatGovernanceLabel(governance.riskLevel)} risk
        </Text>
      </View>
      <Text style={styles.governanceText}>{governance.safetyNotice}</Text>
      <Text style={styles.governanceMeta}>
        Policy {governance.provenance.promptPolicyVersion} - {governance.provenance.inputFingerprint}
      </Text>
      {governance.flags.length ? (
        <View style={styles.governanceFlags}>
          {governance.flags.slice(0, 3).map((flag) => (
            <Text key={flag.code} style={styles.governanceText}>
              - {flag.message}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function VocabularyList({
  vocabulary = []
}: {
  vocabulary?: GeneratedVocabularyItem[];
}) {
  if (!vocabulary.length) {
    return null;
  }

  return (
    <View style={styles.section}>
      <Text style={styles.sectionHeading}>Vocabulary</Text>
      <View style={styles.vocabularyList}>
        {vocabulary.map((item) => (
          <View key={item.term} style={styles.vocabularyItem}>
            <Text style={styles.term}>{item.term}</Text>
            <Text style={styles.definition}>{item.definition}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function FlashcardPreview({ resource }: { resource: GeneratedResource }) {
  if (resource.input.resourceType !== "flashcards" || !resource.vocabulary?.length) {
    return null;
  }

  return (
    <View style={styles.section}>
      <Text style={styles.sectionHeading}>Flashcard Sheet</Text>
      <View style={styles.flashcardGrid}>
        {resource.vocabulary.map((item) => (
          <View key={item.term} style={styles.flashcard}>
            <Text style={styles.flashcardTerm}>{item.term}</Text>
            <View style={styles.flashcardDivider} />
            <Text style={styles.flashcardDefinition}>{item.definition}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function InfographicPreview({ resource }: { resource: GeneratedResource }) {
  if (resource.input.resourceType !== "infographic") {
    return null;
  }

  return (
    <View style={styles.poster}>
      <Text style={styles.posterLabel}>Printable Poster Layout</Text>
      {resource.sections.map((section, index) => (
        <View key={section.heading} style={styles.posterPanel}>
          <Text style={styles.posterNumber}>{index + 1}</Text>
          <View style={styles.posterCopy}>
            <Text style={styles.posterHeading}>{section.heading}</Text>
            {section.body ? <Text style={styles.posterBody}>{section.body}</Text> : null}
            {section.items?.length ? (
              <View style={styles.posterItems}>
                {section.items.map((item) => (
                  <Text key={item} style={styles.posterBody}>
                    - {item}
                  </Text>
                ))}
              </View>
            ) : null}
          </View>
        </View>
      ))}
    </View>
  );
}

export function GeneratedResourceView({ resource }: GeneratedResourceViewProps) {
  return (
    <View style={styles.document}>
      <View style={styles.header}>
        <Text style={styles.title}>{resource.title}</Text>
        {resource.subtitle ? (
          <Text style={styles.subtitle}>{resource.subtitle}</Text>
        ) : null}
        <View style={styles.chipRow}>
          <Chip label={resource.gradeLevel} />
          <Chip label={resource.subject} />
          <Chip label={resource.resourceType} />
        </View>
      </View>

      {resource.teacherNote ? (
        <View style={styles.note}>
          <Text style={styles.noteText}>{resource.teacherNote}</Text>
        </View>
      ) : null}

      <GovernanceNotice resource={resource} />

      {resource.studentInstructions ? (
        <View style={styles.section}>
          <Text style={styles.sectionHeading}>Student Instructions</Text>
          <Text style={styles.body}>{resource.studentInstructions}</Text>
        </View>
      ) : null}

      <InfographicPreview resource={resource} />

      {resource.input.resourceType !== "infographic"
        ? resource.sections.map((section) => (
            <View key={section.heading} style={styles.section}>
              <Text style={styles.sectionHeading}>{section.heading}</Text>
              {section.body ? <Text style={styles.body}>{section.body}</Text> : null}
              {section.items?.length ? (
                <View style={styles.bullets}>
                  {section.items.map((item) => (
                    <Text key={item} style={styles.bullet}>
                      - {item}
                    </Text>
                  ))}
                </View>
              ) : null}
            </View>
          ))
        : null}

      <FlashcardPreview resource={resource} />
      {resource.input.resourceType !== "flashcards" ? (
        <VocabularyList vocabulary={resource.vocabulary} />
      ) : null}
      <QuestionList questions={resource.questions} />
      <AnswerKeyView answerKey={resource.answerKey} />
    </View>
  );
}

const styles = StyleSheet.create({
  document: {
    gap: 20,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.lg
  },
  header: {
    gap: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: spacing.lg
  },
  title: {
    ...typography.h1,
    color: colors.text
  },
  subtitle: {
    ...typography.body,
    color: colors.textMuted
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  chip: {
    ...typography.caption,
    color: colors.primaryDark,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 8,
    backgroundColor: colors.primarySoft,
    overflow: "hidden",
    paddingHorizontal: spacing.sm,
    paddingVertical: 4
  },
  note: {
    borderLeftWidth: 3,
    borderLeftColor: colors.amber,
    backgroundColor: colors.amberSoft,
    padding: spacing.md
  },
  noteText: {
    ...typography.caption,
    color: colors.text
  },
  governance: {
    gap: spacing.xs,
    borderLeftWidth: 3,
    padding: spacing.md
  },
  governanceSuccess: {
    borderLeftColor: colors.success,
    backgroundColor: "#eef8f1"
  },
  governanceWarning: {
    borderLeftColor: colors.amber,
    backgroundColor: colors.amberSoft
  },
  governanceDanger: {
    borderLeftColor: colors.danger,
    backgroundColor: colors.dangerSoft
  },
  governanceHeader: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.xs
  },
  governanceTitle: {
    ...typography.label,
    color: colors.text
  },
  governanceStatus: {
    ...typography.caption,
    color: colors.text
  },
  governanceText: {
    ...typography.caption,
    color: colors.text
  },
  governanceMeta: {
    ...typography.caption,
    color: colors.textMuted
  },
  governanceFlags: {
    gap: 2
  },
  section: {
    gap: spacing.sm
  },
  sectionHeading: {
    ...typography.h3,
    color: colors.text
  },
  body: {
    ...typography.body,
    color: colors.text
  },
  bullets: {
    gap: spacing.xs
  },
  bullet: {
    ...typography.body,
    color: colors.text
  },
  vocabularyList: {
    gap: spacing.sm
  },
  vocabularyItem: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    padding: spacing.md,
    backgroundColor: colors.surfaceMuted
  },
  term: {
    ...typography.label,
    color: colors.text
  },
  definition: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 2
  },
  flashcardGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  flashcard: {
    width: "48%",
    minHeight: 132,
    justifyContent: "space-between",
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.borderStrong,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  flashcardTerm: {
    ...typography.h3,
    color: colors.primaryDark
  },
  flashcardDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.sm
  },
  flashcardDefinition: {
    ...typography.caption,
    color: colors.text
  },
  poster: {
    gap: spacing.sm,
    borderWidth: 2,
    borderColor: colors.primary,
    borderRadius: 8,
    backgroundColor: colors.primarySoft,
    padding: spacing.md
  },
  posterLabel: {
    ...typography.caption,
    color: colors.primaryDark
  },
  posterPanel: {
    flexDirection: "row",
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  posterNumber: {
    ...typography.h2,
    width: 34,
    color: colors.primaryDark
  },
  posterCopy: {
    flex: 1,
    gap: spacing.xs
  },
  posterHeading: {
    ...typography.h3,
    color: colors.text
  },
  posterBody: {
    ...typography.caption,
    color: colors.text
  },
  posterItems: {
    gap: 2
  }
});
